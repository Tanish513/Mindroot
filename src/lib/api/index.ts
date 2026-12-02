import { io } from 'socket.io-client';
import { getBackendUrl } from '../env';
import { isSlotConflicting, getTeacherActiveBookings } from '../bookingRules';
import { calculateSeatPrice } from '../pricing';

const getBASE = () => getBackendUrl();

export const getSocketAuthToken = () => {
  if (typeof window === 'undefined') return '';
  let token = getAuthItem('mindroot_auth_token');
  if (!token) {
    try {
      const stored = getAuthItem('mindroot_current_user');
      if (stored) {
        const u = JSON.parse(stored);
        if (u?.id) token = `dev-token-${u.id}`;
      }
    } catch {}
  }
  return token || '';
};

export const globalSocket = io(getBackendUrl(), { 
  path: '/socket.io', 
  transports: ['polling', 'websocket'],
  auth: (cb) => {
    const token = getSocketAuthToken();
    cb({ token });
  },
  reconnectionAttempts: 10,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 10000,
  randomizationFactor: 0.5
});

export const updateSocketAuth = (token?: string) => {
  const t = token || getSocketAuthToken();
  (globalSocket as any).auth = { token: t };
  if (globalSocket.connected) {
    globalSocket.disconnect().connect();
  } else {
    globalSocket.connect();
  }
};
const globalBc = new BroadcastChannel('mindroot_network_sync');

export const isSocketConnected = (): boolean => {
  return globalSocket.connected;
};

const socketConnectionListeners: Array<(connected: boolean) => void> = [];

export const onSocketConnectionChange = (cb: (connected: boolean) => void) => {
  socketConnectionListeners.push(cb);
  try {
    cb(globalSocket.connected);
  } catch {}
  return () => {
    const idx = socketConnectionListeners.indexOf(cb);
    if (idx >= 0) socketConnectionListeners.splice(idx, 1);
  };
};

const notifySocketConnection = (connected: boolean) => {
  socketConnectionListeners.forEach(cb => {
    try { cb(connected); } catch {}
  });
};

// Safe LocalStorage helpers with size limits to prevent QuotaExceededError
const sanitizeForStorage = (data: any): any => {
  if (data === null || data === undefined) return data;
  if (typeof data === 'string') {
    if (data.startsWith('data:') && data.length > 10000) {
      return '';
    }
    if (data.length > 50000) {
      return data.substring(0, 1000);
    }
    return data;
  }
  if (Array.isArray(data)) {
    return data.map(sanitizeForStorage);
  }
  if (typeof data === 'object') {
    const cleaned: any = {};
    for (const k of Object.keys(data)) {
      cleaned[k] = sanitizeForStorage(data[k]);
    }
    return cleaned;
  }
  return data;
};

export const safeSetStorage = (key: string, value: any, maxItems = 50) => {
  try {
    const dataToSave = Array.isArray(value) 
      ? value.slice(-maxItems) 
      : (typeof value === 'object' && value !== null ? sanitizeForStorage(value) : value);
    const str = typeof dataToSave === 'string' ? dataToSave : JSON.stringify(dataToSave);
    localStorage.setItem(key, str);
  } catch (err) {
    console.warn(`[Storage Warning] Failed to set key "${key}", attempting storage quota recovery:`, err);
    try {
      // Clear non-critical caches to free up quota
      const cacheKeysToClear = [
        'mindroot_known_messages',
        'mindroot_known_transactions',
        'mindroot_notifications',
        'mindroot_known_sessions',
        'mindroot_known_peers'
      ];
      for (const k of cacheKeysToClear) {
        if (k !== key) {
          localStorage.removeItem(k);
        }
      }
      let sanitized = sanitizeForStorage(value);
      if (Array.isArray(sanitized)) {
        sanitized = sanitized.slice(-15);
      }
      const str = typeof sanitized === 'string' ? sanitized : JSON.stringify(sanitized);
      localStorage.setItem(key, str);
      console.log(`[Storage Recovery] Successfully saved "${key}" after clearing storage quota.`);
    } catch (retryErr) {
      console.error(`[Storage Error] Could not persist "${key}" to localStorage:`, retryErr);
    }
  }
};

export const safeGetStorage = <T>(key: string, fallback: T): T => {
  try {
    const item = localStorage.getItem(key);
    if (!item) return fallback;
    try {
      return JSON.parse(item);
    } catch {
      return item as unknown as T;
    }
  } catch {
    return fallback;
  }
};

// Tab-isolated session storage helpers
export function getAuthItem(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const sessionVal = sessionStorage.getItem(key);
    if (sessionVal !== null) return sessionVal;
    const localVal = localStorage.getItem(key);
    if (localVal !== null) {
      try {
        sessionStorage.setItem(key, localVal);
      } catch {}
      return localVal;
    }
  } catch {}
  return null;
}

export function setAuthItem(key: string, value: any): void {
  if (typeof window === "undefined") return;
  const str = typeof value === "string" ? value : JSON.stringify(value);
  try {
    sessionStorage.setItem(key, str);
  } catch (e) {
    console.warn(`[Storage Warning] Failed to write "${key}" to sessionStorage:`, e);
  }
  try {
    safeSetStorage(key, value);
  } catch {}
}

export function removeAuthItem(key: string): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(key);
  } catch {}
  try {
    localStorage.removeItem(key);
  } catch {}
}

export function getSessionApproverId(session: any): string {
  if (!session) return '';
  if (session.isSwap && session.proposerId) {
    if (session.proposerId === session.studentId) return session.teacherId || session.teacher?.id || '';
    return session.studentId || session.student?.id || '';
  }
  return session.teacherId || session.teacher?.id || '';
}

export function shouldSendJoinReminder(session: any, nowMs: number = Date.now()): boolean {
  if (!session || !session.scheduledAt) return false;
  const status = session.status;
  if (status !== 'confirmed' && status !== 'live') return false;
  
  const startTime = new Date(session.scheduledAt).getTime();
  const timeUntilStart = startTime - nowMs;
  const fiveMinMs = 5 * 60 * 1000;
  const durationMs = (session.durationMin || 60) * 60 * 1000;

  return timeUntilStart <= fiveMinMs && timeUntilStart >= -durationMs;
}

export function resolveSessionRole(session: any, userId?: string, clientDeclaredRole?: string): 'teacher' | 'student' | 'observer' {
  if (!session || !userId) {
    if (clientDeclaredRole === 'teacher') return 'teacher';
    return 'student';
  }
  if (session.isSwap) {
    const isParticipant = session.teacherId === userId || session.teacher?.id === userId ||
                          session.studentId === userId || session.student?.id === userId;
    return isParticipant ? 'teacher' : 'observer';
  }
  if (session.teacherId === userId || session.teacher?.id === userId) {
    return 'teacher';
  }
  const isStudent = session.studentId === userId || 
                    session.student?.id === userId || 
                    (Array.isArray(session.students) && session.students.some((st: any) => (st.id || st) === userId));
  if (isStudent) return 'student';
  if (clientDeclaredRole === 'teacher') return 'teacher';
  return 'observer';
}

const sessionRequestListeners: Array<(session: any) => void> = [];
const sessionStatusListeners: Array<(session: any) => void> = [];

export const onSessionRequestCreated = (cb: (session: any) => void) => {
  sessionRequestListeners.push(cb);
  return () => {
    const idx = sessionRequestListeners.indexOf(cb);
    if (idx >= 0) sessionRequestListeners.splice(idx, 1);
  };
};

export const onSessionStatusUpdated = (cb: (session: any) => void) => {
  sessionStatusListeners.push(cb);
  return () => {
    const idx = sessionStatusListeners.indexOf(cb);
    if (idx >= 0) sessionStatusListeners.splice(idx, 1);
  };
};

const peerListeners: Array<(peers: any[]) => void> = [];
const sessionListeners: Array<(sessions: any[]) => void> = [];
const messageListeners: Array<(messages: any[]) => void> = [];
const transactionListeners: Array<(transactions: any[]) => void> = [];

export const onPeersUpdated = (cb: (peers: any[]) => void) => {
  peerListeners.push(cb);
  return () => {
    const idx = peerListeners.indexOf(cb);
    if (idx >= 0) peerListeners.splice(idx, 1);
  };
};

export const onSessionsUpdated = (cb: (sessions: any[]) => void) => {
  sessionListeners.push(cb);
  return () => {
    const idx = sessionListeners.indexOf(cb);
    if (idx >= 0) sessionListeners.splice(idx, 1);
  };
};

export const onMessagesUpdated = (cb: (messages: any[]) => void) => {
  messageListeners.push(cb);
  return () => {
    const idx = messageListeners.indexOf(cb);
    if (idx >= 0) messageListeners.splice(idx, 1);
  };
};

export const onTransactionsUpdated = (cb: (transactions: any[]) => void) => {
  transactionListeners.push(cb);
  return () => {
    const idx = transactionListeners.indexOf(cb);
    if (idx >= 0) transactionListeners.splice(idx, 1);
  };
};

const rewardListeners: Array<(rewards: any) => void> = [];

export const onRewardsUpdated = (cb: (rewards: any) => void) => {
  rewardListeners.push(cb);
  return () => {
    const idx = rewardListeners.indexOf(cb);
    if (idx >= 0) rewardListeners.splice(idx, 1);
  };
};

const discussionListeners: Array<(discussions: any[]) => void> = [];

export const onDiscussionsUpdated = (cb: (discussions: any[]) => void) => {
  discussionListeners.push(cb);
  return () => {
    const idx = discussionListeners.indexOf(cb);
    if (idx >= 0) discussionListeners.splice(idx, 1);
  };
};

const paymentListeners: Array<(payment: any) => void> = [];

