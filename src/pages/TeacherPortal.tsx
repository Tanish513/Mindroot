import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import clsx from 'clsx';
import { Button } from '../components/ui/Button';
import { Skeleton } from '../components/ui/Skeleton';
import { api, getSessionApproverId, onSessionsUpdated, onSessionRequestCreated, isSocketConnected } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { isValidPrice, calculateBatchPricing } from '../lib/pricing';
import { showAppToast } from '../components/NotificationManager';
import { getUserTimezone, getTimezoneAbbreviation } from '../lib/timezone';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const HOURS = ['09:00 AM', '10:00 AM', '11:00 AM', '12:00 PM', '02:00 PM', '03:00 PM'];

const defaultSlots: Record<string, boolean> = {
  'Mon-09:00 AM': false, 'Mon-10:00 AM': true, 'Mon-11:00 AM': false,
  'Tue-09:00 AM': true, 'Tue-10:00 AM': false, 'Tue-11:00 AM': true,
  'Wed-09:00 AM': false, 'Wed-10:00 AM': false, 'Wed-11:00 AM': false,
  'Thu-09:00 AM': true, 'Thu-10:00 AM': true, 'Thu-11:00 AM': false,
  'Fri-09:00 AM': false, 'Fri-10:00 AM': true, 'Fri-11:00 AM': false,
};

const PRICING_TIERS = [
  { cap: 1, label: '1-on-1 Mentorship', icon: 'person', desc: '1 Student' },
  { cap: 2, label: 'Duo Study', icon: 'group', desc: '2 Students' },
  { cap: 3, label: 'Trio Batch', icon: 'groups', desc: '3 Students' },
  { cap: 4, label: 'Small Cohort', icon: 'diversity_3', desc: '4 Students' },
  { cap: 5, label: 'Masterclass Batch', icon: 'school', desc: '5 Students (Max)' },
];

