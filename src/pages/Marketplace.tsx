import clsx from 'clsx';
import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { SkillTag } from '../components/ui/SkillTag';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState } from '../components/ui/EmptyState';
import { SkeletonCard } from '../components/ui/Skeleton';
import { api, onPeersUpdated, onSessionsUpdated, calculateSeatPrice } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { motion, AnimatePresence } from 'framer-motion';
import { getUserTimezone, getTimezoneAbbreviation } from '../lib/timezone';
import { MatchFinder } from './MatchFinder';
import { showAppToast } from '../components/NotificationManager';

const categories = ['All Skills', 'Software & AI', 'Design & 3D', 'Languages', 'Business', 'Music & Audio', 'Academics'];

export function Marketplace() {
  const userTz = getUserTimezone();
  const tzAbbr = getTimezoneAbbreviation(userTz);
  const navigate = useNavigate();
  const [activeCategory, setActiveCategory] = useState('All Skills');
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab');
  const peerIdParam = searchParams.get('peer');
  const skillParam = searchParams.get('skill');
  const qParam = searchParams.get('q');
  const initialTab = urlTab === 'swaps' ? 'swaps' : urlTab === 'group_batches' ? 'group_batches' : 'mentors';
  const [activeTab, setActiveTab] = useState<'mentors' | 'group_batches' | 'swaps'>(initialTab);
  const [focusedPeerId, setFocusedPeerId] = useState<string | null>(peerIdParam);
  const [peerNotice, setPeerNotice] = useState<string | null>(null);
  const peerHandledRef = useRef<string | null>(null);

  const handleTabChange = (tab: 'mentors' | 'group_batches' | 'swaps') => {
    setActiveTab(tab);
    setSearchParams(tab === 'mentors' ? {} : { tab });
  };
  const [roleFilter, setRoleFilter] = useState<'all' | 'teacher' | 'both'>('all');
  const [matchTopic, setMatchTopic] = useState('Data Structures');
  const [customTopicInput, setCustomTopicInput] = useState('');
  const [matchUrgency, setMatchUrgency] = useState<'now' | 'tonight' | 'tomorrow'>('now');
  const [isAssistantExpanded, setIsAssistantExpanded] = useState(false);
  const [showFilterToolbar, setShowFilterToolbar] = useState(false);
  const [browseTopic, setBrowseTopic] = useState('All');
  const [browseFilterOnline, setBrowseFilterOnline] = useState(false);
  const [browseFilterTopRated, setBrowseFilterTopRated] = useState(false);
  const [peers, setPeers] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { searchQuery, setSearchQuery, currentUser } = useAppStore();

  // Booking Modal State
  const [bookingPeer, setBookingPeer] = useState<any | null>(null);
  const [selectedSkill, setSelectedSkill] = useState<any | null>(null);
  const [bookingDate, setBookingDate] = useState('');
  const [bookingTime, setBookingTime] = useState('');
  const [bookingCapacity, setBookingCapacity] = useState<number>(1);
  const [bookingSuccess, setBookingSuccess] = useState(false);
  const [confirmedSession, setConfirmedSession] = useState<any | null>(null);
  const [bookingError, setBookingError] = useState('');
  const [conflictData, setConflictData] = useState<{
    conflict?: boolean;
    nearestSlot?: string | null;
    nearestSlotFormatted?: string | null;
    noAvailability?: boolean;
    message?: string;
  } | null>(null);
  const [isCheckingAvailability, setIsCheckingAvailability] = useState(false);
  const [isSlotAvailable, setIsSlotAvailable] = useState<boolean | null>(null);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [selectedVoucherId, setSelectedVoucherId] = useState<string | null>(null);

  // Quick Join Group Batch State
  const [joiningBatch, setJoiningBatch] = useState<any | null>(null);

  // Real-time pre-flight availability check on date/time/peer change
  useEffect(() => {
    if (!bookingPeer || !bookingDate || !bookingTime) {
      setIsCheckingAvailability(false);
      setIsSlotAvailable(null);
      setConflictData(null);
      setBookingError('');
      return;
    }

    const scheduledDate = new Date(`${bookingDate}T${bookingTime}`);
    if (isNaN(scheduledDate.getTime())) {
      setIsCheckingAvailability(false);
      setIsSlotAvailable(null);
      return;
    }

    setIsCheckingAvailability(true);
    setBookingError('');
    setConflictData(null);

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await api.checkSlotAvailability(bookingPeer.id, scheduledDate.toISOString(), 60, controller.signal);
        if (res.available) {
          setIsSlotAvailable(true);
          setConflictData(null);
          setBookingError('');
        } else if (res.conflict) {
          setIsSlotAvailable(false);
          setConflictData({
            nearestSlot: res.nearestSlot || null,
            nearestSlotFormatted: res.nearestSlotFormatted || (res.nearestSlot ? new Date(res.nearestSlot).toLocaleString() : null),
            noAvailability: Boolean(res.noAvailability || (!res.nearestSlot && res.hasAvailability === false)),
            message: res.message
          });
          setBookingError(`This time slot is already booked for ${bookingPeer.name}.`);
        }
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          console.error('Availability check failed:', err);
        }
      } finally {
        setIsCheckingAvailability(false);
      }
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [bookingPeer?.id, bookingDate, bookingTime, bookingCapacity]);

  useEffect(() => {
    let mounted = true;
    const loadAll = () => {
      Promise.all([api.getPeers(), api.getSessions()]).then(([pData, sData]) => {
        if (mounted) {
          setPeers(pData);
          setSessions(sData);
          setLoading(false);
        }
      }).catch(console.error);
    };

    loadAll();
    const unsubPeers = onPeersUpdated(loadAll);
    const unsubSessions = onSessionsUpdated(loadAll);
    return () => {
      mounted = false;
      unsubPeers();
      unsubSessions();
    };
  }, []);

  // Total count of eligible mentors (teachers and both) excluding admin and current user
  const totalEligibleMentors = peers.filter(p => {
    if (p.role === 'admin' || p.id === 'user-admin') return false;
    if (currentUser && p.id === currentUser.id) return false;
    const r = (p.role || '').toLowerCase().trim();
    return r === 'teacher' || r === 'both';
  }).length;

  const filteredPeers = peers.filter(peer => {
    if (peer.role === 'admin' || peer.id === 'user-admin') return false;
    if (currentUser && peer.id === currentUser.id) return false;

    // Targeted peer from URL query parameter is always retained in the view
    if (peerIdParam && peer.id === peerIdParam) {
      return true;
    }

    const normalizedRole = (peer.role || '').toLowerCase().trim();
    if (normalizedRole !== 'teacher' && normalizedRole !== 'both') {
      return false;
    }

    if (roleFilter === 'teacher' && normalizedRole !== 'teacher') return false;
    if (roleFilter === 'both' && normalizedRole !== 'both') return false;

    if (browseFilterTopRated && (peer.trustScore || 0) < 4.8) return false;
    if (browseFilterOnline && !peer.isAvailableNow) return false;

    if (browseTopic !== 'All') {
      const topicLower = browseTopic.toLowerCase();
      const teaches = (peer.skillsTaught || []).concat(
        (peer.userSkills || []).map((us: any) => us.skill?.name || us.name || '')
      ).join(' ').toLowerCase();
      const bio = (peer.bio || '').toLowerCase();
      const matches = teaches.includes(topicLower) || bio.includes(topicLower);
      if (!matches) return false;
    }

    if (activeCategory !== 'All Skills') {
      const matchesCategory = Array.isArray(peer.userSkills) && peer.userSkills.some((us: any) => us.skill?.category === activeCategory);
      if (!matchesCategory) return false;
    }

    if (searchQuery.trim() !== '') {
      const query = searchQuery.toLowerCase();
      const nameMatches = peer.name?.toLowerCase().includes(query);
      const roleMatches = peer.role?.toLowerCase().includes(query);
      const teachesMatches = (peer.skillsTaught || []).some((s: any) => (typeof s === 'string' ? s : s.name || '').toLowerCase().includes(query));
      const learnsMatches = (peer.skillsLearned || []).some((s: any) => (typeof s === 'string' ? s : s.name || '').toLowerCase().includes(query));
      const skillMatches = Array.isArray(peer.userSkills) && peer.userSkills.some((us: any) => 
        us.skill?.name?.toLowerCase().includes(query) || us.skill?.category?.toLowerCase().includes(query)
      );
      if (!nameMatches && !roleMatches && !teachesMatches && !learnsMatches && !skillMatches) return false;
    }

    return true;
  });

  const activeFiltersCount = 
    (activeCategory !== 'All Skills' ? 1 : 0) +
    (roleFilter !== 'all' ? 1 : 0) +
    (browseTopic !== 'All' ? 1 : 0) +
    (browseFilterOnline ? 1 : 0) +
    (browseFilterTopRated ? 1 : 0) +
    (searchQuery.trim() !== '' ? 1 : 0);

  const activeSecondaryFiltersCount = 
    (roleFilter !== 'all' ? 1 : 0) +
    (browseTopic !== 'All' ? 1 : 0) +
    (browseFilterOnline ? 1 : 0) +
    (browseFilterTopRated ? 1 : 0);

  const handleResetAllFilters = () => {
    setActiveCategory('All Skills');
    setRoleFilter('all');
    setBrowseTopic('All');
    setBrowseFilterOnline(false);
    setBrowseFilterTopRated(false);
    setSearchQuery('');
  };

  const sortedPeers = [...filteredPeers].sort((a, b) => {
    if (peerIdParam) {
      if (a.id === peerIdParam) return -1;
      if (b.id === peerIdParam) return 1;
    }
    const aFeat = a.isFeatured ? 1 : 0;
    const bFeat = b.isFeatured ? 1 : 0;
    return bFeat - aFeat;
  });

  const eligibleTeachers = peers.filter(p => {
    if (p.role === 'admin' || p.id === 'user-admin') return false;
    if (currentUser && p.id === currentUser.id) return false;
    const normRole = (p.role || '').toLowerCase().trim();
    const isTeacher = normRole === 'teacher' || normRole === 'both';
    const hasUpi = p.upiId || p.hasUpiConfigured;
    return isTeacher && hasUpi;
  });

  const activeTopic = customTopicInput.trim() || matchTopic;

  const instantMatchedPeers = eligibleTeachers.map(peer => {
    let score = 75;
    const topicLower = activeTopic.toLowerCase();
    const teaches = (peer.skillsTaught || []).concat(
      (peer.userSkills || []).map((us: any) => us.skill?.name || us.name || '')
    ).join(' ').toLowerCase();
    const bio = (peer.bio || '').toLowerCase();

    if (teaches.includes(topicLower) || bio.includes(topicLower)) {
      score += 20;
    } else if (
      (topicLower.includes('data') || topicLower.includes('dsa') || topicLower.includes('algorithm')) &&
      (teaches.includes('python') || teaches.includes('c++') || teaches.includes('java') || teaches.includes('software'))
    ) {
      score += 15;
    } else if (
      (topicLower.includes('math') || topicLower.includes('calculus')) &&
      (teaches.includes('math') || teaches.includes('physics') || teaches.includes('engineering'))
    ) {
      score += 15;
    }

    if ((peer.trustScore || 0) >= 4.8) score += 4;
    if (peer.isFeatured) score += 2;
    if (peer.isAvailableNow) score += 3;

    return { ...peer, matchScore: Math.min(99, Math.max(85, score)) };
  }).sort((a, b) => b.matchScore - a.matchScore).slice(0, 2);

  const openGroupBatches = sessions.filter(s => {
    if (!s || (s.maxCapacity || 1) <= 1) return false;
    const enrolled = Array.isArray(s.students) ? s.students.length : (s.studentId ? 1 : 0);
    const maxCap = s.maxCapacity || 5;
    return enrolled < maxCap && s.status !== 'completed' && s.status !== 'declined';
  });

  const getTodayDateString = () => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const getTomorrowDateString = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const getDefaultBookingDateTime = () => {
    const d = new Date();
    const currentHour = d.getHours();
    // If evening or night (after 8 PM or before 8 AM), default to tomorrow at 10:00 AM
    if (currentHour >= 20 || currentHour < 8) {
      return { date: getTomorrowDateString(), time: '10:00' };
    }
    const nextHour = currentHour + 1;
    return { date: getTodayDateString(), time: `${String(nextHour).padStart(2, '0')}:00` };
  };

  const handleOpenBooking = (peer: any) => {
    const normRole = (peer?.role || '').toLowerCase().trim();
    if (normRole !== 'teacher' && normRole !== 'both') {
      showAppToast({
        type: 'error',
        title: 'Mentoring Unavailable',
        body: 'Cannot book a session with a student profile. Mentoring sessions are only offered by mentors registered as teacher or both.'
      });
      return;
    }
    if (!peer.upiId && !peer.hasUpiConfigured) {
      showAppToast({
        type: 'error',
        title: 'Payments Not Set Up',
        body: 'This mentor has not set up payments yet. Booking is currently unavailable for this mentor.'
      });
      return;
    }
    setBookingPeer(peer);
    const peerSkills = Array.isArray(peer.userSkills) && peer.userSkills.length > 0
      ? peer.userSkills 
      : (Array.isArray(peer.skillsTaught) ? peer.skillsTaught.map((t: string) => ({ id: 's-' + t, type: 'teaches', skill: { id: 's-' + t, name: t } })) : []);
    const teachesSkills = peerSkills.filter((us: any) => us && us.type === 'teaches');
    const defaultSkill = teachesSkills[0] || (peer.skillsTaught?.[0] ? { id: 's-' + peer.skillsTaught[0], type: 'teaches', skill: { id: 's-' + peer.skillsTaught[0], name: peer.skillsTaught[0] } } : { id: 's-general', type: 'teaches', skill: { id: 's-general', name: 'General Mentoring' } });
    setSelectedSkill(defaultSkill);
    const initialSlot = getDefaultBookingDateTime();
    setBookingDate(initialSlot.date);
    setBookingTime(initialSlot.time);
    setBookingCapacity(1);
    setBookingSuccess(false);
    setConfirmedSession(null);
    setBookingError('');
    setConflictData(null);
    setIsSlotAvailable(null);
    setIsCheckingAvailability(false);
    setSelectedVoucherId(null);
  };

  const handleCloseBooking = () => {
    setBookingPeer(null);
    setBookingSuccess(false);
    setConfirmedSession(null);
    setBookingError('');
    if (searchParams.has('peer')) {
      const newParams = new URLSearchParams(searchParams);
      newParams.delete('peer');
      setSearchParams(newParams, { replace: true });
    }
  };

  // Option 3: Handle ?peer= query parameter (Auto-focus card + launch booking modal)
  useEffect(() => {
    if (loading || !peerIdParam || peers.length === 0) return;
    if (peerHandledRef.current === peerIdParam) return;

    const targetPeer = peers.find(p => p.id === peerIdParam);
    if (!targetPeer) return;

    peerHandledRef.current = peerIdParam;
    if (activeTab !== 'mentors') {
      setActiveTab('mentors');
    }
    setFocusedPeerId(targetPeer.id);

    const normRole = (targetPeer.role || '').toLowerCase().trim();
    if (normRole !== 'teacher' && normRole !== 'both') {
      setPeerNotice(`${targetPeer.name} is a student peer. Mentoring sessions can only be booked with teachers.`);
      return;
    }

    if (targetPeer.upiId || targetPeer.hasUpiConfigured) {
      handleOpenBooking(targetPeer);
      setPeerNotice(null);
    } else {
      setPeerNotice(`${targetPeer.name} has not set up payments yet. Booking is currently unavailable.`);
    }

    const timer = setTimeout(() => {
      const cardEl = document.getElementById(`peer-card-${targetPeer.id}`);
      if (cardEl) {
        cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 150);

    return () => clearTimeout(timer);
  }, [peerIdParam, peers, loading]);

  useEffect(() => {
    if (!peerIdParam) {
      peerHandledRef.current = null;
    }
  }, [peerIdParam]);

  // Handle ?skill= query parameter
  useEffect(() => {
    if (!skillParam) return;
    const categories = ['All Skills', 'Software & AI', 'Design & 3D', 'Languages', 'Business', 'Music & Audio', 'Academics'];
    const matchedCategory = categories.find(c => c.toLowerCase() === skillParam.toLowerCase());
    if (matchedCategory) {
      setActiveCategory(matchedCategory);
    } else {
      setActiveCategory('All Skills');
      setSearchQuery(skillParam);
    }
  }, [skillParam, setSearchQuery]);

  // Handle ?q= query parameter
  useEffect(() => {
    if (qParam && qParam !== searchQuery) {
      setSearchQuery(qParam);
    }
  }, [qParam, searchQuery, setSearchQuery]);

  const currentSeatPrice = bookingPeer ? calculateSeatPrice(bookingPeer, bookingCapacity) : 499;

  const availableVouchers = (Array.isArray(currentUser?.vouchers) ? currentUser.vouchers : []).filter((v: any) => !v.isUsed);
  const selectedVoucher = availableVouchers.find((v: any) => v.id === selectedVoucherId);
  const voucherDiscount = selectedVoucher 
    ? (selectedVoucher.discountType === 'percent'
        ? Math.round(currentSeatPrice * (selectedVoucher.discountValue / 100))
        : Math.min(currentSeatPrice, selectedVoucher.discountValue))
    : 0;
  const finalSeatPrice = Math.max(0, currentSeatPrice - voucherDiscount);

  const handleReserveBooking = async (overrideSlotISO?: string) => {
    if (!bookingPeer) return;
    if (overrideSlotISO) {
      const parsedOverride = new Date(overrideSlotISO);
      if (!isNaN(parsedOverride.getTime())) {
        const yyyy = parsedOverride.getFullYear();
        const mm = String(parsedOverride.getMonth() + 1).padStart(2, '0');
        const dd = String(parsedOverride.getDate()).padStart(2, '0');
        const hh = String(parsedOverride.getHours()).padStart(2, '0');
        const min = String(parsedOverride.getMinutes()).padStart(2, '0');
        setBookingDate(`${yyyy}-${mm}-${dd}`);
        setBookingTime(`${hh}:${min}`);
      }
    }
    if (!overrideSlotISO && (!bookingDate || !bookingTime)) {
      setBookingError('Please select both date and time.');
      return;
    }

    const scheduledAt = overrideSlotISO ? new Date(overrideSlotISO) : new Date(`${bookingDate}T${bookingTime}`);
    if (isNaN(scheduledAt.getTime())) {
      setBookingError('Invalid date or time selected.');
      return;
    }
    if (scheduledAt.getTime() <= Date.now()) {
      setBookingError('Cannot book a past time slot. Please choose an upcoming date and time.');
      return;
    }

    setIsProcessingPayment(true);
    setBookingError('');
    setConflictData(null);

    try {
      const rawSkillName = selectedSkill?.skill?.name || selectedSkill?.name || (bookingPeer.skillsTaught?.[0] || 'General Mentoring');
      const sessionTitle = rawSkillName.toLowerCase().endsWith('mentoring')
        ? rawSkillName
        : `${rawSkillName} Mentoring`;
      const seatPrice = calculateSeatPrice(bookingPeer, bookingCapacity);
      const discount = selectedVoucher
        ? (selectedVoucher.discountType === 'percent'
            ? Math.round(seatPrice * (selectedVoucher.discountValue / 100))
            : Math.min(seatPrice, selectedVoucher.discountValue))
        : 0;
      const finalPrice = Math.max(0, seatPrice - discount);

      const newSession = await api.postSession({
        title: sessionTitle,
        teacherId: bookingPeer.id,
        studentId: currentUser?.id || 'user-alex',
        skillId: selectedSkill?.skill?.id || selectedSkill?.id || 's-general',
        scheduledAt: scheduledAt.toISOString(),
        durationMin: 60,
        amount: finalPrice,
        pricePerStudent: finalPrice,
        maxCapacity: bookingCapacity,
        voucherId: selectedVoucherId || undefined,
        discountApplied: discount
      });

      if (selectedVoucherId && currentUser) {
        const updatedVouchers = (currentUser.vouchers || []).map((v: any) => 
          v.id === selectedVoucherId ? { ...v, isUsed: true, usedInSessionId: newSession?.id } : v
        );
        useAppStore.getState().setCurrentUser({ ...currentUser, vouchers: updatedVouchers });
      }

      setConfirmedSession(newSession);
      setBookingSuccess(true);
    } catch (err: any) {
      console.error('Booking error:', err);
      if (err.code === 'MENTOR_PAYOUT_NOT_CONFIGURED' || err.message?.includes('MENTOR_PAYOUT_NOT_CONFIGURED') || err.message?.includes('payout address (VPA)')) {
        setBookingError('This mentor has not set up payments yet. Booking is currently unavailable for this mentor.');
      } else if (err.conflict) {
        setIsSlotAvailable(false);
        setConflictData({
          nearestSlot: err.nearestSlot || null,
          nearestSlotFormatted: err.nearestSlotFormatted || (err.nearestSlot ? new Date(err.nearestSlot).toLocaleString() : null),
          noAvailability: Boolean(err.noAvailability || (!err.nearestSlot && err.hasAvailability === false)),
          message: err.message
        });
        setBookingError(err.message || `This time slot is already booked for ${bookingPeer.name}.`);
      } else if (err.status === 401 || (err.message && (err.message.includes('Unauthorized') || err.message.includes('authentication token') || err.message.includes('auth token') || err.message.includes('session has expired')))) {
        setBookingError('Your session has expired or requires sign-in. Please sign in to reserve this lecture.');
      } else {
        setBookingError(err.message || 'Booking initiation failed. Please try again.');
      }
    } finally {
      setIsProcessingPayment(false);
    }
  };

  const handleJoinOpenBatch = async (batch: any) => {
    setJoiningBatch(batch);
    const seatPrice = batch.pricePerStudent || batch.amount || 249;

    try {
      await api.joinGroupSession(batch.id, {
        id: currentUser?.id || 'user-alex',
        name: currentUser?.name || 'Aarav (Student)',
        avatar: currentUser?.avatar || 'https://i.pravatar.cc/150?img=11',
        paymentStatus: 'pending',
        amountDue: seatPrice
      });
      navigate('/schedule');
    } catch (err: any) {
      console.error('Error joining batch:', err);
    } finally {
      setJoiningBatch(null);
    }
  };

  return (
    <>
      <div className="max-w-6xl mx-auto space-y-3 sm:space-y-6">
      {/* Header with Switcher Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <div className="flex flex-col items-start gap-1.5 sm:flex-row sm:items-center sm:gap-2">
            <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-text">Find Peers &amp; Mentors</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary-text border border-primary/20 whitespace-nowrap">
              ₹0 Upfront • Pay After Class
            </span>
          </div>
          <p className="hidden sm:block text-xs sm:text-sm text-muted mt-1 font-normal">
            Connect with verified student peers and mentors for 1-on-1 coaching, group cohorts, or free skill swaps.
          </p>
        </div>

        {/* View Mode Switcher */}
        <div className="flex p-1 bg-surface-2 rounded-xl border border-border self-start sm:self-auto overflow-x-auto max-w-full no-scrollbar flex-nowrap">
          <button
            type="button"
            onClick={() => handleTabChange('mentors')}
            className={`whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer min-h-[44px] sm:min-h-0 ${
              activeTab === 'mentors' 
                ? 'bg-surface text-text shadow-sm' 
                : 'text-muted hover:text-text'
            }`}
          >
            <span className="material-symbols-outlined text-base">person_search</span>
            <span>All Mentors ({totalEligibleMentors})</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('group_batches')}
            className={`whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer min-h-[44px] sm:min-h-0 ${
              activeTab === 'group_batches' 
                ? 'bg-surface text-text shadow-sm' 
                : 'text-muted hover:text-text'
            }`}
          >
            <span className="material-symbols-outlined text-base">groups</span>
            <span>Open Cohorts ({openGroupBatches.length})</span>
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('swaps')}
            className={`whitespace-nowrap shrink-0 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer min-h-[44px] sm:min-h-0 ${
              activeTab === 'swaps' 
                ? 'bg-surface text-text shadow-sm' 
                : 'text-muted hover:text-text'
            }`}
          >
            <span className="material-symbols-outlined text-base">swap_horiz</span>
            <span>Skill Swaps</span>
          </button>
        </div>
      </div>

      {/* Sleek Trust Micro-Bar */}
      {activeTab !== 'swaps' && (
        <div className="hidden sm:flex items-center gap-4 text-xs text-muted py-1.5 px-3 rounded-xl bg-surface-2/60 border border-border/50">
          <div className="flex items-center gap-1.5 font-medium text-text">
            <span className="material-symbols-outlined text-sm text-primary">videocam</span>
            <span>Live 1-on-1 WebRTC</span>
          </div>
          <span className="text-border">•</span>
          <div className="flex items-center gap-1.5 font-medium text-text">
            <span className="material-symbols-outlined text-sm text-amber-500">lock_reset</span>
            <span>UPI Escrow Protection</span>
          </div>
          <span className="text-border">•</span>
          <div className="flex items-center gap-1.5 font-medium text-text">
            <span className="material-symbols-outlined text-sm text-emerald-500">verified</span>
            <span>100% Student Guarantee</span>
          </div>
          <span className="text-border">•</span>
          <div className="flex items-center gap-1.5 font-medium text-muted">
            <span className="material-symbols-outlined text-sm text-primary">school</span>
            <span>Verified Campus Peers</span>
          </div>
        </div>
      )}

      {/* Targeted Peer Notification Banner (Option 3) */}
      {peerNotice && (
        <div className="bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 rounded-xl p-3 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-amber-600 text-base shrink-0">info</span>
            <span>{peerNotice}</span>
          </div>
          <button 
            type="button" 
            onClick={() => setPeerNotice(null)}
            className="p-1 hover:bg-amber-500/20 rounded-md transition-colors shrink-0 cursor-pointer"
            aria-label="Dismiss notice"
          >
            <span className="material-symbols-outlined text-sm">close</span>
          </button>
        </div>
      )}

      {/* Student Instant Doubt Match Assistant (Compact Collapsible) */}
      {activeTab === 'mentors' && (
        <div className="rounded-2xl border border-primary/25 bg-gradient-to-r from-primary/10 via-surface to-accent/10 p-3 sm:p-4 shadow-2xs transition-all">
          {!isAssistantExpanded ? (
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-primary/15 text-primary-text flex items-center justify-center shrink-0 border border-primary/20">
                  <span className="material-symbols-outlined text-base">bolt</span>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs sm:text-sm font-bold text-text truncate">Stuck on a tricky problem?</span>
                    <span className="hidden md:inline-flex items-center px-2 py-0.5 rounded-full bg-primary-tint text-primary-text text-[11px] font-bold">
                      Avg match &lt; 10s
                    </span>
                  </div>
                  <p className="text-xs text-muted truncate">Get paired with top available peer mentors online right now</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAssistantExpanded(true)}
                className="min-h-[44px] sm:min-h-[34px] px-3.5 py-1.5 rounded-xl bg-primary text-on-primary text-xs font-bold shadow-xs hover:bg-primary-hover flex items-center gap-1.5 shrink-0 transition-all cursor-pointer"
              >
                <span>Express Match</span>
                <span className="material-symbols-outlined text-sm">arrow_forward</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary-tint text-primary-text border border-primary/20 text-xs font-bold">
                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse motion-reduce:animate-none" />
                    <span>Express Doubt Match • Avg response &lt; 3 mins</span>
                  </div>
                  <h2 className="text-sm sm:text-lg font-extrabold text-text flex items-center gap-2">
                    <span>Stuck on a tricky problem? Get matched in 10 seconds</span>
                  </h2>
                  <p className="hidden sm:block text-xs text-muted">
                    Skip scrolling through 100+ profiles. Tell us what topic you're working on and when you want to meet — we'll pair you with the best available peer.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAssistantExpanded(false)}
                  className="min-h-[44px] sm:min-h-0 px-2 text-xs font-semibold text-primary-text hover:underline flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <span>Close Assistant</span>
                  <span className="material-symbols-outlined text-sm">expand_less</span>
                </button>
              </div>

              {/* Step 1: Topic Quick Select */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted uppercase tracking-wider block">
                  1. What topic or exam syllabus are you stuck on?
                </label>
                <div className="flex gap-1.5 overflow-x-auto flex-nowrap no-scrollbar pb-1">
                  {[
                    { label: 'Data Structures', icon: 'terminal' },
                    { label: 'Calculus & Math', icon: 'functions' },
                    { label: 'Circuit Theory', icon: 'bolt' },
                    { label: 'Python & AI', icon: 'smart_toy' },
                    { label: 'Web Development', icon: 'language' },
                    { label: 'SQL & Databases', icon: 'database' },
                    { label: 'Engineering Physics', icon: 'science' },
                  ].map(item => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        setMatchTopic(item.label);
                        setCustomTopicInput('');
                      }}
                      className={`whitespace-nowrap px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border flex items-center gap-1.5 cursor-pointer min-h-[44px] sm:min-h-0 ${
                        matchTopic === item.label && !customTopicInput
                          ? 'bg-primary text-on-primary border-primary shadow-xs'
                          : 'bg-surface-2 text-muted border-border hover:text-text hover:border-primary/40'
                      }`}
                    >
                      <span className="material-symbols-outlined text-xs">{item.icon}</span>
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="Or type custom topic / exam code (e.g. Graph BFS, Eigenvalues, React Hooks)..."
                    value={customTopicInput}
                    onChange={(e) => setCustomTopicInput(e.target.value)}
                    className="w-full text-xs px-3.5 py-2 rounded-xl bg-surface-2 border border-border text-text placeholder:text-muted focus:outline-none focus:border-primary transition-all"
                  />
                  {customTopicInput && (
                    <button
                      type="button"
                      onClick={() => setCustomTopicInput('')}
                      className="absolute right-2.5 top-2 text-muted hover:text-text cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-sm">close</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Step 2: Urgency Selection */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted uppercase tracking-wider block">
                  2. When do you need help?
                </label>
                <div className="flex gap-2 flex-wrap">
                  {[
                    { id: 'now', label: '⚡ Right Now (< 15 mins)' },
                    { id: 'tonight', label: '🌙 Tonight (after 8 PM)' },
                    { id: 'tomorrow', label: '📅 Tomorrow / Weekend' },
                  ].map(urg => (
                    <button
                      key={urg.id}
                      type="button"
                      onClick={() => setMatchUrgency(urg.id as any)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border flex items-center gap-1.5 cursor-pointer min-h-[44px] sm:min-h-0 ${
                        matchUrgency === urg.id
                          ? 'bg-primary text-on-primary border-primary shadow-xs'
                          : 'bg-surface-2 text-muted border-border hover:text-text hover:border-primary/40'
                      }`}
                    >
                      <span>{urg.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Top Matches Recommendation Shelf */}
              <div className="space-y-2.5 pt-2 border-t border-border/60">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-base text-primary-text">auto_awesome</span>
                    <span className="text-xs font-bold text-text">
                      Top Matched Peers for {activeTopic}
                    </span>
                  </div>
                  <span className="text-xs text-muted font-medium">
                    {instantMatchedPeers.length} instant recommendations
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {instantMatchedPeers.map((peer, idx) => (
                    <div
                      key={`match-${peer.id}`}
                      className="relative rounded-2xl border-2 border-primary/40 bg-gradient-to-br from-primary/10 via-surface to-surface p-3.5 sm:p-4 shadow-xs space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary-tint text-primary-text border border-primary/30 text-xs font-black">
                          <span className="material-symbols-outlined text-xs">verified</span>
                          {idx === 0 ? '98% Best Match' : '95% Strong Match'}
                        </span>
                        <div className="text-right">
                          <span className="text-xs font-extrabold text-primary-text">₹{peer.hourlyRate || 499}</span>
                          <span className="text-xs text-muted">/hr</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <div className="relative shrink-0">
                          <img
                            src={peer.avatar || `https://i.pravatar.cc/150?img=${idx + 10}`}
                            alt={peer.name}
                            className="w-10 h-10 rounded-xl object-cover border border-border shadow-2xs"
                          />
                          <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-500 rounded-full ring-2 ring-surface" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-xs font-bold text-text truncate flex items-center gap-1">
                            <span>{peer.name}</span>
                            <span className="material-symbols-outlined text-primary-text text-xs">verified</span>
                          </h3>
                          <p className="text-xs text-muted truncate">
                            {peer.bio || 'Verified peer mentor ready to help you master core concepts.'}
                          </p>
                          <div className="flex items-center gap-1 text-xs font-semibold text-accent-text">
                            <span className="material-symbols-outlined text-xs">star</span>
                            <span>{peer.trustScore || '4.9'} rating</span>
                            <span className="text-muted">• 20+ sessions</span>
                          </div>
                        </div>
                      </div>

                      <div className="bg-surface-2/90 rounded-xl p-2 text-xs space-y-0.5 border border-border/50">
                        <div className="flex items-center gap-1 text-text">
                          <span className="material-symbols-outlined text-xs text-primary-text">check_circle</span>
                          <span>Teaches <strong>{activeTopic}</strong></span>
                        </div>
                        <div className="flex items-center gap-1 text-text">
                          <span className="material-symbols-outlined text-xs text-primary-text">check_circle</span>
                          <span>{matchUrgency === 'now' ? 'Online & ready for instant 1-on-1 WebRTC' : 'Evening doubt slots open'}</span>
                        </div>
                        <div className="flex items-center gap-1 text-text">
                          <span className="material-symbols-outlined text-xs text-primary-text">check_circle</span>
                          <span>₹0 Upfront Risk • Pay after class</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-0.5">
                        <Button
                          variant="primary"
                          className="flex-1 text-xs py-2 min-h-[44px] sm:min-h-[40px] flex items-center justify-center gap-1 font-bold shadow-xs cursor-pointer"
                          onClick={() => handleOpenBooking(peer)}
                        >
                          <span className="material-symbols-outlined text-sm">bolt</span>
                          <span>Book This Match</span>
                        </Button>
                        <Button
                          variant="secondary"
                          className="text-xs py-2 px-3 min-h-[44px] sm:min-h-[40px] flex items-center justify-center gap-1 cursor-pointer"
                          onClick={() => navigate(`/messages?peerId=${peer.id}`, { state: { peerId: peer.id } })}
                        >
                          <span className="material-symbols-outlined text-sm">chat</span>
                          <span className="hidden sm:inline">Chat</span>
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="text-center pt-1">
                  <span className="text-xs text-muted">
                    Looking for a specific teacher or cohort? Use the filtered catalog below.
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sticky Modern Unified Toolbar */}
      {activeTab !== 'swaps' && (
        <div className="sticky -top-3 sm:-top-5 md:-top-8 z-20 -mx-3 sm:-mx-5 md:-mx-8 px-3 sm:px-5 md:px-8 py-2.5 bg-surface/95 dark:bg-[#0E101D]/95 backdrop-blur-md border-b border-border shadow-xs transition-all space-y-2">
          {/* Main Unified Row: Search + Category Pills + Filter Controls */}
          <div className="flex items-center gap-2">
            {/* 1. Live Dynamic Search Filter Input */}
            <div className="relative w-44 sm:w-60 shrink-0">
              <label htmlFor="marketplace-peer-filter" className="sr-only">Filter peers and skills</label>
              <span className="material-symbols-outlined text-xs text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true">
                search
              </span>
              <input
                id="marketplace-peer-filter"
                type="text"
                aria-label="Filter peers and skills"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search mentors, skills..."
                className="w-full text-xs pl-7 pr-7 py-1.5 min-h-[44px] sm:min-h-[34px] rounded-xl bg-surface-2 border border-border text-text placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-muted hover:text-text p-1 min-w-[32px] min-h-[32px] sm:min-w-[24px] sm:min-h-[24px] flex items-center justify-center rounded cursor-pointer"
                  title="Clear search"
                >
                  <span className="material-symbols-outlined text-xs">close</span>
                </button>
              )}
            </div>

            {/* 2. Category Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 flex-1 min-w-0">
              {categories.map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`whitespace-nowrap px-3 py-1 rounded-xl text-xs font-semibold transition-all border cursor-pointer shrink-0 min-h-[44px] sm:min-h-[34px] flex items-center ${
                    activeCategory === cat 
                      ? 'bg-primary text-on-primary border-primary shadow-xs' 
                      : 'bg-surface text-muted border-border hover:bg-surface-2 hover:text-text'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* 3. Action Controls: Reset & Filters */}
            <div className="flex items-center gap-1.5 shrink-0 ml-1">
              {activeFiltersCount > 0 && (
                <button
                  type="button"
                  onClick={handleResetAllFilters}
                  className="whitespace-nowrap px-2.5 py-1 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition-all flex items-center gap-1 cursor-pointer min-h-[44px] sm:min-h-[34px]"
                  title="Reset all active filters"
                >
                  <span className="material-symbols-outlined text-xs">restart_alt</span>
                  <span className="hidden md:inline">Reset</span>
                  <span className="px-1.5 py-0.5 rounded-full bg-rose-500/15 text-xs font-bold">
                    {activeFiltersCount}
                  </span>
                </button>
              )}

              {activeTab === 'mentors' && (
                <button
                  type="button"
                  onClick={() => setShowFilterToolbar(!showFilterToolbar)}
                  className={`whitespace-nowrap px-3 py-1 rounded-xl text-xs font-semibold border transition-all flex items-center gap-1.5 cursor-pointer min-h-[44px] sm:min-h-[34px] ${
                    showFilterToolbar || activeSecondaryFiltersCount > 0
                      ? 'bg-primary/10 text-primary-text border-primary/40 shadow-2xs font-bold'
                      : 'bg-surface-2 text-muted border-border hover:text-text'
                  }`}
                  title={showFilterToolbar ? 'Hide advanced filters' : 'Show advanced filters'}
                >
                  <span className="material-symbols-outlined text-xs text-primary-text">tune</span>
                  <span className="hidden md:inline">Filters</span>
                  {activeSecondaryFiltersCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-primary text-on-primary text-[10px] font-bold">
                      {activeSecondaryFiltersCount}
                    </span>
                  )}
                  <span className="material-symbols-outlined text-xs">
                    {showFilterToolbar ? 'expand_less' : 'expand_more'}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Secondary Filter Drawer (Only visible when toggled) */}
          {activeTab === 'mentors' && showFilterToolbar && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-2 border-t border-border/60 text-xs flex-nowrap animate-in fade-in duration-150">
              {/* 1. Segmented Role Control */}
              <div className="inline-flex items-center p-0.5 rounded-lg bg-surface-2 border border-border shrink-0">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'teacher', label: 'Mentors' },
                  { id: 'both', label: 'Dual' }
                ].map(rf => (
                  <button
                    key={rf.id}
                    type="button"
                    onClick={() => setRoleFilter(rf.id as 'all' | 'teacher' | 'both')}
                    className={`min-h-[44px] sm:min-h-0 px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      roleFilter === rf.id
                        ? 'bg-surface text-text shadow-2xs font-bold'
                        : 'text-muted hover:text-text'
                    }`}
                  >
                    {rf.label}
                  </button>
                ))}
              </div>

              <div className="h-4 w-px bg-border/80 shrink-0" />

              {/* 2. Compact Syllabus Topic Selector */}
              <div className="relative shrink-0 flex items-center">
                <label htmlFor="marketplace-topic-select" className="sr-only">Filter by syllabus topic</label>
                <span className="material-symbols-outlined text-xs text-primary-text absolute left-2 pointer-events-none" aria-hidden="true">school</span>
                <select
                  id="marketplace-topic-select"
                  aria-label="Filter by syllabus topic"
                  value={browseTopic}
                  onChange={(e) => setBrowseTopic(e.target.value)}
                  className={`text-xs pl-6 pr-6 py-1.5 min-h-[44px] sm:min-h-[34px] rounded-lg font-semibold border cursor-pointer appearance-none transition-all ${
                    browseTopic !== 'All'
                      ? 'bg-primary/10 text-primary-text border-primary/40 font-bold'
                      : 'bg-surface text-muted border-border hover:text-text hover:border-primary/40'
                  }`}
                >
                  <option value="All">All Syllabus Topics</option>
                  {[
                    'Data Structures',
                    'Calculus & Math',
                    'Circuit Theory',
                    'Python & AI',
                    'Web Development',
                    'SQL & Databases',
                    'Physics',
                  ].map(t => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
                <span className="material-symbols-outlined text-xs text-muted absolute right-1.5 pointer-events-none" aria-hidden="true">unfold_more</span>
              </div>

              {/* 3. Quick Smart Filters */}
              <button
                type="button"
                onClick={() => setBrowseFilterOnline(!browseFilterOnline)}
                className={`whitespace-nowrap shrink-0 px-2.5 py-1.5 min-h-[44px] sm:min-h-[34px] rounded-lg text-xs font-semibold transition-all border cursor-pointer flex items-center gap-1.5 ${
                  browseFilterOnline
                    ? 'bg-primary text-on-primary border-primary shadow-2xs'
                    : 'bg-surface text-muted border-border hover:text-text hover:border-emerald-500/40'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${browseFilterOnline ? 'bg-on-primary' : 'bg-emerald-500'} animate-pulse motion-reduce:animate-none`} />
                <span>Available Now</span>
              </button>

              <button
                type="button"
                onClick={() => setBrowseFilterTopRated(!browseFilterTopRated)}
                className={`whitespace-nowrap shrink-0 px-2.5 py-1.5 min-h-[44px] sm:min-h-[34px] rounded-lg text-xs font-semibold transition-all border cursor-pointer flex items-center gap-1 ${
                  browseFilterTopRated
                    ? 'bg-accent text-slate-950 border-amber-500 shadow-2xs'
                    : 'bg-surface text-muted border-border hover:text-text hover:border-amber-500/40'
                }`}
              >
                <span className="material-symbols-outlined text-xs">star</span>
                <span>Top Rated (4.8+)</span>
              </button>

              {/* Live Count */}
              <span className="text-xs font-semibold text-muted shrink-0 ml-auto whitespace-nowrap pl-2">
                {filteredPeers.length} {filteredPeers.length === 1 ? 'peer' : 'peers'}
              </span>
            </div>
          )}
        </div>
      )}

      {activeTab === 'mentors' ? (
        /* MENTORS LISTING */
        loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5">
            {[1, 2, 3, 4, 5, 6].map(k => (
              <SkeletonCard key={k} />
            ))}
          </div>
        ) : filteredPeers.length === 0 ? (
          <EmptyState
            icon="search_off"
            title="No mentors found matching your query"
            description="Try adjusting your search terms or picking another category to explore available peer mentors."
            actionLabel="Reset Filters"
            onAction={() => { setActiveCategory('All Skills'); setRoleFilter('all'); setSearchQuery(''); }}
            suggestions={['Python', 'React', 'DSA', 'UI Design', 'Machine Learning', 'Next.js']}
            onSelectSuggestion={(s) => { setActiveCategory('All Skills'); setSearchQuery(s); }}
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5">
            {sortedPeers.map((peer, i) => {
              const teachesList = (peer.userSkills || []).filter((s: any) => s && s.type === 'teaches');
              const fallbackTeaches = Array.isArray(peer.skillsTaught) ? peer.skillsTaught : [];

              return (
                <Card 
                  key={peer.id} 
                  id={`peer-card-${peer.id}`}
                  variant="interactive" 
                  className={clsx(
                    "flex flex-col h-full justify-between !p-3 sm:!p-5 space-y-3 sm:space-y-4 rounded-2xl border border-border/80 hover:border-primary/50 hover:-translate-y-1 hover:shadow-lg transition-all duration-200 group/card bg-surface",
                    peer.isFeatured ? 'ring-2 ring-accent/60 border-accent/40 shadow-xs' : '',
                    focusedPeerId === peer.id && 'ring-2 ring-primary ring-offset-2 ring-offset-background shadow-lg'
                  )}
                >
                  <div className="space-y-2.5 sm:space-y-3.5">
                    {/* Header: Avatar, Name, Rating & Hourly Rate */}
                    <div className="flex justify-between items-start gap-2.5 sm:gap-3">
                      <div className="flex gap-2.5 sm:gap-3 items-center min-w-0">
                        <div className="relative shrink-0">
                          <img 
                            src={peer.avatar || `https://i.pravatar.cc/150?img=${i + 10}`} 
                            alt={`${peer.name}'s avatar`} 
                            className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl object-cover border border-border shadow-2xs group-hover/card:ring-2 group-hover/card:ring-primary/40 transition-all duration-200" 
                          />
                          <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 sm:w-3 sm:h-3 bg-emerald-500 rounded-full ring-2 ring-surface" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm sm:text-base font-bold text-text truncate flex items-center gap-1.5">
                            <span className="truncate">{peer.name}</span>
                            {peer.trustScore > 4.8 && (
                              <span className="material-symbols-outlined text-primary text-sm shrink-0 inline-flex items-center" title="Verified Mentor">verified</span>
                            )}
                          </h3>
                          <div className="flex items-center gap-1.5 mt-0.5 text-xs text-muted flex-wrap">
                            <span className="inline-flex items-center gap-0.5 font-semibold text-accent-text">
                              <span className="material-symbols-outlined text-xs">star</span>
                              <span>{peer.trustScore || '4.9'}</span>
                            </span>
                            <span className="text-border">•</span>
                            <span>20+ sessions</span>
                            {peer.isAvailableNow && (
                              <StatusBadge status="live" label="Live" size="sm" />
                            )}
                            {peer.isFeatured && !peer.isAvailableNow && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded-md bg-amber-500/10 text-accent-text border border-amber-500/25 text-[10px] font-black uppercase tracking-wider">
                                Featured
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0 bg-primary-tint/30 px-3 py-1.5 rounded-xl border border-primary/20 shadow-2xs">
                        <div className="text-sm sm:text-base font-black text-primary-text leading-none">
                          ₹{peer.hourlyRate || 499}
                          <span className="text-xs font-medium text-muted">/hr</span>
                        </div>
                        <span className="text-[10px] text-primary-text block font-bold uppercase tracking-wider mt-0.5">Post-class pay</span>
                      </div>
                    </div>

                    {/* Bio Snippet with fixed min-height on desktop to ensure equal row heights */}
                    <p className="text-xs text-muted line-clamp-2 leading-relaxed sm:min-h-[2.5rem]">
                      {peer.bio || "Dedicated peer mentor ready to help you master core concepts with hands-on practice and 1-on-1 coaching."}
                    </p>

                    {/* Teaches Skills */}
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold text-primary-text tracking-wider uppercase block">
                        Teaches
                      </span>
                      <div className="flex flex-wrap gap-1 sm:gap-1.5">
                        {teachesList.length > 0 ? (
                          teachesList.slice(0, 3).map((s: any, idx: number) => (
                            <SkillTag key={s.id || idx} label={s.skill?.name || s.name || 'Skill'} type="teaching" size="sm" />
                          ))
                        ) : fallbackTeaches.length > 0 ? (
                          fallbackTeaches.slice(0, 3).map((t: string, idx: number) => (
                            <SkillTag key={idx} label={t} type="teaching" size="sm" />
                          ))
                        ) : (
                          <span className="text-xs text-muted italic">General Mentoring</span>
                        )}
                      </div>
                    </div>

                    {/* Subtle Group Cohort Note */}
                    <div className="text-[11px] text-muted flex items-center justify-between pt-0.5">
                      <span className="flex items-center gap-1">
                        <span className="material-symbols-outlined text-xs text-primary">groups</span>
                        <span>Group batches</span>
                      </span>
                      <span className="font-semibold text-text">From ₹{calculateSeatPrice(peer, 5)}/seat</span>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="pt-2 border-t border-border">
                    {(!peer.upiId && !peer.hasUpiConfigured) ? (
                      <>
                        {/* Mobile: Full-width Chat with subtitle badge */}
                        <div className="flex sm:hidden flex-col w-full gap-1.5">
                          <Button 
                            variant="primary" 
                            className="w-full text-xs py-2.5 min-h-[44px]"
                            onClick={() => navigate(`/messages?peerId=${peer.id}`, { state: { peerId: peer.id } })}
                          >
                            Chat with Mentor
                          </Button>
                          <div className="flex items-center justify-center gap-1 text-xs text-muted font-medium text-center">
                            <span className="material-symbols-outlined text-xs">info</span>
                            <span>Payments Not Set Up • Booking unavailable</span>
                          </div>
                        </div>

                        {/* Desktop: Exact existing buttons preserved */}
                        <div className="hidden sm:flex gap-2">
                          <Button 
                            variant="secondary" 
                            className="flex-1 text-xs py-2"
                            onClick={() => navigate(`/messages?peerId=${peer.id}`, { state: { peerId: peer.id } })}
                          >
                            Chat
                          </Button>
                          <Button
                            variant="secondary"
                            disabled
                            className="flex-1 text-xs py-2 opacity-60 cursor-not-allowed"
                          >
                            Payments Not Set Up
                          </Button>
                        </div>
                      </>
                    ) : (
                      <div className="flex gap-2">
                        <Button 
                          variant="secondary" 
                          className="flex-1 text-xs py-2 min-h-[44px] sm:min-h-0"
                          onClick={() => navigate(`/messages?peerId=${peer.id}`, { state: { peerId: peer.id } })}
                        >
                          Chat
                        </Button>
                        <Button 
                          variant="primary" 
                          className="flex-1 text-xs py-2 flex items-center justify-center gap-1 min-h-[44px] sm:min-h-0"
                          onClick={() => handleOpenBooking(peer)}
                        >
                          <span className="material-symbols-outlined text-sm">calendar_month</span>
                          Book Lecture
                        </Button>
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )
      ) : activeTab === 'group_batches' ? (
        /* OPEN GROUP BATCHES LISTING */
        <div className="space-y-4">
          {openGroupBatches.length === 0 ? (
            <EmptyState
              icon="groups"
              title="No Open Group Cohorts Right Now"
              description="Be the first to start a group cohort! Choose a mentor above, select a 3-Student or 5-Student Batch, and invite peers to join your batch (Pay ₹0 upfront, pay after lecture)."
              actionLabel="Browse Mentors"
              onAction={() => setActiveTab('mentors')}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {openGroupBatches.map(batch => {
                const enrolledCount = Array.isArray(batch.students) ? batch.students.length : (batch.studentId ? 1 : 0);
                const maxCap = batch.maxCapacity || 5;
                const seatsLeft = maxCap - enrolledCount;
                const isEnrolled = currentUser && Array.isArray(batch.students) && batch.students.some((st: any) => st.id === currentUser.id);

                return (
                  <Card key={batch.id} className="p-5 space-y-4">
                    <div className="flex justify-between items-start gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider bg-primary/10 text-primary border border-primary/20">
                            {maxCap}-Student Cohort
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-text mt-1">{batch.title}</h3>
                        <p className="text-xs text-muted flex items-center gap-1 mt-0.5">
                          <span>Mentor:</span>
                          <strong className="text-text">{batch.teacher?.name || 'Mentor'}</strong>
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-lg font-bold text-primary">₹{batch.pricePerStudent || batch.amount || 249}</div>
                        <div className="text-xs text-muted font-medium">per seat • pay later</div>
                      </div>
                    </div>

                    {/* Progress Bar & Seat Count */}
                    <div className="space-y-2 p-3 bg-surface-2 border border-border rounded-xl">
                      <div className="flex justify-between text-xs font-semibold text-text">
                        <span>{enrolledCount} of {maxCap} Students Joined</span>
                        <span className="text-primary font-bold">
                          {seatsLeft > 0 ? `${seatsLeft} Seat${seatsLeft > 1 ? 's' : ''} Left` : 'Cohort Full'}
                        </span>
                      </div>
                      <div className="w-full bg-surface h-2 rounded-full overflow-hidden border border-border">
                        <div 
                          className="bg-primary h-full rounded-full transition-all duration-300"
                          style={{ width: `${(enrolledCount / maxCap) * 100}%` }}
                        />
                      </div>
                    </div>

                    {/* Schedule and Action */}
                    <div className="flex items-center justify-between pt-2 border-t border-border text-xs">
                      <div className="text-muted font-medium flex items-center gap-1">
                        <span className="material-symbols-outlined text-base">schedule</span>
                        <span>{batch.scheduledAt ? new Date(batch.scheduledAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Scheduled Soon'}</span>
                      </div>

                      {isEnrolled ? (
                        <Button
                          variant="primary"
                          onClick={() => navigate(`/live/${batch.id}`)}
                          className="text-xs py-1.5 px-3 flex items-center gap-1"
                        >
                          <span className="material-symbols-outlined text-sm">videocam</span>
                          <span>Join Classroom</span>
                        </Button>
                      ) : (
                        <Button
                          variant="primary"
                          onClick={() => handleJoinOpenBatch(batch)}
                          disabled={joiningBatch?.id === batch.id}
                          className="text-xs py-1.5 px-4 flex items-center gap-1"
                        >
                          <span className="material-symbols-outlined text-sm">how_to_reg</span>
                          <span>Join Batch (Pay ₹{batch.pricePerStudent || batch.amount || 249} Later)</span>
                        </Button>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* SKILL SWAPS TAB (MUTUAL MATCHES & PROPOSALS) */
        <MatchFinder embedded={true} />
      )}

      {/* Booking Modal with Student Choice (Pay After Lecture) */}
      </div>

      <AnimatePresence>
        {bookingPeer && (
          <div 
            role="dialog"
            aria-modal="true"
            aria-labelledby="booking-modal-title"
            className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget && !isProcessingPayment) {
                handleCloseBooking();
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !isProcessingPayment) {
                handleCloseBooking();
              }
            }}
          >
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ duration: 0.2 }}
              className="bg-surface border border-border rounded-2xl w-full max-w-lg p-6 shadow-xl relative max-h-[90dvh] overflow-y-auto custom-scrollbar"
            >
              <button 
                type="button"
                onClick={handleCloseBooking}
                aria-label="Close booking modal"
                className="absolute right-4 top-4 min-w-[36px] min-h-[36px] flex items-center justify-center text-muted hover:text-text hover:bg-surface-2 rounded-xl p-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="material-symbols-outlined text-xl">close</span>
              </button>

              <div className="flex items-center gap-3 mb-4">
                <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary-text flex items-center justify-center font-bold shrink-0">
                  <span className="material-symbols-outlined text-xl" aria-hidden="true">school</span>
                </div>
                <div>
                  <h3 id="booking-modal-title" className="text-lg font-bold text-text">Book Mentoring Lecture</h3>
                  <p className="text-xs text-muted">With <strong className="text-text">{bookingPeer.name}</strong> • Pay After Class</p>
                </div>
              </div>

              {bookingSuccess ? (
                <div className="space-y-4 pt-2">
                  <div className="bg-primary/10 border border-primary/20 text-primary rounded-xl p-4 text-xs space-y-2">
                    <div className="flex items-center gap-1.5 font-bold text-sm text-primary">
                      <span className="material-symbols-outlined text-base">verified</span>
                      Lecture Reserved Successfully!
                    </div>
                    <p className="text-primary/90 leading-relaxed">
                      Your <strong>{confirmedSession?.maxCapacity ? (confirmedSession.maxCapacity > 1 ? `${confirmedSession.maxCapacity}-Student Cohort` : '1-on-1 Private') : (bookingCapacity > 1 ? `${bookingCapacity}-Student Cohort` : '1-on-1 Private')}</strong> lecture with <strong>{bookingPeer.name}</strong> is confirmed.
                    </p>
                    <div className="mt-2 p-3 bg-surface rounded-lg border border-primary/20 flex items-center justify-between font-bold text-text">
                      <span>Due After Lecture:</span>
                      <span className="text-primary text-base font-extrabold">₹{currentSeatPrice}</span>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <Button variant="secondary" onClick={handleCloseBooking}>Done</Button>
                    <Button variant="primary" onClick={() => { handleCloseBooking(); navigate('/schedule'); }}>
                      Go to Schedule
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {bookingError && (
                    <div className="bg-danger/10 border border-danger/30 text-danger rounded-xl p-3 text-xs flex items-center gap-2">
                      <span className="material-symbols-outlined text-base shrink-0">error</span>
                      <span>{bookingError}</span>
                    </div>
                  )}

                  {conflictData && conflictData.nearestSlot && (
                    <div className="bg-accent/10 border border-accent/20 rounded-xl p-3.5 space-y-2 text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-accent">
                        <span className="material-symbols-outlined text-accent text-base">schedule</span>
                        <span>Requested slot booked! Nearest available slot:</span>
                      </div>
                      <p className="text-accent/90">
                        Nearest open slot: <strong className="text-accent">{conflictData.nearestSlotFormatted}</strong>
                      </p>
                      <button
                        type="button"
                        onClick={() => handleReserveBooking(conflictData.nearestSlot || undefined)}
                        className="w-full py-2 bg-accent hover:bg-accent/90 text-on-primary font-bold rounded-xl text-xs flex items-center justify-center gap-1 shadow-sm cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-sm">event_available</span>
                        <span>Book Nearest Slot</span>
                      </button>
                    </div>
                  )}

                  {/* Lecture Format & Capacity */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-text">Choose Lecture Format</label>
                    <div className="grid grid-cols-5 gap-1.5">
                      {[
                        { cap: 1, label: '1-on-1', icon: 'person' },
                        { cap: 2, label: 'Duo (2)', icon: 'group' },
                        { cap: 3, label: 'Trio (3)', icon: 'groups' },
                        { cap: 4, label: 'Quad (4)', icon: 'diversity_3' },
                        { cap: 5, label: 'Batch (5)', icon: 'school' }
                      ].map(item => {
                        const price = calculateSeatPrice(bookingPeer, item.cap);
                        const isSelected = bookingCapacity === item.cap;

                        return (
                          <button
                            key={item.cap}
                            type="button"
                            onClick={() => setBookingCapacity(item.cap)}
                            className={`p-2 rounded-xl border flex flex-col items-center justify-between text-center transition-all cursor-pointer ${
                              isSelected 
                                ? 'bg-primary/10 border-primary text-primary shadow-sm ring-2 ring-primary/20' 
                                : 'bg-surface-2 border-border text-muted hover:bg-surface'
                            }`}
                          >
                            <span className="material-symbols-outlined text-lg">{item.icon}</span>
                            <span className="text-xs font-bold mt-0.5">{item.label}</span>
                            <span className={`text-xs font-extrabold mt-1 ${isSelected ? 'text-primary' : 'text-text'}`}>
                              ₹{price}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Topic / Skill Selection */}
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-text">Topic / Skill</label>
                    {(() => {
                      const peerSkills = Array.isArray(bookingPeer.userSkills) && bookingPeer.userSkills.length > 0
                        ? bookingPeer.userSkills
                        : (Array.isArray(bookingPeer.skillsTaught) ? bookingPeer.skillsTaught.map((t: string) => ({ id: 's-' + t, type: 'teaches', skill: { id: 's-' + t, name: t } })) : []);
                      const teachesSkills = peerSkills.filter((us: any) => us && us.type === 'teaches');

                      return (
                        <select 
                          className="w-full rounded-xl border border-border bg-surface text-text text-xs font-medium p-2.5 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                          value={selectedSkill ? (selectedSkill.id || selectedSkill.skill?.id) : ''}
                          onChange={(e) => {
                            const skill = teachesSkills.find((us: any) => (us.id === e.target.value || us.skill?.id === e.target.value));
                            setSelectedSkill(skill || (e.target.value ? { id: e.target.value, skill: { id: e.target.value, name: e.target.value } } : null));
                          }}
                        >
                          {teachesSkills.length > 0 ? (
                            teachesSkills.map((us: any, uIdx: number) => (
                              <option key={us.id || us.skill?.id || uIdx} value={us.id || us.skill?.id}>
                                {us.skill?.name || us.name || 'Mentoring Skill'}
                              </option>
                            ))
                          ) : (
                            <option value="s-general">General Peer Mentoring</option>
                          )}
                        </select>
                      );
                    })()}
                  </div>

                  {/* Quick Availability Slots */}
                  {bookingPeer?.availability && Object.keys(bookingPeer.availability).filter(k => bookingPeer.availability[k]).length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="block text-xs font-bold text-text">
                          ⚡ Quick Availability Slots (Click to Select)
                        </label>
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                          {tzAbbr} ({userTz})
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto custom-scrollbar p-1">
                        {Object.keys(bookingPeer.availability)
                          .filter(k => bookingPeer.availability[k])
                          .slice(0, 8)
                          .map(slot => {
                            const [day, time12] = slot.split('-');
                            return (
                              <button
                                key={slot}
                                type="button"
                                onClick={() => {
                                  const today = new Date();
                                  const daysMap: Record<string, number> = { 'Sun': 0, 'Mon': 1, 'Tue': 2, 'Wed': 3, 'Thu': 4, 'Fri': 5, 'Sat': 6 };
                                  const targetDay = daysMap[day] ?? 1;
                                  const currentDay = today.getDay();
                                  let diff = targetDay - currentDay;
                                  if (diff <= 0) diff += 7;
                                  const targetDate = new Date(today);
                                  targetDate.setDate(today.getDate() + diff);
                                  const dateStr = targetDate.toISOString().slice(0, 10);
                                  setBookingDate(dateStr);
                                  
                                  if (time12) {
                                    const match = time12.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
                                    if (match) {
                                      let h = parseInt(match[1], 10);
                                      const m = match[2];
                                      const isPM = match[3].toUpperCase() === 'PM';
                                      if (isPM && h < 12) h += 12;
                                      if (!isPM && h === 12) h = 0;
                                      setBookingTime(`${String(h).padStart(2, '0')}:${m}`);
                                    }
                                  }
                                  setConflictData(null);
                                  setBookingError('');
                                  setIsSlotAvailable(null);
                                }}
                                className="px-2 py-1 text-xs font-semibold bg-surface-2 hover:bg-primary/10 hover:text-primary rounded-lg border border-border text-muted transition-colors cursor-pointer"
                              >
                                {day} {time12}
                              </button>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* Date & Time Inputs */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label htmlFor="booking-date-input" className="block text-xs font-bold text-text">Date</label>
                      <input 
                        id="booking-date-input"
                        type="date" 
                        min={getTodayDateString()}
                        className="w-full rounded-xl border border-border bg-surface text-text text-xs font-medium p-2.5 focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30"
                        value={bookingDate}
                        onChange={(e) => {
                          setBookingDate(e.target.value);
                          setConflictData(null);
                          setBookingError('');
                          setIsSlotAvailable(null);
                        }}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="booking-time-input" className="text-xs font-bold text-text flex items-center justify-between">
                        <span>Time</span>
                        <span className="text-xs font-bold text-muted px-1.5 py-0.5 rounded bg-surface-2 border border-border">{tzAbbr}</span>
                      </label>
                      <input 
                        id="booking-time-input"
                        type="time" 
                        className="w-full rounded-xl border border-border bg-surface text-text text-xs font-medium p-2.5 focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30"
                        value={bookingTime}
                        onChange={(e) => {
                          setBookingTime(e.target.value);
                          setConflictData(null);
                          setBookingError('');
                          setIsSlotAvailable(null);
                        }}
                      />
                    </div>
                  </div>

                  {/* Price Breakdown */}
                  <div className="bg-surface-2 border border-border rounded-xl p-3.5 space-y-2 text-xs">
                    <div className="flex justify-between items-center text-muted">
                      <span>Base Rate</span>
                      <span className="font-semibold text-text">₹{bookingPeer.hourlyRate || 499}</span>
                    </div>
                    {bookingCapacity > 1 && (
                      <div className="flex justify-between items-center text-primary font-semibold">
                        <span>Cohort Discount</span>
                        <span>-₹{(bookingPeer.hourlyRate || 499) - currentSeatPrice}</span>
                      </div>
                    )}
                    <div className="flex justify-between items-center text-primary font-semibold">
                      <span>Upfront Payment</span>
                      <span>₹0 (Pay After Class)</span>
                    </div>
                    <div className="pt-2 border-t border-border flex justify-between items-center font-bold text-text">
                      <span>Total Due Post-Class:</span>
                      <span className="text-primary text-base font-extrabold">₹{finalSeatPrice}</span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex justify-end gap-2 pt-2 border-t border-border">
                    <Button variant="ghost" onClick={handleCloseBooking} disabled={isProcessingPayment}>
                      Cancel
                    </Button>
                    <Button 
                      variant="primary" 
                      onClick={() => handleReserveBooking()}
                      disabled={isProcessingPayment || isCheckingAvailability || isSlotAvailable === false || Boolean(conflictData?.conflict)}
                    >
                      {isProcessingPayment ? 'Reserving...' : `Reserve (Pay ₹${finalSeatPrice} Later)`}
                    </Button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