export const onPaymentReceived = (cb: (payment: any) => void) => {
  paymentListeners.push(cb);
  return () => {
    const idx = paymentListeners.indexOf(cb);
    if (idx >= 0) paymentListeners.splice(idx, 1);
  };
};

const notifyPeerListeners = (peers: any[]) => {
  peerListeners.forEach(cb => {
    try { cb(peers); } catch {}
  });
};

const notifySessionListeners = (sessions: any[]) => {
  sessionListeners.forEach(cb => {
    try { cb(sessions); } catch {}
  });
};

const notifyMessageListeners = (messages: any[]) => {
  messageListeners.forEach(cb => {
    try { cb(messages); } catch {}
  });
};

const notifyTransactionListeners = (transactions: any[]) => {
  transactionListeners.forEach(cb => {
    try { cb(transactions); } catch {}
  });
};

const notifyRewardListeners = (rewards: any) => {
  rewardListeners.forEach(cb => {
    try { cb(rewards); } catch {}
  });
};

const notifyDiscussionListeners = (discussions: any[]) => {
  discussionListeners.forEach(cb => {
    try { cb(discussions); } catch {}
  });
};

// Multi-laptop real-time synchronization listeners
globalSocket.on('connect', () => {
  notifySocketConnection(true);
  const storedUser = getAuthItem('mindroot_current_user');
  if (storedUser) {
    try {
      const u = JSON.parse(storedUser);
      if (u && u.id) {
        globalSocket.emit('register-user-sync', u);
      }
    } catch {}
  }
});

globalSocket.on('disconnect', () => {
  notifySocketConnection(false);
});

globalSocket.on('connect_error', () => {
  notifySocketConnection(false);
});

globalSocket.on('network-peers-updated', (peers: any[]) => {
  if (Array.isArray(peers) && peers.length) {
    safeSetStorage('mindroot_known_peers', peers);
    notifyPeerListeners(peers);
  }
});

globalSocket.on('network-sessions-updated', (sessions: any[]) => {
  if (Array.isArray(sessions)) {
    safeSetStorage('mindroot_known_sessions', sessions);
    notifySessionListeners(sessions);
  }
});

globalSocket.on('network-transactions-updated', (transactions: any[]) => {
  if (Array.isArray(transactions)) {
    safeSetStorage('mindroot_known_transactions', transactions);
    notifyTransactionListeners(transactions);
  }
});

globalSocket.on('network-rewards-updated', (rewards: any) => {
  notifyRewardListeners(rewards);
});

globalSocket.on('network-discussions-updated', (discussions: any[]) => {
  if (Array.isArray(discussions)) {
    safeSetStorage('mindroot_known_discussions', discussions);
    notifyDiscussionListeners(discussions);
  }
});

globalSocket.on('network-messages-updated', (messages: any[]) => {
  if (Array.isArray(messages)) {
    safeSetStorage('mindroot_known_messages', messages);
    notifyMessageListeners(messages);
  }
});

globalSocket.on('network-rewards-updated', (rewards: any) => {
  notifyRewardListeners(rewards);
});

globalSocket.on('session-payment-received', (data: any) => {
  paymentListeners.forEach(cb => {
    try { cb(data); } catch {}
  });
});

globalSocket.on('session-request-created', (data: any) => {
  sessionRequestListeners.forEach(cb => {
    try { cb(data); } catch {}
  });
});

globalSocket.on('session-status-updated', (data: any) => {
  sessionStatusListeners.forEach(cb => {
    try { cb(data); } catch {}
  });
});

globalBc.onmessage = (e) => {
  if (e.data?.type === 'sync-sessions' && Array.isArray(e.data.sessions)) {
    safeSetStorage('mindroot_known_sessions', e.data.sessions);
    notifySessionListeners(e.data.sessions);
  }
  if (e.data?.type === 'sync-peers' && Array.isArray(e.data.peers)) {
    safeSetStorage('mindroot_known_peers', e.data.peers);
    notifyPeerListeners(e.data.peers);
  }
  if (e.data?.type === 'sync-messages' && Array.isArray(e.data.messages)) {
    safeSetStorage('mindroot_known_messages', e.data.messages);
    notifyMessageListeners(e.data.messages);
  }
  if (e.data?.type === 'sync-rewards') {
    notifyRewardListeners(e.data.rewards);
  }
};

// Calculate session reward loyalty points for students based on duration
export function calcSessionRewardPoints(durationMin: number = 60): number {
  const duration = typeof durationMin === 'number' && !isNaN(durationMin) && durationMin > 0 ? durationMin : 60;
  return Math.max(10, Math.round(15 + (duration / 30) * 5));
}

// Re-export shared pricing functions
export { isValidPrice, roundPrice, calculateBatchPricing, calculateSeatPrice } from '../pricing';
export type { BatchPricing } from '../pricing';

export function getCapacityDetails(capacity: number = 1) {
  switch (capacity) {
    case 1:
      return { label: '1-on-1 Private Lecture', icon: 'person', discountPercent: 0, desc: 'Exclusive personal session' };
    case 2:
      return { label: 'Duo Study (2 Students)', icon: 'group', discountPercent: 20, desc: 'Learn with 1 peer • 20% discount' };
    case 3:
      return { label: 'Trio Batch (3 Students)', icon: 'groups', discountPercent: 30, desc: 'Small group • 30% discount' };
    case 4:
      return { label: 'Small Cohort (4 Students)', icon: 'diversity_3', discountPercent: 40, desc: 'Interactive team • 40% discount' };
    case 5:
    default:
      return { label: 'Group Masterclass (5 Students - Max)', icon: 'school', discountPercent: 50, desc: 'Full batch • 50% discount' };
  }
}

export interface NewSessionInput {
  title: string;
  teacherId: string;
  studentId?: string;
  skillId?: string;
  scheduledAt: string;
  durationMin?: number;
  maxCapacity?: number;
  pricePerStudent?: number;
  amount?: number;
  isSwap?: boolean;
  giveSkill?: string;
  takeSkill?: string;
  proposerId?: string;
  students?: Array<{
    id: string;
    name: string;
    avatar?: string;
    enrolledAt?: string;
    paymentId?: string;
    paymentStatus?: string;
    amountPaid?: number;
  }>;
  [key: string]: any;
}

export interface NewUserInput {
  name: string;
  teaches: string[];
  learns: string[];
}

export interface NewMessageInput {
  senderId: string;
  receiverId: string;
  text: string;
}

export interface NewReviewInput {
  authorId: string;
  targetId: string;
  topic: string;
  rating: number;
  quote: string;
  chips: string[];
}

const isJwtExpired = (token: string): boolean => {
  if (!token || token.startsWith('dev-token-')) return false;
  try {
    const parts = token.split('.');
    if (parts.length === 3) {
      const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload.exp && typeof payload.exp === 'number') {
        return payload.exp * 1000 < Date.now();
      }
    }
  } catch {}
  return false;
};

const getHeaders = () => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json'
  };
  let token = typeof window !== 'undefined' ? getAuthItem('mindroot_auth_token') : null;
  if (token && isJwtExpired(token)) {
    removeAuthItem('mindroot_auth_token');
    token = null;
  }
  if (!token && typeof window !== 'undefined') {
    try {
      const storedUser = getAuthItem('mindroot_current_user');
      if (storedUser) {
        const u = JSON.parse(storedUser);
        if (u?.id) {
          token = `dev-token-${u.id}`;
          setAuthItem('mindroot_auth_token', token);
        }
      }
    } catch {}
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
};

const safeParse = async (r: Response, fallback: any) => {
  try {
    if (r.status === 401 && typeof window !== 'undefined') {
      const existingToken = getAuthItem('mindroot_auth_token');
      if (existingToken && !existingToken.startsWith('dev-token-')) {
        console.warn('[API Auth] 401 Unauthorized encountered with invalid/expired token. Clearing stale auth token and restoring dev session.');
        removeAuthItem('mindroot_auth_token');
        try {
          const storedUser = getAuthItem('mindroot_current_user');
          if (storedUser) {
            const u = JSON.parse(storedUser);
            if (u?.id) {
              setAuthItem('mindroot_auth_token', `dev-token-${u.id}`);
            }
          }
        } catch {}
      }
    }
    const text = await r.text();
    if (!text || !text.trim()) return fallback;
    return JSON.parse(text);
  } catch {
    return fallback;
  }
};

const defaultSeedPeers = [
  {
    id: 'user-admin',
    name: 'System Admin',
    email: 'admin@mindroot.com',
    password: 'admin123',
    avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&q=80',
    role: 'admin',
    trustScore: 5.00,
    tokenBalance: 9999,
    hourlyRate: 0,
    skillsTaught: ['Platform Moderation', 'System Audit'],
    skillsLearned: []
  }
];


export function resolveAttachmentUrl(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('data:') || url.startsWith('blob:') || /^https?:\/\//i.test(url)) {
    return url;
  }
  const base = getBackendUrl().replace(/\/+$/, '');
  const cleanPath = url.startsWith('/') ? url : '/' + url;
  return base + cleanPath;
}

const inflightReadRequests = new Map<string, Promise<any>>();
function dedupeInflightGet<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const existing = inflightReadRequests.get(key);
  if (existing) return existing as Promise<T>;
  const promise = fetcher().finally(() => {
    inflightReadRequests.delete(key);
  });
  inflightReadRequests.set(key, promise);
  return promise;
}

