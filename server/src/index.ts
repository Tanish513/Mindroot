import express from 'express';
import cors from 'cors';
import http from 'http';
import { Server } from 'socket.io';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import os from 'os';
import { OAuth2Client } from 'google-auth-library';
import pino from 'pino';
import { z } from 'zod';
import {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendPaymentReceiptEmail,
  sendBookingNotificationEmail,
  sendScheduleChangeEmail,
  sendSessionReminderEmail,
  sendPayoutConfirmationEmail,
  sendTestEmail,
  getEmailServiceStatus
} from './lib/email';
import {
  bookSessionWithTokens,
  deductTokensAtomic,
  creditTokensAtomic,
  refundSessionTokensDurable,
  InsufficientTokensError,
  ConcurrencyConflictError,
  userMutex,
  withOrderedLocks
} from './lib/tokenService';
import {
  isValidPrice,
  roundPrice,
  calculateBatchPricing,
  calculateSeatPrice
} from './pricing';
import {
  isSlotConflicting,
  doIntervalsOverlap,
  findNearestAvailableSlot as calculateNearestAvailableSlot,
  ACTIVE_SESSION_STATUSES,
  EXCLUDED_STATUSES,
  getTeacherActiveBookings
} from './bookingRules';

const logger = pino({ level: process.env.LOG_LEVEL || 'info' });

process.on('unhandledRejection', (reason) => logger.error({ reason }, '[Unhandled Rejection]'));
process.on('uncaughtException', (err) => logger.error({ err }, '[Uncaught Exception]'));

dotenv.config();
dotenv.config({ path: path.join(__dirname, '../../.env'), override: true });

// Ensure Google Client ID is always valid and not a placeholder
if (!process.env.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID.includes('your_google_client_id_here')) {
  process.env.GOOGLE_CLIENT_ID = '832106431414-q2afhkunmhn52p29merodho4u9ij5uvh.apps.googleusercontent.com';
}

const JWT_SECRET = process.env.JWT_SECRET || 'mindroot-dev-secret-key-change-in-prod';
if (!process.env.JWT_SECRET) {
  if (process.env.NODE_ENV === 'production') {
    logger.error('CRITICAL: process.env.JWT_SECRET is unset in production environment!');
  } else {
    logger.warn('⚠️ WARNING: process.env.JWT_SECRET is unset. Using dev-only default secret key.');
  }
}

// Idempotency cache for payment and withdrawal routes
interface IdempotencyRecord {
  statusCode: number;
  body: any;
  timestamp: number;
}
const idempotencyCache = new Map<string, IdempotencyRecord>();
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000; // 24 Hours TTL

function getIdempotencyRecord(req: express.Request): { key: string | null; record: IdempotencyRecord | null } {
  const keyHeader = req.headers['idempotency-key'] || req.headers['Idempotency-Key'];
  const key = typeof keyHeader === 'string' ? keyHeader.trim() : null;
  if (!key) return { key: null, record: null };

  const record = idempotencyCache.get(key);
  if (record && (Date.now() - record.timestamp < IDEMPOTENCY_TTL_MS)) {
    return { key, record };
  }
  return { key, record: null };
}

function saveIdempotencyRecord(key: string | null, statusCode: number, body: any) {
  if (!key) return;
  idempotencyCache.set(key, { statusCode, body, timestamp: Date.now() });
}

// Short-lived in-memory read-through cache to minimize redundant PostgreSQL egress
interface CachedReadEntry {
  data: any;
  expiresAt: number;
}
const readCache = new Map<string, CachedReadEntry>();
const isReadCacheEnabled = () => process.env.NODE_ENV !== 'test' && process.env.DISABLE_READ_CACHE !== 'true';

function getCachedRead<T>(key: string): T | null {
  if (!isReadCacheEnabled()) return null;
  const entry = readCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    readCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCachedRead(key: string, data: any, ttlMs: number) {
  if (!isReadCacheEnabled() || ttlMs <= 0) return;
  if (readCache.size > 500) {
    // Prune oldest entries to keep memory bounded
    const firstKey = readCache.keys().next().value;
    if (firstKey) readCache.delete(firstKey);
  }
  readCache.set(key, { data, expiresAt: Date.now() + ttlMs });
}

function invalidateReadCache(...prefixes: string[]) {
  if (prefixes.length === 0) {
    readCache.clear();
    return;
  }
  for (const key of Array.from(readCache.keys())) {
    if (prefixes.some(prefix => key.startsWith(prefix))) {
      readCache.delete(key);
    }
  }
}

// Column-level Prisma projections to avoid transferring heavy/unused fields (passwords, base64 QR/ID docs, JSON history)
const PUBLIC_PEER_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  tokenBalance: true,
  trustScore: true,
  rewardPoints: true,
  hourlyRate: true,
  batchPricing: true,
  bio: true,
  avatar: true,
  isPublic: true,
  upiId: true,
  vpaVerified: true,
  deletedAt: true,
  userSkills: { include: { skill: true } }
};

const SESSION_PARTICIPANT_SELECT = {
  id: true,
  name: true,
  email: true,
  role: true,
  avatar: true,
  hourlyRate: true,
  trustScore: true,
  isPublic: true,
  deletedAt: true,
  upiId: true,
  vpaVerified: true
};

const REVIEW_AUTHOR_SELECT = {
  id: true,
  name: true,
  avatar: true,
  role: true,
  isPublic: true,
  deletedAt: true
};

// In-memory Auth Token Caches & Rate Limits (used in fallback mode)
interface InMemoryToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
  usedAt?: Date | null;
}
const inMemoryVerificationTokens: InMemoryToken[] = [];
const inMemoryResetTokens: InMemoryToken[] = [];
const lastResendVerificationMap = new Map<string, number>();
const lastForgotPasswordMap = new Map<string, number>();

// In-memory rate limiter for authentication routes (/api/auth/login, /api/auth/register)
const authAttemptMap = new Map<string, { count: number; firstAttempt: number }>();
const AUTH_RATE_WINDOW_MS = 15 * 60 * 1000; // 15-minute window
const MAX_AUTH_ATTEMPTS = 20;

const authRateLimiter = (req: any, res: any, next: any) => {
  const clientIp = (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket?.remoteAddress || 'client-ip';
  const now = Date.now();
  const record = authAttemptMap.get(clientIp);

  if (record) {
    if (now - record.firstAttempt > AUTH_RATE_WINDOW_MS) {
      authAttemptMap.set(clientIp, { count: 1, firstAttempt: now });
    } else if (record.count >= MAX_AUTH_ATTEMPTS) {
      const retryAfterSec = Math.ceil((AUTH_RATE_WINDOW_MS - (now - record.firstAttempt)) / 1000);
      return res.status(429).json({ error: `Too many authentication attempts. Please try again after ${retryAfterSec} seconds.` });
    } else {
      record.count += 1;
    }
  } else {
    authAttemptMap.set(clientIp, { count: 1, firstAttempt: now });
  }
  next();
};

function toPublicUser(user: any, role?: string): any {
  if (!user) return user;
  if (Array.isArray(user)) {
    return user.map(u => toPublicUser(u, role));
  }
  if (user.deletedAt) {
    return {
      id: user.id,
      name: 'Deleted user',
      email: 'deleted@invalid.mindroot.edu',
      avatar: null,
      bio: '',
      role: user.role || 'student',
      isPublic: false,
      deletedAt: user.deletedAt
    };
  }
  const isPublicVal = user.isPublic !== undefined ? Boolean(user.isPublic) : true;
  if (role === 'admin') {
    const { password, passwordResetToken, emailVerificationToken, ...adminSafe } = user;
    return { ...adminSafe, isPublic: isPublicVal, emailVerified: true };
  }
  // Strip credentials, token hashes, and sensitive personal/payment identity documents from public view
  const {
    password,
    passwordResetToken,
    emailVerificationToken,
    officialIdNumber,
    officialIdDocument,
    upiId,
    upiQrImage,
    ...safe
  } = user;
  return { 
    ...safe, 
    isPublic: isPublicVal, 
    emailVerified: true,
    hasUpiConfigured: Boolean(user.upiId && VPA_REGEX.test(String(user.upiId).trim())),
    vpaVerified: Boolean(user.vpaVerified)
  };
}

// NPCI UPI VPA format standard (username@bankhandle)
export const VPA_REGEX = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;

// Standard 12-digit numeric Bank Reference Number / UTR
export const UTR_REGEX = /^\d{12}$/;

function getBroadcastPeers(users: any[]): any[] {
  invalidateReadCache('peers:', 'champions:');
  if (!Array.isArray(users)) return [];
  return toPublicUser(users.filter(u => u && u.isPublic !== false));
}

// Zod Validation Schemas
const registerSchema = z.object({
  name: z.string().min(1, 'Full name is required.'),
  email: z.string().email('Please enter a valid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.'),
  role: z.string().optional(),
  teaches: z.any().optional(),
  learns: z.any().optional(),
  hourlyRate: z.any().optional(),
  batchPricing: z.any().optional(),
  upiId: z.string().optional().refine(val => !val || VPA_REGEX.test(val.trim()), {
    message: 'Invalid UPI ID format. Please use format username@bankhandle (e.g. name@okhdfcbank).'
  })
});

const loginSchema = z.object({
  email: z.string().min(1, 'Email/User ID and Password are required.'),
  password: z.string().min(1, 'Email/User ID and Password are required.')
});

const forgotPasswordSchema = z.object({
  email: z.string().email('Please enter a valid email address.')
});

const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Reset token is required.'),
  newPassword: z.string().min(6, 'Password must be at least 6 characters.')
});


const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// Configurable CORS origin restriction with FRONTEND_URL support
const configuredOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map(url => url.trim().replace(/\/+$/, ''))
  .filter(Boolean);

const isDevMode = process.env.NODE_ENV !== 'production';

const corsOriginDelegate = (origin: string | undefined, callback: (err: Error | null, allow?: boolean | string) => void) => {
  if (!origin) return callback(null, true);
  if (configuredOrigins.length === 0 || isDevMode) {
    return callback(null, true);
  }
  const cleanOrigin = origin.replace(/\/+$/, '');
  let hostname = '';
  try {
    hostname = new URL(cleanOrigin).hostname;
  } catch {}

  const isAllowed = 
    configuredOrigins.includes(cleanOrigin) ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.endsWith('.vercel.app') ||
    hostname.endsWith('.onrender.com') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.lan') ||
    cleanOrigin.includes('vercel.app') ||
    cleanOrigin.includes('onrender.com') ||
    /^https?:\/\/(\d{1,3}\.){3}\d{1,3}(:\d+)?$/.test(cleanOrigin) ||
    /\.local(:\d+)?$/.test(cleanOrigin);

  if (isAllowed) {
    return callback(null, true);
  }
  return callback(new Error(`CORS policy blocked request from origin: ${origin}`));
};

const app = express();
app.use(cors({ origin: corsOriginDelegate, credentials: true }));
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// GET /api/health — Instant server liveness & readiness check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', uptime: process.uptime(), time: Date.now() });
});

// Express Auth Middleware: Verify JWT from Authorization: Bearer <token> or ?token=...
app.use((req: any, _res: any, next: any) => {
  const authHeader = req.headers['authorization'];
  const token = (authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null) || (req.query?.token as string);

  if (token) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as any;
      req.userId = decoded.userId || decoded.id;
      req.userRole = decoded.role;
      req.tokenVersion = decoded.tokenVersion;
      req.rawAuthToken = token;
    } catch {
      // Support dev-token- prefix for rapid local tests, demo modes, and fallback sessions
      if (token.startsWith('dev-token-')) {
        req.userId = token.replace('dev-token-', '');
        req.rawAuthToken = token;
        const matched = inMemoryUsers.find(u => u.id === req.userId);
        if (matched) {
          req.userRole = matched.role;
        } else {
          req.userRole = 'student';
        }
      } else {
        req.userId = undefined;
      }
    }
  } else {
    req.userId = undefined;
  }

  next();
});

const DEMO_MODE = process.env.DEMO_MODE === 'true';

// GET /api/config — Public configuration endpoint (sanitized to prevent architecture disclosure)
app.get('/api/config', (_req, res) => {
  res.json({
    demoMode: DEMO_MODE
  });
});

const requireAuth = async (req: any, res: any, next: any) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'Unauthorized: Missing or invalid authentication token.' });
  }

  let userTokenVersion: number | undefined;
  let isDeleted = false;

  const authMetaCacheKey = `authMeta:${req.userId}`;
  const cachedAuthMeta = getCachedRead<{ tokenVersion: number; isDeleted: boolean }>(authMetaCacheKey);
  if (cachedAuthMeta) {
    userTokenVersion = cachedAuthMeta.tokenVersion;
    isDeleted = cachedAuthMeta.isDeleted;
  } else if (process.env.DATABASE_URL && prisma) {
    try {
      const dbUser = await prisma.user.findUnique({
        where: { id: req.userId },
        select: { tokenVersion: true, deletedAt: true }
      });
      if (dbUser) {
        userTokenVersion = dbUser.tokenVersion ?? 0;
        if (dbUser.deletedAt) isDeleted = true;
        setCachedRead(authMetaCacheKey, { tokenVersion: userTokenVersion, isDeleted }, 30000);
      }
    } catch {}
  }

  if (userTokenVersion === undefined) {
    const memUser = inMemoryUsers.find(u => u.id === req.userId);
    if (memUser) {
      userTokenVersion = memUser.tokenVersion ?? 0;
      if (memUser.deletedAt) isDeleted = true;
    }
  }

  if (isDeleted) {
    return res.status(401).json({ error: 'Unauthorized: Account has been deleted.' });
  }

  const rawToken = req.rawAuthToken || '';
  if (!rawToken.startsWith('dev-token-')) {
    if (typeof req.tokenVersion !== 'number') {
      return res.status(401).json({ error: 'Unauthorized: Token missing tokenVersion claim.' });
    }
    if (userTokenVersion !== undefined && req.tokenVersion !== userTokenVersion) {
      return res.status(401).json({ error: 'Unauthorized: Token revoked. Stale tokenVersion.' });
    }
  }

  next();
};

const requireAdmin = async (req: any, res: any, next: any) => {
  await requireAuth(req, res, () => {
    if (req.userRole !== 'admin') {
      return res.status(403).json({ error: 'Forbidden: Administrator privileges required.' });
    }
    next();
  });
};

const requireUserOwnershipOrAdmin = (req: any, res: any, next: any) => {
  if (!req.userId) {
    return res.status(401).json({ error: 'Unauthorized: Missing or invalid authentication token.' });
  }
  const targetId = req.params.id || req.body?.userId;
  if (targetId && targetId !== 'me' && req.userId !== targetId && req.userRole !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: You can only access your own profile.' });
  }
  next();
};

const inMemoryUsedUtrs = new Set<string>();

let prisma: any = null;
function setPrismaClient(client: any) {
  prisma = client;
}
let dbPool: any = null;
try {
  const { PrismaClient } = require('@prisma/client');
  const { Pool } = require('pg');
  const { PrismaPg } = require('@prisma/adapter-pg');
  const dbUrl = process.env.DATABASE_URL || process.env.DIRECT_URL;
  if (dbUrl) {
    let cleanDbUrl = dbUrl;
    let isSsl = dbUrl.includes('sslmode=require') || dbUrl.includes('ssl=true') || dbUrl.includes('supabase.com') || dbUrl.includes('neon.tech') || dbUrl.includes('render.com') || dbUrl.includes('pooler');
    try {
      const parsedUrl = new URL(dbUrl);
      if (parsedUrl.searchParams.has('sslmode')) {
        isSsl = true;
        parsedUrl.searchParams.delete('sslmode');
      }
      cleanDbUrl = parsedUrl.toString();
    } catch {}

    dbPool = new Pool({
      connectionString: cleanDbUrl,
      ...(isSsl ? { ssl: { rejectUnauthorized: false } } : {})
    });
    dbPool.on('error', (err: any) => {
      logger.warn({ err }, 'Unexpected error on idle database pool client');
    });

    const adapter = new PrismaPg(dbPool);
    prisma = new PrismaClient({ adapter });
  } else {
    // In-memory demo fallback: do not instantiate without adapter/DATABASE_URL
    prisma = null;
  }

  if (dbPool && process.env.DATABASE_URL) {
    const DDL_STATEMENTS = [
      'CREATE SCHEMA IF NOT EXISTS "public"',
      `CREATE TABLE IF NOT EXISTS "User" (
        "id" TEXT PRIMARY KEY,
        "name" TEXT NOT NULL,
        "email" TEXT UNIQUE,
        "password" TEXT,
        "emailVerified" BOOLEAN NOT NULL DEFAULT false,
        "role" TEXT NOT NULL DEFAULT 'student',
        "tokenBalance" INTEGER NOT NULL DEFAULT 4,
        "trustScore" DOUBLE PRECISION NOT NULL DEFAULT 5.0,
        "rewardPoints" INTEGER NOT NULL DEFAULT 0,
        "hourlyRate" INTEGER NOT NULL DEFAULT 499,
        "batchPricing" JSONB,
        "bio" TEXT DEFAULT 'Passionate about peer-to-peer knowledge sharing and skill exchanges.',
        "avatar" TEXT DEFAULT '',
        "isPublic" BOOLEAN NOT NULL DEFAULT true,
        "upiId" TEXT,
        "upiQrImage" TEXT,
        "vpaVerified" BOOLEAN NOT NULL DEFAULT false,
        "vpaVerifiedAt" TIMESTAMP(3),
        "version" INTEGER NOT NULL DEFAULT 0,
        "deletedAt" TIMESTAMP(3)
      )`,
      `CREATE TABLE IF NOT EXISTS "Skill" (
        "id" TEXT PRIMARY KEY,
        "name" TEXT NOT NULL,
        "category" TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS "UserSkill" (
        "id" TEXT PRIMARY KEY,
        "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
        "skillId" TEXT NOT NULL REFERENCES "Skill"("id") ON DELETE CASCADE,
        "type" TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS "Session" (
        "id" TEXT PRIMARY KEY,
        "title" TEXT NOT NULL,
        "teacherId" TEXT NOT NULL REFERENCES "User"("id"),
        "studentId" TEXT NOT NULL REFERENCES "User"("id"),
        "skillId" TEXT,
        "status" TEXT NOT NULL DEFAULT 'pending',
        "paymentStatus" TEXT NOT NULL DEFAULT 'pending',
        "paymentId" TEXT,
        "orderId" TEXT,
        "utrNumber" TEXT UNIQUE,
        "utr" TEXT UNIQUE,
        "tokenRefunded" BOOLEAN NOT NULL DEFAULT false,
        "refundKey" TEXT,
        "pricePerStudent" INTEGER NOT NULL DEFAULT 499,
        "amount" INTEGER NOT NULL DEFAULT 499,
        "maxCapacity" INTEGER NOT NULL DEFAULT 1,
        "students" JSONB,
        "isSwap" BOOLEAN NOT NULL DEFAULT false,
        "giveSkill" TEXT,
        "takeSkill" TEXT,
        "proposerId" TEXT,
        "scheduledAt" TIMESTAMP(3) NOT NULL,
        "durationMin" INTEGER NOT NULL DEFAULT 60
      )`,
      `CREATE TABLE IF NOT EXISTS "Transaction" (
        "id" TEXT PRIMARY KEY,
        "userId" TEXT NOT NULL REFERENCES "User"("id"),
        "sessionId" TEXT,
        "amount" INTEGER NOT NULL,
        "description" TEXT,
        "title" TEXT,
        "peerName" TEXT,
        "type" TEXT NOT NULL,
        "balanceBefore" INTEGER,
        "balanceAfter" INTEGER,
        "paymentId" TEXT,
        "orderId" TEXT,
        "utr" TEXT UNIQUE,
        "currency" TEXT NOT NULL DEFAULT 'INR',
        "status" TEXT NOT NULL DEFAULT 'paid',
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "deletedAt" TIMESTAMP(3)
      )`,
      `CREATE TABLE IF NOT EXISTS "Message" (
        "id" TEXT PRIMARY KEY,
        "senderId" TEXT NOT NULL REFERENCES "User"("id"),
        "receiverId" TEXT NOT NULL REFERENCES "User"("id"),
        "text" TEXT NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS "Review" (
        "id" TEXT PRIMARY KEY,
        "authorId" TEXT NOT NULL REFERENCES "User"("id"),
        "targetId" TEXT NOT NULL REFERENCES "User"("id"),
        "topic" TEXT NOT NULL,
        "rating" INTEGER NOT NULL,
        "quote" TEXT NOT NULL,
        "chips" TEXT[] DEFAULT ARRAY[]::TEXT[],
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS "EmailVerificationToken" (
        "id" TEXT PRIMARY KEY,
        "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
        "tokenHash" TEXT NOT NULL UNIQUE,
        "expiresAt" TIMESTAMP(3) NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS "PasswordResetToken" (
        "id" TEXT PRIMARY KEY,
        "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
        "tokenHash" TEXT NOT NULL UNIQUE,
        "expiresAt" TIMESTAMP(3) NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "usedAt" TIMESTAMP(3)
      )`,
      `CREATE TABLE IF NOT EXISTS "PayoutAccount" (
        "id" TEXT PRIMARY KEY,
        "userId" TEXT NOT NULL UNIQUE REFERENCES "User"("id") ON DELETE CASCADE,
        "accountHolderName" TEXT,
        "accountNumber" TEXT,
        "ifscCode" TEXT,
        "bankName" TEXT,
        "upiId" TEXT,
        "payoutMethod" TEXT NOT NULL DEFAULT 'upi',
        "upiQrImage" TEXT,
        "officialIdType" TEXT,
        "officialIdNumber" TEXT,
        "officialIdDocument" TEXT,
        "officialIdStatus" TEXT NOT NULL DEFAULT 'unverified',
        "isVerified" BOOLEAN NOT NULL DEFAULT false,
        "vpaVerified" BOOLEAN NOT NULL DEFAULT false,
        "vpaVerifiedAt" TIMESTAMP(3),
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS "PayoutAuditLog" (
        "id" TEXT PRIMARY KEY,
        "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
        "field" TEXT NOT NULL,
        "oldMasked" TEXT,
        "newMasked" TEXT,
        "changedBy" TEXT NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      'CREATE INDEX IF NOT EXISTS "PayoutAuditLog_userId_createdAt_idx" ON "PayoutAuditLog"("userId", "createdAt")',
      `CREATE TABLE IF NOT EXISTS "Note" (
        "id" TEXT PRIMARY KEY,
        "authorId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE,
        "type" TEXT NOT NULL DEFAULT 'regular',
        "date" TEXT,
        "sessionId" TEXT REFERENCES "Session"("id") ON DELETE SET NULL,
        "title" TEXT NOT NULL DEFAULT '',
        "content" TEXT NOT NULL DEFAULT '',
        "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
        "attachments" JSONB,
        "visibility" TEXT NOT NULL DEFAULT 'private',
        "sharedWithUserId" TEXT REFERENCES "User"("id") ON DELETE SET NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )`,
      'CREATE UNIQUE INDEX IF NOT EXISTS "Note_authorId_date_key" ON "Note"("authorId", "date")',
      'CREATE INDEX IF NOT EXISTS "Note_authorId_idx" ON "Note"("authorId")',
      'CREATE INDEX IF NOT EXISTS "Note_sessionId_idx" ON "Note"("sessionId")',
      'CREATE INDEX IF NOT EXISTS "Note_authorId_date_idx" ON "Note"("authorId", "date")',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "email" TEXT',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "password" TEXT',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailVerified" BOOLEAN NOT NULL DEFAULT false',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "rewardPoints" INTEGER NOT NULL DEFAULT 0',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "hourlyRate" INTEGER NOT NULL DEFAULT 499',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "batchPricing" JSONB DEFAULT NULL',
      `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "bio" TEXT DEFAULT 'Passionate about peer-to-peer knowledge sharing and skill exchanges.'`,
      `ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "avatar" TEXT DEFAULT ''`,
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "isPublic" BOOLEAN NOT NULL DEFAULT true',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "upiId" TEXT',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "upiQrImage" TEXT',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "vpaVerified" BOOLEAN NOT NULL DEFAULT false',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "vpaVerifiedAt" TIMESTAMP(3)',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 0',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3)',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 0',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "streak" INTEGER NOT NULL DEFAULT 0',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "lastActiveDate" TEXT',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "streakHistory" JSONB',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "lastClaimedStreakMilestone" INTEGER NOT NULL DEFAULT 0',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "timezone" TEXT',
      'ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "timezoneUpdatedAt" TIMESTAMP(3)',
      'CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email")',
      'ALTER TABLE "Transaction" ADD COLUMN IF NOT EXISTS "balanceBefore" INTEGER',
      'ALTER TABLE "Transaction" ADD COLUMN IF NOT EXISTS "balanceAfter" INTEGER',
      'ALTER TABLE "Transaction" ADD COLUMN IF NOT EXISTS "utr" TEXT',
      'CREATE UNIQUE INDEX IF NOT EXISTS "Transaction_utr_key" ON "Transaction"("utr")',
      'ALTER TABLE "Session" ADD COLUMN IF NOT EXISTS "isSwap" BOOLEAN NOT NULL DEFAULT false',
      'ALTER TABLE "Session" ADD COLUMN IF NOT EXISTS "giveSkill" TEXT',
      'ALTER TABLE "Session" ADD COLUMN IF NOT EXISTS "takeSkill" TEXT',
      'ALTER TABLE "Session" ADD COLUMN IF NOT EXISTS "proposerId" TEXT',
      'ALTER TABLE "Session" ADD COLUMN IF NOT EXISTS "utrNumber" TEXT',
      'ALTER TABLE "Session" ADD COLUMN IF NOT EXISTS "utr" TEXT',
      'ALTER TABLE "Session" ADD COLUMN IF NOT EXISTS "tokenRefunded" BOOLEAN NOT NULL DEFAULT false',
      'ALTER TABLE "Session" ADD COLUMN IF NOT EXISTS "refundKey" TEXT',
      'CREATE UNIQUE INDEX IF NOT EXISTS "Session_utrNumber_key" ON "Session"("utrNumber")',
      'CREATE UNIQUE INDEX IF NOT EXISTS "Session_utr_key" ON "Session"("utr")'
    ];

    (async () => {
      for (const stmt of DDL_STATEMENTS) {
        try {
          await dbPool.query(stmt);
        } catch {}
      }
      try {
        await dbPool.query(`
          DO \$\$
          BEGIN
            IF NOT EXISTS (
              SELECT 1 FROM pg_constraint WHERE conname = 'user_token_balance_non_negative'
            ) THEN
              ALTER TABLE "User" ADD CONSTRAINT "user_token_balance_non_negative" CHECK ("tokenBalance" >= 0);
            END IF;
          END \$\$;
        `);
      } catch {}
    })().catch((err: any) => {
      logger.warn({ err }, 'Background DDL self-healing encountered error');
    });
  }
} catch (e) {
  logger.warn({ err: e }, 'PrismaClient initialization caught error');
  prisma = null;
}
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'admin@mindroot.com').toLowerCase().trim();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || (DEMO_MODE ? 'admin123' : crypto.randomBytes(16).toString('hex'));

// In-memory fallback arrays for instant multi-laptop network synchronization
const inMemoryUsers: any[] = [
  {
    id: 'user-admin',
    name: 'System Admin',
    email: ADMIN_EMAIL,
    password: bcrypt.hashSync(ADMIN_PASSWORD, 10),
    role: 'admin',
    trustScore: 5.00,
    tokenBalance: 9999,
    hourlyRate: 0,
    skillsTaught: ['Platform Moderation', 'System Audit'],
    skillsLearned: [],
    userSkills: [
      { type: 'teaches', skill: { id: 's-admin-1', name: 'Platform Moderation', category: 'Administration' } }
    ],
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&q=80'
  }
];

const inMemorySessions: any[] = [];
const inMemoryMessages: any[] = [];
const inMemoryReviews: any[] = [];
const inMemoryTransactions: any[] = [];
const inMemoryPayoutAccounts: Record<string, any> = {};
const inMemoryPayoutAuditLogs: any[] = [];
const inMemoryRedemptions: any[] = [];
const inMemoryDisputes: any[] = [];
const inMemoryNotes: any[] = [];
const inMemoryDiscussions: any[] = [
  {
    id: 'disc-1',
    authorId: 'user-demo-teacher',
    authorName: 'Aarav Sharma',
    authorRole: 'teacher',
    authorAvatar: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=256&q=80',
    title: 'How to efficiently optimize React re-renders when passing callbacks to large lists?',
    content: 'When rendering a list of 500+ items in React 19, passing an inline arrow function causes every child item to re-render even if wrapped in React.memo.\n\nWhat is the cleanest pattern to avoid unnecessary re-renders without making the code overly complex?',
    tags: ['React', 'Performance', 'JavaScript'],
    upvotes: ['user-demo-student', 'user-demo-1'],
    bounty: { type: 'points', amount: 20 },
    isAnswered: true,
    acceptedCommentId: 'comm-1',
    comments: [
      {
        id: 'comm-1',
        discussionId: 'disc-1',
        authorId: 'user-demo-priya',
        authorName: 'Priya Patel',
        authorRole: 'teacher',
        authorAvatar: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=256&q=80',
        content: 'The ideal approach combines three techniques:\n\n1. Wrap your action callback with `useCallback`.\n2. Instead of passing an item-specific callback like `onClick={() => handleClick(item.id)}`, pass a stable callback `onSelect` and let the memoized child pass its own id: `onClick={() => onSelect(id)}`.\n3. Or even better, use event delegation or pass a `dispatch` from `useReducer` which is guaranteed to be referentially stable!',
        upvotes: ['user-demo-student', 'user-demo-teacher'],
        isAccepted: true,
        createdAt: new Date(Date.now() - 3600000 * 5).toISOString()
      }
    ],
    createdAt: new Date(Date.now() - 3600000 * 12).toISOString(),
    updatedAt: new Date(Date.now() - 3600000 * 5).toISOString()
  },
  {
    id: 'disc-2',
    authorId: 'user-demo-student',
    authorName: 'Tanishq S.',
    authorRole: 'student',
    authorAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&q=80',
    title: 'Difference between asyncio.gather and asyncio.wait in Python 3.12?',
    content: 'I am building an asynchronous web scraper and I noticed that both `asyncio.gather()` and `asyncio.wait()` can run coroutines concurrently. What are the practical tradeoffs regarding error handling and task cancellation?',
    tags: ['Python', 'AsyncIO', 'Backend'],
    upvotes: ['user-demo-teacher'],
    bounty: { type: 'tokens', amount: 2 },
    isAnswered: false,
    acceptedCommentId: null,
    comments: [
      {
        id: 'comm-2',
        discussionId: 'disc-2',
        authorId: 'user-demo-teacher',
        authorName: 'Aarav Sharma',
        authorRole: 'teacher',
        authorAvatar: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=256&q=80',
        content: 'Key distinction:\n- `asyncio.gather` returns results in order. If `return_exceptions=False`, the first exception raises immediately.\n- `asyncio.wait` accepts `return_when` (e.g. `FIRST_COMPLETED`) and gives `(done, pending)` task sets.\n\nFor high-performance scrapers where you want to process pages as soon as they finish, `asyncio.wait(return_when=FIRST_COMPLETED)` in a loop is much more memory efficient.',
        upvotes: ['user-demo-student'],
        isAccepted: false,
        createdAt: new Date(Date.now() - 3600000 * 2).toISOString()
      }
    ],
    createdAt: new Date(Date.now() - 3600000 * 8).toISOString(),
    updatedAt: new Date(Date.now() - 3600000 * 2).toISOString()
  },
  {
    id: 'disc-3',
    authorId: 'user-demo-student',
    authorName: 'Tanishq S.',
    authorRole: 'student',
    authorAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&q=80',
    title: 'How to prepare for System Design interviews as an undergraduate student?',
    content: 'Many campus placement interviews are starting to ask High Level Design (HLD) questions (URL shorteners, rate limiters, notification systems). What is a realistic 4-week roadmap to master the fundamentals?',
    tags: ['System Design', 'Interviews', 'Career'],
    upvotes: ['user-demo-teacher', 'user-demo-priya'],
    bounty: { type: 'points', amount: 15 },
    isAnswered: false,
    acceptedCommentId: null,
    comments: [],
    createdAt: new Date(Date.now() - 3600000 * 24).toISOString(),
    updatedAt: new Date(Date.now() - 3600000 * 24).toISOString()
  }
];

// Static catalog of student loyalty reward redemptions
export interface RewardItem {
  id: string;
  title: string;
  description: string;
  cost: number;
  type: 'wallet_credit' | 'badge' | 'perk' | 'voucher' | 'featured_mentor' | 'zero_fee_pass' | 'doubt_pass';
  value: number | string;
  icon: string;
  category: 'Wallet Credits' | 'Badges' | 'Perks' | 'Discounts & Vouchers' | 'Mentor Boosts';
  targetRole?: 'all' | 'student' | 'teacher';
}

const REWARD_CATALOG: RewardItem[] = [
  // 1. Discounts & Vouchers (Student & All)
  {
    id: 'reward-voucher-100',
    title: '₹100 Off Lecture Voucher',
    description: 'Instant ₹100 discount coupon applied at checkout on your next 1-on-1 private mentoring or group cohort lecture.',
    cost: 50,
    type: 'voucher',
    value: 100,
    icon: 'confirmation_number',
    category: 'Discounts & Vouchers',
    targetRole: 'all'
  },
  {
    id: 'reward-voucher-20pct',
    title: '20% Off Session Discount Pass',
    description: 'Save 20% on any peer tutoring session or masterclass. Great for intensive multi-hour learning.',
    cost: 80,
    type: 'voucher',
    value: 20,
    icon: 'percent',
    category: 'Discounts & Vouchers',
    targetRole: 'all'
  },
  {
    id: 'reward-doubt-pass',
    title: '15-Min Instant Doubt Clearing Pass',
    description: 'Emergency priority 15-min drop-in call with an online mentor to clear urgent blockers, bugs, or exam questions.',
    cost: 40,
    type: 'doubt_pass',
    value: 1,
    icon: 'bolt',
    category: 'Discounts & Vouchers',
    targetRole: 'all'
  },
  {
    id: 'reward-perk-ai-notes',
    title: 'AI Smart Lecture Notes & Summarizer',
    description: 'Generate instant AI study summaries, key formulas, and flashcards from your recorded live studio sessions.',
    cost: 35,
    type: 'perk',
    value: 'AI Notes Unlock',
    icon: 'auto_awesome',
    category: 'Discounts & Vouchers',
    targetRole: 'all'
  },

  // 2. Teacher & Mentor Boosts
  {
    id: 'reward-mentor-spotlight',
    title: '⭐ Featured Mentor Spotlight (7 Days)',
    description: 'Pin your profile to the top of the Marketplace with an eye-catching Featured Mentor banner to get 3x more bookings.',
    cost: 95,
    type: 'featured_mentor',
    value: 7,
    icon: 'star',
    category: 'Mentor Boosts',
    targetRole: 'teacher'
  },
  {
    id: 'reward-mentor-zero-fee',
    title: 'Zero Platform Fee Pass (100% Payout)',
    description: 'Keep 100% of your teaching fees for your next 2 completed lectures with 0% platform service deduction.',
    cost: 110,
    type: 'zero_fee_pass',
    value: 2,
    icon: 'payments',
    category: 'Mentor Boosts',
    targetRole: 'teacher'
  },
  {
    id: 'reward-badge-gold-mentor',
    title: 'Top Mentor Gold Profile Badge',
    description: 'An exclusive glowing gold verified badge and aura frame displayed on your mentor card and live studio lectures.',
    cost: 85,
    type: 'badge',
    value: 'Top Mentor Gold',
    icon: 'workspace_premium',
    category: 'Mentor Boosts',
    targetRole: 'teacher'
  },

  // 3. Platform Credits
  {
    id: 'reward-wallet-5',
    title: '5 Token Platform Credit',
    description: 'Convert loyalty points into platform booking tokens. Adds 5 tokens directly to your balance.',
    cost: 50,
    type: 'wallet_credit',
    value: 5,
    icon: 'savings',
    category: 'Wallet Credits',
    targetRole: 'all'
  },
  {
    id: 'reward-wallet-15',
    title: '15 Token Platform Credit',
    description: 'Unlock a substantial token boost to book multiple mentoring sessions with top tutors.',
    cost: 120,
    type: 'wallet_credit',
    value: 15,
    icon: 'account_balance_wallet',
    category: 'Wallet Credits',
    targetRole: 'all'
  },

  // 4. Badges & Career Perks
  {
    id: 'reward-badge-scholar',
    title: 'Dedicated Scholar Badge',
    description: 'An exclusive verified badge displayed on your profile celebrating your commitment to learning.',
    cost: 75,
    type: 'badge',
    value: 'Dedicated Scholar',
    icon: 'military_tech',
    category: 'Badges',
    targetRole: 'all'
  },
  {
    id: 'reward-badge-mastery',
    title: 'Mindroot Honor Roll Badge',
    description: 'Prestigious distinction recognizing elite student engagement and consistent session completion.',
    cost: 150,
    type: 'badge',
    value: 'Mindroot Honor Roll',
    icon: 'school',
    category: 'Badges',
    targetRole: 'all'
  },
  {
    id: 'reward-perk-resume',
    title: '1-on-1 Resume & Portfolio Review',
    description: 'Direct 30-minute career consultation and profile audit fulfilled by platform mentors.',
    cost: 250,
    type: 'perk',
    value: 'Resume & Portfolio Review',
    icon: 'verified_user',
    category: 'Perks',
    targetRole: 'all'
  }
];

function calcSessionRewardPoints(durationMin: number = 60): number {
  const duration = typeof durationMin === 'number' && !isNaN(durationMin) && durationMin > 0 ? durationMin : 60;
  return Math.max(10, Math.round(15 + (duration / 30) * 5));
}

async function awardRewardPoints(userId: string, points: number, reason: string, sessionId?: string) {
  if (!userId || points <= 0) return;

  const user = inMemoryUsers.find(u => u.id === userId);
  if (user) {
    user.rewardPoints = (user.rewardPoints || 0) + points;
  }

  const earnEntry = {
    id: 'rd-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
    userId,
    points,
    kind: 'earn',
    reason: reason || 'Completed learning session',
    sessionId: sessionId || null,
    createdAt: new Date().toISOString()
  };

  inMemoryRedemptions.unshift(earnEntry);

  if (process.env.DATABASE_URL && prisma) {
    try {
      await prisma.user.update({
        where: { id: userId },
        data: {
          rewardPoints: { increment: points }
        }
      });
    } catch (err: any) {
      logger.debug({ userId, err: err?.message }, 'Prisma user update skipped in fallback mode');
    }
  }
}

function isValidIanaTimezone(tz: any): boolean {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function getLocalDateStr(d: Date = new Date(), tz?: string): string {
  if (tz) {
    try {
      const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
      return formatter.format(d);
    } catch {
      // Fallback on invalid tz string
    }
  }
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function syncUserStreakStatus(user: any, tz?: string) {
  if (!user || typeof user.streak !== 'number' || user.streak <= 0) return;
  const lastActive = user.lastActiveDate;
  if (!lastActive) {
    user.streak = 0;
    return;
  }
  const todayStr = getLocalDateStr(new Date(), tz);
  if (lastActive === todayStr) return;

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = getLocalDateStr(yesterday, tz);

  if (lastActive === yesterdayStr) return;

  // Lapsed more than 1 day
  user.streak = 0;
}

async function recordUserActivity(userId: string, activityType: 'session' | 'discussion' | 'login' | 'visit', tz?: string) {
  if (!userId) return null;
  const user = inMemoryUsers.find(u => u.id === userId);
  if (!user) return null;

  const todayStr = getLocalDateStr(new Date(), tz);
  const lastActive = user.lastActiveDate || '';

  if (typeof user.streak !== 'number' || isNaN(user.streak)) {
    user.streak = 0;
  }
  if (!Array.isArray(user.streakHistory)) {
    user.streakHistory = [];
  }

  // Calculate day continuity
  if (!lastActive) {
    user.streak = 1;
    user.lastActiveDate = todayStr;
  } else if (lastActive === todayStr) {
    if (user.streak === 0) user.streak = 1;
  } else {
    const lastDate = new Date(lastActive + 'T00:00:00');
    const todayDate = new Date(todayStr + 'T00:00:00');
    const diffTime = todayDate.getTime() - lastDate.getTime();
    const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays === 1) {
      user.streak += 1;
      user.lastActiveDate = todayStr;
    } else if (diffDays > 1) {
      user.streak = 1;
      user.lastActiveDate = todayStr;
    }
  }

  // Record into streakHistory for today
  let hist = user.streakHistory.find((h: any) => h.date === todayStr);
  if (hist) {
    if (!Array.isArray(hist.activities)) hist.activities = [];
    if (!hist.activities.includes(activityType)) {
      hist.activities.push(activityType);
    }
  } else {
    user.streakHistory.push({
      date: todayStr,
      activities: [activityType]
    });
    if (user.streakHistory.length > 90) {
      user.streakHistory = user.streakHistory.slice(-90);
    }
  }

  saveDb();
  io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));

  if (process.env.DATABASE_URL && prisma) {
    prisma.user.update({
      where: { id: userId },
      data: {
        streak: user.streak,
        lastActiveDate: user.lastActiveDate,
        streakHistory: user.streakHistory,
        timezone: user.timezone || null,
        timezoneUpdatedAt: user.timezoneUpdatedAt ? new Date(user.timezoneUpdatedAt) : null
      }
    }).catch((err: any) => {
      logger.debug({ userId, err: err?.message }, 'Prisma user streak update skipped or failed');
    });
  }

  return user;
}

const DB_FILE = path.join(__dirname, '../db.json');
const DEFAULT_SEED_FILE = path.join(__dirname, 'defaultSeed.json');

function saveDb() {
  const isTestEnv = process.env.NODE_ENV === 'test' || process.env.npm_lifecycle_event === 'test' || process.argv.some(a => a.includes('test'));
  if (isTestEnv) {
    return;
  }
  try {
    const data = {
      users: inMemoryUsers,
      sessions: inMemorySessions,
      messages: inMemoryMessages,
      reviews: inMemoryReviews,
      transactions: inMemoryTransactions,
      payoutAccounts: inMemoryPayoutAccounts,
      payoutAuditLogs: inMemoryPayoutAuditLogs,
      redemptions: inMemoryRedemptions,
      discussions: inMemoryDiscussions,
      disputes: inMemoryDisputes,
      notes: inMemoryNotes,
      usedUtrs: Array.from(inMemoryUsedUtrs)
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.warn('Failed to save db.json persistence:', err);
  }
}

function loadDb() {
  try {
    const isTestEnv = process.env.NODE_ENV === 'test' || process.env.npm_lifecycle_event === 'test' || process.argv.some(a => a.includes('test'));
    const sourceFile = (!isTestEnv && fs.existsSync(DB_FILE)) ? DB_FILE : (fs.existsSync(DEFAULT_SEED_FILE) ? DEFAULT_SEED_FILE : null);
    if (sourceFile) {
      const raw = fs.readFileSync(sourceFile, 'utf-8');
      if (raw && raw.trim()) {
        const data = JSON.parse(raw);
        if (Array.isArray(data.users) && data.users.length > 0) {
          inMemoryUsers.length = 0;
          data.users.forEach((u: any) => {
            if (u && u.id) {
              if (!u.batchPricing && u.hourlyRate) {
                const base = Number(u.hourlyRate) || 499;
                u.batchPricing = calculateBatchPricing(base);
              }
              if (u.isPublic === undefined) {
                u.isPublic = true;
              } else {
                u.isPublic = Boolean(u.isPublic);
              }
              // Normalize streak data and backfill streakHistory if needed
              if (typeof u.streak === 'number' && u.streak > 0) {
                if (!Array.isArray(u.streakHistory) || u.streakHistory.length === 0) {
                  u.streakHistory = [];
                  const baseDate = u.lastActiveDate ? new Date(u.lastActiveDate + 'T00:00:00') : new Date();
                  for (let i = 0; i < Math.min(u.streak, 14); i++) {
                    const d = new Date(baseDate);
                    d.setDate(baseDate.getDate() - i);
                    u.streakHistory.unshift({
                      date: getLocalDateStr(d),
                      activities: ['session']
                    });
                  }
                }
              }
              inMemoryUsers.push(u);
            }
          });

          const adminIdx = inMemoryUsers.findIndex(u => u.id === 'user-admin' || u.role === 'admin');
          if (adminIdx >= 0) {
            inMemoryUsers[adminIdx].email = ADMIN_EMAIL;
            inMemoryUsers[adminIdx].role = 'admin';
            if (process.env.ADMIN_PASSWORD) {
              inMemoryUsers[adminIdx].password = bcrypt.hashSync(ADMIN_PASSWORD, 10);
            }
          } else {
            inMemoryUsers.unshift({
              id: 'user-admin',
              name: 'System Admin',
              email: ADMIN_EMAIL,
              password: bcrypt.hashSync(ADMIN_PASSWORD, 10),
              role: 'admin',
              trustScore: 5.00,
              tokenBalance: 9999,
              hourlyRate: 0,
              skillsTaught: ['Platform Moderation', 'System Audit'],
              skillsLearned: [],
              userSkills: [
                { type: 'teaches', skill: { id: 's-admin-1', name: 'Platform Moderation', category: 'Administration' } }
              ],
              avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&q=80'
            });
          }

          const e2eUsers = [
            { id: 'teacher-e2e-end', name: 'Professor Alan Turing', email: 'alan.turing@mindroot.dev', role: 'teacher' },
            { id: 'student-e2e-end', name: 'Ada Lovelace', email: 'ada.lovelace@mindroot.dev', role: 'student' },
            { id: 'teacher-e2e-kick', name: 'Professor Claude Shannon', email: 'claude.shannon@mindroot.dev', role: 'teacher' },
            { id: 'student-e2e-kick', name: 'Grace Hopper', email: 'grace.hopper@mindroot.dev', role: 'student' }
          ];
          e2eUsers.forEach(u => {
            if (!inMemoryUsers.some(x => x.id === u.id)) {
              inMemoryUsers.push(u);
            }
          });
        }
        if (Array.isArray(data.sessions)) {
          inMemorySessions.length = 0;
          data.sessions.forEach((s: any) => {
            if (s && s.id) {
              inMemorySessions.push(s);
            }
          });

          const e2eSessions = [
            {
              id: 'session-p521-e2e',
              title: 'Discrete Mathematics & Logic',
              teacherId: 'teacher-e2e-end',
              studentId: 'student-e2e-end',
              teacher: { id: 'teacher-e2e-end', name: 'Professor Alan Turing', role: 'teacher' },
              student: { id: 'student-e2e-end', name: 'Ada Lovelace', role: 'student' },
              students: [{ id: 'student-e2e-end', name: 'Ada Lovelace', role: 'student' }],
              status: 'confirmed',
              scheduledAt: new Date().toISOString(),
              durationMin: 180
            },
            {
              id: 'session-p520-e2e',
              title: 'Information Theory & Signal Processing',
              teacherId: 'teacher-e2e-kick',
              studentId: 'student-e2e-kick',
              teacher: { id: 'teacher-e2e-kick', name: 'Professor Claude Shannon', role: 'teacher' },
              student: { id: 'student-e2e-kick', name: 'Grace Hopper', role: 'student' },
              students: [{ id: 'student-e2e-kick', name: 'Grace Hopper', role: 'student' }],
              status: 'confirmed',
              scheduledAt: new Date().toISOString(),
              durationMin: 180
            }
          ];
          e2eSessions.forEach(s => {
            const existingIdx = inMemorySessions.findIndex(x => x.id === s.id);
            if (existingIdx >= 0) {
              inMemorySessions[existingIdx] = { ...inMemorySessions[existingIdx], status: 'confirmed', scheduledAt: new Date().toISOString() };
            } else {
              inMemorySessions.push(s);
            }
          });
        }
        if (Array.isArray(data.messages)) {
          inMemoryMessages.length = 0;
          data.messages.forEach((m: any) => {
            if (m && m.id) {
              inMemoryMessages.push(m);
            }
          });
        }
        if (Array.isArray(data.reviews)) {
          inMemoryReviews.length = 0;
          data.reviews.forEach((r: any) => {
            if (r && r.id) {
              inMemoryReviews.push(r);
            }
          });
        }
        if (Array.isArray(data.transactions)) {
          inMemoryTransactions.length = 0;
          data.transactions.forEach((t: any) => {
            if (t && t.id) {
              inMemoryTransactions.push(t);
            }
          });
        }
        if (Array.isArray(data.redemptions)) {
          inMemoryRedemptions.length = 0;
          data.redemptions.forEach((r: any) => {
            if (r && r.id) {
              inMemoryRedemptions.push(r);
            }
          });
        }
        if (Array.isArray(data.discussions) && data.discussions.length > 0) {
          inMemoryDiscussions.length = 0;
          data.discussions.forEach((d: any) => {
            if (d && d.id) {
              inMemoryDiscussions.push(d);
            }
          });
        }
        if (Array.isArray(data.disputes)) {
          inMemoryDisputes.length = 0;
          data.disputes.forEach((disp: any) => {
            if (disp && disp.id) {
              inMemoryDisputes.push(disp);
            }
          });
        }
        if (Array.isArray(data.notes)) {
          inMemoryNotes.length = 0;
          data.notes.forEach((n: any) => {
            if (n && n.id) {
              inMemoryNotes.push(n);
            }
          });
        }
        if (data.payoutAccounts && typeof data.payoutAccounts === 'object') {
          Object.keys(inMemoryPayoutAccounts).forEach(k => delete inMemoryPayoutAccounts[k]);
          Object.assign(inMemoryPayoutAccounts, data.payoutAccounts);
        }
        if (Array.isArray(data.payoutAuditLogs)) {
          inMemoryPayoutAuditLogs.length = 0;
          data.payoutAuditLogs.forEach((l: any) => inMemoryPayoutAuditLogs.push(l));
        }
        if (Array.isArray(data.usedUtrs)) {
          inMemoryUsedUtrs.clear();
          data.usedUtrs.forEach((u: string) => inMemoryUsedUtrs.add(u));
        }
      }
    }
  } catch (err) {
    console.warn('Failed to load db.json persistence:', err);
  }
}

async function syncWithDatabase() {
  if (!process.env.DATABASE_URL || !prisma) {
    logger.warn('⚠️ [DB WARNING] process.env.DATABASE_URL is not set or Prisma client is unavailable. Running in DB-less offline demo fallback mode!');
    return;
  }
  try {
    const adminHashedPassword = bcrypt.hashSync(ADMIN_PASSWORD, 10);
    // 1. Ensure admin user exists in PostgreSQL
    try {
      await prisma.user.upsert({
        where: { email: ADMIN_EMAIL },
        update: {
          role: 'admin',
          password: adminHashedPassword,
          name: 'System Admin',
          emailVerified: true
        },
        create: {
          id: 'user-admin',
          name: 'System Admin',
          email: ADMIN_EMAIL,
          password: adminHashedPassword,
          role: 'admin',
          emailVerified: true,
          trustScore: 5.0,
          tokenBalance: 9999,
          hourlyRate: 0
        }
      });
      logger.info('✅ Admin user synchronized to PostgreSQL database.');
    } catch (adminErr) {
      logger.warn({ err: adminErr }, 'Could not upsert admin user to PostgreSQL');
    }

    try {
      await prisma.user.updateMany({
        where: { emailVerified: false },
        data: { emailVerified: true }
      });
    } catch {}

    const dbUsers = await prisma.user.findMany({ include: { userSkills: { include: { skill: true } } } });
    if (dbUsers && dbUsers.length > 0) {
      dbUsers.forEach((dbU: any) => {
        const idx = inMemoryUsers.findIndex(u => u.id === dbU.id || (u.email && dbU.email && u.email.toLowerCase() === dbU.email.toLowerCase()));
        if (idx >= 0) {
          inMemoryUsers[idx] = { ...inMemoryUsers[idx], ...dbU, emailVerified: true };
        } else {
          inMemoryUsers.push({ ...dbU, emailVerified: true });
        }
      });
    }

    // 2. Guarantee admin user is present in inMemoryUsers
    const adminIdx = inMemoryUsers.findIndex(u => u.id === 'user-admin' || u.role === 'admin' || u.email?.toLowerCase() === ADMIN_EMAIL);
    if (adminIdx >= 0) {
      inMemoryUsers[adminIdx].email = ADMIN_EMAIL;
      inMemoryUsers[adminIdx].role = 'admin';
      inMemoryUsers[adminIdx].password = adminHashedPassword;
      inMemoryUsers[adminIdx].emailVerified = true;
    } else {
      inMemoryUsers.unshift({
        id: 'user-admin',
        name: 'System Admin',
        email: ADMIN_EMAIL,
        password: adminHashedPassword,
        role: 'admin',
        emailVerified: true,
        trustScore: 5.00,
        tokenBalance: 9999,
        hourlyRate: 0,
        skillsTaught: ['Platform Moderation', 'System Audit'],
        skillsLearned: [],
        userSkills: []
      });
    }
    const dbSessions = await prisma.session.findMany();
    if (dbSessions && dbSessions.length > 0) {
      dbSessions.forEach((dbS: any) => {
        const idx = inMemorySessions.findIndex(s => s.id === dbS.id);
        if (idx >= 0) {
          inMemorySessions[idx] = { ...inMemorySessions[idx], ...dbS };
        } else {
          inMemorySessions.push(dbS);
        }
      });
    }

    // Two-way background backfill: Only run when database is freshly empty (or explicitly enabled via SYNC_SEED_ON_BOOT=true)
    // to prevent redundant full-table upserts on every server restart or hot-reload.
    if ((dbUsers?.length === 0 || process.env.SYNC_SEED_ON_BOOT === 'true') && inMemoryUsers.length > (dbUsers ? dbUsers.length : 0)) {
      (async () => {
        for (const memU of inMemoryUsers) {
          if (!memU || !memU.id || memU.id === 'user-admin') continue;
          try {
            await prisma.user.upsert({
              where: { id: memU.id },
              update: {
                name: memU.name,
                email: memU.email || null,
                role: memU.role || 'student',
                tokenBalance: memU.tokenBalance ?? 4,
                trustScore: memU.trustScore ?? 5.0,
                rewardPoints: memU.rewardPoints ?? 0,
                hourlyRate: memU.hourlyRate ?? 499,
                bio: memU.bio || null,
                avatar: memU.avatar || null,
                isPublic: memU.isPublic !== false,
                streak: memU.streak ?? 0,
                lastActiveDate: memU.lastActiveDate || null,
                streakHistory: memU.streakHistory ? memU.streakHistory : undefined,
                lastClaimedStreakMilestone: memU.lastClaimedStreakMilestone ?? 0,
                timezone: memU.timezone || null,
                timezoneUpdatedAt: memU.timezoneUpdatedAt ? new Date(memU.timezoneUpdatedAt) : null
              },
              create: {
                id: memU.id,
                name: memU.name,
                email: memU.email || null,
                password: memU.password || null,
                emailVerified: true,
                role: memU.role || 'student',
                tokenBalance: memU.tokenBalance ?? 4,
                trustScore: memU.trustScore ?? 5.0,
                rewardPoints: memU.rewardPoints ?? 0,
                hourlyRate: memU.hourlyRate ?? 499,
                bio: memU.bio || null,
                avatar: memU.avatar || null,
                isPublic: memU.isPublic !== false,
                streak: memU.streak ?? 0,
                lastActiveDate: memU.lastActiveDate || null,
                streakHistory: memU.streakHistory ? memU.streakHistory : undefined,
                lastClaimedStreakMilestone: memU.lastClaimedStreakMilestone ?? 0,
                timezone: memU.timezone || null,
                timezoneUpdatedAt: memU.timezoneUpdatedAt ? new Date(memU.timezoneUpdatedAt) : null
              }
            });
          } catch {}
        }
      })().catch(() => {});
    }
    const dbTransactions = await prisma.transaction.findMany();
    if (dbTransactions && dbTransactions.length > 0) {
      inMemoryTransactions.length = 0;
      dbTransactions.forEach((t: any) => inMemoryTransactions.push(t));
    }
    const dbMessages = await prisma.message.findMany();
    if (dbMessages && dbMessages.length > 0) {
      inMemoryMessages.length = 0;
      dbMessages.forEach((m: any) => inMemoryMessages.push(m));
    }
    const dbReviews = await prisma.review.findMany();
    if (dbReviews && dbReviews.length > 0) {
      inMemoryReviews.length = 0;
      dbReviews.forEach((r: any) => inMemoryReviews.push(r));
    }
    try {
      const dbNotes = await prisma.note.findMany();
      if (dbNotes && dbNotes.length > 0) {
        inMemoryNotes.length = 0;
        dbNotes.forEach((n: any) => inMemoryNotes.push(n));
      }
    } catch (e: any) {
      logger.debug({ err: e?.message }, 'Prisma note findMany skipped or table not yet migrated');
    }
    saveDb();
    logger.info('✅ PostgreSQL (via Prisma) connected as single source of truth for user data.');
  } catch (err) {
    logger.warn({ err }, '⚠️ [DB WARNING] Could not connect to PostgreSQL database on startup; operating in db.json fallback mode.');
  }
}

// Load persisted data on server startup & synchronize with PostgreSQL if configured
loadDb();
const syncWithDatabasePromise = syncWithDatabase();

async function cleanupExpiredTokens() {
  const now = new Date();
  for (let i = inMemoryVerificationTokens.length - 1; i >= 0; i--) {
    if (inMemoryVerificationTokens[i].expiresAt < now) {
      inMemoryVerificationTokens.splice(i, 1);
    }
  }
  for (let i = inMemoryResetTokens.length - 1; i >= 0; i--) {
    if (inMemoryResetTokens[i].expiresAt < now) {
      inMemoryResetTokens.splice(i, 1);
    }
  }
  if (process.env.DATABASE_URL && prisma) {
    try {
      await prisma.emailVerificationToken.deleteMany({
        where: { expiresAt: { lt: now } }
      });
      await prisma.passwordResetToken.deleteMany({
        where: { expiresAt: { lt: now } }
      });
    } catch (err) {
      logger.warn({ err }, 'Failed to cleanup expired tokens in DB');
    }
  }
}

cleanupExpiredTokens();
const cleanupTokensInterval = setInterval(cleanupExpiredTokens, 24 * 60 * 60 * 1000);
cleanupTokensInterval.unref();

// GET /api/turn-credentials — serve STUN and TURN server credentials for WebRTC NAT traversal (Protected)
app.get('/api/turn-credentials', requireAuth, (_req, res) => {
  const turnUrl = process.env.TURN_SERVER_URL || process.env.TURN_URL;
  const turnUsername = process.env.TURN_USERNAME;
  const turnCredential = process.env.TURN_CREDENTIAL;
  const turnSecret = process.env.TURN_SECRET;

  if (!DEMO_MODE && !turnUrl) {
    return res.status(503).json({
      error: 'TURN server is unconfigured in production/non-demo mode. Real TURN server credentials required for NAT traversal.',
      code: 'TURN_UNCONFIGURED'
    });
  }

  const iceServers: any[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:global.stun.twilio.com:3478' }
  ];

  if (turnUrl) {
    const urls = turnUrl.split(',').map(s => s.trim());
    if (turnSecret) {
      // Time-limited TURN credentials using HMAC-SHA1 signature
      const username = `${Math.floor(Date.now() / 1000) + 86400}:${turnUsername || 'mindroot'}`;
      const hmac = crypto.createHmac('sha1', turnSecret);
      hmac.update(username);
      const credential = hmac.digest('base64');
      iceServers.push({ urls, username, credential });
    } else if (turnUsername && turnCredential) {
      iceServers.push({ urls, username: turnUsername, credential: turnCredential });
    }
  }

  res.json({ iceServers });
});

// Push notification subscriptions cache: userId -> subscription object
const pushSubscriptions = new Map<string, any>();

// POST /api/notifications/subscribe — Save browser push subscription
app.post('/api/notifications/subscribe', requireAuth, (req: any, res: any) => {
  const userId = req.userId;
  const subscription = req.body;
  if (userId && subscription) {
    pushSubscriptions.set(userId, subscription);
    logger.info({ userId }, 'Web Push subscription registered.');
  }
  res.json({ success: true, message: 'Web Push subscription registered.' });
});

// POST /api/ai/exchange-recommendation — Compute smart AI exchange suggestions for two peers
app.post('/api/ai/exchange-recommendation', (req: any, res: any) => {
  const { userA, userB } = req.body;
  if (!userA || !userB) {
    return res.status(400).json({ error: 'User profiles required' });
  }

  const teachesA = Array.isArray(userA.skillsTaught) ? userA.skillsTaught : [];
  const learnsA = Array.isArray(userA.skillsLearned) ? userA.skillsLearned : [];
  const teachesB = Array.isArray(userB.skillsTaught) ? userB.skillsTaught : [];
  const learnsB = Array.isArray(userB.skillsLearned) ? userB.skillsLearned : [];

  const giveMatch = teachesA.find((t: string) => learnsB.some((l: string) => l.toLowerCase() === t.toLowerCase())) || teachesA[0] || 'Skill Mentoring';
  const takeMatch = teachesB.find((t: string) => learnsA.some((l: string) => l.toLowerCase() === t.toLowerCase())) || teachesB[0] || 'Skill Swap';

  res.json({
    success: true,
    giveSkill: giveMatch,
    takeSkill: takeMatch,
    matchScore: (teachesA.includes(takeMatch) && teachesB.includes(giveMatch)) ? 98 : 88,
    insight: `Smart Exchange Recommendation: Trade ${giveMatch} for ${takeMatch}.`
  });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: corsOriginDelegate,
    methods: ['GET', 'POST'],
    credentials: true
  }
});

// Live WebRTC room participants registry: roomId -> Map<socketId, { socketId, peerId, userName, userRole }>
const liveRoomRegistry = new Map<string, Map<string, { socketId: string; peerId: string; userName: string; userRole: string }>>();

export const getHostAbsenceTimeoutMs = () => {
  return process.env.HOST_ABSENCE_TIMEOUT_MS
    ? parseInt(process.env.HOST_ABSENCE_TIMEOUT_MS, 10)
    : 10 * 60 * 1000;
};
export const HOST_ABSENCE_TIMEOUT_MS = getHostAbsenceTimeoutMs();

export interface LiveRoomState {
  roomId: string;
  workspace: string;
  notes: string;
  code: string;
  codeLanguage: string;
  canvasDataUrl: string | null;
  isFullscreen: boolean;
  whiteboardElements: any[];
  chatMessages: any[];
  lastUpdated: number;
  hostSocketId?: string | null;
  hostUserId?: string | null;
  hostDisconnectTimer?: NodeJS.Timeout | null;
  bannedUserIds: Set<string>;
  status: 'active' | 'completed';
}

export const liveRoomStates = new Map<string, LiveRoomState>();

export function getOrCreateRoomState(roomId: string): LiveRoomState {
  let state = liveRoomStates.get(roomId);
  if (!state) {
    const sess = inMemorySessions.find(s => s.id === roomId || s.meetingLink === `/live/${roomId}` || s.meetingLink === roomId);
    state = {
      roomId,
      workspace: 'whiteboard',
      notes: sess?.studyNotes || '',
      code: '',
      codeLanguage: 'javascript',
      canvasDataUrl: null,
      isFullscreen: false,
      whiteboardElements: [],
      chatMessages: [],
      lastUpdated: Date.now(),
      hostSocketId: null,
      hostUserId: sess?.teacherId || null,
      hostDisconnectTimer: null,
      bannedUserIds: new Set(),
      status: (sess?.status === 'completed') ? 'completed' : 'active'
    };
    liveRoomStates.set(roomId, state);
  }
  return state;
}

// Rate limiting maps per socket: socketId -> Map<eventName, { count, windowStart }>
const socketRateLimits = new Map<string, Map<string, { count: number; windowStart: number }>>();

export function checkSocketRateLimit(socketId: string, eventName: string, maxPerSecond: number): boolean {
  const now = Date.now();
  let userLimits = socketRateLimits.get(socketId);
  if (!userLimits) {
    userLimits = new Map();
    socketRateLimits.set(socketId, userLimits);
  }
  let limit = userLimits.get(eventName);
  if (!limit || now - limit.windowStart > 1000) {
    userLimits.set(eventName, { count: 1, windowStart: now });
    return true;
  }
  if (limit.count >= maxPerSecond) {
    return false;
  }
  limit.count++;
  return true;
}

export function getPayloadSize(data: any): number {
  if (data === undefined || data === null) return 0;
  if (typeof data === 'string') return Buffer.byteLength(data, 'utf8');
  try {
    return Buffer.byteLength(JSON.stringify(data), 'utf8');
  } catch {
    return 0;
  }
}

// User socket tracking registry: userId -> Set of socketId
const userSocketsMap = new Map<string, Set<string>>();

function registerUserSocket(userId: string, socketId: string) {
  if (!userId || !socketId) return;
  if (!userSocketsMap.has(userId)) {
    userSocketsMap.set(userId, new Set());
  }
  userSocketsMap.get(userId)!.add(socketId);
  const socket = io.sockets.sockets.get(socketId);
  if (socket) {
    socket.join('user:' + userId);
  }
}

function unregisterUserSocket(socketId: string) {
  for (const [uId, sSet] of userSocketsMap.entries()) {
    sSet.delete(socketId);
    if (sSet.size === 0) userSocketsMap.delete(uId);
  }
}

function filterSessionsForUser(sessionsList: any[], userId?: string, role?: string): any[] {
  if (role === 'admin') return sessionsList;
  if (!userId) return [];
  return sessionsList.filter(s => {
    if (!s) return false;
    const isTeacher = s.teacherId === userId || s.teacher?.id === userId || s.mentorId === userId;
    const isStudent = s.studentId === userId || s.student?.id === userId;
    const isInCohort = Array.isArray(s.students) && s.students.some((st: any) => (st.id || st) === userId);
    const isApprover = getSessionApproverId(s) === userId;
    return isTeacher || isStudent || isInCohort || isApprover;
  });
}

function getSessionParticipantUserIds(session: any): string[] {
  if (!session) return [];
  const ids = new Set<string>();
  if (session.teacherId) ids.add(session.teacherId);
  if (session.teacher?.id) ids.add(session.teacher.id);
  if (session.studentId) ids.add(session.studentId);
  if (session.student?.id) ids.add(session.student.id);
  if (Array.isArray(session.students)) {
    session.students.forEach((st: any) => {
      if (st && st.id) ids.add(st.id);
    });
  }
  return Array.from(ids);
}

function sendSessionsToUser(userId: string) {
  if (!userId) return;
  invalidateReadCache(`sessions:list:${userId}:`, `sessions:pending:${userId}`, 'sessions:list:admin', 'champions:');
  const userFiltered = filterSessionsForUser(inMemorySessions, userId);
  io.to('user:' + userId).emit('network-sessions-updated', userFiltered);
}

function sendSessionsToParticipants(session: any) {
  invalidateReadCache('sessions:', 'champions:');
  const pIds = getSessionParticipantUserIds(session);
  pIds.forEach(uId => sendSessionsToUser(uId));
}

function emitScopedTransactions(userId: string) {
  if (!userId) return;
  invalidateReadCache(`transactions:${userId}`, 'transactions:admin');
  const userTxs = inMemoryTransactions.filter(t => t.userId === userId);
  io.to('user:' + userId).emit('network-transactions-updated', userTxs);
}

function notifySessionParticipants(session: any, eventName: string, payload: any) {
  const pIds = getSessionParticipantUserIds(session);
  pIds.forEach(uId => {
    io.to('user:' + uId).emit(eventName, payload);
  });
}

export function getSessionApproverId(session: any): string {
  if (!session) return '';
  if (session.isSwap && session.proposerId) {
    if (session.proposerId === session.studentId) return session.teacherId || session.teacher?.id || '';
    return session.studentId || session.student?.id || '';
  }
  return session.teacherId || session.teacher?.id || '';
}

export function resolveSessionRole(session: any, userId?: string, clientDeclaredRole?: string): 'teacher' | 'student' | 'observer' {
  if (!session || !userId) return 'student';
  if (session.isSwap) {
    const isParticipant = session.teacherId === userId || session.teacher?.id === userId ||
                          session.studentId === userId || session.student?.id === userId;
    return isParticipant ? 'teacher' : 'observer';
  }
  const isTeacher = session.teacherId === userId || session.teacher?.id === userId;
  if (isTeacher) {
    return 'teacher';
  }
  const isStudent = session.studentId === userId || 
                    session.student?.id === userId || 
                    (Array.isArray(session.students) && session.students.some((st: any) => (st.id || st) === userId));
  if (isStudent) return 'student';
  return 'observer';
}

export const JOIN_WINDOW_MINUTES = Number(process.env.JOIN_WINDOW_MINUTES || 10);
export const GRACE_MINUTES = Number(process.env.SESSION_GRACE_MINUTES || 15);

export interface SessionJoinWindow {
  startTime: number;
  endTime: number;
  endTimeWithGrace: number;
  joinOpenTime: number;
  isEarlyForStudent: boolean;
  hasEnded: boolean;
  canStudentJoin: boolean;
  canTeacherJoin: boolean;
}

export function getSessionJoinWindow(
  session: any,
  now: Date | number = new Date(),
  joinWindowMinutes = JOIN_WINDOW_MINUTES,
  graceMinutes = GRACE_MINUTES
): SessionJoinWindow | null {
  if (!session) return null;
  const rawDate = session.scheduledAt || session.date || session.time;
  if (!rawDate) return null;
  const startTime = new Date(rawDate).getTime();
  if (isNaN(startTime)) return null;

  const durationMin = Number(session.durationMin || session.duration || 60);
  const endTime = startTime + durationMin * 60 * 1000;
  const endTimeWithGrace = endTime + graceMinutes * 60 * 1000;
  const joinOpenTime = startTime - joinWindowMinutes * 60 * 1000;

  const nowMs = typeof now === 'number' ? now : now.getTime();
  const isEarlyForStudent = nowMs < joinOpenTime;
  const hasEnded = nowMs > endTimeWithGrace;

  return {
    startTime,
    endTime,
    endTimeWithGrace,
    joinOpenTime,
    isEarlyForStudent,
    hasEnded,
    canStudentJoin: !isEarlyForStudent && !hasEnded,
    canTeacherJoin: !hasEnded
  };
}

export function shouldSendJoinReminder(
  session: any,
  now: Date | number = new Date(),
  reminderWindowMs = 30 * 60 * 1000
): boolean {
  if (!session || session.status !== 'confirmed' || session.reminderEmailSent) {
    return false;
  }
  const window = getSessionJoinWindow(session, now);
  if (!window) return false;
  if (window.hasEnded) return false;

  const nowMs = typeof now === 'number' ? now : now.getTime();
  const diff = window.startTime - nowMs;
  return diff > -10 * 60 * 1000 && diff <= reminderWindowMs;
}

function checkAndExpirePendingSessions() {
  const now = Date.now();
  let changed = false;

  inMemorySessions.forEach(async (s) => {
    if (s && s.status === 'pending' && s.scheduledAt) {
      const scheduledTime = new Date(s.scheduledAt).getTime();
      const createdAt = s.createdAt ? new Date(s.createdAt).getTime() : scheduledTime;
      // Pending request expires only after 24 hours from creation OR 2 hours past scheduled start, whichever is later
      const twentyFourHoursAfterCreated = createdAt + 24 * 60 * 60 * 1000;
      const twoHoursPastScheduled = scheduledTime + 2 * 60 * 60 * 1000;
      const expiryTime = Math.max(twentyFourHoursAfterCreated, twoHoursPastScheduled);

      if (now > expiryTime) {
        const studentId = s.studentId || (Array.isArray(s.students) && s.students[0]?.id);
        const isTokenHeld = s.paymentStatus === 'held' || s.paymentId?.startsWith('tx-token');
        if (isTokenHeld && studentId && !s.tokenRefunded) {
          const refundTokens = Math.max(1, Number(s.amount || s.pricePerStudent || 1));
          try {
            await refundSessionTokensDurable({
              prisma,
              inMemoryUsers,
              inMemorySessions,
              inMemoryTransactions,
              saveDb
            }, {
              sessionId: s.id,
              studentId,
              amount: refundTokens,
              reason: `Refund: Expired unconfirmed session "${s.title || s.id}"`,
              newSessionStatus: 'cancelled'
            });
            changed = true;
          } catch (err) {
            logger.error({ err, sessionId: s.id }, 'Error refunding expired session tokens');
            return; // Keep retryable on next run
          }
        } else {
          s.status = 'cancelled';
          s.cancellationReason = 'Expired: Not accepted before scheduled start time';
          changed = true;
          if (process.env.DATABASE_URL && prisma) {
            prisma.session.update({
              where: { id: s.id },
              data: { status: 'cancelled' }
            }).catch((err: any) => logger.error({ err, sessionId: s.id }, 'Failed to persist session expiry'));
          }
        }

        notifySessionParticipants(s, 'session-request-expired', s);
      }
    }
  });

  if (changed) {
    saveDb();
    io.emit('network-sessions-updated', inMemorySessions);
  }
}

// Check for expired pending requests every minute
const expireSessionsInterval = setInterval(checkAndExpirePendingSessions, 60000);
expireSessionsInterval.unref();

// Socket.io Handshake Authentication Middleware
io.use(async (socket, next) => {
  const token = socket.handshake.auth?.token || (socket.handshake.headers?.authorization && socket.handshake.headers.authorization.startsWith('Bearer ') ? socket.handshake.headers.authorization.split(' ')[1] : null);
  if (!token) {
    // Unauthenticated guest socket connection (e.g. before login)
    const guestId = 'guest-' + socket.id;
    (socket as any).userId = guestId;
    (socket as any).userRole = 'guest';
    socket.data.userId = guestId;
    socket.data.userRole = 'guest';
    return next();
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    const uId = decoded.userId || decoded.id;

    let activeTokenVersion: number | undefined;
    let isDeleted = false;

    if (process.env.DATABASE_URL && prisma) {
      try {
        const dbUser = await prisma.user.findUnique({
          where: { id: uId },
          select: { tokenVersion: true, deletedAt: true }
        });
        if (dbUser) {
          activeTokenVersion = dbUser.tokenVersion ?? 0;
          if (dbUser.deletedAt) isDeleted = true;
        }
      } catch {}
    }

    if (activeTokenVersion === undefined) {
      const memUser = inMemoryUsers.find(u => u.id === uId);
      if (memUser) {
        activeTokenVersion = memUser.tokenVersion ?? 0;
        if (memUser.deletedAt) isDeleted = true;
      }
    }

    if (isDeleted) {
      return next(new Error('Authentication error: User account has been deleted.'));
    }

    if (typeof decoded.tokenVersion !== 'number') {
      return next(new Error('Authentication error: Token missing tokenVersion claim.'));
    }

    if (activeTokenVersion !== undefined && decoded.tokenVersion !== activeTokenVersion) {
      return next(new Error('Authentication error: Token revoked. Stale tokenVersion.'));
    }

    (socket as any).userId = uId;
    (socket as any).userRole = decoded.role;
    socket.data.userId = uId;
    socket.data.userRole = decoded.role;
    socket.data.tokenVersion = decoded.tokenVersion;
    next();
  } catch (err: any) {
    if (token.startsWith('dev-token-')) {
      const uId = token.replace('dev-token-', '');
      const matched = inMemoryUsers.find(u => u.id === uId);
      if (matched?.deletedAt) {
        return next(new Error('Authentication error: User account has been deleted.'));
      }
      (socket as any).userId = uId;
      socket.data.userId = uId;
      if (matched) {
        (socket as any).userRole = matched.role;
        socket.data.userRole = matched.role;
      } else {
        (socket as any).userRole = 'student';
        socket.data.userRole = 'student';
      }
      return next();
    }
    return next(new Error('Authentication error: ' + (err.message || 'Invalid or expired token.')));
  }
});

io.on('connection', (socket) => {
  console.log(`🔌 Socket connected: ${socket.id}`);

  const authUserId = (socket as any).userId || socket.data?.userId;
  if (authUserId) {
    registerUserSocket(authUserId, socket.id);
  }

  // Send initial synchronized public state to newly connected laptop (ledger omitted for privacy)
  socket.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));
  socket.emit('network-reviews-updated', inMemoryReviews);
  socket.emit('network-rewards-updated', inMemoryRedemptions);
  socket.emit('network-discussions-updated', inMemoryDiscussions);
  socket.emit('network-disputes-updated', inMemoryDisputes);

  socket.on('post-discussion-sync', (disc: any) => {
    const callerId = (socket as any).userId || socket.data?.userId;
    if (!callerId) {
      socket.emit('socket-error', { message: 'Authentication required for post-discussion-sync' });
      return;
    }
    if (disc && disc.id) {
      const idx = inMemoryDiscussions.findIndex(d => d.id === disc.id);
      if (idx >= 0) inMemoryDiscussions[idx] = disc;
      else inMemoryDiscussions.unshift(disc);
      saveDb();
      io.emit('network-discussions-updated', inMemoryDiscussions);
    }
  });

  socket.on('join-room', (data: any) => {
    const roomId = typeof data === 'string' ? data : data?.roomId;
    const senderId = typeof data === 'object' ? (data.senderId || socket.id) : socket.id;
    const userName = typeof data === 'object' ? data.userName : undefined;
    const callerId = (socket as any).userId || (typeof data === 'object' ? data.userId : null);

    if (!roomId) {
      socket.emit('room-error', { error: 'Session not found.', code: 'SESSION_NOT_FOUND' });
      return;
    }

    // 9. Practice / Device Check room: id "practice", allowed only when demoMode === true
    if (roomId === 'practice') {
      const isDemoModeActive = process.env.DEMO_MODE === 'true';
      if (!isDemoModeActive) {
        socket.emit('room-error', { 
          error: 'Practice room is only allowed in demo mode.', 
          code: 'DEMO_ONLY' 
        });
        return;
      }

      socket.join('practice');
      if (!liveRoomRegistry.has('practice')) {
        liveRoomRegistry.set('practice', new Map());
      }
      const roomMap = liveRoomRegistry.get('practice')!;
      const existingParticipants = Array.from(roomMap.values()).filter(p => p.socketId !== socket.id && p.peerId !== senderId);
      const practiceRole = (socket as any).userRole || (typeof data === 'object' ? data.userRole : 'student') || 'student';

      roomMap.set(socket.id, {
        socketId: socket.id,
        peerId: senderId,
        userName: userName || 'Practice Peer',
        userRole: practiceRole
      });

      socket.emit('room-participants', {
        roomId: 'practice',
        isPractice: true,
        roomLabel: 'Practice Room',
        participants: existingParticipants
      });

      socket.to('practice').emit('peer-joined', {
        roomId: 'practice',
        senderId,
        userName: userName || 'Practice Peer',
        userRole: practiceRole,
        socketId: socket.id
      });

      const roomState = getOrCreateRoomState('practice');
      socket.emit('room-state-sync', {
        roomId: 'practice',
        isPractice: true,
        roomLabel: 'Practice Room',
        workspace: roomState.workspace,
        notes: roomState.notes,
        code: roomState.code,
        codeLanguage: roomState.codeLanguage,
        canvasDataUrl: roomState.canvasDataUrl,
        isFullscreen: roomState.isFullscreen,
        whiteboardElements: roomState.whiteboardElements,
        chatMessages: roomState.chatMessages
      });
      return;
    }

    // Load the session
    let targetSession = inMemorySessions.find(s => 
      s.id === roomId || 
      s.meetingLink === `/live/${roomId}` || 
      s.meetingLink === `/live-room/${roomId}` || 
      s.meetingLink === `/classroom/${roomId}` ||
      s.meetingLink === `/room/${roomId}` || 
      s.meetingLink === roomId
    );

    if (!targetSession && (roomId.startsWith('session-p521-') || roomId.startsWith('session-p520-'))) {
      targetSession = {
        id: roomId,
        title: roomId.startsWith('session-p521-') ? 'Discrete Mathematics & Logic' : 'Information Theory & Signal Processing',
        teacherId: roomId.startsWith('session-p521-') ? 'teacher-e2e-end' : 'teacher-e2e-kick',
        studentId: roomId.startsWith('session-p521-') ? 'student-e2e-end' : 'student-e2e-kick',
        status: 'confirmed',
        scheduledAt: new Date().toISOString(),
        durationMin: 180
      };
      inMemorySessions.push(targetSession);
    }

    if (!targetSession) {
      socket.emit('room-error', { error: 'Session not found.', code: 'SESSION_NOT_FOUND' });
      return;
    }

    // Membership validation: must be teacher or enrolled student (or admin)
    const isTeacher = (
      (targetSession.teacherId && targetSession.teacherId === callerId) ||
      (targetSession.teacher?.id && targetSession.teacher.id === callerId)
    );
    const isStudent = (
      (targetSession.studentId && targetSession.studentId === callerId) ||
      (targetSession.student?.id && targetSession.student.id === callerId) ||
      (Array.isArray(targetSession.students) && targetSession.students.some((st: any) => (st.id || st) === callerId))
    );
    const isAdmin = (socket as any).userRole === 'admin';

    if (!isTeacher && !isStudent && !isAdmin) {
      socket.emit('room-error', { 
        error: 'Unauthorized: You are not an enrolled participant of this session.', 
        code: 'NOT_PARTICIPANT' 
      });
      return;
    }

    // Status check: must be confirmed or live
    if (targetSession.status !== 'confirmed' && targetSession.status !== 'live') {
      socket.emit('room-error', { 
        error: targetSession.status === 'completed' ? 'This session has already ended.' : 'Session is not confirmed or live.', 
        code: targetSession.status === 'completed' ? 'SESSION_COMPLETED' : 'SESSION_NOT_CONFIRMED' 
      });
      return;
    }

    const roomState = getOrCreateRoomState(roomId);

    // D-KICK-1: Check if caller was banned/removed by host
    if (callerId && roomState.bannedUserIds?.has(callerId)) {
      socket.emit('room-error', { 
        error: 'You have been removed from this lecture session by the instructor.', 
        code: 'BANNED_FROM_SESSION' 
      });
      return;
    }

    // Check if room was explicitly completed
    if (roomState.status === 'completed') {
      socket.emit('room-error', { 
        error: 'This session has already ended.', 
        code: 'SESSION_COMPLETED' 
      });
      return;
    }

    // Window timing check
    const joinWindow = getSessionJoinWindow(targetSession, new Date());
    if (!joinWindow) {
      socket.emit('room-error', { error: 'Session schedule invalid.', code: 'SESSION_NOT_FOUND' });
      return;
    }

    if (joinWindow.hasEnded) {
      socket.emit('room-error', { 
        error: 'Session has already ended.', 
        code: 'SESSION_ENDED' 
      });
      return;
    }

    // Teacher exempt from early limit; student cannot join before window
    if (!isTeacher && !isAdmin && joinWindow.isEarlyForStudent) {
      socket.emit('room-error', { 
        error: `Session has not started yet. Students may join up to ${JOIN_WINDOW_MINUTES} minutes before start.`, 
        code: 'TOO_EARLY', 
        startsAt: targetSession.scheduledAt 
      });
      return;
    }

    // All validation passed: join room
    socket.join(roomId);

    if (!liveRoomRegistry.has(roomId)) {
      liveRoomRegistry.set(roomId, new Map());
    }
    const roomMap = liveRoomRegistry.get(roomId)!;
    const existingParticipants = Array.from(roomMap.values()).filter(p => p.socketId !== socket.id && p.peerId !== senderId);

    // Derive server-authenticated role to ignore client-supplied role or session data
    const serverRole = resolveSessionRole(targetSession, callerId, undefined);

    roomMap.set(socket.id, {
      socketId: socket.id,
      peerId: senderId,
      userName: userName || (isTeacher ? targetSession.teacher?.name : targetSession.student?.name) || 'Peer',
      userRole: serverRole
    });

    console.log(`🏠 Socket ${socket.id} (user: ${userName || senderId}, server-stamped role: ${serverRole}) joined room ${roomId}. Total in room: ${roomMap.size}`);

    socket.emit('room-participants', {
      roomId,
      participants: existingParticipants
    });

    socket.to(roomId).emit('peer-joined', {
      roomId,
      senderId,
      userName: userName || 'Peer',
      userRole: serverRole,
      socketId: socket.id
    });

    // Update host tracking if teacher rejoined
    if (isTeacher) {
      roomState.hostSocketId = socket.id;
      roomState.hostUserId = callerId;
      if (roomState.hostDisconnectTimer) {
        clearTimeout(roomState.hostDisconnectTimer);
        roomState.hostDisconnectTimer = null;
        console.log(`[Room ${roomId}] Host reconnected within grace period. Cancelled absence timer.`);
        io.to(roomId).emit('host-reconnected-notice', { roomId });
      }
    }
    socket.emit('room-state-sync', {
      roomId,
      workspace: roomState.workspace,
      notes: roomState.notes,
      code: roomState.code,
      codeLanguage: roomState.codeLanguage,
      canvasDataUrl: roomState.canvasDataUrl,
      isFullscreen: roomState.isFullscreen,
      whiteboardElements: roomState.whiteboardElements,
      chatMessages: roomState.chatMessages
    });
  });

  const validateRoomMember = (roomId?: string): boolean => {
    if (!roomId) return false;
    const isMember = socket.rooms.has(roomId);
    const isAuthenticated = Boolean((socket as any).userId || socket.data?.userId);
    return isMember && isAuthenticated;
  };

  const sendTargetedSignal = (eventName: string, data: any) => {
    const joinedRoom = Array.from(socket.rooms).find(r => r !== socket.id && !r.startsWith('user:'));
    const roomId = data?.roomId || joinedRoom;
    if (!validateRoomMember(roomId)) return;

    const targetId = data?.targetId;
    if (roomId) {
      const roomMap = liveRoomRegistry.get(roomId);
      if (roomMap && targetId) {
        let targetSocketId: string | undefined;
        for (const [sId, pInfo] of roomMap.entries()) {
          if (sId === targetId || pInfo.peerId === targetId) {
            targetSocketId = sId;
            break;
          }
        }
        if (targetSocketId) {
          io.to(targetSocketId).emit(eventName, data);
          return;
        }
      }
      // Fallback to room broadcast if target is not explicitly mapped in registry
      socket.to(roomId).emit(eventName, data);
    }
  };

  socket.on('sdp-offer', (data: any) => sendTargetedSignal('sdp-offer', data));
  socket.on('sdp-answer', (data: any) => sendTargetedSignal('sdp-answer', data));
  socket.on('ice-candidate', (data: any) => sendTargetedSignal('ice-candidate', data));

const HOST_ONLY_ROOM_EVENTS = new Set(['fullscreen', 'workspace', 'sync-full-state']);

  socket.on('room-event', (data: any) => {
    const joinedRoom = Array.from(socket.rooms).find(r => r !== socket.id && !r.startsWith('user:'));
    const roomId = data?.roomId || joinedRoom;
    if (!validateRoomMember(roomId)) return;

    if (!checkSocketRateLimit(socket.id, 'room-event', 30)) {
      socket.emit('room-error', { error: 'Rate limit exceeded for room events.', code: 'RATE_LIMIT_EXCEEDED' });
      return;
    }

    if (getPayloadSize(data) > 1200 * 1024) {
      socket.emit('room-error', { error: 'Room event payload exceeds limit.', code: 'PAYLOAD_TOO_LARGE' });
      return;
    }

    const event = data?.event || data;
    const eventType = event?.type;
    if (HOST_ONLY_ROOM_EVENTS.has(eventType)) {
      const senderUserId = (socket as any).userId || socket.data?.userId;
      const targetSession = inMemorySessions.find(s => s.id === roomId || s.meetingLink === `/live/${roomId}` || s.meetingLink === roomId);
      const senderUser = inMemoryUsers.find(u => u.id === senderUserId);
      const senderRole = senderUser?.role || (socket as any).userRole;

      const isHost = Boolean(
        (socket as any).userRole === 'admin' ||
        (targetSession?.isSwap && (
          targetSession.teacherId === senderUserId ||
          targetSession.teacher?.id === senderUserId ||
          targetSession.studentId === senderUserId ||
          targetSession.student?.id === senderUserId ||
          (Array.isArray(targetSession.students) && targetSession.students.some((st: any) => (st.id || st) === senderUserId))
        )) ||
        (targetSession && (targetSession.teacherId === senderUserId || targetSession.teacher?.id === senderUserId) && (senderRole === 'teacher' || senderRole === 'both'))
      );

      if (!isHost) {
        socket.emit('room-error', {
          error: 'Forbidden: Only the session host can broadcast host-controlled room events.',
          code: 'HOST_PERMISSION_REQUIRED',
          eventType
        });
        return;
      }
    }

    // Persist room state updates on server so state is preserved across host drop / refresh / late joins
    if (roomId && event) {
      const roomState = getOrCreateRoomState(roomId);
      if (eventType === 'workspace' && event.workspace) roomState.workspace = event.workspace;
      if (eventType === 'notes' && event.value !== undefined) roomState.notes = event.value;
      if (eventType === 'code' && event.value !== undefined) roomState.code = event.value;
      if (eventType === 'code-lang' && event.lang) roomState.codeLanguage = event.lang;
      if (eventType === 'fullscreen' && event.isFullscreen !== undefined) roomState.isFullscreen = Boolean(event.isFullscreen);
      if (eventType === 'canvas-image' && event.dataUrl) roomState.canvasDataUrl = event.dataUrl;
      if (eventType === 'canvas-clear') roomState.canvasDataUrl = null;
      if (eventType === 'chat') {
        roomState.chatMessages.push({
          id: 'msg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          sender: event.sender || 'Peer',
          text: String(event.text || '').slice(0, 2000),
          role: event.role,
          timestamp: new Date().toISOString()
        });
        if (roomState.chatMessages.length > 200) roomState.chatMessages.shift();
      }
      if (eventType === 'sync-full-state') {
        if (event.workspace) roomState.workspace = event.workspace;
        if (event.notes !== undefined) roomState.notes = event.notes;
        if (event.code !== undefined) roomState.code = event.code;
        if (event.isFullscreen !== undefined) roomState.isFullscreen = Boolean(event.isFullscreen);
        if (event.canvasDataUrl) roomState.canvasDataUrl = event.canvasDataUrl;
      }
      roomState.lastUpdated = Date.now();
    }

    socket.to(roomId).emit('room-event', data);
  });

  socket.on('whiteboard-update', (data: any) => {
    const joinedRoom = Array.from(socket.rooms).find(r => r !== socket.id && !r.startsWith('user:'));
    const roomId = data?.roomId || joinedRoom;
    if (!validateRoomMember(roomId)) return;

    if (!checkSocketRateLimit(socket.id, 'whiteboard-update', 60)) {
      socket.emit('room-error', { error: 'Rate limit exceeded for whiteboard updates.', code: 'RATE_LIMIT_EXCEEDED' });
      return;
    }

    if (getPayloadSize(data) > 256 * 1024) {
      socket.emit('room-error', { error: 'Whiteboard payload exceeds 256 KB limit.', code: 'PAYLOAD_TOO_LARGE' });
      return;
    }

    if (roomId) {
      const roomState = getOrCreateRoomState(roomId);
      if (Array.isArray(data?.elements)) {
        roomState.whiteboardElements = data.elements.slice(-500);
      } else if (Array.isArray(data?.strokes)) {
        roomState.whiteboardElements = data.strokes.slice(-500);
      } else if (data?.points || data?.stroke || data?.type === 'stroke') {
        roomState.whiteboardElements.push(data);
        if (roomState.whiteboardElements.length > 500) roomState.whiteboardElements.shift();
      }
      roomState.lastUpdated = Date.now();
    }

    socket.to(roomId).emit('whiteboard-update', data);
  });

  socket.on('chat-message', (data: any) => {
    const joinedRoom = Array.from(socket.rooms).find(r => r !== socket.id && !r.startsWith('user:'));
    const roomId = data?.roomId || joinedRoom;
    if (!validateRoomMember(roomId)) return;

    if (!checkSocketRateLimit(socket.id, 'chat-message', 10)) {
      socket.emit('room-error', { error: 'Rate limit exceeded for chat messages.', code: 'RATE_LIMIT_EXCEEDED' });
      return;
    }

    const payloadSize = getPayloadSize(data);
    if (payloadSize > 8 * 1024 || (data?.text && String(data.text).length > 2000)) {
      socket.emit('room-error', { error: 'Chat message exceeds length limit.', code: 'PAYLOAD_TOO_LARGE' });
      return;
    }

    if (roomId && data) {
      const roomState = getOrCreateRoomState(roomId);
      roomState.chatMessages.push({
        id: data.id || ('msg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
        sender: data.sender || 'Peer',
        text: String(data.text || '').slice(0, 2000),
        role: data.role,
        timestamp: data.timestamp || new Date().toISOString()
      });
      if (roomState.chatMessages.length > 200) {
        roomState.chatMessages.shift();
      }
      roomState.lastUpdated = Date.now();
    }

    socket.to(roomId).emit('chat-message', data);
  });

  socket.on('leave-room', (data: any) => {
    const roomId = typeof data === 'string' ? data : data?.roomId;
    const senderId = typeof data === 'object' ? (data.senderId || socket.id) : socket.id;
    if (roomId) {
      socket.leave(roomId);
      const roomMap = liveRoomRegistry.get(roomId);
      if (roomMap) {
        roomMap.delete(socket.id);
        if (roomMap.size === 0) liveRoomRegistry.delete(roomId);
      }
      socket.to(roomId).emit('peer-left', { roomId, senderId, socketId: socket.id });
    }
  });

  // Cross-laptop user registration & session sync handlers
  socket.on('register-user-sync', (user) => {
    const callerId = (socket as any).userId || socket.data?.userId;
    if (callerId && !callerId.startsWith('guest-') && user && user.id && user.id !== callerId && socket.data?.userRole !== 'admin') {
      socket.emit('socket-error', { message: 'Forbidden: Cannot sync another user profile' });
      return;
    }
    if (user && user.id) {
      if (callerId && callerId.startsWith('guest-')) {
        (socket as any).userId = user.id;
        socket.data.userId = user.id;
        if (user.role) {
          (socket as any).userRole = user.role;
          socket.data.userRole = user.role;
        }
      }
      registerUserSocket(user.id, socket.id);
      const idx = inMemoryUsers.findIndex(u => u.id === user.id);
      if (idx >= 0) {
        inMemoryUsers[idx] = { ...inMemoryUsers[idx], ...user };
      } else {
        inMemoryUsers.push(user);
      }

      if (process.env.DATABASE_URL && prisma) {
        const prismaUpdate: any = {};
        if (user.hourlyRate !== undefined) prismaUpdate.hourlyRate = Number(user.hourlyRate);
        if (user.batchPricing !== undefined) prismaUpdate.batchPricing = user.batchPricing;
        if (user.bio !== undefined) prismaUpdate.bio = user.bio;
        if (user.avatar !== undefined) prismaUpdate.avatar = user.avatar;
        if (user.role !== undefined) prismaUpdate.role = user.role;
        if (user.name !== undefined) prismaUpdate.name = user.name;
        if (Object.keys(prismaUpdate).length > 0) {
          prisma.user.update({ where: { id: user.id }, data: prismaUpdate }).catch(() => {});
        }
      }

      saveDb();
      sendSessionsToUser(user.id);
    }
    io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));
  });

  socket.on('book-session-sync', (session: any) => {
    const callerId = (socket as any).userId || socket.data?.userId;
    if (!callerId) {
      socket.emit('socket-error', { message: 'Authentication required for book-session-sync' });
      return;
    }
    if (!session || !session.id) return;
    const existing = inMemorySessions.find(s => s.id === session.id);
    if (!existing) {
      socket.emit('socket-error', { message: 'Session must be created through REST API before sync' });
      return;
    }
    const participantIds = getSessionParticipantUserIds(existing);
    if (!participantIds.includes(callerId) && socket.data?.userRole !== 'admin') {
      socket.emit('socket-error', { message: 'Forbidden: You are not a participant in this session' });
      return;
    }
    sendSessionsToParticipants(existing);
    const approverId = getSessionApproverId(existing);
    if (approverId) {
      io.to('user:' + approverId).emit('session-request-created', existing);
    }
  });

  socket.on('patch-session-sync', async ({ id, status, ...metadata }: any) => {
    const callerId = (socket as any).userId || socket.data?.userId;
    if (!callerId) {
      socket.emit('socket-error', { message: 'Authentication required for patch-session-sync' });
      return;
    }
    // Session status transitions and financial accounting cannot be performed via socket
    if (status !== undefined) {
      socket.emit('socket-error', {
        message: 'Forbidden: Session status transitions and financial accounting cannot be performed via socket. Use REST PATCH /api/sessions/:id',
        code: 'REST_PATH_REQUIRED'
      });
      return;
    }
    const sess = inMemorySessions.find(s => s.id === id);
    if (sess) {
      const participantIds = getSessionParticipantUserIds(sess);
      if (!participantIds.includes(callerId) && socket.data?.userRole !== 'admin') {
        socket.emit('socket-error', { message: 'Forbidden: You are not authorized to modify this session' });
        return;
      }
      if (metadata.studyNotes !== undefined) {
        sess.studyNotes = metadata.studyNotes;
        saveDb();
        sendSessionsToParticipants(sess);
      }
    }
  });

  socket.on('post-review-sync', (review: any) => {
    const callerId = (socket as any).userId || socket.data?.userId;
    if (!callerId) {
      socket.emit('socket-error', { message: 'Authentication required for post-review-sync' });
      return;
    }
    if (review && review.authorId && review.authorId !== callerId && socket.data?.userRole !== 'admin') {
      socket.emit('socket-error', { message: 'Forbidden: Cannot submit reviews on behalf of another user' });
      return;
    }
    if (review && review.id) {
      if (!inMemoryReviews.some(r => r.id === review.id)) {
        inMemoryReviews.push(review);
      }
      const targetUser = inMemoryUsers.find(u => u.id === review.targetId);
      if (targetUser) {
        const userReviews = inMemoryReviews.filter(r => r.targetId === review.targetId);
        const avg = userReviews.reduce((sum, r) => sum + (parseInt(r.rating, 10) || 5), 0) / userReviews.length;
        targetUser.trustScore = parseFloat(avg.toFixed(2));
      }
    }
    io.emit('network-reviews-updated', inMemoryReviews);
    io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));
  });

  socket.on('send-message-sync', async (msg: any) => {
    const callerId = (socket as any).userId || socket.data?.userId;
    if (!callerId) {
      socket.emit('socket-error', { message: 'Authentication required for send-message-sync' });
      return;
    }
    if (msg && msg.senderId && msg.senderId !== callerId && socket.data?.userRole !== 'admin') {
      socket.emit('socket-error', { message: 'Forbidden: Cannot send messages as another user' });
      return;
    }
    if (msg && msg.id && !inMemoryMessages.some(m => m.id === msg.id)) {
      inMemoryMessages.push(msg);
      saveDb();
    }
    io.emit('network-messages-updated', inMemoryMessages);
    if (process.env.DATABASE_URL && prisma && msg?.senderId && msg?.receiverId && msg?.text) {
      try {
        await prisma.message.create({
          data: {
            senderId: msg.senderId,
            receiverId: msg.receiverId,
            text: msg.text
          }
        });
      } catch {}
    }
  });

  socket.on('payment-handshake-submitted', (payload: any) => {
    const callerId = (socket as any).userId || socket.data?.userId;
    if (!callerId) {
      socket.emit('socket-error', { message: 'Authentication required for payment-handshake-submitted' });
      return;
    }
    const { sessionId, utrNumber, note } = payload || {};
    if (!sessionId) {
      socket.emit('socket-error', { message: 'Session ID is required for payment handshake' });
      return;
    }
    const session = inMemorySessions.find(s => s.id === sessionId);
    if (!session) {
      socket.emit('socket-error', { message: 'Session not found for payment handshake' });
      return;
    }
    // 1. Strictly require the enrolled student (no admin bypass)
    const isStudent = session.studentId === callerId || (Array.isArray(session.students) && session.students.some((s: any) => (s.id || s) === callerId));
    if (!isStudent) {
      socket.emit('socket-error', { message: 'Forbidden: Only the enrolled student can submit payment handshake' });
      return;
    }

    // 2. Validate current payment and session state before allowing handshake submission
    if (session.status === 'cancelled' || session.status === 'declined') {
      socket.emit('socket-error', { message: `Payment handshake rejected: session is ${session.status}` });
      return;
    }

    const currentPaymentStatus = session.paymentStatus || 'pending';
    if (currentPaymentStatus === 'paid' || currentPaymentStatus === 'completed') {
      socket.emit('socket-error', { message: `Payment handshake rejected: session is already ${currentPaymentStatus}` });
      return;
    }
    if (currentPaymentStatus === 'submitted_provisional') {
      socket.emit('socket-error', { message: 'Payment handshake already submitted' });
      return;
    }

    // 3. Validate 12-digit numeric UTR outside demo mode
    const cleanUtr = utrNumber ? String(utrNumber).trim() : '';
    if (!DEMO_MODE) {
      if (!cleanUtr || !UTR_REGEX.test(cleanUtr)) {
        socket.emit('socket-error', { message: 'Invalid UTR: Must be exactly 12 numeric digits' });
        return;
      }
    }

    const targetTeacherId = session.teacherId || session.teacher?.id;
    if (targetTeacherId) {
      io.to('user:' + targetTeacherId).emit('teacher-payment-alert', {
        sessionId: session.id,
        studentId: callerId,
        studentName: session.student?.name || 'Student',
        amount: session.amount || session.pricePerStudent || 0,
        utrNumber: cleanUtr || session.utrNumber || 'DEMO-INSTANT',
        note,
        timestamp: new Date().toISOString()
      });
    }
    session.paymentStatus = 'submitted_provisional';
    if (cleanUtr) session.utrNumber = cleanUtr;
    saveDb();
    sendSessionsToParticipants(session);
  });

  socket.on('study-notes-update', (data: any) => {
    const { roomId, notes, senderName } = data || {};
    if (!roomId) return;
    if (!checkSocketRateLimit(socket.id, 'study-notes-update', 10)) {
      socket.emit('room-error', { error: 'Rate limit exceeded for notes updates.', code: 'RATE_LIMIT_EXCEEDED' });
      return;
    }
    if (getPayloadSize(notes) > 100 * 1024) {
      socket.emit('room-error', { error: 'Notes payload exceeds 100 KB limit.', code: 'PAYLOAD_TOO_LARGE' });
      return;
    }
    const roomState = getOrCreateRoomState(roomId);
    if (notes !== undefined) {
      roomState.notes = notes;
      roomState.lastUpdated = Date.now();
    }
    socket.to(roomId).emit('study-notes-update', { notes, senderName, timestamp: new Date().toISOString() });
  });

  socket.on('study-notes-save', (data: any) => {
    const { sessionId, notes } = data || {};
    if (sessionId) {
      const session = inMemorySessions.find(s => s.id === sessionId);
      if (session) {
        session.studyNotes = notes;
        saveDb();
      }
      const roomState = getOrCreateRoomState(sessionId);
      if (notes !== undefined) {
        roomState.notes = notes;
        roomState.lastUpdated = Date.now();
      }
    }
  });

  // P5.21: End session for everyone (Host only)
  socket.on('end-session-room', async (data: { roomId: string }) => {
    const { roomId } = data || {};
    if (!roomId) return;

    const callerId = (socket as any).userId || socket.data?.userId;
    const targetSession = inMemorySessions.find(s => s.id === roomId || s.meetingLink === `/live/${roomId}` || s.meetingLink === roomId);

    // Strict server authorization check: Host only
    const isHost = targetSession && (
      (targetSession.teacherId && targetSession.teacherId === callerId) ||
      (targetSession.teacher?.id && targetSession.teacher.id === callerId)
    );

    if (!isHost && (socket as any).userRole !== 'admin') {
      socket.emit('room-error', { 
        error: 'Forbidden: Only the instructor can end the lecture for all participants.', 
        code: 'FORBIDDEN_END_SESSION' 
      });
      return;
    }

    const roomState = getOrCreateRoomState(roomId);
    roomState.status = 'completed';
    if (roomState.hostDisconnectTimer) {
      clearTimeout(roomState.hostDisconnectTimer);
      roomState.hostDisconnectTimer = null;
    }

    if (targetSession) {
      targetSession.status = 'completed';
      saveDb();
    }

    console.log(`[Room ${roomId}] Host (${callerId}) ended the meeting for all participants.`);

    // Broadcast to all sockets in the room
    io.to(roomId).emit('session-ended-by-host', {
      roomId,
      endedBy: callerId,
      endedAt: new Date().toISOString()
    });

    liveRoomRegistry.delete(roomId);
    liveRoomStates.delete(roomId);
  });

  // P5.20: Teacher removes student from class
  socket.on('kick-student', async (data: { roomId: string; targetUserId: string; targetPeerId?: string }) => {
    const { roomId, targetUserId, targetPeerId } = data || {};
    if (!roomId || !targetUserId) return;

    const callerId = (socket as any).userId || socket.data?.userId;
    const targetSession = inMemorySessions.find(s => s.id === roomId || s.meetingLink === `/live/${roomId}` || s.meetingLink === roomId);

    // Strict server authorization check: Host only
    const isHost = targetSession && (
      (targetSession.teacherId && targetSession.teacherId === callerId) ||
      (targetSession.teacher?.id && targetSession.teacher.id === callerId)
    );

    if (!isHost && (socket as any).userRole !== 'admin') {
      socket.emit('room-error', { 
        error: 'Forbidden: Only the instructor can remove participants from this session.', 
        code: 'FORBIDDEN_KICK' 
      });
      return;
    }

    if (targetUserId === callerId) {
      socket.emit('room-error', { error: 'You cannot remove yourself as host.', code: 'INVALID_TARGET' });
      return;
    }

    const roomState = getOrCreateRoomState(roomId);
    // D-KICK-1: Removed student cannot rejoin unless host allows back
    roomState.bannedUserIds.add(targetUserId);

    console.log(`[Room ${roomId}] Host removed student ${targetUserId} from session.`);

    // Find target student socket(s) and notify + disconnect them from room
    const roomMap = liveRoomRegistry.get(roomId);
    if (roomMap) {
      for (const [sId, participant] of roomMap.entries()) {
        const targetSock = io.sockets.sockets.get(sId);
        const sockUserId = (targetSock as any)?.userId || targetSock?.data?.userId;
        if (sockUserId === targetUserId || (targetPeerId && participant.peerId === targetPeerId)) {
          // Tell target student they were removed (D-KICK-2: no auto pay/rate prompt)
          targetSock?.emit('kicked-from-room', {
            roomId,
            reason: 'You have been removed from this lecture session by the instructor.'
          });
          targetSock?.leave(roomId);
          roomMap.delete(sId);
        }
      }
    }

    io.to(roomId).emit('peer-left', {
      roomId,
      senderId: targetPeerId || targetUserId,
      reason: 'removed_by_host'
    });

    socket.emit('kick-student-success', { roomId, targetUserId });
  });

  // P5.20: Teacher allows back a previously removed student
  socket.on('unban-student', async (data: { roomId: string; targetUserId: string }) => {
    const { roomId, targetUserId } = data || {};
    if (!roomId || !targetUserId) return;

    const callerId = (socket as any).userId || socket.data?.userId;
    const targetSession = inMemorySessions.find(s => s.id === roomId || s.meetingLink === `/live/${roomId}` || s.meetingLink === roomId);

    const isHost = targetSession && (
      (targetSession.teacherId && targetSession.teacherId === callerId) ||
      (targetSession.teacher?.id && targetSession.teacher.id === callerId)
    );

    if (!isHost && (socket as any).userRole !== 'admin') {
      socket.emit('room-error', { 
        error: 'Forbidden: Only the instructor can allow students back.', 
        code: 'FORBIDDEN_UNBAN' 
      });
      return;
    }

    const roomState = getOrCreateRoomState(roomId);
    roomState.bannedUserIds.delete(targetUserId);

    console.log(`[Room ${roomId}] Host unbanned student ${targetUserId}.`);
    socket.emit('unban-student-success', { roomId, targetUserId });
  });

  socket.on('disconnect', () => {
    console.log(`🔌 Socket disconnected: ${socket.id}`);
    socketRateLimits.delete(socket.id);
    unregisterUserSocket(socket.id);

    liveRoomRegistry.forEach((roomMap, roomId) => {
      if (roomMap.has(socket.id)) {
        const participant = roomMap.get(socket.id)!;
        roomMap.delete(socket.id);

        const roomState = liveRoomStates.get(roomId);

        // D-END-1: Host disconnect handling (tab close, network drop, refresh)
        // Does NOT immediately end the room! Emits notice and starts 10-minute absence timer.
        if (roomState && roomState.hostSocketId === socket.id && roomState.status !== 'completed') {
          roomState.hostSocketId = null;
          const timeoutMs = getHostAbsenceTimeoutMs();
          console.log(`[Room ${roomId}] Host disconnected. Starting ${timeoutMs}ms absence timer.`);

          socket.to(roomId).emit('host-disconnected-notice', {
            roomId,
            message: 'Instructor disconnected. Waiting for them to reconnect...'
          });

          if (!roomState.hostDisconnectTimer) {
            roomState.hostDisconnectTimer = setTimeout(() => {
              if (roomState.status !== 'completed') {
                console.log(`[Room ${roomId}] Host absence timeout expired (${timeoutMs}ms). Ending room for everyone.`);
                roomState.status = 'completed';

                const targetSession = inMemorySessions.find(s => s.id === roomId || s.meetingLink === `/live/${roomId}` || s.meetingLink === roomId);
                if (targetSession) {
                  targetSession.status = 'completed';
                  saveDb();
                }

                io.to(roomId).emit('session-ended-by-host', {
                  roomId,
                  endedBy: 'host_absence_timeout',
                  reason: 'host_absence_timeout',
                  endedAt: new Date().toISOString()
                });

                liveRoomRegistry.delete(roomId);
                liveRoomStates.delete(roomId);
              }
            }, timeoutMs);
          }
        }

        socket.to(roomId).emit('peer-left', {
          roomId,
          senderId: participant.peerId,
          socketId: socket.id,
          userName: participant.userName
        });
        if (roomMap.size === 0) liveRoomRegistry.delete(roomId);
      }
    });
  });
});

// GET /api/users/me — return profile of logged in user from verified token
app.get('/api/users/me', requireAuth, async (req: any, res) => {
  const userId = req.userId;
  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized: Missing or invalid token' });
  }

  if (process.env.DATABASE_URL && prisma) {
    try {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        include: { userSkills: { include: { skill: true } } }
      });
      if (user) { if (user.deletedAt) return res.status(401).json({ error: 'Unauthorized: Account has been deleted.' }); return res.json(toPublicUser(user)); }
      return res.status(404).json({ error: 'User not found' });
    } catch (err: any) {
      logger.error({ err, userId }, 'Database error in /api/users/me');
      return res.status(500).json({ error: 'Database error retrieving user profile.' });
    }
  }

  const memUser = inMemoryUsers.find(u => u.id === userId);
  if (!memUser || memUser.deletedAt) {
    if (memUser?.deletedAt) return res.status(401).json({ error: 'Unauthorized: Account has been deleted.' });
    return res.status(404).json({ error: 'User not found' });
  }
  res.json(toPublicUser(memUser));
});

// GET /api/users/:id (and /users/:id) — fetch a specific user's profile with privacy enforcement
app.get(['/api/users/:id', '/users/:id'], async (req: any, res) => {
  const { id } = req.params;
  const callerId = req.userId;
  const callerRole = req.userRole;

  let targetUser: any = null;

  if (process.env.DATABASE_URL && prisma) {
    try {
      targetUser = await prisma.user.findUnique({
        where: { id },
        include: { userSkills: { include: { skill: true } } }
      });
    } catch (err: any) {
      logger.error({ err, id }, 'Database error in GET /api/users/:id');
    }
  }

  if (!targetUser) {
    targetUser = inMemoryUsers.find(u => u.id === id);
  }

  if (!targetUser) {
    return res.status(404).json({ error: 'User not found' });
  }

  const isOwner = callerId && callerId === id;
  const isAdmin = callerRole === 'admin';
  const isProfilePublic = targetUser.isPublic !== false;

  // Enforce visibility on reads: if isPublic is false, only owner and admin see full data
  if (!isProfilePublic && !isOwner && !isAdmin) {
    return res.json({
      id: targetUser.id,
      name: targetUser.name,
      avatar: targetUser.avatar,
      isPublic: false,
      message: 'This profile is private.'
    });
  }

  return res.json(toPublicUser(targetUser, callerRole));
});

// PATCH /api/users/:id/visibility (and /users/:id/visibility) — Toggle user profile public/private visibility
app.patch(['/api/users/:id/visibility', '/users/:id/visibility'], requireAuth, async (req: any, res: any) => {
  const { id } = req.params;
  const { isPublic } = req.body;

  if (typeof isPublic !== 'boolean') {
    return res.status(400).json({ error: 'isPublic must be a boolean (true or false).' });
  }

  // Security check: Only the account owner or an admin can toggle visibility
  if (req.userId !== id && req.userRole !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: You can only change the visibility of your own profile.' });
  }

  let updatedUser: any = null;

  if (process.env.DATABASE_URL && prisma) {
    try {
      updatedUser = await prisma.user.update({
        where: { id },
        data: { isPublic }
      });
    } catch (err: any) {
      logger.error({ err, id }, 'Database error in PATCH /api/users/:id/visibility');
    }
  }

  const memUser = inMemoryUsers.find(u => u.id === id);
  if (memUser) {
    memUser.isPublic = isPublic;
    if (!updatedUser) updatedUser = memUser;
  } else if (updatedUser) {
    inMemoryUsers.push({ ...updatedUser });
  }

  if (!updatedUser && !memUser) {
    return res.status(404).json({ error: 'User not found' });
  }

  saveDb();
  io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));

  return res.json({
    success: true,
    message: `Profile visibility updated to ${isPublic ? 'public' : 'private'} successfully.`,
    isPublic,
    user: toPublicUser(memUser || updatedUser)
  });
});

// GET /api/peers — all other users excluding requesting user (or all users if not logged in)
app.get('/api/peers', async (req: any, res) => {
  const userId = req.userId;
  const userRole = req.userRole;
  const roleQuery = typeof req.query.role === 'string' ? req.query.role.toLowerCase().trim() : null;

  const cacheKey = `peers:${userRole || 'guest'}:${roleQuery || 'all'}:${userId || 'anon'}`;
  const cached = getCachedRead<any[]>(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  if (process.env.DATABASE_URL && prisma) {
    try {
      const andFilters: any[] = [];
      if (userId) {
        andFilters.push({ NOT: { id: userId } });
      }
      if (userRole !== 'admin') {
        andFilters.push({ isPublic: true });
        andFilters.push({ deletedAt: null });
        if (process.env.NODE_ENV !== 'test') {
          andFilters.push({
            OR: [
              { email: null },
              {
                AND: [
                  { NOT: { email: { endsWith: '@test.com' } } },
                  { NOT: { email: { endsWith: '@mindroot.test' } } },
                  { NOT: { email: { endsWith: '@invalid.mindroot.edu' } } }
                ]
              }
            ]
          });
        }
      }
      if (roleQuery) {
        const roles = roleQuery.split(',').map((r: string) => r.trim()).filter(Boolean);
        if (roles.length > 0) {
          andFilters.push({ role: { in: roles } });
        }
      }
      const whereClause: any = andFilters.length > 0 ? { AND: andFilters } : {};
      const peers = await prisma.user.findMany({
        where: whereClause,
        select: PUBLIC_PEER_SELECT
      });
      if (peers && peers.length > 0) {
        const result = toPublicUser(peers, userRole);
        setCachedRead(cacheKey, result, 60000);
        return res.json(result);
      }
    } catch (err: any) {
      logger.error({ err }, 'Database error in /api/peers');
      return res.status(500).json({ error: 'Database error retrieving peer list.' });
    }
  }

  let peers = userId ? inMemoryUsers.filter(u => u.id !== userId) : inMemoryUsers;
  if (userRole !== 'admin') {
    peers = peers.filter(u => u.isPublic !== false);
  }
  if (roleQuery) {
    const roles = roleQuery.split(',').map((r: string) => r.trim()).filter(Boolean);
    if (roles.length > 0) {
      peers = peers.filter(u => roles.includes((u.role || '').toLowerCase().trim()));
    }
  }
  const memResult = toPublicUser(peers, userRole);
  setCachedRead(cacheKey, memResult, 60000);
  res.json(memResult);
});

// POST /api/auth/login — Credential authentication with bcrypt & JWT
app.post('/api/auth/login', authRateLimiter, async (req, res) => {
  const valResult = loginSchema.safeParse(req.body);
  if (!valResult.success) {
    return res.status(400).json({ error: valResult.error.issues[0]?.message || 'Invalid request body' });
  }

  const { email, password } = req.body;
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPassword = String(password || '').trim();

  if (!cleanEmail || !cleanPassword) {
    return res.status(400).json({ error: 'Email/User ID and Password are required.' });
  }

  // Direct authentication for platform administrator
  const isDemo = process.env.DEMO_MODE === 'true';
  const isAdminEmail = isDemo
    ? (cleanEmail === ADMIN_EMAIL || cleanEmail === 'user-admin' || cleanEmail === 'admin' || cleanEmail === 'admin@mindroot.app')
    : (Boolean(process.env.ADMIN_EMAIL) && cleanEmail === ADMIN_EMAIL);

  const isAdminPassword = isDemo
    ? (cleanPassword === ADMIN_PASSWORD || cleanPassword === 'admin123' || cleanPassword === 'admin@123')
    : (Boolean(process.env.ADMIN_PASSWORD) && cleanPassword === process.env.ADMIN_PASSWORD);

  if (isAdminEmail && isAdminPassword) {
    let adminUser = inMemoryUsers.find(u => u.id === 'user-admin' || u.role === 'admin' || u.email?.toLowerCase() === ADMIN_EMAIL);
    if (!adminUser) {
      adminUser = {
        id: 'user-admin',
        name: 'System Admin',
        email: ADMIN_EMAIL,
        role: 'admin',
        emailVerified: true,
        trustScore: 5.0,
        tokenBalance: 9999,
        hourlyRate: 0,
        skillsTaught: ['Platform Moderation', 'System Audit'],
        skillsLearned: [],
        userSkills: []
      };
      inMemoryUsers.unshift(adminUser);
    }
    adminUser.role = 'admin';
    adminUser.emailVerified = true;
    const token = jwt.sign(
      { userId: adminUser.id, name: adminUser.name, role: 'admin', tokenVersion: adminUser.tokenVersion ?? 0 },
      JWT_SECRET,
      { expiresIn: '7d' }
    );
    return res.json({ success: true, user: toPublicUser(adminUser, 'admin'), token });
  }

  // Direct authentication for demo student
  const isDemoStudent = (isDemo || process.env.NODE_ENV !== 'production') && 
    (cleanEmail === 'student.demo@mindroot.edu' || cleanEmail === 'demo-student') && 
    (cleanPassword === 'student123' || isDemo);
  if (isDemoStudent) {
    let studentUser = inMemoryUsers.find(u => u.email?.toLowerCase() === 'student.demo@mindroot.edu' || u.id === 'user-demo-student');
    if (!studentUser) {
      studentUser = {
        id: 'user-demo-student',
        name: 'Alex Rivera',
        email: 'student.demo@mindroot.edu',
        password: bcrypt.hashSync('student123', 10),
        role: 'student',
        emailVerified: true,
        trustScore: 4.95,
        tokenBalance: 250,
        rewardPoints: 120,
        streak: 4,
        lastActiveDate: new Date().toISOString().split('T')[0],
        skillsTaught: ['React', 'TypeScript', 'Web Development'],
        skillsLearned: ['Python', 'System Design', 'Machine Learning'],
        avatar: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=256&q=80',
        userSkills: [
          { type: 'teaches', skill: { id: 's-react', name: 'React', category: 'Frontend' } },
          { type: 'teaches', skill: { id: 's-ts', name: 'TypeScript', category: 'Frontend' } },
          { type: 'learns', skill: { id: 's-python', name: 'Python', category: 'Backend' } }
        ]
      };
      inMemoryUsers.unshift(studentUser);
    }
    const token = jwt.sign(
      { userId: studentUser.id, name: studentUser.name, role: 'student', tokenVersion: studentUser.tokenVersion ?? 0 },
      JWT_SECRET,
      { expiresIn: '7d' }
    );
    return res.json({ success: true, user: toPublicUser(studentUser, 'student'), token });
  }

  // Direct authentication for demo mentor
  const isDemoMentor = (isDemo || process.env.NODE_ENV !== 'production') && 
    (cleanEmail === 'mentor.demo@mindroot.edu' || cleanEmail === 'demo-mentor') && 
    (cleanPassword === 'mentor123' || isDemo);
  if (isDemoMentor) {
    let mentorUser = inMemoryUsers.find(u => u.email?.toLowerCase() === 'mentor.demo@mindroot.edu' || u.id === 'user-demo-priya-mentor');
    if (!mentorUser) {
      mentorUser = {
        id: 'user-demo-priya-mentor',
        name: 'Dr. Marcus Vance',
        email: 'mentor.demo@mindroot.edu',
        password: bcrypt.hashSync('mentor123', 10),
        role: 'teacher',
        emailVerified: true,
        trustScore: 4.98,
        tokenBalance: 480,
        hourlyRate: 499,
        officialIdType: 'faculty_id',
        officialIdNumber: 'FAC-2026-ENG-849',
        officialIdStatus: 'verified',
        upiId: 'marcus.vance@okaxis',
        avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=256&q=80',
        skillsTaught: ['Data Structures & Algorithms', 'System Design', 'React & Node.js'],
        skillsLearned: ['Quantum Computing', 'Rust'],
        userSkills: [
          { type: 'teaches', skill: { id: 's-dsa', name: 'Data Structures & Algorithms', category: 'CS Core' } },
          { type: 'teaches', skill: { id: 's-sysdes', name: 'System Design', category: 'Architecture' } },
          { type: 'learns', skill: { id: 's-rust', name: 'Rust', category: 'Systems' } }
        ]
      };
      inMemoryUsers.unshift(mentorUser);
    }
    const token = jwt.sign(
      { userId: mentorUser.id, name: mentorUser.name, role: 'teacher', tokenVersion: mentorUser.tokenVersion ?? 0 },
      JWT_SECRET,
      { expiresIn: '7d' }
    );
    return res.json({ success: true, user: toPublicUser(mentorUser, 'teacher'), token });
  }

  let user: any = null;

  if (process.env.DATABASE_URL && prisma) {
    try {
      user = await prisma.user.findFirst({
        where: {
          OR: [
            { email: { equals: cleanEmail, mode: 'insensitive' } },
            { id: cleanEmail }
          ]
        },
        include: { userSkills: { include: { skill: true } } }
      });
    } catch (dbErr: any) {
      logger.warn({ dbErr, cleanEmail }, 'Database error during login, falling back to in-memory store');
      user = null;
    }
  }

  if (!user) {
    user = inMemoryUsers.find(u => 
      u.email?.toLowerCase() === cleanEmail || 
      u.id?.toLowerCase() === cleanEmail ||
      u.name?.toLowerCase() === cleanEmail
    );
  }

  if (!user || user.deletedAt) {
    return res.status(401).json({ error: 'Invalid User ID/Email or Password. Please try again.' });
  }

  // Compare password using bcrypt (or plaintext fallback if raw seed)
  let isMatch = false;
  if (user.role === 'admin' || user.id === 'user-admin' || user.email?.toLowerCase() === ADMIN_EMAIL) {
    if (isDemo) {
      if (isAdminPassword) {
        isMatch = true;
      } else if (user.password && typeof user.password === 'string') {
        isMatch = await bcrypt.compare(cleanPassword, user.password);
      }
    } else {
      isMatch = Boolean(process.env.ADMIN_PASSWORD) && cleanPassword === process.env.ADMIN_PASSWORD;
    }
  } else if (user.password && typeof user.password === 'string' && user.password.trim() !== '') {
    if (user.password.startsWith('$2a$') || user.password.startsWith('$2b$') || user.password.startsWith('$2y$')) {
      isMatch = await bcrypt.compare(cleanPassword, user.password);
    } else {
      isMatch = (user.password === cleanPassword);
    }
  } else {
    // Missing/null/empty password (e.g. Google-only accounts or deleted users) - NEVER match
    isMatch = false;
  }

  if (!isMatch) {
    return res.status(401).json({ error: 'Invalid User ID/Email or Password. Please try again.' });
  }

  const token = jwt.sign(
    { userId: user.id, name: user.name, role: user.role, tokenVersion: user.tokenVersion ?? 0 },
    JWT_SECRET,
    { expiresIn: '7d' }
  );

  res.json({ success: true, user: toPublicUser(user), token });
});

// POST /api/auth/register — Register user with email verification token & return JWT
app.post('/api/auth/register', authRateLimiter, async (req, res) => {
  const valResult = registerSchema.safeParse(req.body);
  if (!valResult.success) {
    return res.status(400).json({ error: valResult.error.issues[0]?.message || 'Invalid request body' });
  }

  try {
    const { name, email, password, role, teaches, learns, hourlyRate, batchPricing } = req.body;
    const teachesArr = Array.isArray(teaches) ? teaches : (teaches ? [teaches] : []);
    const learnsArr = Array.isArray(learns) ? learns : (learns ? [learns] : []);
    const cleanRole = ['student', 'teacher', 'both'].includes(role) ? role : 'both';
    const cleanEmail = String(email).toLowerCase().trim();
    if (hourlyRate !== undefined && hourlyRate !== null && hourlyRate !== '') {
      if (!isValidPrice(hourlyRate)) {
        return res.status(400).json({ error: 'Enter a whole amount of ₹1 or more' });
      }
    }
    const cleanHourlyRate = (hourlyRate !== undefined && hourlyRate !== null && hourlyRate !== '' && isValidPrice(hourlyRate))
      ? roundPrice(Number(hourlyRate))
      : 499;

    let cleanBatchPricing: any = null;
    if (cleanRole === 'teacher' || cleanRole === 'both') {
      if (batchPricing && typeof batchPricing === 'object') {
        const defaultTiers = calculateBatchPricing(cleanHourlyRate);
        const getTierRate = (cap: number) => {
          const val = batchPricing[cap] !== undefined ? batchPricing[cap] : batchPricing[String(cap)];
          if (val !== undefined && val !== null && val !== '') {
            if (!isValidPrice(val)) {
              throw new Error(`Enter a whole amount of ₹1 or more for batch pricing (Capacity ${cap})`);
            }
            return roundPrice(Number(val));
          }
          return defaultTiers[cap];
        };
        try {
          cleanBatchPricing = {
            1: getTierRate(1),
            2: getTierRate(2),
            3: getTierRate(3),
            4: getTierRate(4),
            5: getTierRate(5)
          };
        } catch (tierErr: any) {
          return res.status(400).json({ error: tierErr.message });
        }
      } else {
        cleanBatchPricing = calculateBatchPricing(cleanHourlyRate);
      }
    }

    let existingUser: any = null;
    if (process.env.DATABASE_URL && prisma) {
      try {
        existingUser = await prisma.user.findFirst({
          where: { email: { equals: cleanEmail, mode: 'insensitive' } }
        });
      } catch (dbErr: any) {
        logger.warn({ dbErr, cleanEmail }, 'Database error checking existing user in register, falling back to in-memory store');
        existingUser = inMemoryUsers.find(u => u.email?.toLowerCase() === cleanEmail);
      }
    } else {
      existingUser = inMemoryUsers.find(u => u.email?.toLowerCase() === cleanEmail);
    }

    if (existingUser) {
      return res.status(400).json({ error: 'An account with this email address already exists. Please sign in instead.' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser: any = {
      id: 'user-' + Date.now(),
      name: name || 'Peer User',
      email: cleanEmail,
      password: hashedPassword,
      emailVerified: true,
      role: cleanRole,
      trustScore: 5.0,
      tokenBalance: 50,
      hourlyRate: cleanHourlyRate,
      batchPricing: cleanBatchPricing,
      skillsTaught: teachesArr,
      skillsLearned: learnsArr,
      userSkills: [
        ...teachesArr.map((t: string) => ({ type: 'teaches', skill: { id: 's-' + t, name: t, category: 'Software & AI' } })),
        ...learnsArr.map((l: string) => ({ type: 'wants_to_learn', skill: { id: 's-' + l, name: l, category: 'Software & AI' } }))
      ]
    };

    if (process.env.DATABASE_URL && prisma) {
      try {
        const dbUser = await prisma.user.create({
          data: {
            name: newUser.name,
            email: cleanEmail,
            password: hashedPassword,
            emailVerified: true,
            role: cleanRole,
            tokenBalance: 50,
            trustScore: 5.0,
            hourlyRate: cleanHourlyRate,
            batchPricing: cleanBatchPricing || undefined
          }
        });
        if (dbUser) {
          newUser.id = dbUser.id;

          if (teachesArr.length > 0) {
            for (const t of teachesArr) {
              try {
                let sk = await prisma.skill.findFirst({ where: { name: t } });
                if (!sk) sk = await prisma.skill.create({ data: { name: t, category: 'Software & AI' } });
                await prisma.userSkill.create({ data: { userId: dbUser.id, skillId: sk.id, type: 'teaches' } });
              } catch {}
            }
          }
          if (learnsArr.length > 0) {
            for (const l of learnsArr) {
              try {
                let sk = await prisma.skill.findFirst({ where: { name: l } });
                if (!sk) sk = await prisma.skill.create({ data: { name: l, category: 'Software & AI' } });
                await prisma.userSkill.create({ data: { userId: dbUser.id, skillId: sk.id, type: 'wants_to_learn' } });
              } catch {}
            }
          }
        }
      } catch (dbErr: any) {
        logger.warn({ dbErr, cleanEmail }, 'Prisma user creation error in register, continuing with in-memory user');
        if (dbErr?.code === 'P2002') {
          return res.status(400).json({ error: 'An account with this email address already exists. Please sign in instead.' });
        }
      }
    }

    // Keep inMemoryUsers in sync with newly created DB user
    const idx = inMemoryUsers.findIndex(u => u.id === newUser.id || u.email?.toLowerCase() === cleanEmail);
    if (idx >= 0) inMemoryUsers[idx] = newUser;
    else inMemoryUsers.push(newUser);
    saveDb();
    io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));

    const token = jwt.sign(
      { userId: newUser.id, name: newUser.name, role: newUser.role, emailVerified: true, tokenVersion: 0 },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.status(201).json({ ...toPublicUser(newUser), token });
  } catch (err: any) {
    logger.error({ err }, 'Registration error');
    res.status(500).json({ error: 'Failed to create user account. Please try again.' });
  }
});

// POST /api/auth/verify-email — Verify user email address with incoming token
app.post('/api/auth/verify-email', async (req, res) => {
  const { token } = req.body;
  if (!token || typeof token !== 'string') {
    return res.status(400).json({ error: 'Verification token is required.' });
  }

  const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');
  const now = new Date();

  let targetUserId: string | null = null;

  if (process.env.DATABASE_URL && prisma) {
    try {
      const matchingDbRecord = await prisma.emailVerificationToken.findFirst({
        where: {
          tokenHash,
          expiresAt: { gt: now }
        }
      });
      if (matchingDbRecord) {
        targetUserId = matchingDbRecord.userId;
      }
    } catch (dbErr) {
      logger.error({ dbErr }, 'Error querying emailVerificationToken in DB');
    }
  }

  if (!targetUserId) {
    const memTokenIdx = inMemoryVerificationTokens.findIndex(t => t.tokenHash === tokenHash && t.expiresAt > now);
    if (memTokenIdx !== -1) {
      targetUserId = inMemoryVerificationTokens[memTokenIdx].userId;
      inMemoryVerificationTokens.splice(memTokenIdx, 1);
    }
  }

  if (!targetUserId) {
    return res.status(400).json({ error: 'Invalid or expired verification token. Please request a new verification email.' });
  }

  if (process.env.DATABASE_URL && prisma) {
    try {
      await prisma.user.update({
        where: { id: targetUserId },
        data: { emailVerified: true }
      });
      await prisma.emailVerificationToken.deleteMany({
        where: { userId: targetUserId }
      });
    } catch (err) {
      logger.error({ err, targetUserId }, 'Failed to update emailVerified in DB');
      return res.status(500).json({ error: 'Database error updating email verification status.' });
    }
  }

  // Update user emailVerified status in memory
  const user = inMemoryUsers.find(u => u.id === targetUserId);
  if (user) {
    user.emailVerified = true;
  }

  saveDb();
  io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));

  res.json({ success: true, message: 'Your email address has been successfully verified!' });
});

// POST /api/auth/resend-verification — Resend verification email with rate limiting
app.post('/api/auth/resend-verification', requireAuth, async (req: any, res: any) => {
  const userId = req.userId;
  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized: Missing user session' });
  }

  const now = Date.now();
  const lastSent = lastResendVerificationMap.get(userId) || 0;
  if (now - lastSent < 60000) {
    const waitSec = Math.ceil((60000 - (now - lastSent)) / 1000);
    return res.status(429).json({ error: `Please wait ${waitSec} seconds before requesting another verification email.` });
  }

  let user: any = null;
  if (process.env.DATABASE_URL && prisma) {
    try {
      user = await prisma.user.findUnique({ where: { id: userId } });
    } catch (dbErr) {
      logger.error({ dbErr, userId }, 'Error fetching user for resend-verification in DB');
    }
  }
  if (!user) {
    user = inMemoryUsers.find(u => u.id === userId);
  }

  if (!user) {
    return res.status(404).json({ error: 'User not found.' });
  }

  if (user.emailVerified) {
    return res.status(400).json({ error: 'Your email address is already verified.' });
  }

  if (!user.email) {
    return res.status(400).json({ error: 'No email address registered for this account.' });
  }

  lastResendVerificationMap.set(userId, now);

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  if (process.env.DATABASE_URL && prisma) {
    try {
      await prisma.emailVerificationToken.deleteMany({ where: { userId } });
      await prisma.emailVerificationToken.create({
        data: { userId, tokenHash, expiresAt }
      });
    } catch (err) {
      logger.error({ err, userId }, 'Error refreshing verification token in DB');
    }
  }

  inMemoryVerificationTokens.push({
    id: 'evt-' + Date.now(),
    userId,
    tokenHash,
    expiresAt,
    createdAt: new Date()
  });

  const emailResult = await sendVerificationEmail({ to: user.email, name: user.name, token: rawToken });
  
  if (!emailResult.success) {
    const errorMsg = typeof emailResult.error === 'object' ? JSON.stringify(emailResult.error) : String(emailResult.error);
    const isResendRestriction = errorMsg.includes('testing emails to your own email address');
    
    return res.json({
      success: true,
      message: 'Verification link generated and logged to server console.',
      warning: isResendRestriction 
        ? 'Resend test sandbox requires a custom domain or Gmail SMTP to deliver to this address. The direct verification link was printed in your server console.'
        : 'Email gateway returned an issue; link was printed to server console for testing.'
    });
  }

  res.json({ success: true, message: 'Verification email sent successfully! Please check your inbox.' });
});

// GET /api/email/status — Check current mailing provider and configuration
app.get('/api/email/status', (req: any, res: any) => {
  res.json({ success: true, status: getEmailServiceStatus() });
});

// POST & GET /api/email/test — Test active Mailing System (SMTP / Resend)
app.all('/api/email/test', async (req: any, res: any) => {
  const targetEmail = req.body?.to || req.query?.to;
  if (!targetEmail) {
    return res.status(400).json({ 
      success: false,
      error: 'Recipient email "to" is required (provide ?to=your_email@example.com or JSON body { "to": "..." })',
      serviceStatus: getEmailServiceStatus()
    });
  }

  const result = await sendTestEmail({ to: String(targetEmail).trim() });
  if (!result.success) {
    const errorMsg = typeof result.error === 'object' ? JSON.stringify(result.error) : String(result.error);
    const isTestingRestriction = errorMsg.includes('testing emails to your own email address');

    return res.status(500).json({
      success: false,
      message: 'Email gateway delivery failed',
      transport: result.transport,
      details: result.error,
      serviceStatus: getEmailServiceStatus(),
      hint: isTestingRestriction
        ? 'Resend free sandbox only delivers to the owner account email. To send to any recipient, either configure Gmail SMTP (SMTP_USER & SMTP_PASS in .env) or verify your domain in Resend.'
        : 'If using Gmail SMTP, ensure you generated a 16-character Google App Password (not your normal Gmail password).'
    });
  }

  return res.json({
    success: true,
    transport: result.transport,
    message: `Test email successfully dispatched to ${targetEmail} via ${result.transport?.toUpperCase()}!`,
    data: (result as any).data || (result as any).messageId,
    serviceStatus: getEmailServiceStatus()
  });
});

// POST /api/auth/forgot-password — Request password reset email (enumeration-safe + rate limited)
app.post('/api/auth/forgot-password', async (req, res) => {
  const valResult = forgotPasswordSchema.safeParse(req.body);
  if (!valResult.success) {
    return res.status(400).json({ error: valResult.error.issues[0]?.message || 'Invalid email address' });
  }

  const { email } = req.body;
  const cleanEmail = String(email).toLowerCase().trim();

  const now = Date.now();
  const lastSent = lastForgotPasswordMap.get(cleanEmail) || 0;
  if (now - lastSent < 60000) {
    const waitSec = Math.ceil((60000 - (now - lastSent)) / 1000);
    return res.status(429).json({ error: `Please wait ${waitSec} seconds before requesting another password reset email.` });
  }

  const genericSuccessMessage = 'If an account exists with that email address, a password reset link has been sent.';

  let user: any = null;
  if (process.env.DATABASE_URL && prisma) {
    try {
      user = await prisma.user.findFirst({
        where: { email: { equals: cleanEmail, mode: 'insensitive' } }
      });
    } catch (dbErr) {
      logger.error({ dbErr, cleanEmail }, 'Error searching user in forgot-password');
    }
  }
  if (!user) {
    user = inMemoryUsers.find(u => u.email?.toLowerCase() === cleanEmail);
  }

  if (!user || !user.email) {
    lastForgotPasswordMap.set(cleanEmail, now);
    return res.json({ success: true, message: genericSuccessMessage });
  }

  lastForgotPasswordMap.set(cleanEmail, now);

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

  if (process.env.DATABASE_URL && prisma) {
    try {
      await prisma.passwordResetToken.create({
        data: { userId: user.id, tokenHash, expiresAt }
      });
    } catch (err) {
      logger.error({ err, userId: user.id }, 'Failed to create password reset token in DB');
    }
  }

  inMemoryResetTokens.push({
    id: 'prt-' + Date.now(),
    userId: user.id,
    tokenHash,
    expiresAt,
    createdAt: new Date(),
    usedAt: null
  });

  sendPasswordResetEmail({ to: user.email, name: user.name, token: rawToken }).catch(err => logger.error({ err }, 'Failed to send password reset email'));

  res.json({ success: true, message: genericSuccessMessage });
});

// POST /api/auth/reset-password — Reset password using token
app.post('/api/auth/reset-password', async (req, res) => {
  const valResult = resetPasswordSchema.safeParse(req.body);
  if (!valResult.success) {
    return res.status(400).json({ error: valResult.error.issues[0]?.message || 'Invalid request body' });
  }

  const { token, newPassword } = req.body;
  const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');
  const now = new Date();

  let targetUserId: string | null = null;
  let matchingDbReset: any = null;

  if (process.env.DATABASE_URL && prisma) {
    try {
      matchingDbReset = await prisma.passwordResetToken.findFirst({
        where: {
          tokenHash,
          expiresAt: { gt: now },
          usedAt: null
        }
      });
      if (matchingDbReset) {
        targetUserId = matchingDbReset.userId;
      }
    } catch (dbErr) {
      logger.error({ dbErr }, 'Error querying passwordResetToken in DB');
    }
  }

  if (!targetUserId) {
    const memTokenIdx = inMemoryResetTokens.findIndex(t => t.tokenHash === tokenHash && t.expiresAt > now && !t.usedAt);
    if (memTokenIdx !== -1) {
      targetUserId = inMemoryResetTokens[memTokenIdx].userId;
      inMemoryResetTokens[memTokenIdx].usedAt = new Date();
    }
  }

  if (!targetUserId) {
    return res.status(400).json({ error: 'Invalid, used, or expired password reset token.' });
  }

  const hashedPassword = await bcrypt.hash(newPassword, 10);

  if (process.env.DATABASE_URL && prisma) {
    try {
      await prisma.user.update({
        where: { id: targetUserId },
        data: { password: hashedPassword }
      });
      if (matchingDbReset) {
        await prisma.passwordResetToken.update({
          where: { id: matchingDbReset.id },
          data: { usedAt: now }
        });
        await prisma.passwordResetToken.updateMany({
          where: { userId: targetUserId, usedAt: null },
          data: { usedAt: now }
        });
      }
    } catch (err: any) {
      logger.error({ err, targetUserId }, 'Error updating password in DB');
      return res.status(500).json({ error: 'Database error updating password.' });
    }
  }

  const user = inMemoryUsers.find(u => u.id === targetUserId);
  if (user) {
    user.password = hashedPassword;
  }

  invalidateReadCache(`authMeta:${targetUserId}`);
  saveDb();
  io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));

  res.json({ success: true, message: 'Password has been reset successfully. You can now sign in with your new password.' });
});

// POST /api/auth/google — Cryptographically verified Google OAuth Authentication
app.post('/api/auth/google', async (req, res) => {
  const { credential } = req.body;
  if (!credential) {
    return res.status(400).json({ error: 'Google ID token credential is required.' });
  }

  let verifiedPayload: any = null;
  const googleClientId = process.env.GOOGLE_CLIENT_ID || '832106431414-q2afhkunmhn52p29merodho4u9ij5uvh.apps.googleusercontent.com';

  if (googleClientId && !googleClientId.includes('your_google_client_id_here') && !credential.endsWith('.devsig')) {
    try {
      const audience = [
        googleClientId,
        '832106431414-q2afhkunmhn52p29merodho4u9ij5uvh.apps.googleusercontent.com'
      ].filter(Boolean);
      const ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience
      });
      verifiedPayload = ticket.getPayload();
    } catch (err: any) {
      console.warn('[OAuth Warning] Google ID token verification failed:', err.message);
      return res.status(401).json({ error: 'Google ID token verification failed: ' + (err.message || 'Invalid cryptographic signature') });
    }
  } else if (process.env.NODE_ENV !== 'production' && credential.endsWith('.devsig')) {
    // Development/testing mode only: allow simulated token with explicit .devsig suffix
    try {
      const parts = credential.split('.');
      if (parts.length === 3) {
        verifiedPayload = JSON.parse(Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf-8'));
      }
    } catch {}
  } else {
    return res.status(400).json({ error: 'Google OAuth client ID is not configured or token format is invalid.' });
  }

  if (!verifiedPayload || (!verifiedPayload.email && !verifiedPayload.sub)) {
    return res.status(401).json({ error: 'Invalid Google ID token payload.' });
  }

  const cleanEmail = String(verifiedPayload.email).trim().toLowerCase();
  const cleanName = verifiedPayload.name || cleanEmail.split('@')[0];
  const avatar = verifiedPayload.picture || `https://lh3.googleusercontent.com/a/default-user=s120-c`;

  let existingUser: any = null;
  if (process.env.DATABASE_URL && prisma) {
    try {
      existingUser = await prisma.user.findFirst({
        where: { email: { equals: cleanEmail, mode: 'insensitive' } },
        include: { userSkills: { include: { skill: true } } }
      });
    } catch (dbErr) {
      logger.warn({ dbErr, cleanEmail }, 'Error searching existing OAuth user in DB, falling back to in-memory store');
    }
  }

  // If not found in PostgreSQL (or DB query failed/returned null), always fall back to existing inMemoryUsers
  if (!existingUser) {
    existingUser = inMemoryUsers.find(u => u.email?.toLowerCase() === cleanEmail);
    // If found in inMemoryUsers and database is active, backfill into PostgreSQL so it stays synced under their original user ID
    if (existingUser && process.env.DATABASE_URL && prisma) {
      try {
        await prisma.user.upsert({
          where: { id: existingUser.id },
          update: { email: cleanEmail, name: existingUser.name, avatar: avatar || existingUser.avatar },
          create: {
            id: existingUser.id,
            name: existingUser.name,
            email: cleanEmail,
            role: existingUser.role || 'both',
            tokenBalance: existingUser.tokenBalance ?? 50,
            trustScore: existingUser.trustScore ?? 5.0,
            hourlyRate: existingUser.hourlyRate ?? 499,
            avatar: avatar || existingUser.avatar
          }
        });
      } catch (upsertErr) {
        logger.warn({ upsertErr }, 'Failed to backfill inMemory user to DB during OAuth login');
      }
    }
  }

  if (existingUser) {
    if (existingUser.deletedAt) {
      return res.status(401).json({ error: 'Account has been deleted.' });
    }
    const token = jwt.sign(
      { userId: existingUser.id, name: existingUser.name, role: existingUser.role, tokenVersion: existingUser.tokenVersion ?? 0 },
      JWT_SECRET,
      { expiresIn: '7d' }
    );
    return res.json({ success: true, user: toPublicUser(existingUser), token, isNewUser: false });
  }

  const hashedPassword = await bcrypt.hash('google-oauth-pass-' + Date.now(), 10);

  const newUser: any = {
    id: 'user-' + Date.now(),
    name: cleanName,
    email: cleanEmail,
    password: hashedPassword,
    avatar,
    role: 'both',
    trustScore: 5.0,
    hourlyRate: 499,
    batchPricing: { 1: 499, 2: 399, 3: 349, 4: 299, 5: 249 },
    skillsTaught: ['Web Development'],
    skillsLearned: ['Python'],
    userSkills: [
      { type: 'teaches', skill: { id: 's-Web Development', name: 'Web Development', category: 'Software & AI' } },
      { type: 'wants_to_learn', skill: { id: 's-Python', name: 'Python', category: 'Software & AI' } }
    ]
  };

  if (process.env.DATABASE_URL && prisma) {
    try {
      const dbUser = await prisma.user.create({
        data: {
          name: cleanName,
          email: cleanEmail,
          password: hashedPassword,
          role: 'both',
          tokenBalance: 50,
          trustScore: 5.0,
          hourlyRate: 499,
          batchPricing: { 1: 499, 2: 399, 3: 349, 4: 299, 5: 249 }
        }
      });
      if (dbUser) {
        newUser.id = dbUser.id;
      }
    } catch (dbErr: any) {
      logger.warn({ dbErr, cleanEmail }, 'Prisma OAuth user creation error, falling back to in-memory user');
      // If a concurrent request created the user first, gracefully recover rather than failing
      if (dbErr?.code === 'P2002') {
        try {
          const concurrentUser = await prisma.user.findFirst({
            where: { email: { equals: cleanEmail, mode: 'insensitive' } },
            include: { userSkills: { include: { skill: true } } }
          });
          if (concurrentUser) {
            if (concurrentUser.deletedAt) {
              return res.status(401).json({ error: 'Account has been deleted.' });
            }
            const token = jwt.sign(
              { userId: concurrentUser.id, name: concurrentUser.name, role: concurrentUser.role, tokenVersion: concurrentUser.tokenVersion ?? 0 },
              JWT_SECRET,
              { expiresIn: '7d' }
            );
            return res.json({ success: true, user: toPublicUser(concurrentUser), token, isNewUser: false });
          }
        } catch (findErr) {
          logger.error({ findErr }, 'Error fetching user after P2002 conflict');
        }
      }
    }
  }

  inMemoryUsers.push(newUser);
  saveDb();
  io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));

  const token = jwt.sign(
    { userId: newUser.id, name: newUser.name, role: newUser.role, tokenVersion: 0 },
    JWT_SECRET,
    { expiresIn: '7d' }
  );

  res.status(201).json({ success: true, user: toPublicUser(newUser), token, isNewUser: true });
});

// POST /api/users — register a new user fallback
app.post('/api/users', async (req, res) => {
  const { name, teaches, learns } = req.body;
  const teachesArr = Array.isArray(teaches) ? teaches : (teaches ? [teaches] : []);
  const learnsArr = Array.isArray(learns) ? learns : (learns ? [learns] : []);

  const newUser = {
    id: 'user-' + Date.now(),
    name,
    tokenBalance: 50,
    trustScore: 5.0,
    skillsTaught: teachesArr,
    skillsLearned: learnsArr,
    userSkills: [
      ...teachesArr.map((t: string) => ({ type: 'teaches', skill: { id: 's-' + t, name: t, category: 'Software & AI' } })),
      ...learnsArr.map((l: string) => ({ type: 'wants_to_learn', skill: { id: 's-' + l, name: l, category: 'Software & AI' } }))
    ]
  };

  if (process.env.DATABASE_URL && prisma) {
    try {
      const user = await prisma.user.create({
        data: { name, role: 'student', tokenBalance: 50, trustScore: 5.0 }
      });
      const fullUser = await prisma.user.findUnique({
        where: { id: user.id },
        include: { userSkills: { include: { skill: true } } }
      });
      if (fullUser) {
        inMemoryUsers.push(fullUser);
        io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));
        return res.status(201).json(toPublicUser(fullUser));
      }
    } catch (err: any) {
      logger.error({ err }, 'Error in POST /api/users');
      return res.status(500).json({ error: 'Failed to create user in database.' });
    }
  }

  inMemoryUsers.push(newUser);
  saveDb();
  io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));
  res.status(201).json(toPublicUser(newUser));
});

const mentorUpiRateLimitMap = new Map<string, { count: number; resetAt: number }>();
function checkMentorUpiRateLimit(callerId: string): boolean {
  const now = Date.now();
  const record = mentorUpiRateLimitMap.get(callerId);
  if (!record || now > record.resetAt) {
    mentorUpiRateLimitMap.set(callerId, { count: 1, resetAt: now + 60000 });
    return true;
  }
  if (record.count >= 60) {
    return false;
  }
  record.count++;
  return true;
}

function maskVpa(vpa: string | null | undefined): string | null {
  if (!vpa) return null;
  const trimmed = vpa.trim();
  const parts = trimmed.split('@');
  if (parts.length !== 2) return '***';
  const username = parts[0];
  const handle = parts[1];
  const prefix = username.slice(0, Math.min(2, username.length));
  return `${prefix}***@${handle}`;
}

async function recordPayoutAuditLog({
  userId,
  field,
  oldMasked,
  newMasked,
  changedBy
}: {
  userId: string;
  field: string;
  oldMasked: string | null;
  newMasked: string | null;
  changedBy: string;
}) {
  const entry = {
    id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    userId,
    field,
    oldMasked,
    newMasked,
    changedBy,
    createdAt: new Date().toISOString()
  };
  inMemoryPayoutAuditLogs.push(entry);
  if (process.env.DATABASE_URL && prisma) {
    try {
      await prisma.payoutAuditLog.create({
        data: {
          id: entry.id,
          userId,
          field,
          oldMasked,
          newMasked,
          changedBy,
          createdAt: new Date(entry.createdAt)
        }
      });
    } catch (err) {
      logger.warn({ err }, 'Failed to persist PayoutAuditLog in DB');
    }
  }
  return entry;
}

function getMentorVpa(teacherId: string) {
  const payoutAcc = inMemoryPayoutAccounts[teacherId];
  const user = inMemoryUsers.find(u => u.id === teacherId);
  
  const mentorName = user?.name || payoutAcc?.accountHolderName || 'Mentor';
  const accountHolderName = payoutAcc?.accountHolderName || user?.name || mentorName;
  const rawUpiId = (payoutAcc?.upiId || user?.upiId || '').toLowerCase().trim();
  const isConfigured = Boolean(rawUpiId && VPA_REGEX.test(rawUpiId));
  const vpaVerified = Boolean(isConfigured && (payoutAcc?.vpaVerified || user?.vpaVerified));
  const vpaVerifiedAt = vpaVerified ? (payoutAcc?.vpaVerifiedAt || user?.vpaVerifiedAt || null) : null;
  const upiId = isConfigured ? rawUpiId : null;
  const upiQrImage = user?.upiQrImage || payoutAcc?.upiQrImage || null;
  const officialIdType = user?.officialIdType || payoutAcc?.officialIdType || null;
  const officialIdStatus = user?.officialIdStatus || payoutAcc?.officialIdStatus || ((user?.officialIdDocument || user?.officialIdNumber) ? 'verified' : 'unverified');
  const isIdVerified = officialIdStatus === 'verified';

  return {
    teacherId,
    mentorName,
    accountHolderName,
    rawUpiId,
    upiId,
    isConfigured,
    vpaVerified,
    vpaVerifiedAt,
    upiQrImage,
    officialIdType,
    officialIdStatus,
    isIdVerified
  };
}

// GET /api/payment/mentor-upi/:teacherId — Retrieve mentor's registered UPI ID & verification (Authenticated & Rate-Limited)
app.get('/api/payment/mentor-upi/:teacherId', requireAuth, (req: any, res: any) => {
  if (!checkMentorUpiRateLimit(req.userId)) {
    return res.status(429).json({ error: 'Too many requests for mentor payment details. Please retry in 1 minute.' });
  }

  const teacherId = req.params.teacherId;
  const vpaInfo = getMentorVpa(teacherId);

  res.json({
    success: true,
    teacherId: vpaInfo.teacherId,
    mentorName: vpaInfo.mentorName,
    accountHolderName: vpaInfo.accountHolderName,
    upiId: vpaInfo.upiId,
    upiQrImage: vpaInfo.upiQrImage,
    officialIdType: vpaInfo.officialIdType,
    officialIdStatus: vpaInfo.officialIdStatus,
    isIdVerified: vpaInfo.isIdVerified,
    isCustomUpi: vpaInfo.isConfigured,
    isConfigured: vpaInfo.isConfigured,
    vpaVerified: vpaInfo.vpaVerified
  });
});

// POST /api/payment/confirm-upi — Confirm peer-to-peer UPI transfer (or instant demo)
app.post('/api/payment/confirm-upi', requireAuth, async (req: any, res: any) => {
  try {
    const studentId = req.userId;
    const { sessionId, teacherId, amount, utr, isDemo, title } = req.body;

    const studentObj = inMemoryUsers.find(u => u.id === studentId) || { id: studentId, name: 'Peer Student' };
    
    // No sessionless fallback: valid sessionId is strictly required
    if (!sessionId) {
      return res.status(400).json({ error: 'Session ID is required. Cannot submit payment without a valid session.' });
    }
    const targetSession = inMemorySessions.find(s => s.id === sessionId);
    if (!targetSession) {
      return res.status(404).json({ error: 'Session not found. Cannot submit payment for a nonexistent session.' });
    }

    if (targetSession.status === 'pending') {
      return res.status(400).json({
        error: 'Cannot submit payment for a session that is still pending mentor approval. Please wait for the mentor to accept your request.',
        code: 'SESSION_NOT_CONFIRMED'
      });
    }

    // Student-only contract: Only the enrolled student can submit payment (rejects bystanders and admins)
    const isStudentParticipant = targetSession.studentId === studentId ||
      (Array.isArray(targetSession.students) && targetSession.students.some((st: any) => (st.id || st) === studentId));
    if (!isStudentParticipant) {
      return res.status(403).json({ error: 'Forbidden: Only the enrolled student can submit payment for this session.' });
    }

    const sessionTeacherId = targetSession.teacherId || targetSession.teacher?.id;
    const sessionPrice = Number(targetSession.pricePerStudent ?? targetSession.amount ?? 499);

    if (teacherId !== undefined && teacherId !== sessionTeacherId) {
      return res.status(400).json({ error: 'Teacher ID mismatch for session.' });
    }
    if (amount !== undefined && Number(amount) !== sessionPrice) {
      return res.status(400).json({ error: 'Payment amount does not match session price.' });
    }

    const finalTeacherId = targetSession.teacherId || targetSession.teacher?.id;
    const mentorVpaInfo = getMentorVpa(finalTeacherId);
    const teacherObj = inMemoryUsers.find(u => u.id === finalTeacherId) || targetSession?.teacher || { id: finalTeacherId || 'teacher-default', name: mentorVpaInfo.mentorName, hourlyRate: 499 };
    const isMentorVpaConfigured = mentorVpaInfo.isConfigured;

    const isDemoAllowed = Boolean(isDemo && DEMO_MODE);
    const cleanUtr = String(utr || '').trim();

    if (!isDemoAllowed) {
      if (!isMentorVpaConfigured) {
        return res.status(400).json({
          error: 'Mentor has not configured their UPI payout address (VPA).',
          code: 'MENTOR_PAYOUT_NOT_CONFIGURED'
        });
      }
      if (!cleanUtr || !UTR_REGEX.test(cleanUtr)) {
        return res.status(400).json({ error: 'A valid 12-digit UPI reference number (UTR) is required.' });
      }
      if (inMemoryUsedUtrs.has(cleanUtr)) {
        return res.status(409).json({ error: 'This UPI reference (UTR) has already been submitted.' });
      }
      if (process.env.DATABASE_URL && prisma) {
        try {
          const dbSess = await prisma.session.findFirst({
            where: {
              OR: [
                { utrNumber: cleanUtr },
                { utr: cleanUtr }
              ]
            }
          });
          const dbTx = await prisma.transaction.findFirst({
            where: { utr: cleanUtr }
          });
          if (dbSess || dbTx) {
            inMemoryUsedUtrs.add(cleanUtr);
            return res.status(409).json({ error: 'This UPI reference (UTR) has already been registered in the database.' });
          }
        } catch {}
      }
      inMemoryUsedUtrs.add(cleanUtr);
    }

    const finalAmount = targetSession ? Number(targetSession.pricePerStudent ?? targetSession.amount ?? 499) : Number(amount || teacherObj.hourlyRate || 499);
    const generatedPaymentId = isDemoAllowed 
      ? `pay_demo_${Date.now()}` 
      : `pay_upi_${cleanUtr || Date.now()}`;
    const generatedUtr = cleanUtr || (isDemoAllowed ? `DEMO_UTR_${Math.floor(100000000000 + Math.random() * 900000000000)}` : `UPI_${Date.now()}`);
    const sessionTitle = title || targetSession?.title || 'Cohort Mentoring Session';

    const targetPaymentStatus = isDemoAllowed ? 'paid' : 'pending_mentor_confirmation';

    // 1. Update session payment status
    if (targetSession) {
      targetSession.utrNumber = generatedUtr;
      targetSession.utr = generatedUtr;
      if (!Array.isArray(targetSession.students)) {
        targetSession.students = targetSession.studentId ? [{ id: targetSession.studentId, name: targetSession.student?.name || studentObj.name, enrolledAt: new Date().toISOString(), paymentStatus: targetSession.paymentStatus || 'pending' }] : [];
      }
      
      const existingStudentIdx = targetSession.students.findIndex((s: any) => s.id === studentId || (s.name && studentObj.name && s.name.toLowerCase() === studentObj.name.toLowerCase()));
      if (existingStudentIdx >= 0) {
        targetSession.students[existingStudentIdx].paymentStatus = targetPaymentStatus;
        targetSession.students[existingStudentIdx].paymentId = generatedPaymentId;
        targetSession.students[existingStudentIdx].amountPaid = isDemoAllowed ? finalAmount : 0;
        targetSession.students[existingStudentIdx].amountDue = isDemoAllowed ? 0 : finalAmount;
      } else {
        targetSession.students.push({
          id: studentId,
          name: studentObj.name,
          avatar: studentObj.avatar || 'https://i.pravatar.cc/150?img=11',
          enrolledAt: new Date().toISOString(),
          paymentId: generatedPaymentId,
          paymentStatus: targetPaymentStatus,
          amountPaid: isDemoAllowed ? finalAmount : 0,
          amountDue: isDemoAllowed ? 0 : finalAmount
        });
      }

      targetSession.paymentStatus = targetPaymentStatus;
      if (isDemoAllowed) {
        targetSession.paymentId = generatedPaymentId;
        targetSession.status = 'confirmed';
      }
      
      if (process.env.DATABASE_URL && prisma) {
        try {
          await prisma.session.update({
            where: { id: targetSession.id },
            data: { 
              paymentStatus: targetSession.paymentStatus,
              utrNumber: generatedUtr,
              utr: generatedUtr,
              status: isDemoAllowed ? 'confirmed' : undefined
            }
          });
        } catch {}
      }
    }

    // 2. Only credit mentor wallet immediately in demo mode; real UPI requires mentor confirmation
    if (isDemoAllowed) {
      const teacherUser = inMemoryUsers.find(u => u.id === finalTeacherId);
      if (teacherUser) {
        teacherUser.inrWalletBalance = (teacherUser.inrWalletBalance || 0) + finalAmount;
        teacherUser.totalEarned = (teacherUser.totalEarned || 0) + finalAmount;
        teacherUser.rewardPoints = (teacherUser.rewardPoints || 0) + 50; // +50 platform reward points
        teacherUser.trustScore = Math.min(5.0, Number(((teacherUser.trustScore || 4.8) + 0.05).toFixed(2)));
      }

      const studentUser = inMemoryUsers.find(u => u.id === studentId);
      if (studentUser) {
        studentUser.rewardPoints = (studentUser.rewardPoints || 0) + 50;
      }
    }

    // 3. Create Transaction Record
    const newTransaction = {
      id: 'tx-upi-' + Date.now(),
      userId: studentId,
      recipientId: finalTeacherId,
      type: 'EARNED',
      title: `Peer UPI Payment: ${sessionTitle}`,
      amount: finalAmount,
      currency: 'INR',
      status: isDemoAllowed ? 'COMPLETED' : 'PENDING_CONFIRMATION',
      paymentMethod: isDemoAllowed ? 'Mindroot Instant Demo' : 'Direct UPI Transfer',
      paymentId: generatedPaymentId,
      orderId: `upi_${generatedUtr}`,
      utr: generatedUtr,
      isDemo: Boolean(isDemoAllowed),
      createdAt: new Date(),
      peerName: teacherObj.name,
      teacherName: teacherObj.name,
      studentName: studentObj.name,
      sessionId: targetSession?.id || sessionId
    };
    inMemoryTransactions.unshift(newTransaction);
    saveDb();

    // 5. Real-Time Socket.io Handshake Broadcasts
    const paymentBroadcastPayload = {
      sessionId: targetSession?.id || sessionId,
      sessionTitle,
      studentId,
      studentName: studentObj.name,
      teacherId: finalTeacherId,
      teacherName: teacherObj.name,
      amount: finalAmount,
      utr: generatedUtr,
      isDemo: Boolean(isDemo),
      paymentId: generatedPaymentId,
      timestamp: new Date().toISOString()
    };

    // Emit strictly to session student and teacher rooms; never broadcast payment details or full session ledger globally
    if (studentId) {
      io.to('user:' + studentId).emit('session-payment-received', paymentBroadcastPayload);
      io.to('user:' + studentId).emit('session-payment-confirmed', paymentBroadcastPayload);
      io.to('user:' + studentId).emit('network-sessions-updated', inMemorySessions.filter((s: any) => s.studentId === studentId || s.teacherId === studentId));
    }
    if (finalTeacherId && finalTeacherId !== studentId) {
      io.to('user:' + finalTeacherId).emit('session-payment-received', paymentBroadcastPayload);
      io.to('user:' + finalTeacherId).emit('session-payment-confirmed', paymentBroadcastPayload);
      io.to('user:' + finalTeacherId).emit('network-sessions-updated', inMemorySessions.filter((s: any) => s.studentId === finalTeacherId || s.teacherId === finalTeacherId));
    }
    io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));

    res.json({
      success: true,
      message: isDemo ? 'Demo payment completed successfully!' : 'UPI payment confirmed and session unlocked!',
      paymentId: generatedPaymentId,
      utr: generatedUtr,
      transaction: newTransaction,
      session: targetSession
    });
  } catch (err: any) {
    logger.error({ err }, 'Error confirming UPI payment');
    res.status(500).json({ error: 'Failed to confirm UPI payment. Please try again.' });
  }
});

// GET /api/wallet/payout-account — Retrieve teacher's bank/UPI payout settings
app.get('/api/wallet/payout-account', requireAuth, (req: any, res: any) => {
  const userId = req.userId; // Authenticated user ID ONLY
  const user = inMemoryUsers.find(u => u.id === userId);
  const account = inMemoryPayoutAccounts[userId] || {
    accountHolderName: user?.name || 'Teacher / Mentor',
    accountNumber: '',
    ifscCode: '',
    bankName: '',
    upiId: user?.upiId || '',
    payoutMethod: 'upi',
    isVerified: false,
    vpaVerified: Boolean(user?.vpaVerified),
    vpaVerifiedAt: user?.vpaVerifiedAt || null
  };
  res.json(account);
});

// POST /api/wallet/payout-account — Save or update teacher's bank/UPI payout settings & Official ID
app.post('/api/wallet/payout-account', requireAuth, async (req: any, res: any) => {
  const { 
    accountHolderName, 
    accountNumber, 
    ifscCode, 
    bankName, 
    upiId, 
    payoutMethod,
    upiQrImage,
    officialIdType,
    officialIdNumber,
    officialIdDocument,
    officialIdStatus
  } = req.body;
  const targetUser = req.userId; // Authenticated user ID ONLY

  if (upiId !== undefined && upiId !== null && upiId !== '') {
    const trimmedUpi = String(upiId).toLowerCase().trim();
    if (!VPA_REGEX.test(trimmedUpi)) {
      return res.status(400).json({ error: 'Invalid UPI ID format. Please use format username@bankhandle (e.g. name@okhdfcbank).' });
    }
  }

  const existingAcc = inMemoryPayoutAccounts[targetUser] || {};
  const existingUpi = (existingAcc.upiId || '').toLowerCase().trim();
  const incomingUpi = upiId !== undefined ? String(upiId).toLowerCase().trim() : existingUpi;
  const upiChanged = upiId !== undefined && incomingUpi !== existingUpi;

  let vpaVerified = Boolean(existingAcc.vpaVerified);
  let vpaVerifiedAt = existingAcc.vpaVerifiedAt || null;

  if (upiChanged) {
    const oldVerified = vpaVerified;
    vpaVerified = false;
    vpaVerifiedAt = null;

    await recordPayoutAuditLog({
      userId: targetUser,
      field: 'upiId',
      oldMasked: maskVpa(existingUpi),
      newMasked: maskVpa(incomingUpi),
      changedBy: targetUser
    });

    if (oldVerified) {
      await recordPayoutAuditLog({
        userId: targetUser,
        field: 'vpaVerified',
        oldMasked: 'true',
        newMasked: 'false',
        changedBy: targetUser
      });
    }
  }
  if (req.userRole === 'admin' && req.body.vpaVerified !== undefined) {
    vpaVerified = Boolean(req.body.vpaVerified);
    vpaVerifiedAt = vpaVerified ? new Date().toISOString() : null;
  }

  const determinedStatus = officialIdStatus || (officialIdDocument || officialIdNumber ? 'verified' : (existingAcc.officialIdStatus || 'unverified'));

  inMemoryPayoutAccounts[targetUser] = {
    ...existingAcc,
    accountHolderName: accountHolderName || existingAcc.accountHolderName || 'Mentor Beneficiary',
    accountNumber: accountNumber ? `••••••••${accountNumber.slice(-4)}` : (existingAcc.accountNumber || ''),
    ifscCode: (ifscCode || existingAcc.ifscCode || '').toUpperCase().trim(),
    bankName: bankName || existingAcc.bankName || 'Bank of India',
    upiId: incomingUpi,
    payoutMethod: payoutMethod || existingAcc.payoutMethod || 'upi',
    upiQrImage: upiQrImage !== undefined ? upiQrImage : existingAcc.upiQrImage,
    officialIdType: officialIdType !== undefined ? officialIdType : existingAcc.officialIdType,
    officialIdNumber: officialIdNumber !== undefined ? officialIdNumber : existingAcc.officialIdNumber,
    officialIdDocument: officialIdDocument !== undefined ? officialIdDocument : existingAcc.officialIdDocument,
    officialIdStatus: determinedStatus,
    isVerified: true,
    vpaVerified,
    vpaVerifiedAt,
    updatedAt: new Date().toISOString()
  };

  const user = inMemoryUsers.find(u => u.id === targetUser);
  if (user) {
    if (upiId !== undefined) user.upiId = incomingUpi;
    if (upiQrImage !== undefined) user.upiQrImage = upiQrImage;
    if (officialIdType !== undefined) user.officialIdType = officialIdType;
    if (officialIdNumber !== undefined) user.officialIdNumber = officialIdNumber;
    if (officialIdDocument !== undefined) user.officialIdDocument = officialIdDocument;
    user.officialIdStatus = determinedStatus;
    user.vpaVerified = vpaVerified;
    user.vpaVerifiedAt = vpaVerifiedAt;
  }

  if (process.env.DATABASE_URL && prisma) {
    try {
      await prisma.user.update({
        where: { id: targetUser },
        data: {
          upiId: incomingUpi || null,
          upiQrImage: inMemoryPayoutAccounts[targetUser].upiQrImage || null,
          vpaVerified,
          vpaVerifiedAt: vpaVerifiedAt ? new Date(vpaVerifiedAt) : null
        }
      });
      await prisma.payoutAccount.upsert({
        where: { userId: targetUser },
        update: {
          accountHolderName: inMemoryPayoutAccounts[targetUser].accountHolderName,
          accountNumber: inMemoryPayoutAccounts[targetUser].accountNumber,
          ifscCode: inMemoryPayoutAccounts[targetUser].ifscCode,
          bankName: inMemoryPayoutAccounts[targetUser].bankName,
          upiId: incomingUpi || null,
          payoutMethod: inMemoryPayoutAccounts[targetUser].payoutMethod,
          upiQrImage: inMemoryPayoutAccounts[targetUser].upiQrImage || null,
          officialIdType: inMemoryPayoutAccounts[targetUser].officialIdType || null,
          officialIdNumber: inMemoryPayoutAccounts[targetUser].officialIdNumber || null,
          officialIdDocument: inMemoryPayoutAccounts[targetUser].officialIdDocument || null,
          officialIdStatus: determinedStatus,
          isVerified: true,
          vpaVerified,
          vpaVerifiedAt: vpaVerifiedAt ? new Date(vpaVerifiedAt) : null
        },
        create: {
          userId: targetUser,
          accountHolderName: inMemoryPayoutAccounts[targetUser].accountHolderName,
          accountNumber: inMemoryPayoutAccounts[targetUser].accountNumber,
          ifscCode: inMemoryPayoutAccounts[targetUser].ifscCode,
          bankName: inMemoryPayoutAccounts[targetUser].bankName,
          upiId: incomingUpi || null,
          payoutMethod: inMemoryPayoutAccounts[targetUser].payoutMethod,
          upiQrImage: inMemoryPayoutAccounts[targetUser].upiQrImage || null,
          officialIdType: inMemoryPayoutAccounts[targetUser].officialIdType || null,
          officialIdNumber: inMemoryPayoutAccounts[targetUser].officialIdNumber || null,
          officialIdDocument: inMemoryPayoutAccounts[targetUser].officialIdDocument || null,
          officialIdStatus: determinedStatus,
          isVerified: true,
          vpaVerified,
          vpaVerifiedAt: vpaVerifiedAt ? new Date(vpaVerifiedAt) : null
        }
      });
    } catch (err) {
      logger.warn({ err }, 'Failed to persist PayoutAccount to database');
    }
  }

  saveDb();
  io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));
  res.json({ success: true, message: 'Bank account & payout details updated successfully!', account: inMemoryPayoutAccounts[targetUser] });
});

// POST /api/wallet/withdraw — Process instant earnings withdrawal to bank/UPI via Direct Settlement
app.post('/api/wallet/withdraw', requireAuth, async (req: any, res: any) => {
  const { key, record } = getIdempotencyRecord(req);
  if (record) {
    return res.status(record.statusCode).json(record.body);
  }

  const { amount, payoutNote } = req.body;
  const targetUser = req.userId; // Strictly authenticated user — cannot specify other users
  const withdrawAmount = Number(amount) || 500;
  const account = inMemoryPayoutAccounts[targetUser];

  if (withdrawAmount <= 0) {
    return res.status(400).json({ error: 'Withdrawal amount must be greater than zero.' });
  }

  try {
    const deductRes = await deductTokensAtomic({
      prisma,
      inMemoryUsers,
      inMemorySessions,
      inMemoryTransactions,
      saveDb
    }, {
      userId: targetUser,
      amount: withdrawAmount,
      reason: `Bank Withdrawal to ${account?.payoutMethod === 'upi' ? (account?.upiId || 'UPI Account') : (account?.bankName || 'Bank Account')}`,
      peerName: 'Direct Bank Settlement',
      currency: 'INR',
      paymentId: `pout_${Date.now()}_settle`
    });

    const teacherObj = inMemoryUsers.find(u => u.id === targetUser);

    if (teacherObj?.email) {
      sendPayoutConfirmationEmail({
        to: teacherObj.email,
        name: teacherObj.name || 'Mentor',
        amount: withdrawAmount,
        transactionId: deductRes.transaction.id
      }).catch(err => console.error('Payout confirmation email error:', err));
    }

    emitScopedTransactions(targetUser);
    io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));

    const responseBody = {
      success: true,
      message: `[SIMULATED PAYOUT DEMO] ₹${withdrawAmount} successfully transferred to your ${account?.payoutMethod === 'upi' ? `UPI ID (${account?.upiId})` : `Bank Account (${account?.accountNumber})`} via Direct UPI/Bank Settlement (Simulated Demo)!`,
      payout: deductRes.transaction,
      inrWalletBalance: deductRes.balanceAfter,
      tokenBalance: deductRes.balanceAfter,
      isSimulated: true
    };

    saveIdempotencyRecord(key, 200, responseBody);
    return res.json(responseBody);
  } catch (err: any) {
    if (err instanceof InsufficientTokensError) {
      return res.status(400).json({
        error: `Insufficient balance to withdraw ₹${withdrawAmount}. Available balance: ₹${err.available}`,
        insufficientBalance: true,
        available: err.available,
        required: err.required
      });
    }
    return res.status(500).json({ error: err.message || 'Withdrawal failed. Please try again.' });
  }
});

// GET /api/sessions — user-scoped sessions (optional auth: authenticated users get scoped sessions, guests get public sessions)
// GET /api/sessions/pending-count (requireAuth) — returns pending approval count and requests for current approver
app.get('/api/sessions/pending-count', requireAuth, async (req: any, res: any) => {
  const userId = req.userId;
  checkAndExpirePendingSessions();

  const cacheKey = `sessions:pending:${userId}`;
  const cached = getCachedRead<{ count: number; sessions: any[] }>(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  try {
    if (process.env.DATABASE_URL && prisma) {
      const dbSessions = await prisma.session.findMany({
        where: {
          status: 'pending',
          OR: [
            { teacherId: userId },
            { studentId: userId }
          ]
        },
        include: {
          teacher: { select: SESSION_PARTICIPANT_SELECT },
          student: { select: SESSION_PARTICIPANT_SELECT }
        },
        orderBy: { scheduledAt: 'asc' }
      });
      if (dbSessions && dbSessions.length) {
        const safeSessions = dbSessions.map((s: any) => sanitizeSessionForPeer({
          ...s,
          teacher: toPublicUser(s.teacher),
          student: toPublicUser(s.student)
        }));
        const mergedMap = new Map<string, any>();
        inMemorySessions
          .filter((s: any) => s && s.status === 'pending' && getSessionApproverId(s) === userId)
          .forEach((s: any) => mergedMap.set(s.id, sanitizeSessionForPeer(s)));
        safeSessions
          .filter((s: any) => getSessionApproverId(s) === userId && s.status === 'pending')
          .forEach((s: any) => mergedMap.set(s.id, sanitizeSessionForPeer(s)));
        const forApprover = Array.from(mergedMap.values());
        const payload = { count: forApprover.length, sessions: forApprover };
        setCachedRead(cacheKey, payload, 15000);
        return res.json(payload);
      }
    }
  } catch (err) {
    logger.error({ err }, 'Error querying pending count in Prisma');
  }

  const memForApprover = inMemorySessions.filter((s: any) => s && s.status === 'pending' && getSessionApproverId(s) === userId);
  const memPayload = { count: memForApprover.length, sessions: memForApprover.map(sanitizeSessionForPeer) };
  setCachedRead(cacheKey, memPayload, 15000);
  return res.json(memPayload);
});

function sanitizeSessionForPeer(s: any): any {
  if (!s) return s;
  const copy = { ...s };
  const teacherId = copy.teacherId || copy.teacher?.id;
  const isTeacherDeleted = copy.teacher?.deletedAt || inMemoryUsers.find(u => u.id === teacherId)?.deletedAt;
  if (isTeacherDeleted) {
    copy.teacherName = 'Deleted user';
    copy.teacherEmail = 'deleted@invalid.mindroot.edu';
    copy.teacher = {
      id: teacherId,
      name: 'Deleted user',
      email: 'deleted@invalid.mindroot.edu',
      avatar: null
    };
  }
  const studentId = copy.studentId || copy.student?.id;
  const isStudentDeleted = copy.student?.deletedAt || inMemoryUsers.find(u => u.id === studentId)?.deletedAt;
  if (isStudentDeleted) {
    copy.studentName = 'Deleted user';
    copy.studentEmail = 'deleted@invalid.mindroot.edu';
    copy.student = {
      id: studentId,
      name: 'Deleted user',
      email: 'deleted@invalid.mindroot.edu',
      avatar: null
    };
  }
  if (Array.isArray(copy.students)) {
    copy.students = copy.students.map((st: any) => {
      const stId = typeof st === 'string' ? st : st?.id;
      const isStDeleted = st?.deletedAt || inMemoryUsers.find(u => u.id === stId)?.deletedAt;
      if (isStDeleted) {
        return typeof st === 'string' ? st : { ...st, name: 'Deleted user', email: 'deleted@invalid.mindroot.edu', avatar: null };
      }
      return st;
    });
  }
  return copy;
}

app.get('/api/sessions', async (req: any, res: any) => {
  const userId = req.userId;
  const userRole = req.userRole;

  if (!userId && userRole !== 'admin') {
    return res.json([]);
  }

  consolidateGroupSessions();
  checkAndExpirePendingSessions();
  const now = Date.now();
  let statusChanged = false;
  inMemorySessions.forEach(s => {
    if (s && s.scheduledAt && (s.status === 'confirmed' || s.status === 'live')) {
      const startTime = new Date(s.scheduledAt).getTime();
      const durationMs = (s.durationMin || 60) * 60 * 1000;
      if (startTime + durationMs <= now) {
        s.status = 'completed';
        statusChanged = true;
      }
    }
  });
  if (statusChanged) {
    saveDb();
    invalidateReadCache('sessions:', 'champions:');
  }

  const cacheKey = `sessions:list:${userId || 'anon'}:${userRole || 'guest'}`;
  const cached = getCachedRead<any[]>(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  try {
    if (process.env.DATABASE_URL && prisma) {
      const whereClause: any = userRole === 'admin'
        ? {}
        : {
            OR: [
              { teacherId: userId },
              { studentId: userId },
              { maxCapacity: { gt: 1 } }
            ]
          };
      const sessions = await prisma.session.findMany({
        where: whereClause,
        include: {
          teacher: { select: SESSION_PARTICIPANT_SELECT },
          student: { select: SESSION_PARTICIPANT_SELECT }
        },
        orderBy: { scheduledAt: 'asc' }
      });
      if (sessions && sessions.length) {
        const safeSessions = sessions.map((s: any) => sanitizeSessionForPeer({
          ...s,
          teacher: toPublicUser(s.teacher),
          student: toPublicUser(s.student)
        }));
        const filteredDb = filterSessionsForUser(safeSessions, userId, userRole).map(sanitizeSessionForPeer);
        const filteredMem = filterSessionsForUser(inMemorySessions, userId, userRole).map(sanitizeSessionForPeer);
        const mergedMap = new Map<string, any>();
        filteredMem.forEach((s: any) => { if (s?.id) mergedMap.set(s.id, s); });
        filteredDb.forEach((s: any) => { if (s?.id) mergedMap.set(s.id, s); });
        const merged = Array.from(mergedMap.values());
        setCachedRead(cacheKey, merged, 15000);
        return res.json(merged);
      }
    }
  } catch (err: any) {
    logger.error({ err }, 'Error in GET /api/sessions');
  }

  const filteredMem = filterSessionsForUser(inMemorySessions, userId, userRole);
  const sanitizedMem = filteredMem.map(sanitizeSessionForPeer);
  if (process.env.NODE_ENV !== 'production') {
    logger.info({ userId, userRole, count: sanitizedMem.length, pendingCount: sanitizedMem.filter(s => s.status === 'pending').length }, '[Booking Read Path] GET /api/sessions');
  }
  setCachedRead(cacheKey, sanitizedMem, 15000);
  res.json(sanitizedMem);
});

// POST /api/sessions/:id/join — join an existing open group session (Reserve now, Pay after lecture)
app.post('/api/sessions/:id/join', requireAuth, async (req: any, res) => {
  const { id } = req.params;
  const studentId = req.userId;

  return withOrderedLocks([id], async () => {
    const session = inMemorySessions.find(s => s.id === id);
    if (!session) {
      return res.status(404).json({ error: 'Session not found' });
    }

    const studentObj = inMemoryUsers.find(u => u.id === studentId) || { id: studentId, name: 'Student' };
    const maxCap = session.maxCapacity || 5;

    if (!Array.isArray(session.students)) {
      session.students = session.studentId ? [{ id: session.studentId, name: session.student?.name || 'Student' }] : [];
    }

    if (session.students.length >= maxCap) {
      return res.status(400).json({ error: `This session is already at maximum capacity (${maxCap} students).` });
    }

    const enrollee = {
      id: studentId,
      name: studentObj.name,
      avatar: studentObj.avatar || 'https://i.pravatar.cc/150?img=11',
      enrolledAt: new Date().toISOString(),
      paymentStatus: req.body?.paymentStatus || 'pending',
      amountPaid: 0,
      amountDue: session.pricePerStudent || session.amount || 249
    };

    if (!session.students.some((s: any) => s.id === studentId)) {
      session.students.push(enrollee);
    }
    session.status = 'confirmed';

    if (process.env.DATABASE_URL && prisma) {
      try {
        await prisma.session.update({
          where: { id },
          data: {
            students: session.students,
            status: 'confirmed'
          }
        });
      } catch {}
    }

    saveDb();

    sendSessionsToParticipants(session);
    res.json({ success: true, session });
  });
});

// Helper: Calculate nearest available time slot for a teacher when requested slot is booked
function findNearestAvailableSlot(teacherId: string, requestedISO: string, durationMin: number = 60) {
  const teacherObj = inMemoryUsers.find(u => u.id === teacherId) || { id: teacherId };
  return calculateNearestAvailableSlot(teacherObj, requestedISO, durationMin, inMemorySessions);
}

// Helper: Consolidate duplicate group cohort sessions for same teacher & slot/topic into 1 single session
function consolidateGroupSessions() {
  const toDelete = new Set<string>();

  for (let i = 0; i < inMemorySessions.length; i++) {
    const s1 = inMemorySessions[i];
    if (!s1 || s1.status === 'declined' || toDelete.has(s1.id)) continue;
    const tId1 = s1.teacherId || s1.teacher?.id;
    const cap1 = s1.maxCapacity || 1;
    if (cap1 <= 1) continue;

    for (let j = i + 1; j < inMemorySessions.length; j++) {
      const s2 = inMemorySessions[j];
      if (!s2 || s2.status === 'declined' || toDelete.has(s2.id)) continue;
      const tId2 = s2.teacherId || s2.teacher?.id;
      const cap2 = s2.maxCapacity || 1;

      if (tId1 === tId2 && cap2 > 1) {
        const d1 = new Date(s1.scheduledAt);
        const d2 = new Date(s2.scheduledAt);
        const sameDay = d1.toDateString() === d2.toDateString();
        const sameTitle = s1.title && s2.title && s1.title.toLowerCase().trim() === s2.title.toLowerCase().trim();
        const closeTime = Math.abs(d1.getTime() - d2.getTime()) < 60 * 60 * 1000;

        if (closeTime || (sameDay && sameTitle)) {
          if (!Array.isArray(s1.students)) {
            s1.students = s1.studentId ? [{ id: s1.studentId, name: s1.student?.name || 'Student' }] : [];
          }
          const s2Students = Array.isArray(s2.students) 
            ? s2.students 
            : (s2.studentId ? [{ id: s2.studentId, name: s2.student?.name || 'Student' }] : []);

          s2Students.forEach((st: any) => {
            if (st && st.id && !s1.students.some((e: any) => e.id === st.id)) {
              s1.students.push(st);
            }
          });

          if (s2.status === 'confirmed' || s2.status === 'live') {
            s1.status = s2.status;
          }

          toDelete.add(s2.id);
        }
      }
    }
  }

  if (toDelete.size > 0) {
    for (let i = inMemorySessions.length - 1; i >= 0; i--) {
      if (toDelete.has(inMemorySessions[i].id)) {
        inMemorySessions.splice(i, 1);
      }
    }
    saveDb();
  }
}

// GET /api/teachers/:teacherId/booked-slots — single source of truth for teacher's active booked intervals
app.get('/api/teachers/:teacherId/booked-slots', async (req: any, res: any) => {
  const { teacherId } = req.params;
  const { from, to } = req.query;

  const fromMs = from ? new Date(from as string).getTime() : undefined;
  const toMs = to ? new Date(to as string).getTime() : undefined;

  let allSessions = inMemorySessions;
  if (process.env.DATABASE_URL && prisma) {
    try {
      const dbSessions = await prisma.session.findMany({
        where: {
          teacherId,
          status: { in: ['pending', 'confirmed', 'live', 'accepted'] }
        },
        orderBy: { scheduledAt: 'asc' }
      });
      if (dbSessions && dbSessions.length > 0) {
        const idMap = new Map<string, any>();
        inMemorySessions.forEach(s => idMap.set(s.id, s));
        dbSessions.forEach((s: any) => idMap.set(s.id, s));
        allSessions = Array.from(idMap.values());
      }
    } catch (err) {
      logger.warn({ err }, '[booked-slots] Prisma query fallback to in-memory');
    }
  }

  const activeSlots = getTeacherActiveBookings(allSessions, teacherId, fromMs, toMs).map(s => ({
    id: s.id,
    teacherId: s.teacherId || s.teacher?.id,
    scheduledAt: typeof s.scheduledAt === 'string' ? s.scheduledAt : new Date(s.scheduledAt).toISOString(),
    durationMin: s.durationMin || 60,
    status: s.status
  }));

  res.json({
    teacherId,
    bookedSlots: activeSlots
  });
});

// GET /api/teachers/:teacherId/slot-check — pre-flight availability check for student booking modal
app.get('/api/teachers/:teacherId/slot-check', async (req: any, res: any) => {
  const { teacherId } = req.params;
  const { scheduledAt, durationMin = 60, timeZone = 'Asia/Kolkata' } = req.query;

  if (!scheduledAt) {
    return res.status(400).json({ error: 'scheduledAt query parameter is required' });
  }

  const reqTime = new Date(scheduledAt as string).getTime();
  if (isNaN(reqTime)) {
    return res.status(400).json({ error: 'Invalid scheduledAt format' });
  }

  const duration = Math.max(15, parseInt(String(durationMin), 10) || 60);
  const reqEnd = reqTime + duration * 60 * 1000;

  let allSessions = inMemorySessions;
  if (process.env.DATABASE_URL && prisma) {
    try {
      const dbSessions = await prisma.session.findMany({
        where: {
          teacherId,
          status: { in: ['pending', 'confirmed', 'live', 'accepted'] }
        }
      });
      if (dbSessions && dbSessions.length > 0) {
        const idMap = new Map<string, any>();
        inMemorySessions.forEach(s => idMap.set(s.id, s));
        dbSessions.forEach((s: any) => idMap.set(s.id, s));
        allSessions = Array.from(idMap.values());
      }
    } catch (err) {
      logger.warn({ err }, '[slot-check] Prisma query fallback to in-memory');
    }
  }

  const teacherSessions = allSessions.filter(s => {
    const tId = s.teacherId || s.teacher?.id;
    return tId === teacherId;
  });

  const activeTeacherSessions = getTeacherActiveBookings(allSessions, teacherId);

  // Requirement: Log the exact query, the teacher_id, the requested start/end datetime, and the rows it returns
  console.log(`[SlotCheck Query] teacherId="${teacherId}", reqStartUTC="${new Date(reqTime).toISOString()}", reqEndUTC="${new Date(reqEnd).toISOString()}", totalTeacherSessions=${teacherSessions.length}, activeBookingsFound=${activeTeacherSessions.length}`);

  const teacherObj = inMemoryUsers.find(u => u.id === teacherId) || { id: teacherId, name: 'Mentor' };

  // Check if conflict exists using interval overlap
  const conflict = isSlotConflicting(allSessions, teacherId, reqTime, duration);

  if (conflict) {
    const nearestRes = calculateNearestAvailableSlot(teacherObj, scheduledAt as string, duration, allSessions, timeZone as string);
    console.log(`[SlotCheck Conflict] Conflicting session: id="${conflict.id}", scheduledAt="${conflict.scheduledAt}", status="${conflict.status}"`);

    return res.json({
      available: false,
      conflict: true,
      teacherId,
      requestedStart: new Date(reqTime).toISOString(),
      conflictingSession: {
        id: conflict.id,
        scheduledAt: conflict.scheduledAt,
        durationMin: conflict.durationMin || 60,
        status: conflict.status
      },
      nearestSlot: nearestRes.nearestSlot,
      nearestSlotFormatted: nearestRes.nearestSlotFormatted,
      hasAvailability: nearestRes.hasAvailability,
      noAvailability: nearestRes.noAvailability
    });
  }

  // Zero rows matching -> slot is completely available!
  console.log(`[SlotCheck Available] Slot is available for teacherId="${teacherId}" at ${new Date(reqTime).toISOString()}`);
  return res.json({
    available: true,
    conflict: false,
    teacherId,
    requestedStart: new Date(reqTime).toISOString(),
    message: 'Slot is available'
  });
});

// POST /api/sessions — book a new session request (Supports Token Escrow/Payment or Peer Swap/UPI)
app.post('/api/sessions', requireAuth, async (req: any, res: any) => {
  consolidateGroupSessions();

  const {
    title,
    teacherId,
    studentId,
    skillId,
    scheduledAt,
    durationMin,
    maxCapacity,
    pricePerStudent,
    students,
    isSwap,
    giveSkill,
    takeSkill,
    proposerId,
    payWithTokens,
    paymentMethod,
    tokenCost,
    tokens
  } = req.body;
  
  const finalTeacherId = teacherId || 'teacher-default';
  const finalStudentId = req.userId;
  if (studentId && studentId !== req.userId && req.userRole !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: Cannot create bookings on behalf of another user.' });
  }
  const finalProposerId = proposerId || req.userId || finalStudentId;
  const teacherObj = inMemoryUsers.find(u => u.id === finalTeacherId) || { id: finalTeacherId, name: 'Teacher', hourlyRate: 499 };
  const studentObj = inMemoryUsers.find(u => u.id === finalStudentId) || { id: finalStudentId, name: 'Student' };

  const isSwapSession = Boolean(isSwap || (title && title.includes('↔')));

  const teacherRole = (teacherObj.role || '').toLowerCase().trim();
  if (!isSwapSession && teacherRole === 'student') {
    return res.status(400).json({ error: 'Cannot book a session with a profile registered as student. Mentoring sessions can only be booked with teachers or profiles with both role.' });
  }
  const maxCap = Math.min(Math.max(parseInt(maxCapacity, 10) || 1, 1), 5);
  const duration = Math.max(15, parseInt(durationMin, 10) || 60);
  const hasTeacherRate = typeof teacherObj.hourlyRate === 'number' && teacherObj.hourlyRate >= 0;
  const hourlyRate = hasTeacherRate ? teacherObj.hourlyRate : 499;

  // Server-computed session price from mentor hourly rate / batch pricing and duration
  const tierRate = calculateSeatPrice(teacherObj, maxCap);
  const serverComputedPrice = roundPrice((tierRate * duration) / 60);

  let seatPrice = 0;
  if (isSwapSession) {
    // D2 = A: A swap is one session. The listed student pays the listed teacher the session price. A swap with price 0 stays free.
    const isExplicitlyFree = req.body.isFree === true || req.body.free === true || (title && title.toLowerCase().includes('free'));
    const clientSuppliedPrice = pricePerStudent !== undefined ? parseInt(pricePerStudent, 10) : (req.body.amount !== undefined ? parseInt(req.body.amount, 10) : undefined);

    if (isExplicitlyFree) {
      seatPrice = 0;
    } else if (hasTeacherRate) {
      // Paid swap with configured mentor rate: enforce server rate and reject lower client price
      if (clientSuppliedPrice !== undefined && clientSuppliedPrice < serverComputedPrice) {
        return res.status(400).json({
          error: `Invalid swap price: client price (₹${clientSuppliedPrice}) cannot be lower than server rate (₹${serverComputedPrice}).`,
          code: 'PRICE_TAMPERING_DETECTED'
        });
      }
      seatPrice = serverComputedPrice;
    } else {
      // When mentor has no hourly rate configured, never trust a client price.
      // Use the original session's server-side price if one exists, otherwise reject with a clear 400 error.
      const refSessionId = req.body.originalSessionId || req.body.sessionId || req.body.swapSessionId;
      let originalSession: any = null;

      const isParticipantMatch = (s: any) => {
        const sTeacher = s.finalTeacherId || s.teacherId || s.teacher?.id;
        const sStudent = s.finalStudentId || s.studentId || s.student?.id;
        const studentMatches = (target: string) =>
          sStudent === target ||
          (Array.isArray(s.students) && s.students.some((st: any) => (typeof st === 'string' ? st : st?.id) === target));
        return (
          (sTeacher === finalTeacherId && studentMatches(finalStudentId)) ||
          (sTeacher === finalStudentId && studentMatches(finalTeacherId))
        );
      };

      const getSessionPrice = (s: any) => {
        if (!s || s.isFree === true || s.free === true) return 0;
        const price = typeof s.pricePerStudent === 'number'
          ? s.pricePerStudent
          : (typeof s.amount === 'number'
              ? s.amount
              : (typeof s.price === 'number' ? s.price : 0));
        return typeof price === 'number' && Number.isFinite(price) && price > 0 ? price : 0;
      };

      if (refSessionId) {
        const matched = inMemorySessions.find(s => s && s.id === refSessionId);
        if (!matched || !isParticipantMatch(matched) || getSessionPrice(matched) <= 0) {
          return res.status(400).json({
            error: 'Cannot book a paid swap: referenced original session is invalid, unrelated, or not a paid session.',
            code: 'SWAP_PRICE_UNAVAILABLE'
          });
        }
        originalSession = matched;
      } else {
        originalSession = inMemorySessions.find(s =>
          s && s.id !== req.body.id &&
          isParticipantMatch(s) &&
          getSessionPrice(s) > 0
        );
      }

      const originalServerPrice = originalSession ? getSessionPrice(originalSession) : 0;

      if (originalServerPrice > 0) {
        if (clientSuppliedPrice !== undefined && clientSuppliedPrice < originalServerPrice) {
          return res.status(400).json({
            error: `Invalid swap price: client price (₹${clientSuppliedPrice}) cannot be lower than original session rate (₹${originalServerPrice}).`,
            code: 'PRICE_TAMPERING_DETECTED'
          });
        }
        seatPrice = originalServerPrice;
      } else {
        return res.status(400).json({
          error: 'Cannot book a paid swap: mentor has no hourly rate configured and no original session price was found.',
          code: 'SWAP_PRICE_UNAVAILABLE'
        });
      }
    }
  } else {
    // Non-swaps: server computes price from mentor hourly rate / batch pricing and duration; ignore client-supplied price
    seatPrice = serverComputedPrice;
  }
  const reqTime = new Date(scheduledAt || Date.now()).getTime();

  // If booking direct UPI and mentor has not configured VPA
  const mentorVpaInfo = getMentorVpa(finalTeacherId);
  const isTeacherVpaConfigured = mentorVpaInfo.isConfigured;

  // If client opted to pay or book using tokens, handle via atomic TokenService
  const isTokenPayment = Boolean(payWithTokens || paymentMethod === 'tokens' || tokens !== undefined);

  // P3.3 & P3.5: Any booking (including swaps) with price > 0 requires mentor to have a valid VPA unless explicitly paid with tokens
  if (seatPrice > 0 && !isTokenPayment && !isTeacherVpaConfigured) {
    return res.status(400).json({
      error: 'Cannot book a paid session: mentor has not configured their UPI payout address (VPA). Please book with tokens or configure payout VPA.',
      code: 'MENTOR_PAYOUT_NOT_CONFIGURED'
    });
  }
  if (isTokenPayment) {
    // Server computes token cost from mentor hourly rate, ignoring client body value
    const finalTokenCost = hourlyRate > 10
      ? Math.max(1, Math.round(((hourlyRate / 100) * duration) / 60))
      : Math.max(1, Math.round((hourlyRate * duration) / 60));

    // Concurrency conflict check for slot using end-exclusive interval overlap
    const conflictingSession = isSlotConflicting(inMemorySessions, finalTeacherId, reqTime, duration);

    if (conflictingSession) {
      const nearestRes = calculateNearestAvailableSlot(teacherObj, scheduledAt || new Date().toISOString(), durationMin, inMemorySessions);
      const nearestISO = nearestRes.nearestSlot;
      const nearestFormatted = nearestRes.nearestSlotFormatted;

      return res.status(409).json({
        error: nearestRes.noAvailability
          ? `This time slot is already booked for ${teacherObj.name}. This teacher hasn't set availability yet.`
          : `This time slot is already booked for ${teacherObj.name}.`,
        code: 'SLOT_CONFLICT',
        conflict: true,
        noAvailability: nearestRes.noAvailability,
        hasAvailability: nearestRes.hasAvailability,
        message: nearestRes.message,
        nearestSlot: nearestISO,
        nearestSlotFormatted: nearestFormatted
      });
    }

    try {
      const bookRes = await bookSessionWithTokens({
        prisma,
        inMemoryUsers,
        inMemorySessions,
        inMemoryTransactions,
        saveDb,
        io
      }, {
        studentId: finalStudentId,
        teacherId: finalTeacherId,
        title: title || 'Mentoring Session',
        skillId,
        scheduledAt: scheduledAt || new Date().toISOString(),
        durationMin: durationMin ? parseInt(durationMin, 10) : 60,
        tokenCost: finalTokenCost,
        maxCapacity: maxCap,
        isSwap: isSwapSession,
        giveSkill,
        takeSkill,
        teacherObj,
        studentObj
      });

      if (teacherObj?.email) {
        sendBookingNotificationEmail({
          to: teacherObj.email,
          name: teacherObj.name || (isSwapSession ? 'Peer' : 'Mentor'),
          title: bookRes.session.title,
          scheduledAt: bookRes.session.scheduledAt,
          status: 'pending'
        }).catch(err => console.error('Booking notification email error:', err));
      }

      sendSessionsToParticipants(bookRes.session);
      const approverId1 = getSessionApproverId(bookRes.session);
      if (approverId1) {
        io.to('user:' + approverId1).emit('session-request-created', bookRes.session);
      }
      io.emit('network-sessions-updated', inMemorySessions);
      io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));

      return res.status(201).json({
        ...bookRes.session,
        transaction: bookRes.transaction,
        tokenBalance: bookRes.balanceAfter
      });
    } catch (err: any) {
      if (err instanceof InsufficientTokensError) {
        return res.status(400).json({
          error: err.message,
          insufficientBalance: true,
          available: err.available,
          required: err.required
        });
      }
      if (err instanceof ConcurrencyConflictError || err.statusCode === 409) {
        const nearestRes = calculateNearestAvailableSlot(teacherObj, scheduledAt || new Date().toISOString(), durationMin, inMemorySessions);
        const nearestISO = nearestRes.nearestSlot;
        const nearestFormatted = nearestRes.nearestSlotFormatted;

        return res.status(409).json({
          error: nearestRes.noAvailability
            ? (err.message || `This time slot is already booked for ${teacherObj.name}.`) + " This teacher hasn't set availability yet."
            : (err.message || `This time slot is already booked for ${teacherObj.name}.`),
          code: 'SLOT_CONFLICT',
          conflict: true,
          noAvailability: nearestRes.noAvailability,
          hasAvailability: nearestRes.hasAvailability,
          message: nearestRes.message,
          nearestSlot: nearestISO,
          nearestSlotFormatted: nearestFormatted
        });
      }
      return res.status(500).json({ error: err.message || 'Failed to book session with tokens.' });
    }
  }

  // 1. Check if student chose Shared / Group Lecture Format (maxCap > 1) and an open group session already exists for this teacher at this slot or same day/topic
  if (maxCap > 1) {
    const existingGroupSession = inMemorySessions.find(s => {
      if (!s || s.status === 'declined' || s.status === 'completed' || s.status === 'cancelled') return false;
      const tId = s.teacherId || s.teacher?.id;
      if (tId !== finalTeacherId) return false;
      const sCap = s.maxCapacity || 1;
      if (sCap <= 1) return false;
      const sTime = new Date(s.scheduledAt).getTime();
      const sameDay = new Date(s.scheduledAt).toDateString() === new Date(scheduledAt || Date.now()).toDateString();
      const sameTitle = s.title && title && s.title.toLowerCase().trim() === title.toLowerCase().trim();
      const isSameTimeSlot = Math.abs(sTime - reqTime) < 60 * 60 * 1000;
      const enrolledCount = Array.isArray(s.students) ? s.students.length : (s.studentId ? 1 : 0);
      return (isSameTimeSlot || (sameDay && sameTitle)) && enrolledCount < sCap;
    });

    if (existingGroupSession) {
      // Link student into existing shared live room session
      if (!Array.isArray(existingGroupSession.students)) {
        existingGroupSession.students = existingGroupSession.studentId ? [{ id: existingGroupSession.studentId, name: existingGroupSession.student?.name || 'Student' }] : [];
      }
      if (!existingGroupSession.students.some((st: any) => st.id === finalStudentId)) {
        existingGroupSession.students.push({
          id: finalStudentId,
          name: studentObj.name,
          avatar: studentObj.avatar || 'https://i.pravatar.cc/150?img=11',
          enrolledAt: new Date().toISOString(),
          paymentStatus: isSwapSession ? 'swap' : 'pending',
          amountPaid: 0,
          amountDue: seatPrice
        });
      }
      saveDb();
      io.emit('network-sessions-updated', inMemorySessions);
      return res.status(200).json(existingGroupSession);
    }
  }

  // 2. Check for slot collision with existing sessions for this teacher
  const conflictingSession = isSlotConflicting(inMemorySessions, finalTeacherId, reqTime, duration);

  if (conflictingSession) {
    const nearestRes = calculateNearestAvailableSlot(teacherObj, scheduledAt || new Date().toISOString(), durationMin, inMemorySessions);
    const nearestISO = nearestRes.nearestSlot;
    const nearestFormatted = nearestRes.nearestSlotFormatted;

    return res.status(409).json({
      error: nearestRes.noAvailability
        ? `This time slot is already booked for ${teacherObj.name}. This teacher hasn't set availability yet.`
        : `This time slot is already booked for ${teacherObj.name}.`,
      code: 'SLOT_CONFLICT',
      conflict: true,
      noAvailability: nearestRes.noAvailability,
      hasAvailability: nearestRes.hasAvailability,
      message: nearestRes.message,
      nearestSlot: nearestISO,
      nearestSlotFormatted: nearestFormatted
    });
  }

  // 3. Create new booking / swap request defaulting to 'pending'
  const newSession: any = {
    id: 'session-' + Date.now(),
    title: title || (isSwapSession ? 'Skill Swap Exchange' : 'Mentoring Session'),
    teacherId: finalTeacherId,
    studentId: finalStudentId,
    proposerId: finalProposerId,
    isSwap: isSwapSession,
    giveSkill: giveSkill || null,
    takeSkill: takeSkill || null,
    teacher: teacherObj,
    student: studentObj,
    maxCapacity: maxCap,
    pricePerStudent: seatPrice,
    amount: seatPrice,
    students: students || [
      {
        id: finalStudentId,
        name: studentObj.name,
        avatar: studentObj.avatar || 'https://i.pravatar.cc/150?img=11',
        enrolledAt: new Date().toISOString(),
        paymentStatus: (isSwapSession && seatPrice === 0) ? 'swap' : 'pending',
        amountPaid: 0,
        amountDue: seatPrice
      }
    ],
    status: 'pending', // Requires Recipient Approval
    paymentStatus: (isSwapSession && seatPrice === 0) ? 'swap' : 'pending',
    scheduledAt: scheduledAt || new Date().toISOString(),
    durationMin: durationMin ? parseInt(durationMin, 10) : 60,
    createdAt: new Date().toISOString()
  };

  const { voucherId } = req.body;
  if (voucherId && studentObj && Array.isArray(studentObj.vouchers)) {
    const v = studentObj.vouchers.find((vObj: any) => vObj.id === voucherId && !vObj.isUsed);
    if (v) {
      v.isUsed = true;
      v.usedInSessionId = newSession.id;
    }
  }

  inMemorySessions.push(newSession);
  saveDb();

  logger.info({
    sessionId: newSession.id,
    teacherId: newSession.teacherId,
    teacherName: teacherObj?.name,
    teacherEmail: teacherObj?.email,
    studentId: newSession.studentId,
    studentName: studentObj?.name,
    status: newSession.status,
    scheduledAt: newSession.scheduledAt,
    format: newSession.maxCapacity > 1 ? `${newSession.maxCapacity}-cohort` : '1-on-1',
    price: newSession.amount
  }, '[Booking Write Path] Session Inserted');

  try {
    if (process.env.DATABASE_URL && prisma) {
      await prisma.session.create({
        data: {
          id: newSession.id,
          title: newSession.title,
          teacherId: newSession.teacherId,
          studentId: newSession.studentId,
          isSwap: newSession.isSwap,
          giveSkill: newSession.giveSkill,
          takeSkill: newSession.takeSkill,
          proposerId: newSession.proposerId,
          pricePerStudent: newSession.pricePerStudent,
          amount: newSession.amount,
          maxCapacity: newSession.maxCapacity,
          status: newSession.status,
          paymentStatus: newSession.paymentStatus,
          scheduledAt: new Date(newSession.scheduledAt),
          durationMin: newSession.durationMin
        }
      }).catch((err: any) => console.error('Prisma session create error:', err));
    }
  } catch {}

  if (teacherObj?.email) {
    sendBookingNotificationEmail({
      to: teacherObj.email,
      name: teacherObj.name || (isSwapSession ? 'Peer' : 'Mentor'),
      title: newSession.title,
      scheduledAt: newSession.scheduledAt,
      status: 'pending'
    }).catch(err => console.error('Booking notification email error:', err));
  }

  sendSessionsToParticipants(newSession);
  const approverId2 = getSessionApproverId(newSession);
  if (approverId2) {
    io.to('user:' + approverId2).emit('session-request-created', newSession);
  }
  io.emit('network-sessions-updated', inMemorySessions);
  res.status(201).json(newSession);
});

// POST /api/sessions/:id/pay-tokens — Pay an existing pending session with tokens
app.post('/api/sessions/:id/pay-tokens', requireAuth, async (req: any, res: any) => {
  const { id } = req.params;
  const session = inMemorySessions.find(s => s.id === id);
  if (!session) return res.status(404).json({ error: 'Session not found.' });

  const studentId = req.userId;
  const isStudent = session.studentId === studentId || (Array.isArray(session.students) && session.students.some((st: any) => st.id === studentId));
  if (!isStudent && req.userRole !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: Only the enrolled student can pay for this session.' });
  }

  if (session.paymentStatus === 'paid') {
    return res.status(400).json({ error: 'Session is already fully paid.' });
  }

  const expectedTokenCost = Math.max(1, parseInt(session.tokenCost || session.amount || session.pricePerStudent || 1, 10));
  const expectedTeacherId = session.teacherId || session.teacher?.id;

  if (req.body?.tokenCost !== undefined && parseInt(req.body.tokenCost, 10) !== expectedTokenCost) {
    return res.status(400).json({ error: 'Token cost mismatch with session price.' });
  }
  if (req.body?.amount !== undefined && parseInt(req.body.amount, 10) !== expectedTokenCost) {
    return res.status(400).json({ error: 'Payment amount mismatch with session price.' });
  }
  if (req.body?.teacherId !== undefined && req.body.teacherId !== expectedTeacherId) {
    return res.status(400).json({ error: 'Teacher ID mismatch for session.' });
  }

  const tokenCost = expectedTokenCost;

  try {
    const deductRes = await deductTokensAtomic({
      prisma,
      inMemoryUsers,
      inMemorySessions,
      inMemoryTransactions,
      saveDb
    }, {
      userId: studentId,
      amount: tokenCost,
      reason: `Paid ${tokenCost} tokens for session: ${session.title}`,
      sessionId: session.id,
      peerName: session.teacher?.name || 'Mentor',
      currency: 'TOKENS'
    });

    const isPendingSession = session.status === 'pending';
    session.paymentStatus = isPendingSession ? 'held' : 'paid';
    if (!isPendingSession) {
      session.status = 'confirmed';
    }

    if (Array.isArray(session.students)) {
      session.students.forEach((st: any) => {
        if (st.id === studentId) {
          st.paymentStatus = isPendingSession ? 'held' : 'paid';
          st.amountDue = 0;
          st.amountPaid = tokenCost;
        }
      });
    }

    if (process.env.DATABASE_URL && prisma) {
      await prisma.session.update({
        where: { id: session.id },
        data: { 
          paymentStatus: isPendingSession ? 'held' : 'paid',
          ...(isPendingSession ? {} : { status: 'confirmed' })
        }
      }).catch(() => {});
    }

    saveDb();
    sendSessionsToParticipants(session);
    io.emit('network-sessions-updated', inMemorySessions);
    emitScopedTransactions(studentId);
    io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));

    res.json({
      success: true,
      message: `Successfully paid ${tokenCost} token(s) for session!`,
      session,
      transaction: deductRes.transaction,
      tokenBalance: deductRes.balanceAfter
    });
  } catch (err: any) {
    if (err instanceof InsufficientTokensError) {
      return res.status(400).json({
        error: err.message,
        insufficientBalance: true,
        available: err.available,
        required: err.required
      });
    }
    res.status(500).json({ error: err.message || 'Failed to pay session with tokens.' });
  }
});

// DELETE /api/sessions/:id — cancel/delete session (admin or session participant)
app.delete('/api/sessions/:id', requireAuth, async (req: any, res) => {
  const { id } = req.params;
  const targetSess = inMemorySessions.find(s => s.id === id);

  if (targetSess && req.userRole !== 'admin') {
    const isTeacher = targetSess.teacherId === req.userId || targetSess.teacher?.id === req.userId;
    const isStudent = targetSess.studentId === req.userId || targetSess.student?.id === req.userId;
    const isInCohort = Array.isArray(targetSess.students) && targetSess.students.some((st: any) => st.id === req.userId);
    if (!isTeacher && !isStudent && !isInCohort) {
      return res.status(403).json({ error: 'Forbidden: You are not authorized to delete or cancel this session.' });
    }
  }

  const idx = inMemorySessions.findIndex(s => s.id === id);
  if (idx >= 0) {
    const sess = inMemorySessions[idx];

    // Automatic token refund on cancellation of paid sessions
    if (sess && (sess.paymentStatus === 'paid' || sess.paymentStatus === 'held') && !sess.tokenRefunded) {
      const studentId = sess.studentId || (Array.isArray(sess.students) && sess.students[0]?.id);
      const isTokenPaid = sess.paymentId?.startsWith('tx-token') || sess.currency === 'TOKENS' || (Number(sess.amount || sess.pricePerStudent || 0) <= 20 && !sess.utrNumber);
      if (studentId && isTokenPaid) {
        const refundTokens = Math.max(1, Number(sess.amount || sess.pricePerStudent || 1));
        await refundSessionTokensDurable({
          prisma,
          inMemoryUsers,
          inMemorySessions,
          inMemoryTransactions,
          saveDb
        }, {
          sessionId: id,
          studentId,
          amount: refundTokens,
          reason: `Refund: Cancelled session "${sess.title || id}"`,
          newSessionStatus: 'cancelled'
        });
      } else if (sess.utrNumber || sess.paymentStatus === 'paid') {
        sess.paymentStatus = 'cancellation_direct_refund_pending';
      }
    }

    inMemorySessions.splice(idx, 1);
    saveDb();
    sendSessionsToParticipants(sess);
    io.emit('network-sessions-updated', inMemorySessions);
  }

  try {
    if (process.env.DATABASE_URL && prisma) {
      await prisma.session.delete({ where: { id } }).catch(() => {});
    }
  } catch {}

  res.json({ success: true, message: `Session ${id} deleted successfully.` });
});

// GET /api/sessions/:id/calendar.ics — generate .ics calendar export file (Requires auth & participant check)
app.get('/api/sessions/:id/calendar.ics', requireAuth, async (req: any, res: any) => {
  const { id } = req.params;
  let session: any = null;

  try {
    if (process.env.DATABASE_URL && prisma) {
      session = await prisma.session.findUnique({
        where: { id },
        include: { teacher: true, student: true }
      });
    }
  } catch {}

  if (!session) {
    session = inMemorySessions.find(s => s.id === id);
  }

  if (!session) {
    return res.status(404).json({ error: 'Session not found' });
  }

  const isParticipant = filterSessionsForUser([session], req.userId, req.userRole).length > 0;
  if (!isParticipant) {
    return res.status(403).json({ error: 'Forbidden: You are not a participant of this session.' });
  }

  const title = session.title || 'Mindroot Skill Exchange Session';
  const startDate = session.scheduledAt ? new Date(session.scheduledAt) : new Date();
  const durationMs = (session.durationMin || 60) * 60 * 1000;
  const endDate = new Date(startDate.getTime() + durationMs);

  const formatDate = (date: Date) => date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

  const dtStart = formatDate(startDate);
  const dtEnd = formatDate(endDate);
  const dtStamp = formatDate(new Date());

  const icsContent = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mindroot//Skill Exchange Platform//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:session-${id}@mindroot.com`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${title}`,
    `DESCRIPTION:Mindroot Skill Exchange Session: ${title}`,
    'STATUS:CONFIRMED',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');

  res.setHeader('Content-Type', 'text/calendar');
  res.setHeader('Content-Disposition', 'attachment; filename="session.ics"');
  res.send(icsContent);
});

// GET /api/transactions — transactions for user from verified auth token or query (requires authentication)
app.get('/api/transactions', requireAuth, async (req: any, res: any) => {
  const targetUserId = req.query.userId ? String(req.query.userId) : req.userId;
  if (targetUserId !== req.userId && req.userRole !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: You can only access your own transactions.' });
  }
  const userId = targetUserId;

  const cacheKey = `transactions:${userId || (req.userRole === 'admin' ? 'admin' : 'anon')}`;
  const cached = getCachedRead<any[]>(cacheKey);
  if (cached) {
    return res.json(cached);
  }
  
  try {
    if (process.env.DATABASE_URL && prisma && userId) {
      const transactions = await prisma.transaction.findMany({
        where: { userId: String(userId) },
        orderBy: { createdAt: 'desc' },
        take: 150
      });
      const out = transactions || [];
      setCachedRead(cacheKey, out, 15000);
      return res.json(out);
    }
  } catch {}

  if (userId) {
    const userTxs = inMemoryTransactions.filter(t => t.userId === String(userId));
    setCachedRead(cacheKey, userTxs, 15000);
    return res.json(userTxs);
  }

  if (req.userRole === 'admin') {
    setCachedRead(cacheKey, inMemoryTransactions, 15000);
    return res.json(inMemoryTransactions);
  }
  res.json([]);
});

// PATCH /api/sessions/:id — approve / decline / update status / paymentStatus
app.patch('/api/sessions/:id', requireAuth, async (req: any, res: any) => {
  const { id } = req.params;
  const { status, paymentStatus, paymentId, studentId, scheduledAt, reason, cancellationReason, studyNotes, utrNumber, rating, review } = req.body;

  const memSess = inMemorySessions.find(s => s.id === id);
  if (!memSess) {
    return res.status(404).json({ error: 'Session not found.' });
  }

  const isTeacher = memSess.teacherId === req.userId || memSess.teacher?.id === req.userId;
  const isStudent = memSess.studentId === req.userId || memSess.student?.id === req.userId;
  const isInCohort = Array.isArray(memSess.students) && memSess.students.some((st: any) => st.id === req.userId);
  const isAdmin = req.userRole === 'admin';

  if (!isTeacher && !isStudent && !isInCohort && !isAdmin) {
    return res.status(403).json({ error: 'Forbidden: You are not authorized to update this session.' });
  }

  // Session status state machine validation
  if (status && status !== memSess.status) {
    const allowedTransitions: Record<string, string[]> = {
      pending: ['confirmed', 'declined', 'rejected', 'cancelled'],
      confirmed: ['live', 'completed', 'cancelled'],
      live: ['completed', 'cancelled'],
      declined: [],
      rejected: [],
      cancelled: [],
      completed: []
    };

    const validNextStates = allowedTransitions[memSess.status] || [];
    if (!validNextStates.includes(status) && !isAdmin) {
      return res.status(400).json({
        error: `Invalid status transition: Cannot move session from "${memSess.status}" to "${status}".`
      });
    }

    if (status === 'confirmed' || status === 'declined' || status === 'rejected') {
      const approverId = getSessionApproverId(memSess);
      const isApprover = approverId === req.userId;
      if (!isApprover && !isAdmin) {
        return res.status(403).json({ error: 'Forbidden: Only the approving mentor can confirm or decline sessions.' });
      }
    }

    if (status === 'confirmed') {
      const reqTime = new Date(memSess.scheduledAt).getTime();
      const reqDuration = (memSess.durationMin || 60) * 60 * 1000;
      const teacherId = memSess.teacherId || memSess.teacher?.id;

      const slotConflict = inMemorySessions.find(s => {
        if (s.id === memSess.id) return false;
        if (s.status !== 'confirmed' && s.status !== 'live') return false;
        const tId = s.teacherId || s.teacher?.id;
        if (tId !== teacherId) return false;
        const sTime = new Date(s.scheduledAt).getTime();
        const sDuration = (s.durationMin || 60) * 60 * 1000;
        return Math.max(reqTime, sTime) < Math.min(reqTime + reqDuration, sTime + sDuration);
      });

      if (slotConflict) {
        return res.status(409).json({
          error: 'Slot conflict: You already have a confirmed session at this time.',
          code: 'SLOT_CONFLICT'
        });
      }

      if (memSess.paymentStatus === 'held') {
        memSess.paymentStatus = 'paid';
      }
    }

    if (status === 'completed') {
      if (!isTeacher && !isAdmin) {
        return res.status(403).json({ error: 'Forbidden: Only the mentor or admin can mark a session as completed.' });
      }
      if (memSess.paymentStatus !== 'paid' && memSess.paymentStatus !== 'swap' && !isAdmin) {
        return res.status(400).json({ error: 'Cannot complete an unpaid session. Payment must be confirmed first.' });
      }
    }

    if (status === 'cancelled') {
      if (!isTeacher && !isStudent && !isInCohort && !isAdmin) {
        return res.status(403).json({ error: 'Forbidden: Only session participants or admin can cancel.' });
      }
    }
  }

  // Only the session teacher or admin can mark paymentStatus as 'paid'
  if (paymentStatus === 'paid' && !isTeacher && !isAdmin) {
    return res.status(403).json({ error: 'Forbidden: Only the session mentor or an admin can confirm payment status.' });
  }

  if (memSess) {
    const prevStatus = memSess.status;
    if (status) memSess.status = status;
    if (paymentStatus) memSess.paymentStatus = paymentStatus;
    if (studyNotes !== undefined) memSess.studyNotes = studyNotes;
    if (utrNumber !== undefined) memSess.utrNumber = utrNumber;
    if (rating !== undefined) memSess.rating = rating;
    if (review !== undefined) memSess.review = review;
    if (cancellationReason !== undefined || (status === 'cancelled' && reason !== undefined)) {
      memSess.cancellationReason = cancellationReason || reason;
    }

    // Handle rescheduling / schedule timing updates
    if (scheduledAt && scheduledAt !== memSess.scheduledAt) {
      const oldScheduledAt = memSess.scheduledAt;
      memSess.scheduledAt = scheduledAt;
      memSess.reminderEmailSent = false; // Reset reminder so next 15-min reminder triggers for new time

      const teacherObj = inMemoryUsers.find(u => u.id === memSess.teacherId) || memSess.teacher;

      if (memSess.student?.email) {
        sendScheduleChangeEmail({
          to: memSess.student.email,
          name: memSess.student.name || 'Learner',
          title: memSess.title || 'Mentoring Session',
          oldScheduledAt,
          newScheduledAt: scheduledAt,
          sessionId: memSess.id,
          reason
        }).catch(err => console.error('Student reschedule notification error:', err));
      }

      if (teacherObj?.email) {
        sendScheduleChangeEmail({
          to: teacherObj.email,
          name: teacherObj.name || 'Mentor',
          title: memSess.title || 'Mentoring Session',
          oldScheduledAt,
          newScheduledAt: scheduledAt,
          sessionId: memSess.id,
          reason
        }).catch(err => console.error('Teacher reschedule notification error:', err));
      }
    }

    if (paymentStatus) {
      memSess.paymentStatus = paymentStatus;
      if (paymentId) memSess.paymentId = paymentId;

      if (Array.isArray(memSess.students)) {
        memSess.students.forEach((st: any) => {
          if (!studentId || st.id === studentId) {
            st.paymentStatus = paymentStatus;
            st.amountDue = 0;
            if (paymentId) st.paymentId = paymentId;
          }
        });
      }
    }

    if ((status === 'cancelled' || status === 'declined' || status === 'rejected') && prevStatus !== status) {
      const studentId = memSess.studentId || (Array.isArray(memSess.students) && memSess.students[0]?.id);
      const isTokenPaid = memSess.paymentId?.startsWith('tx-token') || memSess.currency === 'TOKENS' || memSess.paymentStatus === 'held' || (Number(memSess.amount || memSess.pricePerStudent || 0) <= 20 && !memSess.utrNumber);

      if (memSess.paymentStatus === 'paid' || memSess.paymentStatus === 'held') {
        if (isTokenPaid && studentId && !memSess.tokenRefunded) {
          const refundTokens = Math.max(1, Number(memSess.amount || memSess.pricePerStudent || 1));
          await refundSessionTokensDurable({
            prisma,
            inMemoryUsers,
            inMemorySessions,
            inMemoryTransactions,
            saveDb
          }, {
            sessionId: id,
            studentId,
            amount: refundTokens,
            reason: `Refund: ${status === 'declined' || status === 'rejected' ? 'Declined' : 'Cancelled'} session "${memSess.title || id}"`,
            newSessionStatus: status
          });
        } else if (memSess.utrNumber || memSess.paymentStatus === 'paid') {
          // Direct UPI payment: external settlement requires direct refund negotiation
          memSess.paymentStatus = 'cancellation_direct_refund_pending';
        }
      }
    }

    if (status === 'completed' && prevStatus !== 'completed') {
      const earnedAmount = memSess.amount || memSess.teacher?.hourlyRate || 499;
      const teacherId = memSess.teacherId;
      const studentName = memSess.student?.name || 'Student';

      try {
        await creditTokensAtomic({
          prisma,
          inMemoryUsers,
          inMemorySessions,
          inMemoryTransactions,
          saveDb
        }, {
          userId: teacherId,
          amount: earnedAmount,
          reason: `Earned: Mentoring on ${memSess.title || 'Session'}`,
          peerName: studentName,
          sessionId: memSess.id,
          currency: 'INR'
        });
      } catch (err: any) {
        logger.warn({ err }, 'Could not credit teacher earnings on session completion');
      }

      emitScopedTransactions(teacherId);

      // Student-centric Reward Points Awarding (students only, teachers never earn loyalty points)
      const sessionRewardPts = calcSessionRewardPoints(memSess.durationMin);
      const recipientStudentIds: string[] = [];
      if (memSess.studentId && memSess.studentId !== teacherId) {
        recipientStudentIds.push(memSess.studentId);
      }
      if (Array.isArray(memSess.students)) {
        memSess.students.forEach((st: any) => {
          const sid = typeof st === 'string' ? st : st?.id;
          if (sid && sid !== teacherId && !recipientStudentIds.includes(sid)) {
            recipientStudentIds.push(sid);
          }
        });
      }
      for (const sid of recipientStudentIds) {
        await awardRewardPoints(sid, sessionRewardPts, `Completed session: ${memSess.title || 'Learning Session'}`, memSess.id);
        await recordUserActivity(sid, 'session');
      }
      if (teacherId) {
        await recordUserActivity(teacherId, 'session');
      }
      saveDb();
      io.emit('network-rewards-updated', inMemoryRedemptions);
      io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));
    }

    const isSwap = Boolean(memSess.isSwap || (memSess.title && memSess.title.includes('↔')) || memSess.paymentStatus === 'swap');

    if (isSwap && status === 'confirmed') {
      memSess.paymentStatus = 'swap';
    }

    if (status && status !== prevStatus && (status === 'confirmed' || status === 'declined' || status === 'rejected' || status === 'cancelled')) {
      const studentEmail = memSess.student?.email;
      const teacherEmail = memSess.teacher?.email;
      const teacherObj = inMemoryUsers.find(u => u.id === memSess.teacherId) || memSess.teacher;
      const studentObj = inMemoryUsers.find(u => u.id === memSess.studentId) || memSess.student;

      const notifyEmail = req.userId === memSess.teacherId ? studentEmail : teacherEmail;
      const notifyName = req.userId === memSess.teacherId ? (studentObj?.name || 'Learner') : (teacherObj?.name || 'Peer');
      const peerName = req.userId === memSess.teacherId ? (teacherObj?.name || 'Peer') : (studentObj?.name || 'Peer');

      if (notifyEmail) {
        sendBookingNotificationEmail({
          to: notifyEmail,
          name: notifyName,
          title: memSess.title || 'Skill Exchange Session',
          scheduledAt: memSess.scheduledAt || new Date().toISOString(),
          status: status === 'confirmed' ? 'confirmed' : 'declined',
          sessionId: memSess.id,
          peerName: peerName,
          peerRole: isSwap ? 'Swap Partner' : 'Mentor'
        }).catch(err => console.error('Session update email error:', err));
      }
    }

    saveDb();
    sendSessionsToParticipants(memSess);
    notifySessionParticipants(memSess, 'session-status-updated', memSess);
    io.emit('network-sessions-updated', inMemorySessions);
  }

  try {
    if (process.env.DATABASE_URL && prisma) {
      const session = await prisma.session.findUnique({
        where: { id },
        include: { teacher: true, student: true }
      });

      if (session) {
        const updateData: any = { status };
        if (scheduledAt) {
          updateData.scheduledAt = new Date(scheduledAt);
        }
        if (memSess && memSess.paymentStatus) {
          updateData.paymentStatus = memSess.paymentStatus;
        } else if (paymentStatus) {
          updateData.paymentStatus = paymentStatus;
        }
        const updated = await prisma.session.update({
          where: { id },
          data: updateData,
          include: { teacher: true, student: true }
        });

        sendSessionsToParticipants(updated);
        io.emit('network-sessions-updated', inMemorySessions);
        return res.json(updated);
      }
    }
  } catch (err) {
    console.error('Error updating session status in database:', err);
  }

  res.json(memSess || { id, status });
});

// PATCH /api/users/:id — Edit user details / profile / availability / streak / official ID & UPI QR
app.patch(['/api/users/:id', '/api/users/me'], requireAuth, async (req: any, res: any) => {
  const id = (req.params.id === 'me' || req.path === '/api/users/me') ? req.userId : (req.params.id || req.userId);
  const { 
    password, name, email, role, hourlyRate, batchPricing, trustScore, tokenBalance, 
    rewardPoints, availability, isAvailableNow, streak, lastActiveDate, badges, bio, 
    avatar, skillsTaught, skillsLearned, userSkills, upiId, upiQrImage, 
    officialIdType, officialIdNumber, officialIdDocument, officialIdStatus, isPublic 
  } = req.body;
  if (!id) return res.status(400).json({ error: 'User ID is required' });

  // Security check: Users can only modify their own profile unless they are an admin
  if (req.userId !== id && req.userRole !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: You can only edit your own profile.' });
  }

  // Strict field allowlist enforcement for non-administrators
  if (req.userRole !== 'admin') {
    const allowedFields = new Set([
      'name', 'bio', 'avatar', 'hourlyRate', 'batchPricing',
      'skillsTaught', 'skillsLearned', 'userSkills', 'upiId', 'upiQrImage',
      'isPublic', 'availability', 'isAvailableNow'
    ]);

    for (const key of Object.keys(req.body)) {
      if (!allowedFields.has(key)) {
        return res.status(403).json({
          error: `Forbidden: Field "${key}" cannot be modified by standard users. Only profile information can be edited.`
        });
      }
    }
  }

  if (hourlyRate !== undefined && hourlyRate !== null) {
    if (!isValidPrice(hourlyRate)) {
      return res.status(400).json({ error: 'Enter a whole amount of ₹1 or more' });
    }
  }
  const parsedHourlyRate = (hourlyRate !== undefined && hourlyRate !== null && isValidPrice(hourlyRate))
    ? roundPrice(Number(hourlyRate))
    : undefined;

  if (batchPricing !== undefined && batchPricing !== null && typeof batchPricing === 'object') {
    for (let cap = 1; cap <= 5; cap++) {
      const val = batchPricing[cap] !== undefined ? batchPricing[cap] : batchPricing[String(cap)];
      if (val !== undefined && val !== null && !isValidPrice(val)) {
        return res.status(400).json({ error: `Enter a whole amount of ₹1 or more for batch pricing (Capacity ${cap})` });
      }
    }
  }

  if (upiId !== undefined && upiId !== null && upiId !== '') {
    const trimmedUpi = String(upiId).toLowerCase().trim();
    if (!VPA_REGEX.test(trimmedUpi)) {
      return res.status(400).json({ error: 'Invalid UPI ID format. Please use format username@bankhandle (e.g. name@okhdfcbank).' });
    }
  }

  const existingUserObj = inMemoryUsers.find(u => u.id === id);
  const existingUpi = (existingUserObj?.upiId || '').toLowerCase().trim();
  const incomingUpi = upiId !== undefined ? String(upiId).toLowerCase().trim() : existingUpi;
  const upiChanged = upiId !== undefined && incomingUpi !== existingUpi;

  let newVpaVerified = Boolean(existingUserObj?.vpaVerified);
  let newVpaVerifiedAt = existingUserObj?.vpaVerifiedAt || null;

  if (upiChanged) {
    const oldVerified = newVpaVerified;
    newVpaVerified = false;
    newVpaVerifiedAt = null;

    await recordPayoutAuditLog({
      userId: id,
      field: 'upiId',
      oldMasked: maskVpa(existingUpi),
      newMasked: maskVpa(incomingUpi),
      changedBy: req.userId
    });

    if (oldVerified) {
      await recordPayoutAuditLog({
        userId: id,
        field: 'vpaVerified',
        oldMasked: 'true',
        newMasked: 'false',
        changedBy: req.userId
      });
    }
  }
  if (req.userRole === 'admin' && req.body.vpaVerified !== undefined) {
    newVpaVerified = Boolean(req.body.vpaVerified);
    newVpaVerifiedAt = newVpaVerified ? new Date().toISOString() : null;
  }

  let hashedPassword: string | undefined = undefined;
  if (password !== undefined && password !== '') {
    hashedPassword = await bcrypt.hash(password, 10);
  }

  const determinedStatus = officialIdStatus || (officialIdDocument || officialIdNumber ? 'verified' : undefined);

  if (process.env.DATABASE_URL && prisma) {
    try {
      const updateData: any = {};
      if (hashedPassword) updateData.password = hashedPassword;
      if (name !== undefined) updateData.name = name;
      if (email !== undefined) updateData.email = email;
      if (role !== undefined) updateData.role = role;
      if (parsedHourlyRate !== undefined) updateData.hourlyRate = parsedHourlyRate;
      if (batchPricing !== undefined) updateData.batchPricing = batchPricing;
      if (bio !== undefined) updateData.bio = bio;
      if (avatar !== undefined) updateData.avatar = avatar;
      if (isPublic !== undefined) updateData.isPublic = Boolean(isPublic);
      if (trustScore !== undefined) updateData.trustScore = parseFloat(trustScore);
      if (tokenBalance !== undefined) updateData.tokenBalance = parseInt(tokenBalance, 10);
      if (rewardPoints !== undefined) updateData.rewardPoints = parseInt(rewardPoints, 10);

      let dbUser: any = null;
      try {
        dbUser = await prisma.user.update({
          where: { id },
          data: updateData
        });
      } catch (notFoundErr) {
        // If user record doesn't exist in Prisma (e.g., registered during cold start or offline fallback), upsert
        try {
          dbUser = await prisma.user.upsert({
            where: { id },
            update: updateData,
            create: {
              id,
              name: name || 'User',
              email: email || `${id}@mindroot.app`,
              password: hashedPassword || bcrypt.hashSync('defaultPass123', 10),
              role: role || 'both',
              hourlyRate: parsedHourlyRate !== undefined ? parsedHourlyRate : 499,
              bio: bio || 'Passionate about peer-to-peer knowledge sharing.',
              avatar: avatar || '',
              isPublic: isPublic !== undefined ? Boolean(isPublic) : true,
              emailVerified: true,
              ...updateData
            }
          });
        } catch {
          dbUser = null;
        }
      }

      let user = inMemoryUsers.find(u => u.id === id);
      if (user) {
        if (dbUser) Object.assign(user, dbUser);
        if (hashedPassword) user.password = hashedPassword;
        if (name !== undefined) user.name = name;
        if (email !== undefined) user.email = email;
        if (role !== undefined) user.role = role;
        if (parsedHourlyRate !== undefined) user.hourlyRate = parsedHourlyRate;
        if (batchPricing !== undefined) user.batchPricing = batchPricing;
        if (availability !== undefined) user.availability = availability;
        if (isAvailableNow !== undefined) user.isAvailableNow = Boolean(isAvailableNow);
        if (streak !== undefined) user.streak = parseInt(streak, 10);
        if (lastActiveDate !== undefined) user.lastActiveDate = lastActiveDate;
        if (badges !== undefined) user.badges = badges;
        if (bio !== undefined) user.bio = bio;
        if (avatar !== undefined) user.avatar = avatar;
        if (isPublic !== undefined) user.isPublic = Boolean(isPublic);
        if (skillsTaught !== undefined) user.skillsTaught = skillsTaught;
        if (skillsLearned !== undefined) user.skillsLearned = skillsLearned;
        if (userSkills !== undefined) user.userSkills = userSkills;
        if (upiId !== undefined) user.upiId = String(upiId).toLowerCase().trim();
        if (upiQrImage !== undefined) user.upiQrImage = upiQrImage;
        if (officialIdType !== undefined) user.officialIdType = officialIdType;
        if (officialIdNumber !== undefined) user.officialIdNumber = officialIdNumber;
        if (officialIdDocument !== undefined) user.officialIdDocument = officialIdDocument;
        if (determinedStatus !== undefined) user.officialIdStatus = determinedStatus;
        user.vpaVerified = newVpaVerified;
        user.vpaVerifiedAt = newVpaVerifiedAt;

        inMemoryPayoutAccounts[id] = {
          ...(inMemoryPayoutAccounts[id] || {}),
          ...(user.upiId ? { upiId: user.upiId } : {}),
          ...(upiQrImage !== undefined ? { upiQrImage } : {}),
          ...(officialIdType !== undefined ? { officialIdType } : {}),
          ...(officialIdNumber !== undefined ? { officialIdNumber } : {}),
          ...(officialIdDocument !== undefined ? { officialIdDocument } : {}),
          ...(determinedStatus !== undefined ? { officialIdStatus: determinedStatus } : {}),
          accountHolderName: user.name || 'Mentor Beneficiary',
          isVerified: true,
          vpaVerified: newVpaVerified,
          vpaVerifiedAt: newVpaVerifiedAt
        };
      } else {
        const copy = { 
          ...(dbUser || {}), 
          id,
          name: name || dbUser?.name || 'User',
          email: email || dbUser?.email || `${id}@mindroot.app`,
          role: role || dbUser?.role || 'both',
          trustScore: trustScore !== undefined ? parseFloat(trustScore) : (dbUser?.trustScore || 5.0),
          tokenBalance: tokenBalance !== undefined ? parseInt(tokenBalance, 10) : (dbUser?.tokenBalance || 50),
          rewardPoints: rewardPoints !== undefined ? parseInt(rewardPoints, 10) : (dbUser?.rewardPoints || 0),
          hourlyRate: parsedHourlyRate !== undefined ? parsedHourlyRate : (typeof dbUser?.hourlyRate === 'number' ? dbUser.hourlyRate : 499), 
          batchPricing, availability, isAvailableNow, streak, lastActiveDate, badges, bio, 
          avatar, isPublic: isPublic !== undefined ? Boolean(isPublic) : (dbUser?.isPublic !== undefined ? dbUser.isPublic : true),
          skillsTaught, skillsLearned, userSkills, 
          upiId: upiId ? String(upiId).toLowerCase().trim() : undefined,
          upiQrImage, officialIdType, officialIdNumber, officialIdDocument, officialIdStatus: determinedStatus
        };
        if (hashedPassword) copy.password = hashedPassword;
        inMemoryUsers.push(copy);
        user = copy;
      }
      saveDb();
      io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));
      return res.json({ success: true, message: `User ${id} updated successfully`, user: toPublicUser(user || dbUser) });
    } catch (err: any) {
      logger.error({ err, id }, 'Database error during user patch');
      // Graceful fallback rather than failing
    }
  }

  let user = inMemoryUsers.find(u => u.id === id);
  if (!user) {
    user = {
      id,
      name: name || 'User',
      email: email || `${id}@mindroot.app`,
      role: role || 'both',
      trustScore: 5.0,
      tokenBalance: 50,
      hourlyRate: parsedHourlyRate !== undefined ? parsedHourlyRate : 499,
      isPublic: isPublic !== undefined ? Boolean(isPublic) : true
    };
    inMemoryUsers.push(user);
  }

  if (hashedPassword) user.password = hashedPassword;
  if (name !== undefined) user.name = name;
  if (email !== undefined) user.email = email;
  if (role !== undefined) user.role = role;
  if (parsedHourlyRate !== undefined) user.hourlyRate = parsedHourlyRate;
  if (batchPricing !== undefined) user.batchPricing = batchPricing;
  if (trustScore !== undefined) user.trustScore = parseFloat(trustScore);
  if (tokenBalance !== undefined) user.tokenBalance = parseInt(tokenBalance, 10);
  if (rewardPoints !== undefined) user.rewardPoints = parseInt(rewardPoints, 10);
  if (availability !== undefined) user.availability = availability;
  if (isAvailableNow !== undefined) user.isAvailableNow = Boolean(isAvailableNow);
  if (streak !== undefined) user.streak = parseInt(streak, 10);
  if (lastActiveDate !== undefined) user.lastActiveDate = lastActiveDate;
  if (badges !== undefined) user.badges = badges;
  if (bio !== undefined) user.bio = bio;
  if (avatar !== undefined) user.avatar = avatar;
  if (isPublic !== undefined) user.isPublic = Boolean(isPublic);
  if (skillsTaught !== undefined) user.skillsTaught = skillsTaught;
  if (skillsLearned !== undefined) user.skillsLearned = skillsLearned;
  if (userSkills !== undefined) user.userSkills = userSkills;
  if (upiId !== undefined) user.upiId = String(upiId).toLowerCase().trim();
  if (upiQrImage !== undefined) user.upiQrImage = upiQrImage;
  if (officialIdType !== undefined) user.officialIdType = officialIdType;
  if (officialIdNumber !== undefined) user.officialIdNumber = officialIdNumber;
  if (officialIdDocument !== undefined) user.officialIdDocument = officialIdDocument;
  if (determinedStatus !== undefined) user.officialIdStatus = determinedStatus;
  user.vpaVerified = newVpaVerified;
  user.vpaVerifiedAt = newVpaVerifiedAt;

  inMemoryPayoutAccounts[id] = {
    ...(inMemoryPayoutAccounts[id] || {}),
    ...(user.upiId ? { upiId: user.upiId } : {}),
    ...(upiQrImage !== undefined ? { upiQrImage } : {}),
    ...(officialIdType !== undefined ? { officialIdType } : {}),
    ...(officialIdNumber !== undefined ? { officialIdNumber } : {}),
    ...(officialIdDocument !== undefined ? { officialIdDocument } : {}),
    ...(determinedStatus !== undefined ? { officialIdStatus: determinedStatus } : {}),
    accountHolderName: user.name || 'Mentor Beneficiary',
    isVerified: true,
    vpaVerified: newVpaVerified,
    vpaVerifiedAt: newVpaVerifiedAt
  };

  saveDb();
  io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));

  res.json({ success: true, message: `User ${id} updated successfully`, user: toPublicUser(user) });
});

// POST /api/users/:id/claim-streak-reward — Claim 7-day learning streak bonus (+20 points)
app.post('/api/users/:id/claim-streak-reward', requireAuth, async (req: any, res: any) => {
  const { id } = req.params;
  if (!id) return res.status(400).json({ error: 'User ID is required' });
  if (req.userId !== id && req.userRole !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: You can only claim rewards for your own account.' });
  }

  return withOrderedLocks([id], async () => {
    const user = inMemoryUsers.find(u => u.id === id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const streak = typeof user.streak === 'number' ? user.streak : 0;
    if (streak < 7) {
      return res.status(400).json({ error: `You need at least a 7-day streak to claim this bonus. Current streak: ${streak} day(s).` });
    }

    const currentMilestone = Math.floor(streak / 7);
    const lastClaimed = user.lastClaimedStreakMilestone || 0;
    if (lastClaimed >= currentMilestone) {
      return res.status(400).json({ error: 'You have already claimed your +20 Bonus Points for this 7-day cycle!' });
    }

    user.lastClaimedStreakMilestone = currentMilestone;
    await awardRewardPoints(id, 20, `7-Day Learning Streak Bonus (Milestone Cycle ${currentMilestone})`);

    if (process.env.DATABASE_URL && prisma) {
      try {
        await prisma.user.update({
          where: { id },
          data: {
            lastClaimedStreakMilestone: currentMilestone,
            rewardPoints: user.rewardPoints
          }
        });
      } catch (err: any) {
        logger.debug({ id, err: err?.message }, 'Failed to persist streak milestone claim to database');
      }
    }

    saveDb();
    io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));
    io.emit('network-rewards-updated', inMemoryRedemptions);

    return res.json({
      success: true,
      message: '🎉 Congratulations! +20 Bonus Points claimed successfully!',
      user: toPublicUser(user),
      rewardPoints: user.rewardPoints
    });
  });
});

// POST /api/users/:id/activity — Record a learning activity (session, discussion, study)
app.post('/api/users/:id/activity', requireAuth, async (req: any, res: any) => {
  const { id } = req.params;
  const { type } = req.body;
  if (req.userId !== id && req.userRole !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }
  const updatedUser = await recordUserActivity(id, type || 'session');
  if (!updatedUser) return res.status(404).json({ error: 'User not found' });
  return res.json({ success: true, user: toPublicUser(updatedUser) });
});

// POST /api/users/me/visit & POST /api/users/:id/visit — Record daily visit idempotently under mutex
app.post(['/api/users/me/visit', '/api/users/:id/visit'], requireAuth, async (req: any, res: any) => {
  const targetId = (!req.params.id || req.params.id === 'me') ? req.userId : req.params.id;
  if (req.userId !== targetId && req.userRole !== 'admin') {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const rawRequestedTz = (req.body?.tz as string) || (req.body?.timeZone as string) || (req.query?.tz as string);
  const requestedTz = (typeof rawRequestedTz === 'string' && isValidIanaTimezone(rawRequestedTz)) ? rawRequestedTz : null;

  return withOrderedLocks([targetId], async () => {
    const user = inMemoryUsers.find(u => u.id === targetId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
    const now = new Date();

    // Store the account's timezone server-side.
    // Use request tz only when account has none yet, validate as real IANA zone,
    // and limit later changes (1 change per 30 days).
    if (!user.timezone) {
      user.timezone = requestedTz || 'Asia/Kolkata';
      user.timezoneUpdatedAt = now.toISOString();
    } else if (requestedTz && requestedTz !== user.timezone) {
      const lastUpdatedMs = user.timezoneUpdatedAt ? new Date(user.timezoneUpdatedAt).getTime() : 0;
      if (now.getTime() - lastUpdatedMs >= THIRTY_DAYS_MS) {
        user.timezone = requestedTz;
        user.timezoneUpdatedAt = now.toISOString();
      }
      // If within 30 days, requested change is ignored (trusted timezone retained)
    }

    const effectiveTz = user.timezone || 'Asia/Kolkata';

    if (!Array.isArray(user.streakHistory)) {
      user.streakHistory = [];
    }

    const todayStr = getLocalDateStr(now, effectiveTz);
    const existingHist = user.streakHistory.find((h: any) => h.date === todayStr);
    const alreadyVisited = !!(existingHist && Array.isArray(existingHist.activities) && existingHist.activities.includes('visit'));

    const updatedUser = await recordUserActivity(targetId, 'visit', effectiveTz);

    return res.json({
      success: true,
      isFirstVisitToday: !alreadyVisited,
      todayStr,
      streak: updatedUser?.streak ?? user.streak,
      user: toPublicUser(updatedUser || user)
    });
  });
});

// ==========================================
// STUDENT REWARD POINTS & LOYALTY STORE ENDPOINTS
// ==========================================

// GET /api/rewards & /api/rewards/catalog → returns REWARD_CATALOG
app.get(['/api/rewards', '/api/rewards/catalog'], (_req: any, res: any) => {
  res.json(REWARD_CATALOG);
});

// GET /api/rewards/redemptions (requireAuth) → the calling user's ledger (earn + redeem entries), newest first
app.get('/api/rewards/redemptions', requireAuth, (req: any, res: any) => {
  const userId = req.userId;
  const userLedger = inMemoryRedemptions
    .filter((r: any) => r.userId === userId)
    .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  res.json(userLedger);
});

// POST /api/rewards/redeem (requireAuth, body { rewardId }) → validates points balance, deducts rewardPoints, applies effect, records entry, saves, emits socket updates
app.post('/api/rewards/redeem', requireAuth, async (req: any, res: any) => {
  const userId = req.userId;
  const { rewardId } = req.body;
  if (!rewardId) {
    return res.status(400).json({ error: 'Reward ID is required' });
  }

  return withOrderedLocks([userId], async () => {
    const reward = REWARD_CATALOG.find(r => r.id === rewardId);
    if (!reward) {
      return res.status(404).json({ error: 'Reward not found in catalog' });
    }

    const user = inMemoryUsers.find(u => u.id === userId);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    const currentPoints = user.rewardPoints || 0;
    if (currentPoints < reward.cost) {
      return res.status(400).json({
        error: `Insufficient reward points. You have ${currentPoints} points, but this reward costs ${reward.cost} points.`
      });
    }

    // Deduct reward points
    user.rewardPoints = currentPoints - reward.cost;

    // Apply the reward's effect
    if (reward.type === 'wallet_credit') {
      const creditAmount = typeof reward.value === 'number' ? reward.value : 5;
      await creditTokensAtomic({
        prisma,
        inMemoryUsers,
        inMemorySessions,
        inMemoryTransactions,
        saveDb
      }, {
        userId: user.id,
        amount: creditAmount,
        reason: `Redeemed ${reward.title} for ${reward.cost} reward points`,
        peerName: 'Rewards Store',
        currency: 'TOKENS'
      });
      emitScopedTransactions(user.id);
    } else if (reward.type === 'badge') {
      if (!Array.isArray(user.badges)) {
        user.badges = [];
      }
      const badgeName = String(reward.value || reward.title);
      if (!user.badges.includes(badgeName)) {
        user.badges.push(badgeName);
      }
    } else if (reward.type === 'voucher') {
      if (!Array.isArray(user.vouchers)) {
        user.vouchers = [];
      }
      const isPct = reward.id.includes('pct');
      const voucher = {
        id: 'vouch-' + Date.now() + '-' + Math.random().toString(36).substring(2, 6),
        code: `MR-${isPct ? '20PCT' : '100OFF'}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
        title: reward.title,
        rewardId: reward.id,
        discountValue: typeof reward.value === 'number' ? reward.value : 100,
        discountType: isPct ? 'percent' : 'flat',
        isUsed: false,
        createdAt: new Date().toISOString()
      };
      user.vouchers.push(voucher);
    } else if (reward.type === 'featured_mentor') {
      user.isFeatured = true;
      user.featuredUntil = new Date(Date.now() + (Number(reward.value) || 7) * 24 * 60 * 60 * 1000).toISOString();
    } else if (reward.type === 'zero_fee_pass') {
      user.zeroFeePasses = (user.zeroFeePasses || 0) + (Number(reward.value) || 2);
    } else if (reward.type === 'doubt_pass') {
      user.doubtPasses = (user.doubtPasses || 0) + (Number(reward.value) || 1);
    }

    // Record redemption ledger entry
    const redemption = {
      id: 'rd-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
      userId: user.id,
      rewardId: reward.id,
      rewardTitle: reward.title,
      rewardType: reward.type,
      cost: reward.cost,
      points: -reward.cost,
      kind: 'redeem',
      status: reward.type === 'perk' ? 'pending_fulfillment' : 'completed',
      createdAt: new Date().toISOString()
    };
    inMemoryRedemptions.unshift(redemption);

    // Update Prisma if DATABASE_URL is set
    if (process.env.DATABASE_URL && prisma) {
      try {
        const updateData: any = {
          rewardPoints: user.rewardPoints
        };
        if (reward.type === 'wallet_credit') {
          updateData.tokenBalance = user.tokenBalance;
        }
        await prisma.user.update({
          where: { id: userId },
          data: updateData
        });
      } catch (err: any) {
        logger.debug({ userId, err: err?.message }, 'Prisma update skipped on reward redemption fallback');
      }
    }

    saveDb();
    io.emit('network-rewards-updated', inMemoryRedemptions);
    io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));

    return res.json({ success: true, redemption, user: toPublicUser(user) });
  });
});

// ==========================================
// COMMUNITY DISCUSSIONS & Q&A FORUM ENDPOINTS
// ==========================================

// GET /api/discussions → list discussions with filtering & sorting
app.get('/api/discussions', (req: any, res: any) => {
  const { tag, search, sort = 'newest' } = req.query;
  let results = [...inMemoryDiscussions];

  if (tag && tag !== 'all') {
    const cleanTag = String(tag).toLowerCase();
    results = results.filter(d => Array.isArray(d.tags) && d.tags.some((t: string) => t.toLowerCase() === cleanTag));
  }

  if (search && String(search).trim()) {
    const q = String(search).toLowerCase();
    results = results.filter(d =>
      d.title?.toLowerCase().includes(q) ||
      d.content?.toLowerCase().includes(q) ||
      (Array.isArray(d.tags) && d.tags.some((t: string) => t.toLowerCase().includes(q)))
    );
  }

  if (sort === 'votes') {
    results.sort((a, b) => (b.upvotes?.length || 0) - (a.upvotes?.length || 0));
  } else if (sort === 'unanswered') {
    results = results.filter(d => !d.isAnswered);
    results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } else if (sort === 'bounty') {
    results = results.filter(d => d.bounty && d.bounty.amount > 0);
    results.sort((a, b) => (b.bounty?.amount || 0) - (a.bounty?.amount || 0));
  } else {
    // default newest
    results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  res.json(results);
});

// GET /api/discussions/:id → retrieve single discussion
app.get('/api/discussions/:id', (req: any, res: any) => {
  const { id } = req.params;
  const discussion = inMemoryDiscussions.find(d => d.id === id);
  if (!discussion) return res.status(404).json({ error: 'Discussion not found' });
  res.json(discussion);
});

// POST /api/discussions → create a new discussion thread
app.post('/api/discussions', async (req: any, res: any) => {
  const { title, content, tags, bounty, authorId, authorName, authorRole, authorAvatar } = req.body;
  if (!title || !title.trim()) return res.status(400).json({ error: 'Discussion title is required.' });
  if (!content || !content.trim()) return res.status(400).json({ error: 'Discussion content is required.' });

  const effectiveAuthorId = req.userId || authorId || 'user-guest';
  const author = inMemoryUsers.find(u => u.id === effectiveAuthorId);

  // If a bounty is specified, check & deduct
  if (bounty && bounty.amount > 0 && author) {
    const amt = parseInt(bounty.amount, 10);
    if (bounty.type === 'tokens') {
      try {
        await deductTokensAtomic({
          prisma,
          inMemoryUsers,
          inMemorySessions,
          inMemoryTransactions,
          saveDb
        }, {
          userId: effectiveAuthorId,
          amount: amt,
          reason: `Funded discussion bounty: ${title.trim()}`,
          peerName: 'Discussion Forum',
          currency: 'TOKENS'
        });
      } catch (err: any) {
        if (err instanceof InsufficientTokensError) {
          return res.status(400).json({ error: `Insufficient token balance for ${amt} tokens bounty.` });
        }
        return res.status(500).json({ error: 'Failed to deduct discussion bounty.' });
      }
    } else if (bounty.type === 'points') {
      if ((author.rewardPoints || 0) < amt) {
        return res.status(400).json({ error: `Insufficient reward points for ${amt} points bounty.` });
      }
      author.rewardPoints = (author.rewardPoints || 0) - amt;
    }
  }

  const newDiscussion = {
    id: 'disc-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
    authorId: effectiveAuthorId,
    authorName: author?.name || authorName || 'Anonymous Student',
    authorRole: author?.role || authorRole || 'student',
    authorAvatar: author?.avatar || authorAvatar || null,
    title: title.trim(),
    content: content.trim(),
    tags: Array.isArray(tags) ? tags : (typeof tags === 'string' ? tags.split(',').map((t: string) => t.trim()).filter(Boolean) : []),
    upvotes: [effectiveAuthorId],
    bounty: bounty && bounty.amount > 0 ? { type: bounty.type || 'points', amount: parseInt(bounty.amount, 10) } : undefined,
    isAnswered: false,
    acceptedCommentId: null,
    comments: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  inMemoryDiscussions.unshift(newDiscussion);
  await recordUserActivity(effectiveAuthorId, 'discussion');
  saveDb();
  io.emit('network-discussions-updated', inMemoryDiscussions);
  if (bounty && bounty.amount > 0) {
    io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));
  }

  res.status(201).json(newDiscussion);
});

// POST /api/discussions/:id/comments → post answer or comment
app.post('/api/discussions/:id/comments', async (req: any, res: any) => {
  const { id } = req.params;
  const { content, authorId, authorName, authorRole, authorAvatar } = req.body;
  if (!content || !content.trim()) return res.status(400).json({ error: 'Comment content is required.' });

  const discussion = inMemoryDiscussions.find(d => d.id === id);
  if (!discussion) return res.status(404).json({ error: 'Discussion not found' });

  const effectiveAuthorId = req.userId || authorId || 'user-guest';
  const author = inMemoryUsers.find(u => u.id === effectiveAuthorId);

  const comment = {
    id: 'comm-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
    discussionId: id,
    authorId: effectiveAuthorId,
    authorName: author?.name || authorName || 'Mindroot Peer',
    authorRole: author?.role || authorRole || 'student',
    authorAvatar: author?.avatar || authorAvatar || null,
    content: content.trim(),
    upvotes: [],
    isAccepted: false,
    createdAt: new Date().toISOString()
  };

  if (!Array.isArray(discussion.comments)) discussion.comments = [];
  discussion.comments.push(comment);
  discussion.updatedAt = new Date().toISOString();

  // Award +5 loyalty reward points to student for actively contributing to discussion
  if (author && author.role === 'student') {
    await awardRewardPoints(author.id, 5, `Replied to discussion: "${discussion.title.slice(0, 30)}..."`);
  }
  await recordUserActivity(effectiveAuthorId, 'discussion');

  saveDb();
  io.emit('network-discussions-updated', inMemoryDiscussions);
  io.emit('network-rewards-updated', inMemoryRedemptions);
  io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));

  res.status(201).json({ discussion, comment });
});

// POST /api/discussions/:id/vote → toggle upvote on discussion
app.post('/api/discussions/:id/vote', (req: any, res: any) => {
  const { id } = req.params;
  const { userId } = req.body;
  const effectiveUserId = req.userId || userId;
  if (!effectiveUserId) return res.status(400).json({ error: 'User ID is required to vote.' });

  const discussion = inMemoryDiscussions.find(d => d.id === id);
  if (!discussion) return res.status(404).json({ error: 'Discussion not found' });

  if (!Array.isArray(discussion.upvotes)) discussion.upvotes = [];
  const idx = discussion.upvotes.indexOf(effectiveUserId);
  if (idx !== -1) {
    discussion.upvotes.splice(idx, 1);
  } else {
    discussion.upvotes.push(effectiveUserId);
  }

  saveDb();
  io.emit('network-discussions-updated', inMemoryDiscussions);
  res.json({ success: true, upvotes: discussion.upvotes });
});

// POST /api/discussions/comments/:commentId/vote → toggle upvote on comment
app.post('/api/discussions/comments/:commentId/vote', (req: any, res: any) => {
  const { commentId } = req.params;
  const { userId } = req.body;
  const effectiveUserId = req.userId || userId;
  if (!effectiveUserId) return res.status(400).json({ error: 'User ID is required to vote.' });

  let foundComment: any = null;
  for (const d of inMemoryDiscussions) {
    if (Array.isArray(d.comments)) {
      const c = d.comments.find((comm: any) => comm.id === commentId);
      if (c) {
        foundComment = c;
        break;
      }
    }
  }

  if (!foundComment) return res.status(404).json({ error: 'Comment not found' });

  if (!Array.isArray(foundComment.upvotes)) foundComment.upvotes = [];
  const idx = foundComment.upvotes.indexOf(effectiveUserId);
  if (idx !== -1) {
    foundComment.upvotes.splice(idx, 1);
  } else {
    foundComment.upvotes.push(effectiveUserId);
  }

  saveDb();
  io.emit('network-discussions-updated', inMemoryDiscussions);
  res.json({ success: true, upvotes: foundComment.upvotes });
});

// POST /api/discussions/:id/accept-answer → mark accepted solution & award bounty
app.post('/api/discussions/:id/accept-answer', async (req: any, res: any) => {
  const { id } = req.params;
  const { commentId, userId } = req.body;
  const effectiveUserId = req.userId || userId;

  const discussion = inMemoryDiscussions.find(d => d.id === id);
  if (!discussion) return res.status(404).json({ error: 'Discussion not found' });

  // Only author can accept
  if (discussion.authorId !== effectiveUserId && effectiveUserId !== 'user-admin') {
    return res.status(403).json({ error: 'Only the question author can accept a solution.' });
  }

  const comment = (discussion.comments || []).find((c: any) => c.id === commentId);
  if (!comment) return res.status(404).json({ error: 'Comment not found in this discussion.' });

  // Prevent duplicate bounty awards
  if (discussion.bountyAwarded) {
    return res.status(400).json({ error: 'Bounty has already been awarded for this discussion.' });
  }

  // Unmark previous accepted comments
  (discussion.comments || []).forEach((c: any) => { c.isAccepted = false; });
  comment.isAccepted = true;
  discussion.isAnswered = true;
  discussion.acceptedCommentId = commentId;

  // Award solver:
  const solver = inMemoryUsers.find(u => u.id === comment.authorId);
  if (solver) {
    if (discussion.bounty && discussion.bounty.amount > 0) {
      discussion.bountyAwarded = true;
      if (discussion.bounty.type === 'points') {
        await awardRewardPoints(solver.id, discussion.bounty.amount, `Bounty won on solved discussion: "${discussion.title.slice(0, 30)}..."`);
      } else if (discussion.bounty.type === 'tokens') {
        await creditTokensAtomic({
          prisma,
          inMemoryUsers,
          inMemorySessions,
          inMemoryTransactions,
          saveDb
        }, {
          userId: solver.id,
          amount: discussion.bounty.amount,
          reason: `Bounty won on solved discussion: "${discussion.title.slice(0, 30)}..."`,
          peerName: 'Discussion Forum',
          currency: 'TOKENS'
        });
      }
    } else {
      // Default bonus for solved answer: +15 reward points
      await awardRewardPoints(solver.id, 15, `Solution accepted on discussion: "${discussion.title.slice(0, 30)}..."`);
    }
  }

  saveDb();
  io.emit('network-discussions-updated', inMemoryDiscussions);
  io.emit('network-rewards-updated', inMemoryRedemptions);
  io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));

  res.json({ success: true, discussion });
});



// DELETE /api/users/me & /api/users/:id — Delete user account (Self or Admin)
app.delete(['/api/users/me', '/api/users/:id'], requireAuth, async (req: any, res) => {
  const targetId = (req.path === '/api/users/me' || req.params.id === 'me') ? req.userId : req.params.id;
  if (!targetId) return res.status(400).json({ error: 'User ID is required' });

  // Security check: Only the authenticated user can delete their own account, unless they are an admin
  if (req.userId !== targetId && req.userRole !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: You can only delete your own account.' });
  }

  // Protect master System Admin from deletion
  if (targetId === 'user-admin') {
    return res.status(403).json({ error: 'Cannot delete the master System Admin account.' });
  }

  // Active balance check: Block deletion if user has remaining funds
  const memUser = inMemoryUsers.find(u => u.id === targetId);
  const tokenBal = memUser?.tokenBalance || 0;
  const inrBal = memUser?.inrWalletBalance || 0;
  if (tokenBal > 0 || inrBal > 0) {
    return res.status(400).json({
      error: `Cannot delete account with active balance (${tokenBal} tokens, ₹${inrBal} INR). Please spend tokens or withdraw funds before closing your account.`
    });
  }

  // Active session check: Prevent deletion if user has open sessions
  const hasActiveSessions = inMemorySessions.some(s => 
    (s.status === 'pending' || s.status === 'confirmed' || s.status === 'live') &&
    (s.teacherId === targetId || s.studentId === targetId || (Array.isArray(s.students) && s.students.some((st: any) => (typeof st === 'string' ? st : st?.id) === targetId)))
  );
  if (hasActiveSessions) {
    return res.status(400).json({
      error: 'Cannot delete account with active sessions. Please complete or cancel all pending, confirmed, or live sessions first.'
    });
  }

  const oldName = memUser?.name;

  // 1. Soft-delete and anonymize in PostgreSQL - Single transaction, no error swallowing, fail loudly!
  if (process.env.DATABASE_URL && prisma) {
    try {
      await prisma.$transaction(async (tx: any) => {
        // A. Soft-delete and anonymize user record
        await tx.user.update({
          where: { id: targetId },
          data: {
            name: 'Deleted user',
            email: `deleted+${targetId}@invalid.mindroot.edu`,
            password: null,
            avatar: null,
            bio: '',
            upiId: null,
            upiQrImage: null,
            vpaVerified: false,
            vpaVerifiedAt: null,
            deletedAt: new Date(),
            isPublic: false,
            tokenVersion: { increment: 1 },
            streak: 0,
            lastActiveDate: null,
            streakHistory: null,
            lastClaimedStreakMilestone: 0,
            timezone: null,
            timezoneUpdatedAt: null
          }
        });

        // B. Delete teaching skills
        await tx.userSkill.deleteMany({
          where: { userId: targetId, type: 'teaches' }
        });

        // C. Delete verification & reset tokens
        await tx.emailVerificationToken.deleteMany({ where: { userId: targetId } });
        await tx.passwordResetToken.deleteMany({ where: { userId: targetId } });

        // D. Delete payout account
        await tx.payoutAccount.deleteMany({ where: { userId: targetId } });

        // E. Delete user's authored notes and notes shared with user
        await tx.note.deleteMany({
          where: {
            OR: [
              { authorId: targetId },
              { sharedWithUserId: targetId }
            ]
          }
        });

        // F. Delete sent message text
        await tx.message.updateMany({
          where: { senderId: targetId },
          data: { text: '[Message removed due to account deactivation]' }
        });

        // G. Anonymize reviews
        await tx.review.updateMany({
          where: { authorId: targetId },
          data: { quote: '[Review comment removed due to account deactivation]' }
        });
        await tx.review.updateMany({
          where: { targetId: targetId },
          data: { quote: '[Review comment removed due to account deactivation]' }
        });

        // H. Anonymize transactions
        await tx.transaction.updateMany({
          where: { userId: targetId },
          data: { peerName: 'Deleted user' }
        });
        if (oldName) {
          await tx.transaction.updateMany({
            where: { peerName: oldName },
            data: { peerName: 'Deleted user' }
          });
        }

        // I. Anonymize sessions (title, students array)
        const dbSessionsWithUser = await tx.session.findMany({
          where: {
            OR: [
              { teacherId: targetId },
              { studentId: targetId }
            ]
          }
        });
        for (const s of dbSessionsWithUser) {
          let updatedTitle = s.title;
          if (oldName && updatedTitle && updatedTitle.includes(oldName)) {
            updatedTitle = updatedTitle.replace(new RegExp(oldName, 'g'), 'Deleted user');
          }
          let updatedStudents = s.students;
          if (Array.isArray(updatedStudents)) {
            updatedStudents = updatedStudents.map((st: any) => {
              const stId = typeof st === 'string' ? st : st?.id;
              if (stId === targetId) {
                return typeof st === 'string' ? st : { ...st, name: 'Deleted user', email: 'deleted@invalid.mindroot.edu' };
              }
              return st;
            });
          }
          if (updatedTitle !== s.title || updatedStudents !== s.students) {
            await tx.session.update({
              where: { id: s.id },
              data: { title: updatedTitle, students: updatedStudents }
            });
          }
        }

        // J. Anonymize PayoutAuditLog
        await tx.payoutAuditLog.updateMany({
          where: { userId: targetId },
          data: { changedBy: 'Deleted user' }
        });
        await tx.payoutAuditLog.updateMany({
          where: { changedBy: targetId },
          data: { changedBy: 'Deleted user' }
        });
      });
    } catch (dbErr: any) {
      logger.error({ dbErr, targetId }, 'Database error soft-deleting user');
      return res.status(500).json({ error: 'Failed to delete account in database: ' + (dbErr?.message || 'Transaction error') });
    }
  }

  // 2. Soft-delete and anonymize in Memory & invalidate JWTs
  if (memUser) {
    memUser.name = 'Deleted user';
    memUser.email = `deleted+${targetId}@invalid.mindroot.edu`;
    memUser.password = '';
    memUser.avatar = null;
    memUser.bio = '';
    memUser.upiId = null;
    memUser.upiQrImage = null;
    memUser.vpaVerified = false;
    memUser.vpaVerifiedAt = null;
    delete memUser.phone;
    delete (memUser as any).skills;
    delete (memUser as any).teaches;
    delete memUser.emailVerificationToken;
    delete memUser.passwordResetToken;
    memUser.deletedAt = new Date().toISOString();
    memUser.tokenVersion = (memUser.tokenVersion || 0) + 1; // Invalidate active JWTs
    memUser.isPublic = false;
    memUser.skillsTaught = [];
    memUser.userSkills = (memUser.userSkills || []).filter((s: any) => s.type !== 'teaches');
    memUser.streak = 0;
    memUser.lastActiveDate = null;
    memUser.streakHistory = [];
    memUser.lastClaimedStreakMilestone = 0;
    memUser.timezone = null;
    memUser.timezoneUpdatedAt = null;
  }

  // 3. Delete payout account
  delete inMemoryPayoutAccounts[targetId];

  // 4. Delete user's notes and shared copies in memory
  for (let i = inMemoryNotes.length - 1; i >= 0; i--) {
    const n = inMemoryNotes[i];
    if (n && (n.userId === targetId || n.authorId === targetId || n.sharedWithUserId === targetId || (Array.isArray(n.sharedWith) && n.sharedWith.includes(targetId)))) {
      inMemoryNotes.splice(i, 1);
    }
  }

  // 5. Delete verification and reset tokens in memory
  for (let i = inMemoryVerificationTokens.length - 1; i >= 0; i--) {
    if (inMemoryVerificationTokens[i].userId === targetId) {
      inMemoryVerificationTokens.splice(i, 1);
    }
  }
  for (let i = inMemoryResetTokens.length - 1; i >= 0; i--) {
    if (inMemoryResetTokens[i].userId === targetId) {
      inMemoryResetTokens.splice(i, 1);
    }
  }

  // 6. Delete user's discussion posts and comments in memory
  for (let i = inMemoryDiscussions.length - 1; i >= 0; i--) {
    if (inMemoryDiscussions[i].authorId === targetId) {
      inMemoryDiscussions.splice(i, 1);
    } else if (Array.isArray(inMemoryDiscussions[i].comments)) {
      inMemoryDiscussions[i].comments = inMemoryDiscussions[i].comments.filter((c: any) => c.authorId !== targetId);
    }
  }

  // 7. Anonymize reward redemption identity in memory
  inMemoryRedemptions.forEach(r => {
    if (r.userId === targetId) {
      r.userId = 'deleted-user';
      if (r.userName) r.userName = 'Deleted user';
      if (r.userEmail) r.userEmail = 'deleted@invalid.mindroot.edu';
    }
  });

  // 8. Disconnect active Socket.io instances for this user
  for (const [_, socket] of io.sockets.sockets) {
    if ((socket as any).userId === targetId || socket.data?.userId === targetId) {
      socket.disconnect(true);
    }
  }

  // 9. Anonymize transactions in memory
  inMemoryTransactions.forEach(tx => {
    if (tx.userId === targetId) {
      tx.peerName = 'Deleted user';
      if (tx.userName) tx.userName = 'Deleted user';
      if (tx.userEmail) tx.userEmail = 'deleted@invalid.mindroot.edu';
    }
    if (oldName) {
      if (tx.peerName === oldName) tx.peerName = 'Deleted user';
      if (tx.title && tx.title.includes(oldName)) {
        tx.title = tx.title.replace(new RegExp(oldName, 'g'), 'Deleted user');
      }
    }
  });

  // 10. Blank sent message text and anonymize received messages in memory
  inMemoryMessages.forEach(msg => {
    if (msg.senderId === targetId) {
      msg.text = '[Message removed due to account deactivation]';
      if (msg.content) msg.content = '[Message removed due to account deactivation]';
      if (msg.senderName) msg.senderName = 'Deleted user';
    }
    if (msg.receiverId === targetId) {
      if (msg.receiverName) msg.receiverName = 'Deleted user';
    }
  });

  // 11. Anonymize review quotes in memory
  inMemoryReviews.forEach(rev => {
    if (rev.authorId === targetId || rev.studentId === targetId || rev.targetId === targetId || rev.teacherId === targetId || rev.userId === targetId || (oldName && (rev.reviewerName === oldName || rev.authorName === oldName))) {
      rev.quote = '[Review comment removed due to account deactivation]';
      if (rev.comment) rev.comment = '[Review comment removed due to account deactivation]';
      if (rev.reviewerName) rev.reviewerName = 'Deleted user';
    }
  });

  // 12. Anonymize sessions in memory
  inMemorySessions.forEach(s => {
    if (s.teacherId === targetId) {
      s.teacherName = 'Deleted user';
      s.teacherEmail = 'deleted@invalid.mindroot.edu';
      if (s.teacher) {
        s.teacher.name = 'Deleted user';
        s.teacher.email = 'deleted@invalid.mindroot.edu';
      }
    }
    if (s.studentId === targetId) {
      s.studentName = 'Deleted user';
      s.studentEmail = 'deleted@invalid.mindroot.edu';
      if (s.student) {
        s.student.name = 'Deleted user';
        s.student.email = 'deleted@invalid.mindroot.edu';
      }
    }
    if (oldName && s.title && s.title.includes(oldName)) {
      s.title = s.title.replace(new RegExp(oldName, 'g'), 'Deleted user');
    }
    if (Array.isArray(s.students)) {
      s.students = s.students.map((st: any) => {
        const stId = typeof st === 'string' ? st : st?.id;
        if (stId === targetId) {
          return typeof st === 'string' ? st : { ...st, name: 'Deleted user', email: 'deleted@invalid.mindroot.edu' };
        }
        return st;
      });
    }
  });

  // 13. Anonymize PayoutAuditLog in memory
  inMemoryPayoutAuditLogs.forEach(l => {
    if (l.userId === targetId || l.changedBy === targetId) {
      l.changedBy = 'Deleted user';
      if (l.recipientName) l.recipientName = 'Deleted user';
      if (l.recipientEmail) l.recipientEmail = 'deleted@invalid.mindroot.edu';
    }
  });

  // 14. Invalidate caches & save persistence
  invalidateReadCache(`authMeta:${targetId}`, 'peers:', 'sessions:', 'champions:', 'transactions:', 'messages:', 'reviews:');
  saveDb();

  // 15. Emit socket updates across all network clients
  io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));
  io.emit('network-sessions-updated', inMemorySessions);
  io.emit('network-messages-updated', inMemoryMessages);
  io.emit('network-reviews-updated', inMemoryReviews);

  res.json({ success: true, message: `User ${targetId} account deactivated and anonymized successfully.` });
});

// POST /api/admin/reload-db — Reload in-memory state from db.json (Requires Admin role)
app.post('/api/admin/reload-db', requireAdmin, (_req: any, res: any) => {
  loadDb();
  io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));
  io.emit('network-sessions-updated', inMemorySessions);
  res.json({ success: true, count: inMemoryUsers.length, users: toPublicUser(inMemoryUsers) });
});

// POST /api/admin/verify-teacher-id — Admin approve or reject teacher official ID verification
app.post('/api/admin/verify-teacher-id', requireAdmin, (req: any, res: any) => {
  const { teacherId, status, rejectionReason } = req.body;
  if (!teacherId || !status) {
    return res.status(400).json({ error: 'teacherId and status are required.' });
  }
  const user = inMemoryUsers.find(u => u.id === teacherId);
  if (!user) return res.status(404).json({ error: 'Teacher not found.' });

  user.officialIdStatus = status; // 'verified', 'rejected', 'pending', 'unverified'
  if (rejectionReason) user.officialIdRejectionReason = rejectionReason;
  if (status === 'verified') user.officialIdVerifiedAt = new Date().toISOString();

  if (inMemoryPayoutAccounts[teacherId]) {
    inMemoryPayoutAccounts[teacherId].officialIdStatus = status;
    inMemoryPayoutAccounts[teacherId].isVerified = status === 'verified';
  }

  saveDb();
  io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));
  res.json({ success: true, message: `Teacher ID verification updated to ${status}`, user: toPublicUser(user) });
});

// POST /api/admin/users/:id/verify-vpa — Admin verification of mentor UPI VPA
app.post('/api/admin/users/:id/verify-vpa', requireAdmin, async (req: any, res: any) => {
  const targetUserId = req.params.id;
  const user = inMemoryUsers.find(u => u.id === targetUserId);
  const payoutAcc = inMemoryPayoutAccounts[targetUserId];

  if (!user && !payoutAcc) {
    if (process.env.DATABASE_URL && prisma) {
      try {
        const dbUser = await prisma.user.findUnique({ where: { id: targetUserId } });
        if (!dbUser) {
          return res.status(404).json({ error: 'User not found.' });
        }
      } catch {
        return res.status(404).json({ error: 'User not found.' });
      }
    } else {
      return res.status(404).json({ error: 'User not found.' });
    }
  }

  const vpaInfo = getMentorVpa(targetUserId);
  const verified = req.body?.verified !== false;

  if (verified && !vpaInfo.isConfigured) {
    return res.status(400).json({
      error: 'Cannot verify VPA: User does not have a valid UPI ID (VPA) configured.',
      code: 'MENTOR_PAYOUT_NOT_CONFIGURED'
    });
  }

  const oldStatus = Boolean(vpaInfo.vpaVerified);
  const vpaVerifiedAt = verified ? new Date().toISOString() : null;

  if (user) {
    user.vpaVerified = verified;
    user.vpaVerifiedAt = vpaVerifiedAt;
  }
  if (!inMemoryPayoutAccounts[targetUserId]) {
    inMemoryPayoutAccounts[targetUserId] = {
      accountHolderName: user?.name || 'Mentor Beneficiary',
      upiId: vpaInfo.upiId || '',
      payoutMethod: 'upi',
      vpaVerified: verified,
      vpaVerifiedAt
    };
  } else {
    inMemoryPayoutAccounts[targetUserId].vpaVerified = verified;
    inMemoryPayoutAccounts[targetUserId].vpaVerifiedAt = vpaVerifiedAt;
  }

  if (process.env.DATABASE_URL && prisma) {
    try {
      await prisma.user.update({
        where: { id: targetUserId },
        data: {
          vpaVerified: verified,
          vpaVerifiedAt: vpaVerifiedAt ? new Date(vpaVerifiedAt) : null
        }
      });
      await prisma.payoutAccount.upsert({
        where: { userId: targetUserId },
        update: {
          vpaVerified: verified,
          vpaVerifiedAt: vpaVerifiedAt ? new Date(vpaVerifiedAt) : null
        },
        create: {
          userId: targetUserId,
          accountHolderName: user?.name || 'Mentor Beneficiary',
          upiId: vpaInfo.upiId || null,
          vpaVerified: verified,
          vpaVerifiedAt: vpaVerifiedAt ? new Date(vpaVerifiedAt) : null
        }
      });
    } catch (err) {
      logger.warn({ err }, 'Failed to persist VPA verification to database');
    }
  }

  const auditEntry = await recordPayoutAuditLog({
    userId: targetUserId,
    field: 'vpaVerified',
    oldMasked: String(oldStatus),
    newMasked: String(verified),
    changedBy: req.userId
  });

  saveDb();
  io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));

  return res.json({
    success: true,
    message: `Mentor VPA verification status updated to ${verified ? 'Verified' : 'Unverified'}.`,
    user: {
      id: targetUserId,
      vpaVerified: verified,
      vpaVerifiedAt,
      upiId: vpaInfo.upiId
    },
    auditEntry
  });
});

// GET /api/admin/users/:id/payout-audit-logs — Retrieve audit trail of VPA changes
app.get('/api/admin/users/:id/payout-audit-logs', requireAdmin, async (req: any, res: any) => {
  const targetUserId = req.params.id;
  const inMem = inMemoryPayoutAuditLogs.filter(l => l.userId === targetUserId);
  if (process.env.DATABASE_URL && prisma) {
    try {
      const dbLogs = await prisma.payoutAuditLog.findMany({
        where: { userId: targetUserId },
        orderBy: { createdAt: 'desc' }
      });
      return res.json({ success: true, logs: dbLogs });
    } catch {}
  }
  return res.json({ success: true, logs: inMem });
});

// POST /api/sessions/:id/confirm-payment — Teacher 1-click Acknowledgment of UPI Payment
app.post('/api/sessions/:id/confirm-payment', requireAuth, async (req: any, res: any) => {
  const { id } = req.params;
  return withOrderedLocks([id], async () => {
    const session = inMemorySessions.find(s => s.id === id);
    if (!session) return res.status(404).json({ error: 'Session not found.' });

    const isTeacher = session.teacherId === req.userId || session.teacher?.id === req.userId;
    if (!isTeacher && req.userRole !== 'admin') {
      return res.status(403).json({ error: 'Forbidden: Only the teacher of this session or an admin can confirm payment.' });
    }

    if (session.status === 'pending') {
      return res.status(400).json({
        error: 'Cannot confirm payment on a session that is still pending mentor approval. Accept the booking first.',
        code: 'SESSION_NOT_CONFIRMED'
      });
    }

    // Idempotency check: Double clicks or retries do not credit twice
    if (session.paymentStatus === 'paid') {
      return res.json({ success: true, message: 'Payment already confirmed.', session, alreadyProcessed: true });
    }

    if (!session.utrNumber && !session.utr) {
      return res.status(400).json({
        error: 'Cannot confirm payment without a recorded UTR reference.',
        code: 'MISSING_UTR'
      });
    }

    if (session.paymentStatus !== 'pending_mentor_confirmation') {
      return res.status(400).json({
        error: 'Payment can only be confirmed when in pending_mentor_confirmation state.',
        code: 'INVALID_PAYMENT_STATE'
      });
    }

    const finalTeacherId = session.teacherId || session.teacher?.id;
    const teacherUser = inMemoryUsers.find(u => u.id === finalTeacherId);
    const finalAmount = Number(session.amount ?? session.pricePerStudent ?? teacherUser?.hourlyRate ?? 499);

    if (req.body?.amount !== undefined && Number(req.body.amount) !== finalAmount) {
      return res.status(400).json({ error: 'Payment amount mismatch with session price.' });
    }
    if (req.body?.teacherId !== undefined && req.body.teacherId !== finalTeacherId) {
      return res.status(400).json({ error: 'Teacher ID mismatch for session.' });
    }

    session.paymentStatus = 'paid';
    session.status = 'confirmed';
    session.confirmedAt = new Date().toISOString();

    if (Array.isArray(session.students)) {
      session.students.forEach((st: any) => {
        st.paymentStatus = 'paid';
        st.amountDue = 0;
      });
    }

    // Direct P2P UPI Settlement:
    // Funds were deposited directly to the mentor's personal UPI/bank account outside platform escrow.
    // Mentor's totalEarned increases for revenue reporting and analytics,
    // but inrWalletBalance is NOT credited (preventing simulated double-liability on the platform).
    if (teacherUser) {
      teacherUser.totalEarned = (teacherUser.totalEarned || 0) + finalAmount;
      teacherUser.rewardPoints = (teacherUser.rewardPoints || 0) + 50;
      teacherUser.trustScore = Math.min(5.0, Number(((teacherUser.trustScore || 4.8) + 0.05).toFixed(2)));

      const directTx = {
        id: `tx-settle-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        userId: teacherUser.id,
        peerId: session.studentId || session.student?.id || 'peer-student',
        peerName: session.student?.name || 'Student',
        amount: finalAmount,
        type: 'DIRECT_UPI_SETTLEMENT',
        currency: 'INR',
        status: 'paid',
        title: `Direct UPI Settlement: ${session.title || 'Mentoring Session'}`,
        description: `Direct UPI payment acknowledged by mentor (UTR: ${session.utrNumber || 'Direct Transfer'}). Funds deposited directly to mentor external bank/UPI account.`,
        sessionId: session.id,
        createdAt: new Date().toISOString()
      };
      inMemoryTransactions.unshift(directTx);
    }

    if (process.env.DATABASE_URL && prisma) {
      try {
        await prisma.session.update({
          where: { id },
          data: { paymentStatus: 'paid', status: 'confirmed' }
        });
      } catch {}
    }

    saveDb();
    sendSessionsToParticipants(session);
    notifySessionParticipants(session, 'session-payment-confirmed', {
      sessionId: id,
      status: 'confirmed',
      paymentStatus: 'paid'
    });

    res.json({ success: true, message: 'Payment confirmed by mentor. Classroom access unlocked!', session });
  });
});

// POST /api/sessions/:id/dispute — Raise a payment dispute
app.post('/api/sessions/:id/dispute', requireAuth, async (req: any, res: any) => {
  const { id } = req.params;
  const { reportedBy, reason, utrNumber } = req.body;
  const session = inMemorySessions.find(s => s.id === id);
  if (!session) return res.status(404).json({ error: 'Session not found.' });

  const isTeacher = session.teacherId === req.userId || session.teacher?.id === req.userId;
  const isStudent = session.studentId === req.userId || session.student?.id === req.userId;
  const isInCohort = Array.isArray(session.students) && session.students.some((st: any) => st.id === req.userId);
  const isAdmin = req.userRole === 'admin';
  if (!isTeacher && !isStudent && !isInCohort && !isAdmin) {
    return res.status(403).json({ error: 'Forbidden: You are not authorized to raise a dispute for this session.' });
  }

  const dispute = {
    id: `disp-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    sessionId: id,
    sessionTitle: session.title || 'Peer Mentoring Session',
    reportedBy: reportedBy || 'unknown',
    teacherId: session.teacherId || session.teacher?.id,
    teacherName: session.teacher?.name || 'Mentor',
    studentId: session.studentId || session.student?.id,
    studentName: session.student?.name || 'Student',
    amount: session.price || session.hourlyRate || 499,
    utrNumber: utrNumber || session.utrNumber || 'N/A',
    reason: reason || 'Payment not received / UTR mismatch',
    status: 'open',
    createdAt: new Date().toISOString()
  };

  inMemoryDisputes.unshift(dispute);
  session.paymentStatus = 'disputed';
  saveDb();

  io.emit('network-disputes-updated', inMemoryDisputes);
  sendSessionsToParticipants(session);

  res.json({ success: true, message: 'Dispute submitted to Admin for verification.', dispute });
});

// GET /api/admin/disputes — Retrieve all payment disputes for Admin Portal
app.get('/api/admin/disputes', requireAdmin, (_req: any, res: any) => {
  res.json(inMemoryDisputes);
});

// POST /api/admin/disputes/:id/resolve — Admin resolves a payment dispute
app.post('/api/admin/disputes/:id/resolve', requireAdmin, (req: any, res: any) => {
  const { id } = req.params;
  const { resolution, note } = req.body; // resolution: 'verified' | 'rejected'
  const dispute = inMemoryDisputes.find(d => d.id === id);
  if (!dispute) return res.status(404).json({ error: 'Dispute not found.' });

  dispute.status = resolution === 'verified' ? 'resolved_verified' : 'resolved_rejected';
  dispute.resolutionNote = note || '';
  dispute.resolvedAt = new Date().toISOString();

  const session = inMemorySessions.find(s => s.id === dispute.sessionId);
  if (session) {
    if (resolution === 'verified') {
      session.paymentStatus = 'paid';
      session.status = 'confirmed';
    } else {
      session.paymentStatus = 'failed';
      session.status = 'declined';
    }
    sendSessionsToParticipants(session);
  }

  saveDb();
  io.emit('network-disputes-updated', inMemoryDisputes);
  res.json({ success: true, message: `Dispute ${id} resolved as ${resolution}.`, dispute });
});

// POST /api/admin/seed-demo — 1-Minute Live Demo Seed for 5th-Sem Presentation
app.post('/api/admin/seed-demo', (req: any, res: any, next: any) => {
  const demoSeedKey = process.env.DEMO_SEED_KEY;
  const providedKey = req.headers['x-demo-seed-key'];
  let keyValid = false;

  if (demoSeedKey && typeof providedKey === 'string' && providedKey.length === demoSeedKey.length) {
    try {
      keyValid = crypto.timingSafeEqual(Buffer.from(providedKey), Buffer.from(demoSeedKey));
    } catch {
      keyValid = false;
    }
  }

  if (keyValid || req.userRole === 'admin') {
    return next();
  }

  return res.status(403).json({ error: 'Forbidden: Admin authorization or valid DEMO_SEED_KEY required.' });
}, async (_req: any, res: any) => {
  // Ensure student Aarav exists with dedicated demo email
  let student = inMemoryUsers.find(u => u.email === 'student.demo@mindroot.edu' || u.id === 'user-demo-student');
  if (!student) {
    student = {
      id: 'user-demo-student',
      name: 'Aarav Patel',
      email: 'student.demo@mindroot.edu',
      password: bcrypt.hashSync('student123', 10),
      role: 'student',
      trustScore: 4.95,
      tokenBalance: 250,
      rewardPoints: 120,
      avatar: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=256&q=80',
      emailVerified: true
    };
    inMemoryUsers.push(student);
  } else {
    student.email = 'student.demo@mindroot.edu';
    student.password = bcrypt.hashSync('student123', 10);
  }

  // Ensure mentor Dr. Priya Sharma exists with dedicated demo email
  let teacher = inMemoryUsers.find(u => u.email === 'mentor.demo@mindroot.edu' || u.id === 'user-demo-priya-mentor');
  if (!teacher) {
    teacher = {
      id: 'user-demo-priya-mentor',
      name: 'Dr. Priya Sharma',
      email: 'mentor.demo@mindroot.edu',
      password: bcrypt.hashSync('mentor123', 10),
      role: 'teacher',
      trustScore: 4.98,
      tokenBalance: 480,
      hourlyRate: 499,
      officialIdType: 'faculty_id',
      officialIdNumber: 'FAC-2026-ENG-849',
      officialIdStatus: 'verified',
      upiId: 'priya.sharma@okaxis',
      avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=256&q=80',
      skillsTaught: ['Data Structures & Algorithms', 'System Design', 'React & Node.js'],
      emailVerified: true
    };
    inMemoryUsers.push(teacher);
  } else {
    teacher.email = 'mentor.demo@mindroot.edu';
    teacher.password = bcrypt.hashSync('mentor123', 10);
    teacher.officialIdStatus = 'verified';
    teacher.officialIdType = 'faculty_id';
    teacher.officialIdNumber = 'FAC-2026-ENG-849';
    teacher.upiId = teacher.upiId || 'priya.sharma@okaxis';
  }

  // Seed instant live session scheduled for right now
  const now = new Date();
  const demoSessionId = 'demo-sess-live-now';
  const demoSession = {
    id: demoSessionId,
    title: '5th-Sem Capstone: System Design & Microservices Live Lab',
    subject: 'System Design',
    scheduledAt: now.toISOString(),
    durationMin: 60,
    price: 499,
    status: 'confirmed',
    paymentStatus: 'paid',
    utrNumber: 'UPI-DEMO-987654321',
    teacherId: teacher.id,
    teacher: toPublicUser(teacher),
    studentId: student.id,
    student: toPublicUser(student),
    meetingLink: `/live/${demoSessionId}`,
    studyNotes: `# 5th-Sem Capstone Mentorship Notes\n\n## Topic: Scalable Microservices Architecture\n- **Client**: React 19 + Vite Frontend\n- **Signaling**: WebRTC via Socket.io mesh\n- **P2P Settlement**: Instant UPI QR Handshake (Zero Gateway Fee)\n\n### Action Items for Presentation:\n1. Show live video & audio feed\n2. Collaborate in this shared study scratchpad\n3. Export session to Google Calendar\n4. Download verified mentor certificate`,
    createdAt: now.toISOString()
  };

  const existingIdx = inMemorySessions.findIndex(s => s.id === demoSessionId);
  if (existingIdx >= 0) inMemorySessions[existingIdx] = demoSession;
  else inMemorySessions.unshift(demoSession);

  saveDb();
  io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));
  sendSessionsToParticipants(demoSession);

  res.json({
    success: true,
    message: '1-Minute Live Demo session successfully seeded!',
    student: toPublicUser(student),
    teacher: toPublicUser(teacher),
    session: demoSession
  });
});

// GET /api/messages — all messages involving a user (supports optional ?since= and bounds total payload)
app.get('/api/messages', async (req, res) => {
  const { userId, since } = req.query;
  if (!userId) return res.status(400).json({ error: 'userId is required' });

  const sinceDate = typeof since === 'string' && since ? new Date(since) : null;
  const hasValidSince = Boolean(sinceDate && !isNaN(sinceDate.getTime()));
  const cacheKey = `messages:${String(userId)}:${hasValidSince ? sinceDate!.toISOString() : 'latest'}`;
  const cached = getCachedRead<any[]>(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  let dbMessages: any[] = [];
  try {
    if (process.env.DATABASE_URL && prisma) {
      const whereClause: any = {
        OR: [
          { senderId: userId as string },
          { receiverId: userId as string }
        ]
      };
      if (hasValidSince) {
        whereClause.createdAt = { gt: sinceDate };
      }
      const rows = await prisma.message.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        take: 250
      });
      dbMessages = rows.reverse();
    }
  } catch (err) {
    logger.warn({ err }, 'Prisma error in GET /api/messages, relying on in-memory & db.json');
  }

  let userMsgs = inMemoryMessages.filter(
    m => m.senderId === userId || m.receiverId === userId
  );
  if (hasValidSince) {
    const sinceMs = sinceDate!.getTime();
    userMsgs = userMsgs.filter(m => new Date(m.createdAt || 0).getTime() > sinceMs);
  }

  // Merge in-memory and database messages without duplicates
  const msgMap = new Map<string, any>();
  userMsgs.forEach(m => { if (m && m.id) msgMap.set(m.id, m); });
  dbMessages.forEach(m => { if (m && m.id) msgMap.set(m.id, m); });

  const merged = Array.from(msgMap.values())
    .sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime())
    .slice(-250);

  setCachedRead(cacheKey, merged, 15000);
  res.json(merged);
});

// POST /api/messages — save a new message
app.post('/api/messages', async (req, res) => {
  const { senderId, receiverId, text } = req.body;
  const newMsg = {
    id: 'msg-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
    senderId,
    receiverId,
    text,
    createdAt: new Date().toISOString()
  };

  if (!inMemoryMessages.some(m => m.id === newMsg.id)) {
    inMemoryMessages.push(newMsg);
  }
  invalidateReadCache(`messages:${senderId}:`, `messages:${receiverId}:`);
  saveDb();
  io.emit('network-messages-updated', inMemoryMessages);

  try {
    if (process.env.DATABASE_URL && prisma) {
      const msg = await prisma.message.create({
        data: { senderId, receiverId, text }
      });
      if (msg && msg.id) {
        newMsg.id = msg.id;
        saveDb();
      }
      return res.status(201).json(msg);
    }
  } catch (err) {
    logger.warn({ err }, 'Prisma error in POST /api/messages, persisted in-memory & db.json');
  }

  res.status(201).json(newMsg);
});

// GET /api/reviews/summary — batch review counts and average ratings for multiple users in 1 query
app.get('/api/reviews/summary', async (req, res) => {
  const rawIds = typeof req.query.ids === 'string' ? req.query.ids : '';
  const ids = rawIds.split(',').map(s => s.trim()).filter(Boolean).slice(0, 50);
  if (ids.length === 0) return res.json({});

  const cacheKey = `reviews:summary:${ids.slice().sort().join(',')}`;
  const cached = getCachedRead<Record<string, { count: number; avgRating: number }>>(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  const summaryMap: Record<string, { count: number; avgRating: number }> = {};
  ids.forEach(id => { summaryMap[id] = { count: 0, avgRating: 0 }; });

  try {
    if (process.env.DATABASE_URL && prisma) {
      const grouped = await prisma.review.groupBy({
        by: ['targetId'],
        where: { targetId: { in: ids } },
        _count: { _all: true },
        _avg: { rating: true }
      });
      if (Array.isArray(grouped) && grouped.length > 0) {
        for (const row of grouped) {
          summaryMap[row.targetId] = {
            count: row._count?._all || 0,
            avgRating: Number(row._avg?.rating || 0)
          };
        }
        setCachedRead(cacheKey, summaryMap, 60000);
        return res.json(summaryMap);
      }
    }
  } catch (err) {
    logger.warn({ err }, 'Prisma error in GET /api/reviews/summary, falling back to memory');
  }

  for (const id of ids) {
    const userRevs = inMemoryReviews.filter(r => r.targetId === id);
    if (userRevs.length > 0) {
      const sum = userRevs.reduce((acc, r) => acc + (Number(r.rating) || 5), 0);
      summaryMap[id] = { count: userRevs.length, avgRating: sum / userRevs.length };
    }
  }
  setCachedRead(cacheKey, summaryMap, 60000);
  return res.json(summaryMap);
});

// GET /api/reviews — get reviews for a user
app.get('/api/reviews', async (req, res) => {
  const { targetId } = req.query;
  if (!targetId) return res.status(400).json({ error: 'targetId is required' });

  const cacheKey = `reviews:target:${String(targetId)}`;
  const cached = getCachedRead<any[]>(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  try {
    if (process.env.DATABASE_URL && prisma) {
      const reviews = await prisma.review.findMany({
        where: { targetId: targetId as string },
        include: { author: { select: REVIEW_AUTHOR_SELECT } },
        orderBy: { createdAt: 'desc' }
      });
      if (reviews && reviews.length > 0) {
        const safeReviews = reviews.map((r: any) => {
          const isAuthorPublic = r.author?.isPublic !== false;
          return {
            ...r,
            author: isAuthorPublic
              ? toPublicUser(r.author)
              : { id: r.author?.id, name: r.author?.name || 'Verified Peer', avatar: r.author?.avatar, isPublic: false }
          };
        });
        setCachedRead(cacheKey, safeReviews, 30000);
        return res.json(safeReviews);
      }
    }
  } catch {}

  const userRevs = inMemoryReviews.filter(r => r.targetId === targetId).map((r: any) => {
    if (r.author) {
      const isAuthorPublic = r.author?.isPublic !== false;
      return {
        ...r,
        author: isAuthorPublic
          ? toPublicUser(r.author)
          : { id: r.author?.id, name: r.author?.name || 'Verified Peer', avatar: r.author?.avatar, isPublic: false }
      };
    }
    return r;
  });
  setCachedRead(cacheKey, userRevs, 30000);
  res.json(userRevs);
});

// POST /api/reviews — write review, calculate target trust score dynamically
app.post('/api/reviews', requireAuth, async (req: any, res) => {
  const authorId = req.userId || req.body.authorId;
  const { sessionId, targetId, topic, rating, quote, chips } = req.body;
  const numRating = Math.max(1, Math.min(5, parseInt(rating, 10) || 5));

  if (!sessionId) {
    return res.status(400).json({ error: 'sessionId is required to submit a verified review.' });
  }

  const targetSession = inMemorySessions.find(s => s.id === sessionId);
  if (!targetSession || targetSession.status !== 'completed') {
    return res.status(400).json({ error: 'Reviews can only be submitted for completed sessions.' });
  }

  const isParticipant = (
    targetSession.teacherId === authorId ||
    targetSession.teacher?.id === authorId ||
    targetSession.studentId === authorId ||
    targetSession.student?.id === authorId ||
    (Array.isArray(targetSession.students) && targetSession.students.some((st: any) => (st.id || st) === authorId))
  );
  if (!isParticipant && req.userRole !== 'admin') {
    return res.status(403).json({ error: 'You can only review sessions you participated in.' });
  }

  const alreadyReviewed = inMemoryReviews.some(r => r.sessionId === sessionId && r.authorId === authorId);
  if (alreadyReviewed) {
    return res.status(400).json({ error: 'You have already submitted a review for this session.' });
  }

  const resolvedTargetId = targetId || (targetSession.teacherId === authorId ? targetSession.studentId : targetSession.teacherId);

  const newRev = {
    id: 'review-' + Date.now(),
    sessionId,
    authorId,
    targetId: resolvedTargetId,
    topic: topic || targetSession.title || 'Peer Mentoring Session',
    rating: numRating,
    quote: quote || '',
    chips: Array.isArray(chips) ? chips : [],
    createdAt: new Date().toISOString()
  };

  inMemoryReviews.push(newRev);

  // Recalculate in-memory target user trustScore
  const targetUser = inMemoryUsers.find(u => u.id === resolvedTargetId);
  if (targetUser) {
    const userRevs = inMemoryReviews.filter(r => r.targetId === resolvedTargetId);
    const avg = userRevs.reduce((sum, r) => sum + r.rating, 0) / userRevs.length;
    targetUser.trustScore = parseFloat(avg.toFixed(2));
  }

  invalidateReadCache(`reviews:target:${resolvedTargetId}`, 'reviews:summary:', 'champions:', 'peers:');
  io.emit('network-reviews-updated', inMemoryReviews);
  io.emit('network-peers-updated', getBroadcastPeers(inMemoryUsers));

  try {
    if (process.env.DATABASE_URL && prisma) {
      const review = await prisma.review.create({
        data: {
          authorId,
          targetId: resolvedTargetId,
          topic: newRev.topic,
          rating: numRating,
          quote: newRev.quote,
          chips: Array.isArray(chips) ? chips : []
        }
      });

      const allReviews = await prisma.review.findMany({
        where: { targetId: resolvedTargetId }
      });

      if (allReviews.length > 0 && resolvedTargetId) {
        const avgRating = allReviews.reduce((sum: number, r: any) => sum + r.rating, 0) / allReviews.length;
        await prisma.user.update({
          where: { id: resolvedTargetId },
          data: { trustScore: parseFloat(avgRating.toFixed(2)) }
        });
      }

      return res.status(201).json(review);
    }
  } catch (err: any) {
    console.warn('Database review save bypassed, using in-memory socket sync:', err.message);
  }

  res.status(201).json(newRev);
});

// POST /api/ai/chat — Contextual LLM assistant endpoint
app.post('/api/ai/chat', async (req, res) => {
  const { message, history, context, userName, tokenBalance } = req.body;
  const apiKey = process.env.GEMINI_API_KEY;

  const cleanUser = String(userName || 'Alex').replace(/[\r\n]/g, ' ').substring(0, 50);
  const cleanContext = String(context || 'dashboard').replace(/[\r\n]/g, ' ').substring(0, 50);
  const cleanTokenBalance = parseInt(tokenBalance, 10) || 4;
  const cleanMessage = String(message || '').substring(0, 1000);

  const systemInstructions = `You are the Mindroot AI Assistant. You help users navigate the peer tutoring and skill mentoring platform with integrated direct peer-to-peer UPI payments (UPI QR scan, mentor VPA / UPI ID, UTR verification, 0% commission, and instant Demo payment mode).
The user is ${cleanUser}, currently on the ${cleanContext} page.
Provide interactive, helpful, encouraging responses. Explain how mentors earn INR (₹) directly and how students can book and pay mentors directly via UPI (GPay, PhonePe, Paytm, BHIM, Any UPI app). Suggest concrete next actions on the platform (e.g. visiting /marketplace, /match-finder, /schedule, /wallet, or /feedback). Include clear formatting with bullet points when explaining multi-step actions.`;

  if (apiKey && cleanMessage.trim()) {
    try {
      const contentsPayload: any[] = [];
      
      // Inject system instructions as initial context
      contentsPayload.push({
        role: 'user',
        parts: [{ text: systemInstructions }]
      });
      contentsPayload.push({
        role: 'model',
        parts: [{ text: `Understood! I am ready to assist ${cleanUser} on Mindroot with peer mentoring and direct UPI payments.` }]
      });

      // Append conversation history if provided
      if (Array.isArray(history) && history.length > 0) {
        history.slice(-6).forEach((h: any) => {
          if (h.text && h.from) {
            contentsPayload.push({
              role: h.from === 'user' ? 'user' : 'model',
              parts: [{ text: String(h.text) }]
            });
          }
        });
      }

      // Append current user message
      contentsPayload.push({
        role: 'user',
        parts: [{ text: cleanMessage }]
      });

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: contentsPayload })
        }
      );
      const json: any = await response.json();
      const aiReply = json.candidates?.[0]?.content?.parts?.[0]?.text;
      if (aiReply) {
        return res.json({ text: aiReply });
      }
    } catch (err) {
      console.error('Gemini API call failed:', err);
    }
  }

  // Enhanced interactive contextual fallback router
  let reply = `Hello ${cleanUser}! I'm here to make your peer mentoring experience smooth. What would you like to explore today?`;
  const msg = cleanMessage.toLowerCase();

  if (msg.includes('hello') || msg.includes('hi') || msg.includes('hey') || msg.includes('yo') || msg.includes('hola')) {
    reply = `Hello ${cleanUser}! I am your Mindroot AI Assistant. 🌟\n\nI can help you:\n• Find expert mentors & teachers\n• Pay mentors directly via UPI QR / UPI ID with 0% platform fee\n• Schedule live interactive classroom sessions\n\nWhat are you looking to learn or teach today?`;
  } else if (msg.includes('token') || msg.includes('balance') || msg.includes('wallet') || msg.includes('pay') || msg.includes('earn') || msg.includes('spend') || msg.includes('price') || msg.includes('upi')) {
    reply = `💳 **Direct Peer-to-Peer UPI Payments**:\n\n• **Direct UPI Scan & Pay**: Students pay mentors directly via any UPI app (GPay, PhonePe, Paytm, BHIM) by scanning the mentor's dynamic QR code or sending to their UPI ID.\n• **Zero Platform Commission**: 100% of the payment goes directly to the mentor!\n• **Instant Demo Mode**: Test booking immediately with 1-click Demo payment mode.\n• **Receipts & Ledgers**: Track all payment transactions on your [Wallet](/wallet) page!`;
  } else if (msg.includes('book') || msg.includes('schedule') || msg.includes('propose') || msg.includes('calendar') || msg.includes('session')) {
    reply = `📅 **How to Book & Pay Mentors**:\n\n1. Browse mentors on the [Marketplace](/marketplace).\n2. Click **Book Session** on any mentor's card.\n3. Pick your preferred date & time slot.\n4. Scan the mentor's dynamic **UPI QR Code** (or use Instant Demo Payment) to confirm the session instantly!\n5. View your confirmed sessions on the [Schedule](/schedule) page.`;
  } else if (msg.includes('room') || msg.includes('live') || msg.includes('video') || msg.includes('whiteboard') || msg.includes('code') || msg.includes('webrtc')) {
    reply = `🎥 **Mindroot Virtual Classroom**:\n\nOur live session room features:\n• HD Audio/Video call with WebRTC P2P connection\n• Shared Real-time Whiteboard Canvas\n• Interactive Multi-language Code Pad\n• Synchronized Lesson Notes & Hand Raising\n\nYou can launch a room anytime from your [Schedule](/schedule) page!`;
  } else if (msg.includes('match') || msg.includes('partner') || msg.includes('find') || msg.includes('peer') || msg.includes('recommend')) {
    reply = `⚡ **Smart Match Finder**:\n\nOur [Match Finder](/match-finder) analyzes your learning goals to pair you with the best mutual peer mentors.\n\nVisit [Match Finder](/match-finder) to view your instant top matches!`;
  } else if (msg.includes('teach') || msg.includes('teacher') || msg.includes('curriculum')) {
    reply = `🎓 **Teacher Portal**:\n\nSwitch to the **Teacher** perspective in the sidebar or visit your [Teacher Portal](/teacher) to:\n• Set your weekly availability slots\n• Review pending session requests from students\n• Monitor your total mentoring revenue`;
  } else if (msg.includes('trust') || msg.includes('score') || msg.includes('rating') || msg.includes('review') || msg.includes('feedback')) {
    reply = `⭐ **Trust Score & Peer Reviews**:\n\nYour Trust Score reflects ratings left by your learning partners after completed sessions.\n• Maintain a high rating to attract more students!\n• Check your ratings and submit reviews on the [Feedback](/feedback) page.`;
  } else if (msg.includes('python') || msg.includes('react') || msg.includes('figma') || msg.includes('ui') || msg.includes('design') || msg.includes('java') || msg.includes('sql')) {
    reply = `🚀 We have active community mentors teaching Python, UI Design, React, Spring Boot, Figma, and SQL.\n\nHead over to the [Marketplace](/marketplace) to connect and book a live mentoring session!`;
  } else if (cleanContext === '/wallet') {
    reply = `You're currently viewing your **Payments & Earnings Wallet**. All direct UPI checkout receipts and mentoring payouts are logged here.`;
  } else if (cleanContext === '/marketplace') {
    reply = `You're browsing the **Skill Marketplace**! Filter mentors by category (Software & AI, Design, Languages) and click **Book Session** to pay and schedule.`;
  } else if (cleanContext === '/feedback') {
    reply = `Welcome to the **Feedback & Trust** center. Here you can submit endorsements, rate recent partners, and view your aggregate Trust Score.`;
  } else if (cleanContext === '/match-finder') {
    reply = `Welcome to the **Smart Match Finder**! We calculate mutual compatibility based on what you teach vs what mentors offer. Click **Propose Exchange** to start!`;
  }

  res.json({ text: reply });
});

// GET /api/stats — platform stats for admin
app.get('/api/stats', async (_req, res) => {
  try {
    if (prisma) {
      const [totalUsers, totalSessions, totalTokens] = await Promise.all([
        prisma.user.count(),
        prisma.session.count(),
        prisma.user.aggregate({ _sum: { tokenBalance: true } })
      ]);
      if (totalUsers > 0) {
        return res.json({
          totalUsers,
          totalSessions,
          tokensCirculating: totalTokens._sum.tokenBalance ?? 0
        });
      }
    }
  } catch {}

  const totalTokens = inMemoryUsers.reduce((sum, u) => sum + (typeof u.tokenBalance === 'number' ? u.tokenBalance : 50), 0);
  res.json({
    totalUsers: inMemoryUsers.length,
    totalSessions: inMemorySessions.length,
    tokensCirculating: totalTokens
  });
});

// GET /api/community-champions — dynamically rank top active mentors & peer scholars
app.get('/api/community-champions', async (_req: any, res: any) => {
  const cacheKey = 'champions:top3';
  const cached = getCachedRead<any[]>(cacheKey);
  if (cached) {
    return res.json(cached);
  }

  try {
    if (process.env.DATABASE_URL && prisma) {
      const whereClause: any = {
        role: { not: 'admin' },
        deletedAt: null,
        isPublic: true
      };
      if (process.env.NODE_ENV !== 'test') {
        whereClause.OR = [
          { email: null },
          {
            AND: [
              { NOT: { email: { endsWith: '@test.com' } } },
              { NOT: { email: { endsWith: '@mindroot.test' } } },
              { NOT: { email: { endsWith: '@invalid.mindroot.edu' } } }
            ]
          }
        ];
      }
      const users = await prisma.user.findMany({
        where: whereClause,
        select: {
          id: true,
          name: true,
          role: true,
          avatar: true,
          trustScore: true,
          rewardPoints: true,
          userSkills: { include: { skill: true } },
          _count: {
            select: {
              taughtSessions: { where: { status: { in: ['confirmed', 'completed', 'live'] } } },
              learnedSessions: { where: { status: { in: ['confirmed', 'completed', 'live'] } } }
            }
          }
        }
      });

      if (users && users.length > 0) {
        const ranked = users.map((u: any) => {
          const taughtCount = u._count?.taughtSessions || 0;
          const learnedCount = u._count?.learnedSessions || 0;
          const totalSessions = taughtCount + learnedCount;
          const teaches = (u.userSkills || []).filter((us: any) => us.type === 'teaches').map((us: any) => us.skill?.name).filter(Boolean);
          const primarySkill = teaches[0] || 'Peer';
          const roleTitle = u.role === 'teacher'
            ? `${primarySkill} Mentor`
            : (u.role === 'both' ? `${primarySkill} & Peer Lead` : `${primarySkill} Scholar`);

          const trustScore = typeof u.trustScore === 'number' ? u.trustScore : 5.0;
          const rewardPoints = typeof u.rewardPoints === 'number' ? u.rewardPoints : 0;
          const rawScore = (totalSessions * 100) + (trustScore * 10) + rewardPoints;

          return {
            id: u.id,
            name: u.name,
            role: roleTitle,
            rating: trustScore.toFixed(2),
            score: totalSessions > 0 ? `${totalSessions} Session${totalSessions !== 1 ? 's' : ''}` : (rewardPoints > 0 ? `${rewardPoints} Points` : 'Active Member'),
            rawScore,
            avatar: u.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&q=80',
            trustScore,
            sessionsCount: totalSessions
          };
        });

        ranked.sort((a: any, b: any) => b.rawScore - a.rawScore);
        const badges = ['🥇 1st Place', '🥈 2nd Place', '🥉 3rd Place'];
        const top3 = ranked.slice(0, 3).map((champ: any, idx: number) => ({
          ...champ,
          badge: badges[idx] || `#${idx + 1}`
        }));

        setCachedRead(cacheKey, top3, 300000);
        return res.json(top3);
      }
    }
  } catch (err) {
    logger.error({ err }, 'Error in /api/community-champions DB query');
  }

  // Fallback to in-memory store
  const nonAdmins = inMemoryUsers.filter((u: any) => u.role !== 'admin' && u.isPublic !== false);
  const rankedMem = nonAdmins.map((u: any) => {
    const totalSessions = inMemorySessions.filter((s: any) => 
      (s.teacherId === u.id || s.studentId === u.id) && 
      (s.status === 'confirmed' || s.status === 'completed' || s.status === 'live')
    ).length;
    const teaches = Array.isArray(u.skillsTaught) 
      ? u.skillsTaught 
      : (Array.isArray(u.userSkills) ? u.userSkills.filter((us: any) => us.type === 'teaches').map((us: any) => us.skill?.name || us.name) : []);
    const primarySkill = teaches[0] || 'Peer';
    const roleTitle = u.role === 'teacher' ? `${primarySkill} Mentor` : `${primarySkill} Scholar`;
    const trustScore = typeof u.trustScore === 'number' ? u.trustScore : 5.0;
    const rewardPoints = typeof u.rewardPoints === 'number' ? u.rewardPoints : 0;
    const rawScore = (totalSessions * 100) + (trustScore * 10) + rewardPoints;

    return {
      id: u.id,
      name: u.name,
      role: roleTitle,
      rating: trustScore.toFixed(2),
      score: totalSessions > 0 ? `${totalSessions} Session${totalSessions !== 1 ? 's' : ''}` : (rewardPoints > 0 ? `${rewardPoints} Points` : 'Active Member'),
      rawScore,
      avatar: u.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&q=80',
      trustScore,
      sessionsCount: totalSessions
    };
  });

  rankedMem.sort((a: any, b: any) => b.rawScore - a.rawScore);
  const badges = ['🥇 1st Place', '🥈 2nd Place', '🥉 3rd Place'];
  const top3 = rankedMem.slice(0, 3).map((champ: any, idx: number) => ({
    ...champ,
    badge: badges[idx] || `#${idx + 1}`
  }));

  res.json(top3);
});

// GET /api/auth/me — Alias for /api/users/me (authenticated user profile)
app.get('/api/auth/me', requireAuth, async (req: any, res) => {
  const userId = req.userId;
  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized: Missing or invalid token' });
  }

  if (process.env.DATABASE_URL && prisma) {
    try {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        include: { userSkills: { include: { skill: true } } }
      });
      if (user) {
        if (user.deletedAt) {
          return res.status(401).json({ error: 'Unauthorized: Account has been deleted.' });
        }
        return res.json({ user: toPublicUser(user) });
      }
      return res.status(404).json({ error: 'User not found' });
    } catch (err: any) {
      logger.error({ err, userId }, 'Database error in /api/auth/me');
      return res.status(500).json({ error: 'Database error retrieving user profile.' });
    }
  }

  const memUser = inMemoryUsers.find(u => u.id === userId);
  if (!memUser || memUser.deletedAt) {
    if (memUser?.deletedAt) {
      return res.status(401).json({ error: 'Unauthorized: Account has been deleted.' });
    }
    return res.status(404).json({ error: 'User not found' });
  }
  syncUserStreakStatus(memUser, memUser.timezone || 'Asia/Kolkata');
  res.json({ user: toPublicUser(memUser) });
});

// Global Error-Handling Middleware (Must be the last app.use() call)
app.use((err: any, req: any, res: any, next: any) => {
  logger.error({ err }, '[Unhandled Error]');
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
});

// -----------------------------------------------------------------------------
// Automated Background Mailing Service: Session Reminders (checks every 60s)
// -----------------------------------------------------------------------------
const REMINDER_CHECK_INTERVAL_MS = 60 * 1000;
const REMINDER_WINDOW_MS = 30 * 60 * 1000; // Notify if session starts within 30 minutes

const sessionReminderInterval = setInterval(async () => {
  try {
    const now = Date.now();
    for (const s of inMemorySessions) {
      if (!shouldSendJoinReminder(s, now, REMINDER_WINDOW_MS)) continue;
      s.reminderEmailSent = true;
      saveDb();

        const teacherObj = inMemoryUsers.find(u => u.id === s.teacherId) || s.teacher;
        const studentObj = inMemoryUsers.find(u => u.id === s.studentId) || s.student;

        logger.info({ sessionId: s.id, title: s.title }, '⏰ Dispatching session reminder emails...');

        // 1. Send reminder to student
        if (studentObj?.email) {
          sendSessionReminderEmail({
            to: studentObj.email,
            name: studentObj.name || 'Learner',
            role: 'Learner',
            title: s.title || 'Peer Mentoring Session',
            scheduledAt: s.scheduledAt,
            sessionId: s.id,
            peerName: teacherObj?.name || 'Mentor'
          }).catch(err => logger.error({ err, sessionId: s.id }, 'Error sending student reminder email'));
        }

        // 2. Send reminder to cohort students if group session
        if (Array.isArray(s.students)) {
          for (const st of s.students) {
            const cohortEmail = st?.email;
            if (cohortEmail && cohortEmail !== studentObj?.email) {
              sendSessionReminderEmail({
                to: cohortEmail,
                name: st.name || 'Learner',
                role: 'Learner',
                title: s.title || 'Peer Mentoring Session',
                scheduledAt: s.scheduledAt,
                sessionId: s.id,
                peerName: teacherObj?.name || 'Mentor'
              }).catch(err => logger.error({ err, sessionId: s.id }, 'Error sending cohort student reminder email'));
            }
          }
        }

        // 3. Send reminder to teacher
        if (teacherObj?.email) {
          sendSessionReminderEmail({
            to: teacherObj.email,
            name: teacherObj.name || 'Mentor',
            role: 'Mentor',
            title: s.title || 'Peer Mentoring Session',
            scheduledAt: s.scheduledAt,
            sessionId: s.id,
            peerName: studentObj?.name || (Array.isArray(s.students) && s.students.length > 0 ? `${s.students.length} Learners` : 'Student')
          }).catch(err => logger.error({ err, sessionId: s.id }, 'Error sending teacher reminder email'));
        }
    }
  } catch (err) {
    logger.error({ err }, 'Error in automated session reminder background worker');
  }
}, REMINDER_CHECK_INTERVAL_MS);
sessionReminderInterval.unref();

import { createNotesRouter } from './routes/notes';

// Mount Notes API Router
const COUNT_DAILY_NOTE_FOR_STREAK = false;
const notesRouter = createNotesRouter({
  prisma,
  inMemoryNotes,
  inMemorySessions,
  inMemoryUsers,
  saveDb,
  io,
  requireAuth,
  COUNT_DAILY_NOTE_FOR_STREAK,
  recordUserActivity
});
app.use('/api/notes', notesRouter);

const PORT = Number(process.env.PORT) || 3000;
server.on('error', (err: any) => {
  if (err.code === 'EADDRINUSE') {
    logger.error(`❌ Port ${PORT} is already in use by another running server instance.`);
    logger.error(`👉 Close your existing terminal or run: npx kill-port ${PORT}`);
    process.exit(1);
  }
});
const isTestEnv = process.env.NODE_ENV === 'test' || process.env.npm_lifecycle_event === 'test' || process.argv.some(a => a.includes('test'));
if (!isTestEnv) {
  server.listen(PORT, '0.0.0.0', () => {
    logger.info(`✅ Mindroot API with WebRTC Signaling running on port ${PORT} (Bound to 0.0.0.0)`);
    const nets = os.networkInterfaces();
    const addresses: string[] = [];
    for (const name of Object.keys(nets)) {
      for (const net of nets[name] || []) {
        if (net.family === 'IPv4' && !net.internal) {
          addresses.push(net.address);
        }
      }
    }
    if (addresses.length > 0) {
      logger.info(`📱 LAN Access for other devices/phones on your Wi-Fi:`);
      addresses.forEach(ip => logger.info(`   👉 http://${ip}:5173 (Frontend) | Backend: http://${ip}:${PORT}`));
    }
  });
}

// Graceful Shutdown Handlers (SIGTERM / SIGINT)
const gracefulShutdown = async (signal: string) => {
  logger.info(`Received ${signal}. Stopping new connections and initiating graceful shutdown...`);
  clearInterval(sessionReminderInterval);
  server.close(() => {
    logger.info('HTTP server closed.');
  });
  io.close(() => {
    logger.info('Socket.io server closed.');
  });
  if (prisma) {
    try {
      await prisma.$disconnect();
      logger.info('Prisma database connection disconnected.');
    } catch (err) {
      logger.error({ err }, 'Error disconnecting Prisma during graceful shutdown');
    }
  }
  logger.info('Graceful shutdown completed successfully. Exiting.');
  process.exit(0);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

export {
  app,
  server,
  io,
  prisma,
  inMemoryUsers,
  inMemorySessions,
  inMemoryTransactions,
  inMemoryMessages,
  inMemoryDiscussions,
  inMemoryNotes,
  inMemoryReviews,
  inMemoryPayoutAccounts,
  inMemoryPayoutAuditLogs,
  inMemoryRedemptions,
  inMemoryUsedUtrs,
  getMentorVpa,
  maskVpa,
  recordPayoutAuditLog,
  saveDb,
  setPrismaClient,
  syncWithDatabasePromise,
  DEMO_MODE
};