export function TeacherPortal() {
  const userTz = getUserTimezone();
  const tzAbbr = getTimezoneAbbreviation(userTz);
  const navigate = useNavigate();
  const { currentUser, setCurrentUser, searchQuery } = useAppStore();

  const [sessions, setSessions] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [actingId, setActingId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Right column active tab ('requests' | 'lectures')
  const [rightColTab, setRightColTab] = useState<'requests' | 'lectures'>('requests');

  // Edit rates modal state
  const [isEditRatesOpen, setIsEditRatesOpen] = useState(false);

  // Availability state
  const [slots, setSlots] = useState<Record<string, boolean>>(() => {
    if (currentUser?.availability && typeof currentUser.availability === 'object') {
      return { ...defaultSlots, ...currentUser.availability };
    }
    return defaultSlots;
  });
  const [isAvailableNow, setIsAvailableNow] = useState<boolean>(Boolean(currentUser?.isAvailableNow));
  const [, setSavingAvailability] = useState(false);

  // Drag-to-select tracking
  const [isDragging, setIsDragging] = useState(false);
  const dragTargetValueRef = useRef<boolean | null>(null);
  const slotsRef = useRef(slots);
  slotsRef.current = slots;

  // Batch Pricing state
  const [portalRates, setPortalRates] = useState<Record<number, number>>(() => {
    if (currentUser?.batchPricing && typeof currentUser.batchPricing === 'object') {
      return { ...currentUser.batchPricing };
    }
    const base = typeof currentUser?.hourlyRate === 'number' ? currentUser.hourlyRate : 499;
    return calculateBatchPricing(base);
  });
  const [draftRates, setDraftRates] = useState<Record<number, number>>(portalRates);
  const [savingRates, setSavingRates] = useState(false);

  // Load backend data
  const loadData = useCallback(() => {
    const promises: Promise<any>[] = [];
    if (!currentUser) {
      promises.push(
        api.getMe().then(user => {
          setCurrentUser(user);
          if (user?.availability && typeof user.availability === 'object') {
            setSlots(prev => ({ ...prev, ...user.availability }));
          }
          if (typeof user?.isAvailableNow === 'boolean') {
            setIsAvailableNow(user.isAvailableNow);
          }
          if (user?.batchPricing && typeof user.batchPricing === 'object') {
            setPortalRates({ ...user.batchPricing });
            setDraftRates({ ...user.batchPricing });
          } else if (typeof user?.hourlyRate === 'number') {
            const base = user.hourlyRate;
            const calculated = calculateBatchPricing(base);
            setPortalRates(calculated);
            setDraftRates(calculated);
          }
        }).catch(console.error)
      );
    } else {
      if (currentUser.availability && typeof currentUser.availability === 'object') {
        setSlots(prev => ({ ...prev, ...currentUser.availability }));
      }
      if (typeof currentUser.isAvailableNow === 'boolean') {
        setIsAvailableNow(currentUser.isAvailableNow);
      }
      if (currentUser.batchPricing && typeof currentUser.batchPricing === 'object') {
        setPortalRates({ ...currentUser.batchPricing });
        setDraftRates({ ...currentUser.batchPricing });
      } else if (typeof currentUser.hourlyRate === 'number') {
        const base = currentUser.hourlyRate;
        const calculated = calculateBatchPricing(base);
        setPortalRates(calculated);
        setDraftRates(calculated);
      }
    }
    promises.push(api.getSessions().then(setSessions).catch(console.error));
    promises.push(api.getTransactions().then(setTransactions).catch(console.error));

    Promise.allSettled(promises).finally(() => {
      setIsLoading(false);
    });
  }, [currentUser, setCurrentUser]);

  useEffect(() => {
    loadData();

    const unsubUpdated = onSessionsUpdated((newSessions: any[]) => {
      setSessions(newSessions);
    });
    const unsubCreated = onSessionRequestCreated((createdSession: any) => {
      setSessions((prev) => {
        if (prev.some(s => s.id === createdSession.id)) return prev;
        return [createdSession, ...prev];
      });
    });

    let lastPollAt = Date.now();
    const pollInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const minIntervalMs = isSocketConnected() ? 60000 : 20000;
      if (Date.now() - lastPollAt < minIntervalMs) return;
      lastPollAt = Date.now();
      api.getSessions().then(setSessions).catch(() => {});
      api.getTransactions().then(setTransactions).catch(() => {});
    }, 20000);

    return () => {
      unsubUpdated();
      unsubCreated();
      clearInterval(pollInterval);
    };
  }, [loadData]);

  // Derived session lists
  const teacherSessions = sessions.filter(s => currentUser && (s.teacherId === currentUser.id || s.teacher?.id === currentUser.id));
  const pendingSessions = sessions.filter(s => {
    if (!currentUser) return false;
    const isTeacher = s.teacherId === currentUser.id || s.teacher?.id === currentUser.id;
    const isApprover = getSessionApproverId(s) === currentUser.id;
    return (isTeacher || isApprover) && s.status === 'pending';
  });
  const confirmedSessions = teacherSessions.filter(s => s.status === 'confirmed' || s.status === 'live');

  // Revenue & teaching stats
  const teacherEarnedTransactions = transactions.filter(t => 
    t.type === 'EARNED' && t.userId === currentUser?.id
  );
  const totalEarnedRevenue = teacherEarnedTransactions.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  const hoursTaughtCount = teacherSessions.reduce((sum, s) => sum + ((s.durationMin || 60) / 60), 0);
  const openSlotsCount = useMemo(() => Object.values(slots).filter(Boolean).length, [slots]);

  // Setup completion check
  const hasUpi = Boolean(currentUser?.upiId && currentUser.upiId.trim() !== '');
  const hasRate = Boolean(typeof currentUser?.hourlyRate === 'number' && currentUser.hourlyRate > 0);
  const hasSlots = openSlotsCount > 0;
  const setupDoneCount = (hasUpi ? 1 : 0) + (hasRate ? 1 : 0) + (hasSlots ? 1 : 0);
  const isSetupComplete = hasUpi && hasRate && hasSlots;

  // Filter pending requests by search query
  const filteredPending = pendingSessions.filter(s => {
    if (!searchQuery || searchQuery.trim() === '') return true;
    const q = searchQuery.toLowerCase();
    const titleMatch = s.title?.toLowerCase().includes(q) ?? false;
    const studentMatch = s.student?.name?.toLowerCase().includes(q) ?? false;
    return titleMatch || studentMatch;
  });

  // Handlers
  const handleApprove = async (id: string) => {
    setActingId(id);
    try {
      await api.acceptSession(id);
      showAppToast({ type: 'request', title: 'Booking Accepted', body: 'Student session confirmed and added to your schedule.' });
      loadData();
    } catch (err: any) {
      showAppToast({ type: 'reminder', title: 'Approval Error', body: err.message || 'Failed to approve booking request' });
    } finally {
      setActingId(null);
    }
  };

  const handleDecline = async (id: string) => {
    setActingId(id);
    try {
      await api.declineSession(id);
      showAppToast({ type: 'reminder', title: 'Request Declined', body: 'Booking request declined and slot freed.' });
      loadData();
    } catch (err: any) {
      showAppToast({ type: 'reminder', title: 'Decline Error', body: err.message || 'Failed to decline booking request' });
    } finally {
      setActingId(null);
    }
  };

  const handleSaveAvailability = async (targetSlots = slots, targetNow = isAvailableNow) => {
    if (!currentUser?.id) return;
    setSavingAvailability(true);
    try {
      await api.updateUser(currentUser.id, {
        availability: targetSlots,
        isAvailableNow: targetNow
      });
      setCurrentUser({
        ...currentUser,
        availability: targetSlots,
        isAvailableNow: targetNow
      });
    } catch (err) {
      console.error('Failed to save availability:', err);
    } finally {
      setSavingAvailability(false);
    }
  };

  const handleToggleInstant = () => {
    const nextNow = !isAvailableNow;
    setIsAvailableNow(nextNow);
    handleSaveAvailability(slots, nextNow);
  };

  // Drag-to-select handlers
  const handleSlotMouseDown = (slotKey: string) => {
    setIsDragging(true);
    const targetVal = !slots[slotKey];
    dragTargetValueRef.current = targetVal;
    setSlots(prev => {
      const next = { ...prev, [slotKey]: targetVal };
      return next;
    });
  };

  const handleSlotMouseEnter = (slotKey: string) => {
    if (isDragging && dragTargetValueRef.current !== null) {
      const targetVal = dragTargetValueRef.current;
      setSlots(prev => ({ ...prev, [slotKey]: targetVal }));
    }
  };

  useEffect(() => {
    const handleGlobalMouseUp = () => {
      if (isDragging) {
        setIsDragging(false);
        dragTargetValueRef.current = null;
        handleSaveAvailability(slotsRef.current, isAvailableNow);
      }
    };
    window.addEventListener('mouseup', handleGlobalMouseUp);
    return () => window.removeEventListener('mouseup', handleGlobalMouseUp);
  }, [isDragging, isAvailableNow]);

  // Open Edit Rates modal
  const handleOpenEditRates = () => {
    setDraftRates({ ...portalRates });
    setIsEditRatesOpen(true);
  };

  // Save rates from modal
  const handleSaveDraftRates = async () => {
    if (!currentUser?.id) return;
    for (let cap = 1; cap <= 5; cap++) {
      const p = draftRates[cap];
      if (p !== undefined && !isValidPrice(p)) {
        showAppToast({ type: 'error', title: 'Invalid Batch Pricing', body: `Enter a whole amount of ₹1 or more for batch pricing (Capacity ${cap}).` });
        return;
      }
    }
    setSavingRates(true);
    try {
      const base1on1 = typeof draftRates[1] === 'number' ? draftRates[1] : (typeof currentUser.hourlyRate === 'number' ? currentUser.hourlyRate : 499);
      await api.updateUser(currentUser.id, {
        hourlyRate: base1on1,
        batchPricing: draftRates
      });
      setCurrentUser({
        ...currentUser,
        hourlyRate: base1on1,
        batchPricing: draftRates
      });
      api.syncNetworkUser({
        ...currentUser,
        hourlyRate: base1on1,
        batchPricing: draftRates
      });
      setPortalRates(draftRates);
      setIsEditRatesOpen(false);
      showAppToast({ type: 'request', title: 'Rates Updated', body: 'Batch and 1-on-1 rates saved successfully.' });
    } catch (err) {
      console.error('Failed to save rates:', err);
      showAppToast({ type: 'reminder', title: 'Error Saving Rates', body: 'Failed to update rates. Please try again.' });
    } finally {
      setSavingRates(false);
    }
  };

  if (isLoading && !currentUser) {
    return (
      <div className="max-w-[1200px] mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2">
            <Skeleton variant="text" width={280} height={32} />
            <Skeleton variant="text" width={380} height={16} />
          </div>
          <Skeleton variant="rectangular" width={180} height={40} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
          <Skeleton variant="card" height={88} />
          <Skeleton variant="card" height={88} />
          <Skeleton variant="card" height={88} />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8">
            <Skeleton variant="card" height={360} />
          </div>
          <div className="lg:col-span-4 space-y-6">
            <Skeleton variant="card" height={200} />
            <Skeleton variant="card" height={200} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1200px] mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      
      {/* ROW 1: HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-[28px] font-semibold text-text tracking-tight leading-tight">
            Teacher Portal & Mentoring Hub
          </h1>
          <p className="text-sm text-muted mt-1">
            Manage your mentoring schedule, student payments, and group cohorts.
          </p>
        </div>
        <Button
          variant="outline"
          size="md"
          onClick={() => navigate('/wallet')}
          className="min-h-[40px] px-4 py-2 text-sm font-semibold flex items-center gap-2 shrink-0 self-start sm:self-auto transition-all duration-150 hover:bg-surface-2"
        >
          <span className="material-symbols-outlined text-[18px] text-muted">account_balance_wallet</span>
          <span>View Earnings & Wallet</span>
        </Button>
      </div>

      {/* ROW 2: SETUP BANNER (Only while setup is incomplete) */}
      {!isSetupComplete && (
        <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 rounded-2xl p-4 sm:p-5 shadow-xs transition-all duration-150 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 border border-amber-200 dark:border-amber-500/30">
              <span className="material-symbols-outlined text-2xl">warning</span>
            </div>
            <div>
              <h4 className="text-sm sm:text-base font-bold text-amber-900 dark:text-amber-100 flex flex-wrap items-center gap-2">
                <span>Payments Not Set Up</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-amber-200/80 dark:bg-amber-500/30 text-amber-900 dark:text-amber-200 font-semibold">
                  {setupDoneCount} of 3 steps done
                </span>
              </h4>
              <p className="text-xs sm:text-sm text-amber-950/80 dark:text-amber-200/90 mt-0.5">
                Configure your UPI payout address to receive direct peer payments and enable student bookings.
              </p>
            </div>
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={() => navigate('/profile')}
            className="min-h-[40px] px-4 text-xs font-semibold shrink-0 self-start sm:self-auto shadow-xs flex items-center gap-1.5 transition-all duration-150"
          >
            <span>Configure UPI in Profile</span>
            <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
          </Button>
        </div>
      )}

      {/* ROW 3: COMPACT STAT CARDS (Value 28px bold, label 12-13px, helper line, ~88px tall) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-6">
        {/* Stat 1: Total Revenue */}
        <div
          onClick={() => navigate('/wallet')}
          className="bg-surface border border-border rounded-2xl p-4 h-[88px] shadow-elevation-1 flex flex-col justify-between cursor-pointer hover:border-border/80 transition-all duration-150"
        >
          <div className="flex items-baseline justify-between">
            <span className="text-[12px] font-semibold uppercase tracking-wider text-muted">
              Total Revenue
            </span>
            <span className="text-[28px] font-bold text-text leading-none">
              {totalEarnedRevenue > 0 ? `₹${totalEarnedRevenue.toLocaleString('en-IN')}` : '₹0'}
            </span>
          </div>
          <p className="text-[12px] text-muted truncate">
            {totalEarnedRevenue > 0 ? `${teacherEarnedTransactions.length} student payout${teacherEarnedTransactions.length !== 1 ? 's' : ''} recorded` : 'No payouts yet'}
          </p>
        </div>

        {/* Stat 2: Hours Taught */}
        <div className="bg-surface border border-border rounded-2xl p-4 h-[88px] shadow-elevation-1 flex flex-col justify-between">
          <div className="flex items-baseline justify-between">
            <span className="text-[12px] font-semibold uppercase tracking-wider text-muted">
              Hours Taught
            </span>
            <span className="text-[28px] font-bold text-text leading-none">
              {hoursTaughtCount > 0 ? hoursTaughtCount.toString() : '0'}
            </span>
          </div>
          <p className="text-[12px] text-muted truncate">
            Across active and completed sessions
          </p>
        </div>

        {/* Stat 3: Avg Rating */}
        <div className="bg-surface border border-border rounded-2xl p-4 h-[88px] shadow-elevation-1 flex flex-col justify-between">
          <div className="flex items-baseline justify-between">
            <span className="text-[12px] font-semibold uppercase tracking-wider text-muted">
              Avg Rating
            </span>
            <span className="text-[28px] font-bold text-text leading-none">
              {currentUser?.trustScore ? currentUser.trustScore.toFixed(2) : '5.00'}
            </span>
          </div>
          <p className="text-[12px] text-muted truncate">
            Student feedback score (out of 5.0)
          </p>
        </div>
      </div>

      {/* ROW 4: TWO-COLUMN GRID (~65% / 35%) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* LEFT COLUMN: WEEKLY AVAILABILITY (About 65%, 8/12 cols) */}
        <div className="lg:col-span-8 bg-surface border border-border rounded-2xl p-5 sm:p-6 shadow-elevation-1 space-y-5">
          {/* Header Row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border/60">
            <div>
              <h2 className="text-base sm:text-lg font-semibold text-text tracking-tight">
                Weekly Availability
              </h2>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-surface-2 text-muted border border-border">
                  {tzAbbr} ({userTz})
                </span>
                <span className="text-muted text-xs">•</span>
                <span className="text-xs text-primary font-semibold">
                  {openSlotsCount} slots open this week
                </span>
              </div>
            </div>

            {/* Availability Controls */}
            <div className="flex items-center gap-3">
              {/* Legend */}
              <div className="flex items-center gap-3 text-xs text-muted">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-primary" />
                  <span className="text-text font-medium">Open</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-surface-2 border border-border" />
                  <span>Closed</span>
                </span>
              </div>

              {/* Go Available Now Toggle Button */}
              <Button
                variant="outline"
                size="sm"
                onClick={handleToggleInstant}
                className={clsx(
                  "min-h-[38px] px-3 text-xs font-semibold flex items-center gap-1.5 transition-colors",
                  isAvailableNow && "border-primary text-primary bg-primary/10"
                )}
                title={isAvailableNow ? "Currently Available Now" : "Set to Available Now"}
              >
                <span className={clsx("w-2 h-2 rounded-full", isAvailableNow ? "bg-primary animate-pulse" : "bg-muted")} />
                <span>Go Available Now</span>
              </Button>
            </div>
          </div>

          {/* Full-width Availability Grid */}
          <div className="overflow-x-auto pb-2">
            <div className="min-w-[560px] space-y-2">
              {/* Days Header */}
              <div className="grid grid-cols-6 gap-2 text-center text-sm font-semibold text-text py-1">
                <div className="text-left text-muted font-normal text-xs uppercase tracking-wider pl-1">
                  Time
                </div>
                {DAYS.map(day => (
                  <div key={day} className="py-0.5">
                    {day}
                  </div>
                ))}
              </div>

              {/* Hourly Slot Rows (Slots 44px tall, clear gap, faint & borderless when closed, solid green when open) */}
              {HOURS.map(hour => (
                <div key={hour} className="grid grid-cols-6 gap-2 items-center">
                  <div className="text-xs font-medium text-muted pl-1">
                    {hour}
                  </div>
                  {DAYS.map(day => {
                    const key = `${day}-${hour}`;
                    const isOpen = Boolean(slots[key]);
                    return (
                      <button
                        key={key}
                        type="button"
                        onMouseDown={() => handleSlotMouseDown(key)}
                        onMouseEnter={() => handleSlotMouseEnter(key)}
                        onClick={(e) => {
                          if (e.detail === 0) {
                            const nextSlots = { ...slots, [key]: !slots[key] };
                            setSlots(nextSlots);
                            handleSaveAvailability(nextSlots, isAvailableNow);
                          }
                        }}
                        className={clsx(
                          "w-full h-11 min-h-[44px] rounded-xl flex items-center justify-center text-xs transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                          isOpen
                            ? "bg-primary text-on-primary font-semibold shadow-xs"
                            : "bg-surface-2/60 hover:bg-surface-2 text-muted"
                        )}
                        aria-pressed={isOpen}
                        aria-label={`${day} at ${hour}: ${isOpen ? 'Open' : 'Closed'}`}
                      >
                        {isOpen ? 'Open' : ''}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: STACKED (Requests/Lectures + Pricing Summary, 4/12 cols) */}
        <div className="lg:col-span-4 space-y-6">
          
          {/* CARD A: REQUESTS & LECTURES (Stacked, 2 Tabs, compact ~100px empty state) */}
          <div className="bg-surface border border-border rounded-2xl p-5 sm:p-6 shadow-elevation-1 space-y-4">
            {/* Segmented Tab Header */}
            <div className="flex items-center p-1 bg-surface-2 rounded-xl border border-border/60">
              <button
                type="button"
                onClick={() => setRightColTab('requests')}
                className={clsx(
                  "flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer flex items-center justify-center gap-1.5",
                  rightColTab === 'requests'
                    ? "bg-surface text-text shadow-xs"
                    : "text-muted hover:text-text"
                )}
              >
                <span>Requests</span>
                <span className={clsx(
                  "px-1.5 py-0.5 rounded-full text-xs font-bold",
                  pendingSessions.length > 0 ? "bg-accent text-slate-950" : "bg-surface-2 text-muted"
                )}>
                  {pendingSessions.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setRightColTab('lectures')}
                className={clsx(
                  "flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer flex items-center justify-center gap-1.5",
                  rightColTab === 'lectures'
                    ? "bg-surface text-text shadow-xs"
                    : "text-muted hover:text-text"
                )}
              >
                <span>Lectures</span>
                <span className={clsx(
                  "px-1.5 py-0.2 rounded-full text-xs font-bold",
                  confirmedSessions.length > 0 ? "bg-primary text-on-primary" : "bg-surface-2 text-muted"
                )}>
                  {confirmedSessions.length}
                </span>
              </button>
            </div>

            {/* TAB CONTENT: REQUESTS */}
            {rightColTab === 'requests' && (
              <div>
                {filteredPending.length > 0 ? (
                  <div className="divide-y divide-border/60 max-h-[320px] overflow-y-auto pr-1">
                    {filteredPending.map(req => (
                      <div key={req.id} className="py-3.5 space-y-2.5">
                        <div className="flex items-center gap-3">
                          {req.student?.avatar ? (
                            <img
                              src={req.student.avatar}
                              alt={req.student.name || 'Student'}
                              className="w-9 h-9 rounded-full object-cover border border-border shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-surface-2 border border-border flex items-center justify-center font-bold text-muted text-xs shrink-0">
                              {req.student?.name ? req.student.name[0] : 'S'}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-text truncate">{req.student?.name || 'Student'}</p>
                            <p className="text-xs text-muted truncate">
                              {req.title || '1-on-1 Mentorship'} • {req.scheduledAt ? new Date(req.scheduledAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : 'Flexible'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={actingId === req.id}
                            onClick={() => handleDecline(req.id)}
                            className="h-8 min-h-[32px] px-3 text-xs font-semibold"
                          >
                            Decline
                          </Button>
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={actingId === req.id}
                            onClick={() => handleApprove(req.id)}
                            className="h-8 min-h-[32px] px-3.5 text-xs font-semibold"
                          >
                            Accept
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="h-[100px] flex flex-col items-center justify-center text-center text-muted text-xs gap-1">
                    <span className="material-symbols-outlined text-[22px]">inbox</span>
                    <span>No pending student requests.</span>
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT: LECTURES */}
            {rightColTab === 'lectures' && (
              <div>
                {confirmedSessions.length > 0 ? (
                  <div className="divide-y divide-border/60 max-h-[320px] overflow-y-auto pr-1">
                    {confirmedSessions.map(lec => (
                      <div key={lec.id} className="py-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-text truncate">{lec.title || 'Mentoring Session'}</p>
                          <p className="text-xs text-muted truncate">
                            {lec.scheduledAt ? new Date(lec.scheduledAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Scheduled'}
                            {lec.student?.name ? ` • With ${lec.student.name}` : ''}
                          </p>
                        </div>
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => navigate(`/live-room/${lec.id}`)}
                          className="h-8 min-h-[32px] px-3 text-xs font-semibold shrink-0"
                        >
                          Join
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="h-[100px] flex flex-col items-center justify-center text-center text-muted text-xs gap-1">
                    <span className="material-symbols-outlined text-[22px]">event_available</span>
                    <span>No upcoming lectures scheduled.</span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* CARD B: PRICING SUMMARY CARD (5 Formats read-only list with Edit Rates button) */}
          <div className="bg-surface border border-border rounded-2xl p-5 sm:p-6 shadow-elevation-1 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base sm:text-lg font-semibold text-text tracking-tight">
                Pricing Rates
              </h2>
              <Button
                variant="outline"
                size="sm"
                onClick={handleOpenEditRates}
                className="min-h-[36px] px-3 text-xs font-semibold flex items-center gap-1.5"
              >
                <span className="material-symbols-outlined text-[16px]">edit</span>
                <span>Edit rates</span>
              </Button>
            </div>

            {/* Read-only simple list */}
            <div className="divide-y divide-border/60 text-xs">
              {PRICING_TIERS.map(tier => {
                const price = portalRates[tier.cap] ?? 499;
                const earnings = price * tier.cap;
                return (
                  <div key={tier.cap} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-text truncate">{tier.label}</p>
                      <p className="text-muted text-xs">{tier.cap} {tier.cap === 1 ? 'seat' : 'seats'}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-text font-medium">₹{price}/student</span>
                      <span className="text-muted mx-1.5">•</span>
                      <span className="text-primary font-bold">₹{earnings}/hr</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        </div>
      </div>

      {/* EDIT RATES MODAL / DRAWER */}
      {isEditRatesOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-rates-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 animate-in fade-in duration-150"
        >
          <div className="bg-surface border border-border rounded-2xl w-full max-w-lg max-h-[90dvh] overflow-y-auto p-6 shadow-elevation-3 space-y-5 animate-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-border/60">
              <div>
                <h2 id="edit-rates-modal-title" className="text-lg font-semibold text-text tracking-tight">
                  Edit Hourly & Batch Rates
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Set price per student. Your total hourly earnings calculate live.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close Edit Rates modal"
                onClick={() => setIsEditRatesOpen(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-muted hover:text-text hover:bg-surface-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {/* Modal Form Rows */}
            <div className="divide-y divide-border/60">
              {PRICING_TIERS.map(tier => {
                const currentPrice = draftRates[tier.cap] ?? 499;
                const hourlyEarnings = currentPrice * tier.cap;
                return (
                  <div key={tier.cap} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="space-y-0.5">
                      <p className="text-sm font-semibold text-text">{tier.label}</p>
                      <p className="text-xs text-muted">{tier.cap} {tier.cap === 1 ? 'seat' : 'seats'}</p>
                    </div>

                    <div className="flex items-center gap-4">
                      {/* Price Input */}
                      <div className="flex items-center gap-1 bg-surface-2 border border-border rounded-xl px-2.5 h-10 min-h-[40px] focus-within:ring-2 focus-within:ring-primary focus-within:border-primary transition-all">
                        <span className="text-xs font-semibold text-muted">₹</span>
                        <input
                          type="number"
                          min="1"
                          step="10"
                          value={draftRates[tier.cap] ?? ''}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10);
                            setDraftRates(prev => ({
                              ...prev,
                              [tier.cap]: isNaN(val) ? 0 : val
                            }));
                          }}
                          className="w-20 bg-transparent text-xs font-semibold text-text focus:outline-none"
                        />
                      </div>

                      {/* Live Calculated Earnings */}
                      <div className="text-right min-w-[90px]">
                        <p className="text-sm font-bold text-primary leading-none">
                          ₹{hourlyEarnings.toLocaleString('en-IN')}
                        </p>
                        <p className="text-xs text-muted mt-0.5">/hr</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-border/60">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsEditRatesOpen(false)}
                className="min-h-[38px] px-4 text-xs font-semibold"
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={handleSaveDraftRates}
                disabled={savingRates}
                className="min-h-[38px] px-4 text-xs font-semibold"
              >
                {savingRates ? 'Saving...' : 'Save rates'}
              </Button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