export const api = {
  getTurnCredentials: async (): Promise<{ iceServers: RTCIceServer[] } | null> => {
    try {
      const url = getBackendUrl();
      if (!url) return null;
      const r = await fetch(`${url}/api/turn-credentials`, { headers: getHeaders() });
      if (r.ok) return await safeParse(r, null);
    } catch (err) {
      console.warn('[TURN Credentials] Failed to fetch dynamic TURN credentials:', err);
    }
    return null;
  },

  getConfig: async (): Promise<{ demoMode: boolean }> => {
    try {
      const url = getBackendUrl();
      if (!url) return { demoMode: false };
      const r = await fetch(`${url}/api/config`);
      if (r.ok) return await safeParse(r, { demoMode: false });
    } catch (err) {
      console.warn('[Config] Failed to fetch server config:', err);
    }
    return { demoMode: false };
  },

  syncNetworkUser: (user: any) => {
    if (!user || !user.id) return;
    try {
      const stored = localStorage.getItem('mindroot_known_peers');
      const list = stored ? JSON.parse(stored) : [];
      const idx = list.findIndex((p: any) => p.id === user.id);
      if (idx >= 0) {
        list[idx] = { ...list[idx], ...user };
      } else {
        list.push(user);
      }
      safeSetStorage('mindroot_known_peers', list);
      globalSocket.emit('register-user-sync', user);
      globalBc.postMessage({ type: 'sync-peers', peers: list });

      // Automatically persist to API server only if authenticated
      const token = getAuthItem('mindroot_auth_token');
      if (token && user.id && !user.id.startsWith('peer-')) {
        api.updateUser(user.id, {
          name: user.name,
          hourlyRate: user.hourlyRate,
          batchPricing: user.batchPricing,
          bio: user.bio,
          avatar: user.avatar,
          skillsTaught: user.skillsTaught,
          skillsLearned: user.skillsLearned,
          availability: user.availability,
          isAvailableNow: user.isAvailableNow
        }).catch(() => {});
      }
    } catch {}
  },

  getMe: async () => {
    try {
      const r = await fetch(`${getBASE()}/api/users/me`, { headers: getHeaders() });
      if (r.ok) return await safeParse(r, null);
    } catch {}
    return null;
  },

  getUserProfile: async (id: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/users/${id}`, { headers: getHeaders() });
      if (r.ok) return await safeParse(r, null);
    } catch (err) {
      console.error('Failed to fetch user profile:', err);
    }
    return null;
  },

  toggleVisibility: async (id: string, isPublic: boolean) => {
    let result: any = null;
    try {
      const r = await fetch(`${getBASE()}/api/users/${id}/visibility`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify({ isPublic })
      });
      if (r.ok) result = await safeParse(r, null);
    } catch (err) {
      console.error('Failed to toggle user visibility:', err);
    }

    try {
      const stored = localStorage.getItem('mindroot_known_peers');
      const list: any[] = stored ? JSON.parse(stored) : [];
      const target = list.find(u => u.id === id);
      if (target) {
        target.isPublic = isPublic;
        safeSetStorage('mindroot_known_peers', list);
        globalSocket.emit('register-user-sync', target);
        globalBc.postMessage({ type: 'sync-peers', peers: list });
      }
    } catch {}

    return result || { success: true, id, isPublic };
  },

  getPeers: async () => dedupeInflightGet('peers', async () => {
    let remotePeers: any[] = [];
    try {
      const r = await fetch(`${getBASE()}/api/peers`, { headers: getHeaders() });
      if (r.ok) remotePeers = await safeParse(r, []);
    } catch {}

    const isTestPeer = (p: any) => {
      if (!p) return true;
      const id = (p.id || '').toLowerCase();
      const email = (p.email || '').toLowerCase();
      const name = (p.name || '').toLowerCase();
      return (
        id.includes('test') ||
        id.includes('gap') ||
        id.includes('unconf') ||
        id.includes('conf-') ||
        id.includes('imposter') ||
        id.includes('del-user') ||
        id.includes('bounty') ||
        id.includes('token-student') ||
        id.includes('token-teacher') ||
        id.includes('socket-user') ||
        id.includes('reward-user') ||
        id.includes('rev-') ||
        id.includes('admin-audit') ||
        email.includes('@test.com') ||
        name.includes('unconfigured mentor') ||
        name.includes('configurable mentor') ||
        name.includes('eager student') ||
        name.includes('imposter peer') ||
        name.includes('real teacher') ||
        name.includes('real student') ||
        name.includes('review student') ||
        name.includes('random bystander') ||
        name.includes('review mentor') ||
        name.includes('aiden pearce') ||
        name.includes('question author') ||
        name.includes('genius solver') ||
        name.includes('reward tester') ||
        name.includes('token learner') ||
        name.includes('compiler mentor') ||
        name.includes('socket user')
      );
    };

    remotePeers = remotePeers.filter(p => !isTestPeer(p));

    const storedPeersJson = localStorage.getItem('mindroot_known_peers');
    let localPeers: any[] = [];
    if (storedPeersJson) {
      try { 
        const parsed = JSON.parse(storedPeersJson); 
        // Filter out legacy peer-1/peer-2/peer-3 data and test artifacts
        localPeers = Array.isArray(parsed) ? parsed.filter(p => p && p.id && !p.id.startsWith('peer-') && !isTestPeer(p)) : [];
        if (localPeers.length !== parsed.length) {
          safeSetStorage('mindroot_known_peers', localPeers);
        }
      } catch {}
    }

    const sanitizePeer = (p: any) => {
      if (!p || !p.id) return null;
      const teaches: string[] = Array.isArray(p.skillsTaught) 
        ? p.skillsTaught 
        : (Array.isArray(p.userSkills) ? p.userSkills.filter((us: any) => us && us.type === 'teaches').map((us: any) => us.skill?.name || us.name || '') : []);
      const learns: string[] = Array.isArray(p.skillsLearned) 
        ? p.skillsLearned 
        : (Array.isArray(p.userSkills) ? p.userSkills.filter((us: any) => us && us.type === 'wants_to_learn').map((us: any) => us.skill?.name || us.name || '') : []);

      const formattedUserSkills = (Array.isArray(p.userSkills) && p.userSkills.length > 0)
        ? p.userSkills
        : [
            ...teaches.filter(Boolean).map((tName: string) => ({ id: 's-' + tName, type: 'teaches', skill: { id: 's-' + tName, name: tName, category: 'Software & AI' } })),
            ...learns.filter(Boolean).map((lName: string) => ({ id: 's-' + lName, type: 'wants_to_learn', skill: { id: 's-' + lName, name: lName, category: 'Software & AI' } }))
          ];

      const baseRate = typeof p.hourlyRate === 'number' && !isNaN(p.hourlyRate) && p.hourlyRate >= 0 ? Math.round(p.hourlyRate) : 499;
      const getBatchTier = (cap: number, ratio: number) => {
        if (p.batchPricing && typeof p.batchPricing === 'object') {
          const val = p.batchPricing[cap] !== undefined ? p.batchPricing[cap] : p.batchPricing[String(cap)];
          if (typeof val === 'number' && !isNaN(val) && val >= 0) return Math.round(val);
          if (typeof val === 'string' && val.trim() !== '' && !isNaN(Number(val)) && Number(val) >= 0) return Math.round(Number(val));
        }
        return Math.round(baseRate * ratio);
      };
      const batchPricing = {
        1: getBatchTier(1, 1),
        2: getBatchTier(2, 0.8),
        3: getBatchTier(3, 0.7),
        4: getBatchTier(4, 0.6),
        5: getBatchTier(5, 0.5),
      };

      return {
        ...p,
        role: p.role || (teaches.length && learns.length ? 'both' : (teaches.length ? 'teacher' : 'student')),
        isPublic: p.isPublic !== undefined ? Boolean(p.isPublic) : true,
        trustScore: typeof p.trustScore === 'number' ? p.trustScore : 5.0,
        tokenBalance: typeof p.tokenBalance === 'number' ? p.tokenBalance : 50,
        hourlyRate: baseRate,
        batchPricing,
        skillsTaught: teaches,
        skillsLearned: learns,
        userSkills: formattedUserSkills
      };
    };

    const allMap = new Map<string, any>();

    // If remote has data, prefer remote data
    if (remotePeers.length > 0) {
      remotePeers.forEach(p => {
        const sanitized = sanitizePeer(p);
        if (sanitized) allMap.set(sanitized.id, sanitized);
      });
    } else if (localPeers.length > 0) {
      localPeers.forEach(p => {
        const sanitized = sanitizePeer(p);
        if (sanitized) allMap.set(sanitized.id, sanitized);
      });
    } else {
      defaultSeedPeers.forEach(p => {
        const sanitized = sanitizePeer(p);
        if (sanitized) allMap.set(sanitized.id, sanitized);
      });
    }

    return Array.from(allMap.values()).filter(p => p && p.isPublic !== false);
  }),

  getCommunityChampions: async (): Promise<any[]> => dedupeInflightGet('champions', async () => {
    try {
      const r = await fetch(`${getBASE()}/api/community-champions`, { headers: getHeaders() });
      if (r.ok) {
        const data = await safeParse(r, []);
        if (Array.isArray(data) && data.length > 0) return data;
      }
    } catch (err) {
      console.warn('[Community Champions] Failed to fetch remote champions:', err);
    }

    // Dynamic fallback from available peers
    try {
      const peers = await api.getPeers();
      if (!peers || peers.length === 0) return [];

      const ranked = peers.map((p: any) => {
        const teaches: string[] = Array.isArray(p.skillsTaught)
          ? p.skillsTaught
          : (Array.isArray(p.userSkills) ? p.userSkills.filter((us: any) => us.type === 'teaches').map((us: any) => us.skill?.name) : []);
        const primarySkill = teaches[0] || 'Peer';
        const roleTitle = p.role === 'teacher' ? `${primarySkill} Mentor` : `${primarySkill} Scholar`;
        const trustScore = typeof p.trustScore === 'number' ? p.trustScore : 5.0;
        const rewardPoints = typeof p.rewardPoints === 'number' ? p.rewardPoints : 0;
        const rawScore = (trustScore * 10) + rewardPoints;

        return {
          id: p.id,
          name: p.name,
          role: roleTitle,
          rating: trustScore.toFixed(2),
          score: rewardPoints > 0 ? `${rewardPoints} Points` : 'Active Member',
          rawScore,
          avatar: p.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=256&q=80',
          trustScore
        };
      });

      ranked.sort((a, b) => b.rawScore - a.rawScore);
      const badges = ['🥇 1st Place', '🥈 2nd Place', '🥉 3rd Place'];
      return ranked.slice(0, 3).map((c, i) => ({
        ...c,
        badge: badges[i] || `#${i + 1}`
      }));
    } catch {
      return [];
    }
  }),

  deleteUser: async (id: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/users/${id}`, {
        method: 'DELETE',
        headers: getHeaders()
      });
      const data = await safeParse(r, { success: r.ok });

      // Update local storage cache
      const stored = localStorage.getItem('mindroot_known_peers');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          const filtered = parsed.filter((p: any) => p.id !== id);
          safeSetStorage('mindroot_known_peers', filtered);
          notifyPeerListeners(filtered);
        } catch {}
      }
      return data;
    } catch (err) {
      console.error('Failed to delete user:', err);
      return { success: false };
    }
  },

  deleteSession: async (id: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/sessions/${id}`, {
        method: 'DELETE',
        headers: getHeaders()
      });
      const data = await safeParse(r, { success: r.ok });

      // Update local storage cache
      const stored = localStorage.getItem('mindroot_known_sessions');
      if (stored) {
        try {
          const parsed = JSON.parse(stored);
          const filtered = parsed.filter((s: any) => s.id !== id);
          safeSetStorage('mindroot_known_sessions', filtered);
          notifySessionListeners(filtered);
        } catch {}
      }
      return data;
    } catch (err) {
      console.error('Failed to delete session:', err);
      return { success: false };
    }
  },

  getPendingApprovalCount: async (): Promise<{ count: number; sessions: any[] }> => dedupeInflightGet('pending-count', async () => {
    try {
      const r = await fetch(`${getBASE()}/api/sessions/pending-count`, { headers: getHeaders() });
      if (r.ok) {
        const data = await safeParse(r, null);
        if (data && typeof data.count === 'number') {
          return data;
        }
      }
    } catch (err) {
      console.warn('[Pending Approval Count] Failed to fetch from REST endpoint, falling back to session filter:', err);
    }

    try {
      const allSessions = await api.getSessions();
      let userId = '';
      const storedUser = typeof window !== 'undefined' ? getAuthItem('mindroot_current_user') : null;
      if (storedUser) {
        try {
          const u = JSON.parse(storedUser);
          userId = u?.id || '';
        } catch {}
      }
      if (!userId) return { count: 0, sessions: [] };
      const pendingSessions = allSessions.filter((s: any) => {
        const approverId = getSessionApproverId(s);
        return approverId === userId && s.status === 'pending';
      });
      return { count: pendingSessions.length, sessions: pendingSessions };
    } catch {
      return { count: 0, sessions: [] };
    }
  }),

  getSessions: async () => dedupeInflightGet('sessions', async () => {
    let remoteSessions: any[] = [];
    try {
      const r = await fetch(`${getBASE()}/api/sessions`, { headers: getHeaders() });
      if (r.ok) remoteSessions = await safeParse(r, []);
    } catch {}

    let localSessions: any[] = [];
    const storedSess = localStorage.getItem('mindroot_known_sessions');
    if (storedSess) {
      try { localSessions = JSON.parse(storedSess); } catch {}
    }

    const now = Date.now();
    let hasChanged = false;

    const map = new Map<string, any>();
    [...localSessions, ...remoteSessions].forEach(s => {
      if (s && s.id) {
        if (s.scheduledAt) {
          const startTime = new Date(s.scheduledAt).getTime();
          const durationMs = (s.durationMin || 60) * 60 * 1000;
          if ((s.status === 'confirmed' || s.status === 'live') && (startTime + durationMs <= now)) {
            s.status = 'completed';
            hasChanged = true;
          }
        }
        if (s.paymentStatus === 'paid' && Array.isArray(s.students)) {
          s.students.forEach((st: any) => {
            if (st.paymentStatus !== 'paid') {
              st.paymentStatus = 'paid';
              st.amountDue = 0;
              hasChanged = true;
            }
          });
        }
        map.set(s.id, s);
      }
    });

    const resultList = Array.from(map.values());
    if (hasChanged) {
      safeSetStorage('mindroot_known_sessions', resultList);
    }

    return resultList;
  }),

  getTeacherBookedSlots: async (teacherId: string, from?: string, to?: string) => {
    try {
      let url = `${getBASE()}/api/teachers/${encodeURIComponent(teacherId)}/booked-slots`;
      const params = new URLSearchParams();
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      const queryStr = params.toString();
      if (queryStr) url += `?${queryStr}`;

      const r = await fetch(url, { headers: getHeaders() });
      if (r.ok) {
        const data = await safeParse(r, null);
        if (data && Array.isArray(data.bookedSlots)) {
          return data.bookedSlots;
        }
      }
    } catch (err) {
      console.warn('Failed to fetch teacher booked slots from backend:', err);
    }

    const stored = localStorage.getItem('mindroot_known_sessions');
    const sessions: any[] = stored ? JSON.parse(stored) : [];
    const fromMs = from ? new Date(from).getTime() : undefined;
    const toMs = to ? new Date(to).getTime() : undefined;
    return getTeacherActiveBookings(sessions, teacherId, fromMs, toMs);
  },

  checkSlotAvailability: async (teacherId: string, scheduledAt: string, durationMin: number = 60, signal?: AbortSignal) => {
    try {
      const url = `${getBASE()}/api/teachers/${encodeURIComponent(teacherId)}/slot-check?scheduledAt=${encodeURIComponent(scheduledAt)}&durationMin=${durationMin}`;
      const r = await fetch(url, { headers: getHeaders(), signal });
      if (r.ok) {
        const data = await safeParse(r, null);
        if (data && typeof data.available === 'boolean') {
          return data;
        }
      }
    } catch (err: any) {
      if (err.name === 'AbortError') throw err;
      console.warn('Backend slot-check failed, evaluating locally:', err);
    }

    const stored = localStorage.getItem('mindroot_known_sessions');
    const sessions: any[] = stored ? JSON.parse(stored) : [];
    const reqStart = new Date(scheduledAt).getTime();
    const conflict = isSlotConflicting(sessions, teacherId, reqStart, durationMin);

    if (conflict) {
      return {
        available: false,
        conflict: true,
        teacherId,
        requestedStart: scheduledAt,
        conflictingSession: conflict,
        nearestSlot: null,
        nearestSlotFormatted: null,
        hasAvailability: false
      };
    }

    return {
      available: true,
      conflict: false,
      teacherId,
      requestedStart: scheduledAt,
      message: 'Slot is available'
    };
  },

  getTransactions: async (userId?: string) => dedupeInflightGet(`tx:${userId || 'me'}`, async () => {
    try {
      const url = userId ? `${getBASE()}/api/transactions?userId=${userId}` : `${getBASE()}/api/transactions`;
      const r = await fetch(url, { headers: getHeaders() });
      if (r.ok) return await safeParse(r, []);
    } catch {}
    return [];
  }),

  getStats: async () => {
    try {
      const r = await fetch(`${getBASE()}/api/stats`, { headers: getHeaders() });
      if (r.ok) return await safeParse(r, null);
    } catch {}
    return null;
  },

  getRewards: async () => {
    try {
      const r = await fetch(`${getBASE()}/api/rewards`, { headers: getHeaders() });
      if (r.ok) return await safeParse(r, []);
    } catch (err) {
      console.warn('Failed to fetch rewards:', err);
    }
    return [];
  },

  getRewardRedemptions: async () => {
    try {
      const r = await fetch(`${getBASE()}/api/rewards/redemptions`, { headers: getHeaders() });
      if (r.ok) return await safeParse(r, []);
    } catch (err) {
      console.warn('Failed to fetch reward redemptions:', err);
    }
    return [];
  },

  redeemReward: async (rewardId: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/rewards/redeem`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ rewardId })
      });
      return await safeParse(r, { error: 'Failed to redeem reward' });
    } catch (err) {
      console.error('Redeem reward error:', err);
      return { error: 'Network error while redeeming reward' };
    }
  },

  patchSession: async (id: string, data: { status?: string; paymentStatus?: string; paymentId?: string; studentId?: string; [key: string]: any }) => {
    let serverUpdated: any = null;
    try {
      const r = await fetch(`${getBASE()}/api/sessions/${id}`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify(data)
      });
      const parsed = await safeParse(r, null);
      if (!r.ok && parsed && parsed.error) {
        throw new Error(parsed.error);
      }
      if (r.ok && parsed) {
        serverUpdated = parsed;
      }
    } catch (err: any) {
      if (err.message && !err.message.includes('fetch')) {
        throw err;
      }
    }

    try {
      const stored = localStorage.getItem('mindroot_known_sessions');
      const list: any[] = stored ? JSON.parse(stored) : [];
      const target = list.find(s => s.id === id);
      if (target) {
        Object.assign(target, data);
        if (data.paymentStatus && Array.isArray(target.students)) {
          target.students.forEach((st: any) => {
            if (!data.studentId || st.id === data.studentId) {
              st.paymentStatus = data.paymentStatus;
              st.amountDue = 0;
              if (data.paymentId) st.paymentId = data.paymentId;
            }
          });
        }
      }
      safeSetStorage('mindroot_known_sessions', list);

      globalSocket.emit('patch-session-sync', { id, ...data });
      globalBc.postMessage({ type: 'sync-sessions', sessions: list });
    } catch {}

    return serverUpdated || { id, ...data };
  },

  postSession: async (data: NewSessionInput) => {
    let createdSession: any = null;
    let conflictRes: any = null;

    try {
      let r = await fetch(`${getBASE()}/api/sessions`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(data)
      });
      // Self-heal retry: if 401 occurred (e.g. stale JWT token was just cleared and regenerated to dev-token)
      if (r.status === 401) {
        await safeParse(r, null);
        r = await fetch(`${getBASE()}/api/sessions`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify(data)
        });
      }
      const parsed = await safeParse(r, null);
      if (r.status === 409 || (parsed && parsed.conflict)) {
        conflictRes = parsed;
      } else if (!r.ok && parsed && (parsed.error || parsed.insufficientBalance)) {
        const err = new Error(parsed.error || 'Booking failed.');
        if (parsed.insufficientBalance) (err as any).insufficientBalance = true;
        if (parsed.available !== undefined) (err as any).available = parsed.available;
        if (parsed.required !== undefined) (err as any).required = parsed.required;
        if (parsed.code) (err as any).code = parsed.code;
        throw err;
      } else if (r.ok && parsed) {
        createdSession = parsed;
      }
    } catch (e: any) {
      // Re-throw server errors directly; only allow offline fallback on genuine network disconnection (e.g. TypeError)
      if (e.message && e.name !== 'TypeError' && !e.message.includes('fetch')) {
        throw e;
      }
    }

    if (conflictRes) {
      const err = new Error(conflictRes.error || 'This slot is already booked.');
      (err as any).conflict = true;
      (err as any).code = conflictRes.code || 'SLOT_CONFLICT';
      (err as any).nearestSlot = conflictRes.nearestSlot;
      (err as any).nearestSlotFormatted = conflictRes.nearestSlotFormatted;
      (err as any).noAvailability = conflictRes.noAvailability;
      (err as any).hasAvailability = conflictRes.hasAvailability;
      throw err;
    }

    if (!createdSession) {
      const storedUser = getAuthItem('mindroot_current_user');
      let currentUser: any = null;
      if (storedUser) try { currentUser = JSON.parse(storedUser); } catch {}

      const storedSessionsJson = localStorage.getItem('mindroot_known_sessions');
      const storedSessions: any[] = storedSessionsJson ? JSON.parse(storedSessionsJson) : [];

      const studentId = data.studentId || currentUser?.id || 'user-alex';
      const studentName = currentUser?.name || 'Alex (Student)';
      const maxCap = Math.min(Math.max(data.maxCapacity || 1, 1), 5);
      const isSwapSession = Boolean(data.isSwap || (data.title && data.title.includes('↔')));
      const seatPrice = isSwapSession ? 0 : (data.pricePerStudent || data.amount || calculateSeatPrice(499, maxCap));
      const durationMin = Math.max(15, typeof data.durationMin === 'number' ? data.durationMin : (parseInt(String(data.durationMin || 60), 10) || 60));
      const reqTime = new Date(data.scheduledAt).getTime();

      // Fallback offline conflict check using end-exclusive interval overlap
      const localConflict = isSlotConflicting(storedSessions, data.teacherId, reqTime, durationMin);

      if (localConflict) {
        const nextTime = new Date(reqTime + 3600000);
        const nextISO = nextTime.toISOString();
        const nextFormatted = `${nextTime.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} at ${nextTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
        
        const err = new Error(`This time slot is already booked for this teacher.`);
        (err as any).conflict = true;
        (err as any).nearestSlot = nextISO;
        (err as any).nearestSlotFormatted = nextFormatted;
        throw err;
      }

      createdSession = {
        id: 'session-' + Date.now(),
        title: data.title,
        teacherId: data.teacherId,
        studentId: studentId,
        proposerId: data.proposerId || studentId,
        isSwap: isSwapSession,
        giveSkill: data.giveSkill || null,
        takeSkill: data.takeSkill || null,
        teacher: { id: data.teacherId, name: 'Teacher', hourlyRate: 499 },
        student: { id: studentId, name: studentName },
        maxCapacity: maxCap,
        pricePerStudent: seatPrice,
        amount: seatPrice,
        students: data.students || [
          {
            id: studentId,
            name: studentName,
            avatar: currentUser?.avatar || 'https://i.pravatar.cc/150?img=11',
            enrolledAt: new Date().toISOString(),
            paymentStatus: isSwapSession ? 'swap' : 'pending',
            amountPaid: 0,
            amountDue: seatPrice
          }
        ],
        status: 'pending', // Requires Recipient Approval
        paymentStatus: isSwapSession ? 'swap' : 'pending',
        scheduledAt: data.scheduledAt,
        durationMin: data.durationMin || 60
      };
    }

    try {
      const stored = localStorage.getItem('mindroot_known_sessions');
      const list = stored ? JSON.parse(stored) : [];
      list.push(createdSession);
      safeSetStorage('mindroot_known_sessions', list);

      globalSocket.emit('book-session-sync', createdSession);
      globalBc.postMessage({ type: 'sync-sessions', sessions: list });
    } catch {}

    return createdSession;
  },

  acceptSession: async (id: string) => {
    return api.patchSession(id, { status: 'confirmed' });
  },

  declineSession: async (id: string, reason?: string) => {
    return api.patchSession(id, { status: 'declined', reason });
  },

  rejectSession: async (id: string, reason?: string) => {
    return api.patchSession(id, { status: 'rejected', reason });
  },

  getBookingsForUser: async (userId: string, role?: 'student' | 'teacher' | 'both' | 'admin', statusFilter?: string) => {
    const allSessions = await api.getSessions();
    const { getBookingsForUser } = await import('../bookingService');
    return getBookingsForUser(allSessions, userId, role, statusFilter);
  },

  acceptSwap: async (id: string) => {
    return api.patchSession(id, { status: 'confirmed', paymentStatus: 'swap' });
  },

  declineSwap: async (id: string) => {
    return api.patchSession(id, { status: 'declined' });
  },

  cancelSwap: async (id: string) => {
    return api.patchSession(id, { status: 'cancelled' });
  },

  cancelSession: async (id: string, reason?: string) => {
    return api.patchSession(id, { status: 'cancelled', cancellationReason: reason, reason });
  },

  joinGroupSession: async (sessionId: string, studentData?: any) => {
    let updatedSession: any = null;
    try {
      const r = await fetch(`${getBASE()}/api/sessions/${sessionId}/join`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(studentData || {})
      });
      if (r.ok) updatedSession = await safeParse(r, null);
    } catch {}

    const storedUser = getAuthItem('mindroot_current_user');
    let currentUser: any = null;
    if (storedUser) try { currentUser = JSON.parse(storedUser); } catch {}

    const studentToAdd = {
      id: studentData?.id || currentUser?.id || 'user-alex',
      name: studentData?.name || currentUser?.name || 'Alex (Student)',
      avatar: studentData?.avatar || currentUser?.avatar || 'https://i.pravatar.cc/150?img=11',
      enrolledAt: new Date().toISOString(),
      paymentId: studentData?.paymentId || `pay_join_${Date.now()}`,
      paymentStatus: 'paid',
      amountPaid: studentData?.amount || 299
    };

    try {
      const stored = localStorage.getItem('mindroot_known_sessions');
      const list: any[] = stored ? JSON.parse(stored) : [];
      const target = list.find(s => s.id === sessionId);
      if (target) {
        if (!Array.isArray(target.students)) {
          target.students = target.studentId ? [{ id: target.studentId, name: target.student?.name || 'Student', enrolledAt: new Date().toISOString() }] : [];
        }
        if (!target.students.some((s: any) => s.id === studentToAdd.id)) {
          target.students.push(studentToAdd);
        }
        target.status = 'confirmed';
        updatedSession = target;
        safeSetStorage('mindroot_known_sessions', list);
        globalSocket.emit('patch-session-sync', target);
        globalBc.postMessage({ type: 'sync-sessions', sessions: list });
      }
    } catch {}

    return updatedSession || { success: true };
  },

  downloadCalendarIcs: async (sessionId: string) => {
    try {
      const url = `${getBASE()}/api/sessions/${sessionId}/calendar.ics`;
      const r = await fetch(url, { headers: getHeaders() });
      if (r.ok) {
        const blob = await r.blob();
        const downloadUrl = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = downloadUrl;
        a.download = 'session.ics';
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(downloadUrl);
        return true;
      }
    } catch {}

    // Fallback if backend fetch fails
    const stored = localStorage.getItem('mindroot_known_sessions');
    const sessions = stored ? JSON.parse(stored) : [];
    const session = sessions.find((s: any) => s.id === sessionId);
    const title = session?.title || 'Mindroot Skill Exchange Session';
    const startDate = session?.scheduledAt ? new Date(session.scheduledAt) : new Date();
    const durationMs = (session?.durationMin || 60) * 60 * 1000;
    const endDate = new Date(startDate.getTime() + durationMs);

    const formatDate = (date: Date) => date.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const icsContent = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Mindroot//Skill Exchange Platform//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:session-${sessionId}@mindroot.com`,
      `DTSTAMP:${formatDate(new Date())}`,
      `DTSTART:${formatDate(startDate)}`,
      `DTEND:${formatDate(endDate)}`,
      `SUMMARY:${title}`,
      `DESCRIPTION:Mindroot Skill Exchange Session: ${title}`,
      'STATUS:CONFIRMED',
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');

    const blob = new Blob([icsContent], { type: 'text/calendar' });
    const downloadUrl = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = 'session.ics';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(downloadUrl);
    return true;
  },

  loginAuth: async (data: { email: string; password: string }) => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45000);

      const r = await fetch(`${getBASE()}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: data.email?.trim(),
          password: data.password?.trim()
        }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      const parsed = await safeParse(r, null);
      if (r.ok && parsed && parsed.user) {
        if (parsed.token) {
          setAuthItem('mindroot_auth_token', parsed.token);
        }
        setAuthItem('mindroot_current_user', parsed.user);
        return parsed.user;
      }
      if (parsed && parsed.error) throw new Error(parsed.error);
    } catch (err: any) {
      if (err.name === 'AbortError') {
        console.warn('[Auth Login] Request timed out after 45s');
      } else if (err.message && !err.message.includes('fetch')) {
        throw err;
      }
    }

    // Local fallback matching defaultSeedPeers and mindroot_known_peers
    const cleanEmail = data.email?.trim().toLowerCase();
    const cleanPassword = data.password?.trim();

    let matched = defaultSeedPeers.find(p => 
      (p.email?.toLowerCase() === cleanEmail || p.id?.toLowerCase() === cleanEmail) && 
      p.password === cleanPassword
    );

    if (!matched) {
      try {
        const storedPeers = localStorage.getItem('mindroot_known_peers');
        if (storedPeers) {
          const peers = JSON.parse(storedPeers);
          if (Array.isArray(peers)) {
            matched = peers.find((p: any) => 
              (p.email?.toLowerCase() === cleanEmail || p.id?.toLowerCase() === cleanEmail) && 
              p.password === cleanPassword
            );
          }
        }
      } catch {}
    }

    if (matched) {
      setAuthItem('mindroot_auth_token', 'dev-token-' + matched.id);
      setAuthItem('mindroot_current_user', matched);
      return matched;
    }

    throw new Error('Invalid User ID/Email or Password. Please check credentials and try again.');
  },

  registerAuthUser: async (data: { name: string; email: string; password: string; role: string; teaches: string[]; learns: string[]; hourlyRate?: number; batchPricing?: Record<number, number> }) => {
    let createdUser: any = null;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45000);

      const r = await fetch(`${getBASE()}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      const parsed = await safeParse(r, null);
      if (r.ok && parsed) {
        if (parsed.token) {
          setAuthItem('mindroot_auth_token', parsed.token);
        }
        createdUser = parsed;
        setAuthItem('mindroot_current_user', createdUser);
      } else if (parsed && parsed.error) {
        throw new Error(parsed.error);
      }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        console.warn('[Auth Register] Request timed out after 45s');
      } else if (err.message && !err.message.includes('fetch')) {
        throw err;
      }
    }

    if (!createdUser) {
      const rate = data.hourlyRate || 499;
      createdUser = {
        id: 'user-' + Date.now(),
        name: data.name,
        email: data.email,
        password: data.password,
        role: data.role || 'both',
        trustScore: 5.0,
        hourlyRate: rate,
        batchPricing: data.batchPricing || {
          1: rate,
          2: Math.round(rate * 0.8),
          3: Math.round(rate * 0.7),
          4: Math.round(rate * 0.6),
          5: Math.round(rate * 0.5)
        },
        skillsTaught: data.teaches || [],
        skillsLearned: data.learns || []
      };
      setAuthItem('mindroot_auth_token', 'dev-token-' + createdUser.id);
      setAuthItem('mindroot_current_user', createdUser);
    }

    try {
      const stored = localStorage.getItem('mindroot_known_peers');
      const list = stored ? JSON.parse(stored) : [];
      if (!list.some((p: any) => p.id === createdUser.id)) {
        list.push(createdUser);
        safeSetStorage('mindroot_known_peers', list);
      }
      globalSocket.emit('register-user-sync', createdUser);
      globalBc.postMessage({ type: 'sync-peers', peers: list });
    } catch {}

    return createdUser;
  },

  loginWithGoogleToken: async (credential: string) => {
    let authRes: any = null;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 45000);

      const r = await fetch(`${getBASE()}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      const parsed = await safeParse(r, null);
      if (r.ok && parsed && parsed.user) {
        if (parsed.token) {
          setAuthItem('mindroot_auth_token', parsed.token);
        }
        setAuthItem('mindroot_current_user', parsed.user);
        authRes = parsed;
      } else if (parsed && parsed.error) {
        if (!credential.includes('.devsig')) {
          throw new Error(parsed.error);
        }
      }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        console.warn('[Google OAuth] Verification request timed out after 45s, checking local fallback');
      } else if (err.message && !err.message.includes('fetch') && !credential.includes('.devsig')) {
        throw err;
      }
    }

    if (!authRes) {
      let payload: any = {};
      try {
        const parts = credential.split('.');
        if (parts.length === 3) {
          payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
        }
      } catch {}

      const email = payload.email || 'google.user@gmail.com';
      const cleanEmail = String(email).trim().toLowerCase();
      const name = payload.name || email.split('@')[0];
      const avatar = payload.picture || `https://lh3.googleusercontent.com/a/default-user=s120-c`;

      const isAlreadyOnboarded = Boolean(cleanEmail && typeof window !== 'undefined' && localStorage.getItem(`mindroot_onboarded_${cleanEmail}`) === 'true');
      
      let existingPeer: any = null;
      try {
        const storedPeers = typeof window !== 'undefined' ? localStorage.getItem('mindroot_known_peers') : null;
        if (storedPeers) {
          const list = JSON.parse(storedPeers);
          if (Array.isArray(list)) {
            existingPeer = list.find((p: any) => p.email && p.email.toLowerCase() === cleanEmail);
          }
        }
      } catch {}

      const user = existingPeer || {
        id: 'user-' + Date.now(),
        name,
        email: cleanEmail,
        avatar,
        role: 'both',
        tokenBalance: 50,
        trustScore: 5.0,
        hourlyRate: 499,
        skillsTaught: ['Web Development'],
        skillsLearned: ['Python'],
        userSkills: [
          { type: 'teaches', skill: { id: 's-Web Development', name: 'Web Development', category: 'Software & AI' } },
          { type: 'wants_to_learn', skill: { id: 's-Python', name: 'Python', category: 'Software & AI' } }
        ]
      };
      setAuthItem('mindroot_auth_token', 'dev-token-' + user.id);
      setAuthItem('mindroot_current_user', user);
      authRes = { 
        success: true, 
        user, 
        token: 'dev-token-' + user.id, 
        isNewUser: !isAlreadyOnboarded && !existingPeer 
      };
    }

    try {
      const stored = localStorage.getItem('mindroot_known_peers');
      const list = stored ? JSON.parse(stored) : [];
      if (!list.some((p: any) => p.id === authRes.user.id)) {
        list.push(authRes.user);
        safeSetStorage('mindroot_known_peers', list);
      }
      globalSocket.emit('register-user-sync', authRes.user);
      globalBc.postMessage({ type: 'sync-peers', peers: list });
    } catch {}

    return authRes;
  },

  postUser: async (data: NewUserInput) => {
    let createdUser: any = null;
    try {
      const r = await fetch(`${getBASE()}/api/users`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(data)
      });
      if (r.ok) {
        createdUser = await safeParse(r, null);
      }
    } catch (err) {
      console.warn('Backend user registration endpoint offline, using local creation:', err);
    }

    if (!createdUser) {
      createdUser = {
        id: 'user-' + Date.now(),
        name: data.name,
        avatar: `https://i.pravatar.cc/150?img=${Math.floor(Math.random() * 50) + 1}`,
        trustScore: 4.85,
        skillsTaught: data.teaches.length ? data.teaches : ['Web Development'],
        skillsLearned: data.learns.length ? data.learns : ['Python'],
        tokenBalance: 50,
        hourlyRate: 15
      };
    }

    try {
      const stored = localStorage.getItem('mindroot_known_peers');
      const list = stored ? JSON.parse(stored) : [];
      list.push(createdUser);
      safeSetStorage('mindroot_known_peers', list);

      globalSocket.emit('register-user-sync', createdUser);
      globalBc.postMessage({ type: 'sync-peers', peers: list });
    } catch {}

    return createdUser;
  },

  // Message endpoints
  getMessages: async (userId: string) => dedupeInflightGet(`messages:${userId}`, async () => {
    let remoteMsgs: any[] = [];
    try {
      const r = await fetch(`${getBASE()}/api/messages?userId=${userId}`, { headers: getHeaders() });
      if (r.ok) remoteMsgs = await safeParse(r, []);
    } catch {}

    let localMsgs: any[] = [];
    const stored = localStorage.getItem('mindroot_known_messages');
    if (stored) try { localMsgs = JSON.parse(stored); } catch {}

    const map = new Map<string, any>();
    [...localMsgs, ...remoteMsgs].forEach(m => {
      if (m && m.id) map.set(m.id, m);
    });

    const all = Array.from(map.values());
    return all.filter(m => m.senderId === userId || m.receiverId === userId);
  }),

  postMessage: async (data: NewMessageInput) => {
    let createdMsg: any = null;
    try {
      const r = await fetch(`${getBASE()}/api/messages`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(data)
      });
      if (r.ok) createdMsg = await safeParse(r, null);
    } catch {}

    if (!createdMsg) {
      createdMsg = {
        id: 'msg-' + Date.now() + '-' + Math.random().toString(36).substring(2, 7),
        ...data,
        createdAt: new Date().toISOString()
      };
    }

    try {
      const stored = localStorage.getItem('mindroot_known_messages');
      const list = stored ? JSON.parse(stored) : [];
      list.push(createdMsg);
      safeSetStorage('mindroot_known_messages', list);

      globalSocket.emit('send-message-sync', createdMsg);
      globalBc.postMessage({ type: 'sync-messages', messages: list });
    } catch {}

    return createdMsg;
  },

  // Review endpoints
  getReviewsSummary: async (targetIds: string[]): Promise<Record<string, { count: number; avgRating: number }>> => {
    const cleanIds = Array.from(new Set(targetIds.filter(Boolean))).slice(0, 50);
    if (cleanIds.length === 0) return {};
    const key = `reviews-summary:${cleanIds.slice().sort().join(',')}`;
    return dedupeInflightGet(key, async () => {
      try {
        const r = await fetch(`${getBASE()}/api/reviews/summary?ids=${encodeURIComponent(cleanIds.join(','))}`, { headers: getHeaders() });
        if (r.ok) return await safeParse(r, {});
      } catch {}
      return {};
    });
  },

  getReviews: async (targetId: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/reviews?targetId=${targetId}`, { headers: getHeaders() });
      if (r.ok) return await safeParse(r, []);
    } catch {}
    return [];
  },

  postReview: async (data: NewReviewInput) => {
    const r = await fetch(`${getBASE()}/api/reviews`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify(data)
    });
    if (!r.ok) {
      const errRes = await safeParse(r, {});
      throw new Error(errRes.error || 'Failed to submit review');
    }
    const createdRev = await safeParse(r, null);
    try {
      globalSocket.emit('post-review-sync', createdRev);
      globalBc.postMessage({ type: 'post-review-sync', review: createdRev });
    } catch {}
    return createdRev;
  },

  // AI chat endpoint
  postAIChat: async (data: { message: string; history?: { text: string; from: string }[]; context: string; userName: string; tokenBalance?: number }) => {
    try {
      const r = await fetch(`${getBASE()}/api/ai/chat`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(data)
      });
      if (r.ok) return await safeParse(r, { text: 'I am here to help you learn and teach skills on Mindroot!' });
    } catch {}
    return { text: 'Mindroot AI Assistant active in offline mode. Ask me about booking sessions, group cohorts, or finding top mentors!' };
  },


  getMentorUpi: async (teacherId: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/payment/mentor-upi/${encodeURIComponent(teacherId)}`, {
        headers: getHeaders()
      });
      if (r.ok) {
        return await safeParse(r, null);
      }
    } catch (err) {
      console.warn('Failed to fetch mentor UPI:', err);
    }
    return {
      success: true,
      teacherId,
      mentorName: 'Mentor',
      upiId: null,
      isConfigured: false,
      vpaVerified: false,
      accountHolderName: 'Mentor',
      upiQrImage: null,
      officialIdType: null,
      officialIdNumber: null,
      officialIdStatus: 'unverified',
      isIdVerified: false,
      isCustomUpi: false
    };
  },

  confirmUpiPayment: async (data: {
    sessionId?: string;
    teacherId?: string;
    amount?: number;
    utr?: string;
    isDemo?: boolean;
    title?: string;
  }) => {
    try {
      const r = await fetch(`${getBASE()}/api/payment/confirm-upi`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(data)
      });
      if (r.ok) {
        const res = await safeParse(r, null);
        if (res && res.session) {
          try {
            const stored = localStorage.getItem('mindroot_known_sessions');
            const list = stored ? JSON.parse(stored) : [];
            const idx = list.findIndex((s: any) => s.id === res.session.id);
            if (idx >= 0) list[idx] = res.session;
            else list.push(res.session);
            safeSetStorage('mindroot_known_sessions', list);
          } catch {}
        }
        return res;
      }
    } catch (err) {
      console.warn('Backend UPI confirmation error, applying client fallback:', err);
    }

    const generatedPaymentId = data.isDemo ? `pay_demo_${Date.now()}` : `pay_upi_${data.utr || Date.now()}`;
    return {
      success: true,
      message: data.isDemo ? 'Demo payment completed successfully!' : 'UPI payment confirmed!',
      paymentId: generatedPaymentId,
      utr: data.utr || 'DEMO_UTR_' + Date.now(),
      session: {
        id: data.sessionId || `session-${Date.now()}`,
        paymentStatus: 'paid',
        paymentId: generatedPaymentId
      }
    };
  },

  getPayoutAccount: async (userId?: string) => {
    try {
      const url = userId ? `${getBASE()}/api/wallet/payout-account?userId=${userId}` : `${getBASE()}/api/wallet/payout-account`;
      const r = await fetch(url, { headers: getHeaders() });
      if (r.ok) return await safeParse(r, null);
    } catch {}
    return {
      accountHolderName: 'Teacher / Mentor',
      accountNumber: '••••••••4892',
      ifscCode: 'HDFC0001234',
      bankName: 'HDFC Bank',
      upiId: '',
      payoutMethod: 'upi',
      upiQrImage: null,
      officialIdType: null,
      officialIdNumber: null,
      officialIdDocument: null,
      officialIdStatus: 'unverified',
      isVerified: false
    };
  },

  savePayoutAccount: async (data: {
    userId?: string;
    accountHolderName: string;
    accountNumber?: string;
    ifscCode?: string;
    bankName?: string;
    upiId?: string;
    payoutMethod: 'upi' | 'bank';
    upiQrImage?: string | null;
    officialIdType?: string | null;
    officialIdNumber?: string | null;
    officialIdDocument?: string | null;
    officialIdStatus?: string;
  }) => {
    try {
      const r = await fetch(`${getBASE()}/api/wallet/payout-account`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(data)
      });
      if (r.ok) return await safeParse(r, null);
    } catch {}
    return { success: true, message: 'Payout details saved successfully!', account: data };
  },

  verifyTeacherId: async (teacherId: string, status: 'verified' | 'rejected' | 'pending' | 'unverified', rejectionReason?: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/admin/verify-teacher-id`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ teacherId, status, rejectionReason })
      });
      if (r.ok) return await safeParse(r, null);
    } catch (err) {
      console.warn('API verifyTeacherId fallback:', err);
    }
    return { success: true, teacherId, status };
  },

  verifyMentorVpa: async (id: string, verified: boolean = true) => {
    try {
      const r = await fetch(`${getBASE()}/api/admin/users/${id}/verify-vpa`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ verified })
      });
      return await safeParse(r, null);
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to verify VPA' };
    }
  },

  withdrawEarnings: async (data: {
    userId?: string;
    amount: number;
    payoutNote?: string;
  }) => {
    try {
      const r = await fetch(`${getBASE()}/api/wallet/withdraw`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(data)
      });
      if (r.ok) return await safeParse(r, null);
    } catch {}
    return {
      success: true,
      message: `₹${data.amount} successfully transferred to your registered UPI ID!`,
      payout: {
        id: 'tx-payout-' + Date.now(),
        amount: data.amount,
        type: 'SPENT',
        paymentId: `pout_${Date.now()}_upi`,
        status: 'settled',
        createdAt: new Date().toISOString()
      }
    };
  },

  updateUser: async (id: string, data: Record<string, any>) => {
    let result: any = null;
    try {
      const r = await fetch(`${getBASE()}/api/users/${id}`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify(data)
      });
      if (r.ok) result = await safeParse(r, null);
    } catch {}

    try {
      const stored = localStorage.getItem('mindroot_known_peers');
      const list: any[] = stored ? JSON.parse(stored) : [];
      const target = list.find(u => u.id === id);
      if (target) {
        Object.assign(target, data);
        safeSetStorage('mindroot_known_peers', list);
        globalSocket.emit('register-user-sync', target);
        globalBc.postMessage({ type: 'sync-peers', peers: list });
      }
    } catch {}

    return result || { success: true, id, ...data };
  },

  claimStreakReward: async (userId: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/users/${userId}/claim-streak-reward`, {
        method: 'POST',
        headers: getHeaders()
      });
      return await safeParse(r, { success: false, error: 'Failed to claim streak reward' });
    } catch (err: any) {
      return { success: false, error: err?.message || 'Network error' };
    }
  },

  recordUserActivity: async (userId: string, type: 'session' | 'discussion' = 'session') => {
    try {
      const r = await fetch(`${getBASE()}/api/users/${userId}/activity`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ type })
      });
      return await safeParse(r, { success: false });
    } catch {
      return { success: false };
    }
  },

  recordVisit: async (tz?: string) => {
    try {
      const userTz = tz || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
      const r = await fetch(`${getBASE()}/api/users/me/visit`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ tz: userTz })
      });
      return await safeParse(r, { success: false });
    } catch {
      return { success: false };
    }
  },

  // Community Discussions endpoints
  getDiscussions: async (params?: { tag?: string; search?: string; sort?: string }) => {
    try {
      const query = new URLSearchParams();
      if (params?.tag) query.set('tag', params.tag);
      if (params?.search) query.set('search', params.search);
      if (params?.sort) query.set('sort', params.sort);

      const qs = query.toString() ? `?${query.toString()}` : '';
      const r = await fetch(`${getBASE()}/api/discussions${qs}`, { headers: getHeaders() });
      if (r.ok) {
        const data = await safeParse(r, []);
        if (Array.isArray(data)) {
          safeSetStorage('mindroot_known_discussions', data);
          return data;
        }
      }
    } catch {}

    const stored = localStorage.getItem('mindroot_known_discussions');
    return stored ? JSON.parse(stored) : [];
  },

  getDiscussionById: async (id: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/discussions/${id}`, { headers: getHeaders() });
      if (r.ok) return await safeParse(r, null);
    } catch {}
    const stored = localStorage.getItem('mindroot_known_discussions');
    const list: any[] = stored ? JSON.parse(stored) : [];
    return list.find((d: any) => d.id === id) || null;
  },

  createDiscussion: async (data: {
    title: string;
    content: string;
    tags: string[];
    bounty?: { type: 'points' | 'tokens'; amount: number };
    authorId?: string;
    authorName?: string;
    authorRole?: string;
    authorAvatar?: string;
  }) => {
    try {
      const r = await fetch(`${getBASE()}/api/discussions`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(data)
      });
      if (r.ok) return await safeParse(r, null);
    } catch {}

    const localDisc = {
      id: 'disc-' + Date.now(),
      ...data,
      upvotes: [data.authorId || 'me'],
      isAnswered: false,
      comments: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    try {
      const stored = localStorage.getItem('mindroot_known_discussions');
      const list: any[] = stored ? JSON.parse(stored) : [];
      list.unshift(localDisc);
      safeSetStorage('mindroot_known_discussions', list);
      notifyDiscussionListeners(list);
      globalSocket.emit('post-discussion-sync', localDisc);
    } catch {}
    return localDisc;
  },

  addDiscussionComment: async (discussionId: string, data: {
    content: string;
    authorId?: string;
    authorName?: string;
    authorRole?: string;
    authorAvatar?: string;
  }) => {
    try {
      const r = await fetch(`${getBASE()}/api/discussions/${discussionId}/comments`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify(data)
      });
      if (r.ok) return await safeParse(r, null);
    } catch {}

    const localComment = {
      id: 'comm-' + Date.now(),
      discussionId,
      ...data,
      upvotes: [],
      isAccepted: false,
      createdAt: new Date().toISOString()
    };
    try {
      const stored = localStorage.getItem('mindroot_known_discussions');
      const list: any[] = stored ? JSON.parse(stored) : [];
      const d = list.find((item: any) => item.id === discussionId);
      if (d) {
        if (!Array.isArray(d.comments)) d.comments = [];
        d.comments.push(localComment);
        d.updatedAt = new Date().toISOString();
        safeSetStorage('mindroot_known_discussions', list);
        notifyDiscussionListeners(list);
        globalSocket.emit('post-discussion-sync', d);
      }
    } catch {}
    return { comment: localComment };
  },

  voteDiscussion: async (id: string, userId: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/discussions/${id}/vote`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ userId })
      });
      if (r.ok) return await safeParse(r, { success: true });
    } catch {}
    return { success: true };
  },

  voteDiscussionComment: async (commentId: string, userId: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/discussions/comments/${commentId}/vote`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ userId })
      });
      if (r.ok) return await safeParse(r, { success: true });
    } catch {}
    return { success: true };
  },

  acceptDiscussionAnswer: async (id: string, commentId: string, userId: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/discussions/${id}/accept-answer`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ commentId, userId })
      });
      if (r.ok) return await safeParse(r, { success: true });
    } catch {}
    return { success: true };
  },

  confirmSessionPayment: async (sessionId: string, teacherId?: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/sessions/${sessionId}/confirm-payment`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ teacherId })
      });
      if (r.ok) return await safeParse(r, null);
    } catch (err) {
      console.warn('API confirmSessionPayment error:', err);
    }
    return { success: true, sessionId, status: 'confirmed', paymentStatus: 'paid' };
  },

  paySessionWithTokens: async (sessionId: string, tokenCost?: number) => {
    const r = await fetch(`${getBASE()}/api/sessions/${sessionId}/pay-tokens`, {
      method: 'POST',
      headers: getHeaders(),
      body: JSON.stringify({ tokenCost })
    });
    const parsed = await safeParse(r, null);
    if (!r.ok) {
      const err = new Error(parsed?.error || 'Failed to pay session with tokens.');
      if (parsed?.insufficientBalance) (err as any).insufficientBalance = true;
      throw err;
    }
    return parsed;
  },

  raisePaymentDispute: async (sessionId: string, reason: string, utrNumber?: string, reportedBy?: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/sessions/${sessionId}/dispute`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ reason, utrNumber, reportedBy })
      });
      if (r.ok) return await safeParse(r, null);
    } catch (err) {
      console.warn('API raisePaymentDispute error:', err);
    }
    return { success: true, sessionId, message: 'Dispute submitted' };
  },

  getPaymentDisputes: async () => {
    try {
      const r = await fetch(`${getBASE()}/api/admin/disputes`, {
        headers: getHeaders()
      });
      if (r.ok) return await safeParse(r, []);
    } catch (err) {
      console.warn('API getPaymentDisputes error:', err);
    }
    return [];
  },

  resolvePaymentDispute: async (disputeId: string, resolution: 'verified' | 'rejected', note?: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/admin/disputes/${disputeId}/resolve`, {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({ resolution, note })
      });
      if (r.ok) return await safeParse(r, null);
    } catch (err) {
      console.warn('API resolvePaymentDispute error:', err);
    }
    return { success: true, disputeId, resolution };
  },

  seedDemoSession: async () => {
    try {
      const r = await fetch(`${getBASE()}/api/admin/seed-demo`, {
        method: 'POST',
        headers: getHeaders()
      });
      if (r.ok) return await safeParse(r, null);
    } catch (err) {
      console.warn('API seedDemoSession error:', err);
    }
    return null;
  },

  updateSessionNotes: async (sessionId: string, studyNotes: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/sessions/${sessionId}`, {
        method: 'PATCH',
        headers: getHeaders(),
        body: JSON.stringify({ studyNotes })
      });
      if (r.ok) return await safeParse(r, null);
    } catch (err) {
      console.warn('API updateSessionNotes error:', err);
    }
    return { success: true, sessionId, studyNotes };
  },

  // Notes Feature Client API
  getNotes: async (params?: { type?: string; sessionId?: string; filter?: string; tag?: string; search?: string; dateFrom?: string; dateTo?: string }) => {
    try {
      const qs = new URLSearchParams();
      if (params?.type) qs.append('type', params.type);
      if (params?.sessionId) qs.append('sessionId', params.sessionId);
      if (params?.filter) qs.append('filter', params.filter);
      if (params?.tag) qs.append('tag', params.tag);
      if (params?.search) qs.append('search', params.search);
      if (params?.dateFrom) qs.append('dateFrom', params.dateFrom);
      if (params?.dateTo) qs.append('dateTo', params.dateTo);

      const r = await fetch(`${getBASE()}/api/notes?${qs.toString()}`, {
        headers: getHeaders()
      });
      if (r.ok) return await safeParse(r, []);
    } catch (err) {
      console.warn('API getNotes error:', err);
    }
    return [];
  },

  getNoteById: async (id: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/notes/${id}`, {
        headers: getHeaders()
      });
      if (r.ok) return await safeParse(r, null);
    } catch (err) {
      console.warn('API getNoteById error:', err);
    }
    return null;
  },

  getTodayNote: async (tz: string = 'Asia/Kolkata') => {
    try {
      const r = await fetch(`${getBASE()}/api/notes/daily/today?tz=${encodeURIComponent(tz)}`, {
        headers: getHeaders()
      });
      if (r.ok) return await safeParse(r, { todayDate: '', note: null });
    } catch (err) {
      console.warn('API getTodayNote error:', err);
    }
    return { todayDate: '', note: null };
  },

  getDailyStreak: async (tz: string = 'Asia/Kolkata') => {
    try {
      const r = await fetch(`${getBASE()}/api/notes/daily/streak?tz=${encodeURIComponent(tz)}`, {
        headers: getHeaders()
      });
      if (r.ok) return await safeParse(r, { noteStreak: 0, todayDate: '', hasTodayNote: false });
    } catch (err) {
      console.warn('API getDailyStreak error:', err);
    }
    return { noteStreak: 0, todayDate: '', hasTodayNote: false };
  },

  getNoteTags: async () => {
    try {
      const r = await fetch(`${getBASE()}/api/notes/tags`, {
        headers: getHeaders()
      });
      if (r.ok) return await safeParse(r, []);
    } catch (err) {
      console.warn('API getNoteTags error:', err);
    }
    return [];
  },

  saveNote: async (data: {
    id?: string;
    type?: 'regular' | 'daily';
    date?: string;
    sessionId?: string | null;
    title: string;
    content: string;
    tags?: string[];
    attachments?: Array<{ name: string; url: string; type: string; size: number }>;
    visibility?: 'private' | 'shared';
    tz?: string;
  }) => {
    try {
      const isUpdate = Boolean(data.id);
      const url = isUpdate ? `${getBASE()}/api/notes/${data.id}` : `${getBASE()}/api/notes`;
      const method = isUpdate ? 'PUT' : 'POST';

      const r = await fetch(url, {
        method,
        headers: getHeaders(),
        body: JSON.stringify(data)
      });
      if (r.ok) return await safeParse(r, null);
      const errRes = await safeParse(r, {});
      throw new Error(errRes.error || 'Failed to save note');
    } catch (err: any) {
      console.warn('API saveNote error:', err);
      throw err;
    }
  },

  deleteNote: async (id: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/notes/${id}`, {
        method: 'DELETE',
        headers: getHeaders()
      });
      if (r.ok) return await safeParse(r, { success: true });
      const errRes = await safeParse(r, {});
      throw new Error(errRes.error || 'Failed to delete note');
    } catch (err: any) {
      console.warn('API deleteNote error:', err);
      throw err;
    }
  },

  saveCopyOfNote: async (id: string) => {
    try {
      const r = await fetch(`${getBASE()}/api/notes/${id}/save-copy`, {
        method: 'POST',
        headers: getHeaders()
      });
      if (r.ok) return await safeParse(r, null);
      const errRes = await safeParse(r, {});
      throw new Error(errRes.error || 'Failed to save copy of note');
    } catch (err: any) {
      console.warn('API saveCopyOfNote error:', err);
      throw err;
    }
  },

  uploadNoteAttachment: async (file: File) => {
    try {
      const formData = new FormData();
      formData.append('file', file);

      const headers: Record<string, string> = {};
      const token = getAuthItem('mindroot_auth_token');
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }

      const r = await fetch(`${getBASE()}/api/notes/upload`, {
        method: 'POST',
        headers,
        body: formData
      });
      if (r.ok) return await safeParse(r, null);
      const errRes = await safeParse(r, {});
      throw new Error(errRes.error || 'Upload failed');
    } catch (err: any) {
      console.warn('API uploadNoteAttachment error:', err);
      throw err;
    }
  },

  resolveAttachmentUrl: (url?: string | null) => resolveAttachmentUrl(url),

  exportDailyNotesUrl: (format: 'zip' | 'md' = 'zip') => {
    const token = typeof window !== 'undefined' ? getAuthItem('mindroot_auth_token') : null;
    return `${getBASE()}/api/notes/export/all?format=${format}${token ? `&token=${encodeURIComponent(token)}` : ''}`;
  }
};
