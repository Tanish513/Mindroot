import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { SkillTag } from '../components/ui/SkillTag';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState } from '../components/ui/EmptyState';
import { api, onPeersUpdated, onSessionsUpdated } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { useDebounce } from '../hooks/useDebounce';
import { motion, AnimatePresence } from 'framer-motion';
import { clsx } from 'clsx';

const categories = ['All', 'Software & AI', 'Design & 3D', 'Languages', 'Business'];

interface MatchFinderProps {
  embedded?: boolean;
}

export function MatchFinder({ embedded = false }: MatchFinderProps) {
  const navigate = useNavigate();
  const [peers, setPeers] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [activeMainTab, setActiveMainTab] = useState<'matches' | 'swaps'>('matches');
  
  const searchQuery = useAppStore(state => state.searchQuery);
  const currentUser = useAppStore(state => state.currentUser);
  const debouncedSearchQuery = useDebounce(searchQuery, 300);

  // Action status / feedback
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [feedbackNotice, setFeedbackNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Exchange Proposal Modal State
  const [proposalPeer, setProposalPeer] = useState<any | null>(null);
  const [giveSkill, setGiveSkill] = useState<any | null>(null);
  const [takeSkill, setTakeSkill] = useState<any | null>(null);
  const [proposedDate, setProposedDate] = useState('');
  const [proposedTime, setProposedTime] = useState('');
  const [proposalCapacity, setProposalCapacity] = useState<number>(1);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [conflictData, setConflictData] = useState<{ nearestSlot: string; nearestSlotFormatted: string } | null>(null);

  const loadSessionsData = () => {
    api.getSessions().then(data => {
      setSessions(Array.isArray(data) ? data : []);
    }).catch(console.error);
  };

  useEffect(() => {
    let mounted = true;
    const loadPeers = () => {
      api.getPeers().then(data => {
        if (mounted) {
          setPeers(Array.isArray(data) ? data : []);
          setLoading(false);
        }
      }).catch(console.error);
    };

    loadPeers();
    loadSessionsData();

    const unsubPeers = onPeersUpdated(loadPeers);
    const unsubSessions = onSessionsUpdated(loadSessionsData);

    return () => {
      mounted = false;
      unsubPeers();
      unsubSessions();
    };
  }, []);

  const getMatchScore = (peer: any) => {
    if (!currentUser || !peer) return 50;

    const myUserSkills = currentUser.userSkills || [
      ...(currentUser.skillsTaught || []).map((t: string) => ({ type: 'teaches', skill: { id: 's-' + t, name: t } })),
      ...(currentUser.skillsLearned || []).map((l: string) => ({ type: 'wants_to_learn', skill: { id: 's-' + l, name: l } }))
    ];
    const peerUserSkills = peer.userSkills || [
      ...(peer.skillsTaught || []).map((t: string) => ({ type: 'teaches', skill: { id: 's-' + t, name: t } })),
      ...(peer.skillsLearned || []).map((l: string) => ({ type: 'wants_to_learn', skill: { id: 's-' + l, name: l } }))
    ];

    if (!myUserSkills.length || !peerUserSkills.length) return 50;

    const myTeaches = myUserSkills.filter((us: any) => us.type === 'teaches');
    const myLearns = myUserSkills.filter((us: any) => us.type === 'wants_to_learn');
    const peerTeaches = peerUserSkills.filter((us: any) => us.type === 'teaches');
    const peerLearns = peerUserSkills.filter((us: any) => us.type === 'wants_to_learn');

    // Cross-match score
    const takeMatches = peerTeaches.filter((pt: any) => 
      myLearns.some((al: any) => (pt.skill?.id && al.skill?.id && pt.skill.id === al.skill.id) || (pt.skill?.name && al.skill?.name && pt.skill.name.toLowerCase() === al.skill.name.toLowerCase()))
    ).length;

    const giveMatches = myTeaches.filter((at: any) => 
      peerLearns.some((pl: any) => (at.skill?.id && pl.skill?.id && at.skill.id === pl.skill.id) || (at.skill?.name && pl.skill?.name && at.skill.name.toLowerCase() === pl.skill.name.toLowerCase()))
    ).length;

    const totalMatches = takeMatches + giveMatches;
    if (totalMatches > 0) {
      const maxPossible = Math.max(1, Math.min(myLearns.length + myTeaches.length, peerTeaches.length + peerLearns.length));
      return Math.min(99, Math.max(70, Math.round(60 + (totalMatches / maxPossible) * 39)));
    }

    return Math.min(88, Math.max(50, Math.round((peer.trustScore || 4.8) * 16)));
  };

  const handleOpenProposal = (peer: any) => {
    setProposalPeer(peer);
    setProposalCapacity(1);
    setSuccessMsg('');
    setErrorMsg('');
    setConflictData(null);

    const myTeaches = (currentUser?.userSkills || []).find((us: any) => us.type === 'teaches');
    setGiveSkill(myTeaches || { skill: { name: 'Web Development' } });

    const peerTeaches = (peer.userSkills || []).find((us: any) => us.type === 'teaches');
    setTakeSkill(peerTeaches || null);

    const tmr = new Date();
    tmr.setDate(tmr.getDate() + 1);
    const tmrStr = tmr.toISOString().split('T')[0];
    setProposedDate(tmrStr);
    setProposedTime('15:00');
  };

  const handleSendProposal = async (overrideSlotISO?: string) => {
    if (!proposalPeer || !currentUser) return;

    let scheduledAt = overrideSlotISO;
    if (!scheduledAt) {
      if (!proposedDate || !proposedTime) {
        setErrorMsg('Please select a valid date and time.');
        return;
      }
      scheduledAt = new Date(`${proposedDate}T${proposedTime}`).toISOString();
    }

    try {
      const payload = {
        title: `${giveSkill?.skill?.name || 'Skill'} ↔ ${takeSkill?.skill?.name || 'Skill'} (Free Swap)`,
        teacherId: proposalPeer.id,
        proposerId: currentUser.id,
        studentId: currentUser.id,
        giveSkill: giveSkill?.skill?.name || 'Skill',
        takeSkill: takeSkill?.skill?.name || 'Skill',
        isSwap: true,
        scheduledAt,
        durationMin: 60,
        pricePerStudent: 0,
        amount: 0,
        paymentStatus: 'swap',
        maxCapacity: proposalCapacity,
        capacityTier: proposalCapacity === 1 ? '1-on-1' : (proposalCapacity === 3 ? 'trio' : 'batch')
      };

      await api.postSession(payload);
      setSuccessMsg('Proposal submitted! Your peer will be notified to accept or decline.');
      setConflictData(null);
      setErrorMsg('');
      loadSessionsData();
      setTimeout(() => {
        setProposalPeer(null);
        setSuccessMsg('');
      }, 2500);
    } catch (err: any) {
      if (err.conflict) {
        setConflictData({
          nearestSlot: err.nearestSlot,
          nearestSlotFormatted: err.nearestSlotFormatted || (err.nearestSlot ? new Date(err.nearestSlot).toLocaleString() : '')
        });
        setErrorMsg('This time slot is already booked for this peer.');
      } else {
        setErrorMsg(err.message || 'Failed to submit proposal');
      }
    }
  };

  // Swap Actions
  const handleAcceptSwap = async (sessionId: string) => {
    try {
      setActionLoadingId(sessionId);
      await api.acceptSwap(sessionId);
      setFeedbackNotice({ type: 'success', message: 'Swap offer accepted! The session is now confirmed on your schedule.' });
      loadSessionsData();
    } catch (err: any) {
      setFeedbackNotice({ type: 'error', message: err.message || 'Failed to accept swap offer.' });
    } finally {
      setActionLoadingId(null);
      setTimeout(() => setFeedbackNotice(null), 4000);
    }
  };

  const handleDeclineSwap = async (sessionId: string) => {
    try {
      setActionLoadingId(sessionId);
      await api.declineSwap(sessionId);
      setFeedbackNotice({ type: 'success', message: 'Swap offer declined.' });
      loadSessionsData();
    } catch (err: any) {
      setFeedbackNotice({ type: 'error', message: err.message || 'Failed to decline swap offer.' });
    } finally {
      setActionLoadingId(null);
      setTimeout(() => setFeedbackNotice(null), 4000);
    }
  };

  const handleCancelSwap = async (sessionId: string) => {
    if (!window.confirm('Are you sure you want to withdraw this swap proposal?')) return;
    try {
      setActionLoadingId(sessionId);
      await api.cancelSwap(sessionId);
      setFeedbackNotice({ type: 'success', message: 'Swap request withdrawn successfully.' });
      loadSessionsData();
    } catch (err: any) {
      setFeedbackNotice({ type: 'error', message: err.message || 'Failed to cancel swap request.' });
    } finally {
      setActionLoadingId(null);
      setTimeout(() => setFeedbackNotice(null), 4000);
    }
  };

  const getGoogleCalendarUrl = (session: any) => {
    const title = encodeURIComponent(session.title || 'Mindroot Skill Swap Session');
    const start = session.scheduledAt ? new Date(session.scheduledAt) : new Date();
    const durationMin = session.durationMin || 60;
    const end = new Date(start.getTime() + durationMin * 60000);
    const formatTime = (date: Date) => date.toISOString().replace(/-|:|\.\d\d\d/g, '');
    const dates = `${formatTime(start)}/${formatTime(end)}`;
    const details = encodeURIComponent(`Mindroot Skill Swap: ${session.title}.\nClassroom link: ${window.location.origin}/live/${session.id}`);
    const location = encodeURIComponent(`${window.location.origin}/live/${session.id}`);
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${dates}&details=${details}&location=${location}`;
  };

  const isSessionLiveNow = (scheduledAt?: string) => {
    if (!scheduledAt) return false;
    const diffMin = Math.round((new Date(scheduledAt).getTime() - Date.now()) / 60000);
    return diffMin <= 15 && diffMin >= -60;
  };

  const isSwapSession = (s: any) => Boolean(s && (s.isSwap || (s.title && s.title.includes('↔')) || s.paymentStatus === 'swap'));

  const mySwaps = sessions.filter(s => {
    if (!currentUser || !isSwapSession(s)) return false;
    const isTeacher = s.teacherId === currentUser.id || s.teacher?.id === currentUser.id;
    const isStudent = s.studentId === currentUser.id || s.student?.id === currentUser.id;
    const isInCohort = Array.isArray(s.students) && s.students.some((st: any) => st.id === currentUser.id);
    return isTeacher || isStudent || isInCohort;
  });

  const incomingOffers = mySwaps.filter(s => {
    if (s.status !== 'pending') return false;
    if (s.proposerId) {
      return s.proposerId !== currentUser?.id;
    }
    return s.teacherId === currentUser?.id;
  });

  const sentRequests = mySwaps.filter(s => {
    if (s.status !== 'pending') return false;
    if (s.proposerId) {
      return s.proposerId === currentUser?.id;
    }
    return s.studentId === currentUser?.id;
  });

  const activeSwaps = mySwaps.filter(s => s.status === 'confirmed' || s.status === 'live');

  const getSwapSkillDetails = (session: any) => {
    let teachA = session.giveSkill;
    let teachB = session.takeSkill;
    if (!teachA || !teachB) {
      const cleanTitle = (session.title || '').replace(/\(.*?\)/g, '');
      const parts = cleanTitle.split('↔').map((p: string) => p.trim());
      teachA = teachA || parts[0] || 'Skill';
      teachB = teachB || parts[1] || 'Skill';
    }

    const isProposer = session.proposerId ? session.proposerId === currentUser?.id : session.studentId === currentUser?.id;
    const partnerId = isProposer ? session.teacherId : (session.proposerId || session.studentId);
    const partnerUser = peers.find(p => p.id === partnerId) || (isProposer ? session.teacher : session.student) || { name: 'Peer', id: partnerId };

    const iTeach = isProposer ? teachA : teachB;
    const peerTeaches = isProposer ? teachB : teachA;

    return {
      peerName: partnerUser.name || 'Peer Mentor',
      peerAvatar: partnerUser.avatar || `https://i.pravatar.cc/150?u=${partnerId}`,
      peerId: partnerId,
      iTeach,
      peerTeaches
    };
  };

  const filteredPeers = peers.filter(peer => {
    if (currentUser?.id && peer.id === currentUser.id) return false;
    if (peer.role === 'admin') return false;

    if (selectedCategory !== 'All') {
      const hasCategorySkill = Array.isArray(peer.userSkills) && peer.userSkills.some((us: any) => us.skill?.category === selectedCategory);
      if (!hasCategorySkill) return false;
    }

    if (debouncedSearchQuery.trim() !== '') {
      const query = debouncedSearchQuery.toLowerCase();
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

  return (
    <div className={clsx("relative", !embedded ? "max-w-[1200px] mx-auto space-y-6 px-4 sm:px-6 pb-12" : "w-full space-y-4")}>
      {/* Top Header & Navigation Tabs */}
      {!embedded ? (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-text">Skill Exchange &amp; Match Finder</h1>
            <p className="text-sm text-muted mt-1 leading-relaxed">
              Trade skills 1-for-1 with campus peers. Free reciprocal learning without fees or tokens.
            </p>
          </div>

          <div className="flex p-1 bg-surface-2 rounded-xl border border-border self-start sm:self-auto shadow-xs">
            <button
              type="button"
              onClick={() => setActiveMainTab('matches')}
              className={clsx(
                "flex items-center gap-1.5 px-3.5 py-1.5 min-h-[40px] sm:min-h-0 rounded-lg text-xs font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                activeMainTab === 'matches'
                  ? "bg-surface text-primary-text shadow-xs"
                  : "text-muted hover:text-text"
              )}
            >
              <span className="material-symbols-outlined text-base">group</span>
              <span>Explore Matches</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveMainTab('swaps')}
              className={clsx(
                "flex items-center gap-1.5 px-3.5 py-1.5 min-h-[40px] sm:min-h-0 rounded-lg text-xs font-semibold transition-all relative cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                activeMainTab === 'swaps'
                  ? "bg-surface text-primary-text shadow-xs"
                  : "text-muted hover:text-text"
              )}
            >
              <span className="material-symbols-outlined text-base">swap_horiz</span>
              <span>My Swaps</span>
              {incomingOffers.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-xs font-bold bg-danger text-on-danger">
                  {incomingOffers.length}
                </span>
              )}
              {activeSwaps.length > 0 && incomingOffers.length === 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-xs font-semibold bg-primary/10 text-primary-text border border-primary/20">
                  {activeSwaps.length}
                </span>
              )}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-surface-2 rounded-xl border border-border">
          <div className="flex items-center gap-2 text-xs">
            <span className="material-symbols-outlined text-primary-text text-base">handshake</span>
            <span className="text-muted">
              <strong className="text-text font-semibold">1-for-1 Skill Swaps:</strong> Reciprocal learning with no money or tokens required.
            </span>
          </div>
          <div className="flex p-1 bg-surface rounded-lg border border-border self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setActiveMainTab('matches')}
              className={clsx(
                "px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded text-xs font-semibold transition-all cursor-pointer",
                activeMainTab === 'matches' ? "bg-primary text-on-primary shadow-xs" : "text-muted hover:text-text"
              )}
            >
              Explore Matches
            </button>
            <button
              type="button"
              onClick={() => setActiveMainTab('swaps')}
              className={clsx(
                "px-3 py-1.5 min-h-[40px] sm:min-h-0 rounded text-xs font-semibold transition-all relative cursor-pointer flex items-center gap-1.5",
                activeMainTab === 'swaps' ? "bg-primary text-on-primary shadow-xs" : "text-muted hover:text-text"
              )}
            >
              <span>My Swaps</span>
              {incomingOffers.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-xs font-bold bg-danger text-on-danger">
                  {incomingOffers.length}
                </span>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Global Feedback Banner */}
      {feedbackNotice && (
        <div role="status" className={clsx(
          "p-3.5 rounded-xl border flex items-center justify-between text-xs font-semibold shadow-xs animate-in fade-in duration-150",
          feedbackNotice.type === 'success'
            ? "bg-primary-tint border-primary/30 text-primary-text"
            : "bg-danger/10 border-danger/30 text-danger"
        )}>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-base">
              {feedbackNotice.type === 'success' ? 'check_circle' : 'error'}
            </span>
            <span>{feedbackNotice.message}</span>
          </div>
          <button type="button" onClick={() => setFeedbackNotice(null)} aria-label="Dismiss notice" className="text-current opacity-75 hover:opacity-100 cursor-pointer p-1 min-w-[28px] min-h-[28px]">
            <span className="material-symbols-outlined text-base">close</span>
          </button>
        </div>
      )}

      {/* VIEW 1: EXPLORE MATCHES */}
      {activeMainTab === 'matches' && (
        <div className="space-y-5">
          <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
            {categories.map(cat => (
              <button 
                key={cat}
                type="button"
                className={`whitespace-nowrap px-3.5 py-2 min-h-[40px] sm:min-h-0 rounded-xl text-xs font-semibold border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  selectedCategory === cat 
                    ? 'bg-primary text-on-primary border-primary shadow-xs' 
                    : 'bg-surface text-muted border-border hover:bg-surface-2 hover:text-text'
                }`} 
                onClick={() => setSelectedCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="text-center text-muted py-12 font-medium text-xs animate-pulse motion-reduce:animate-none">Finding matching peers...</div>
          ) : (
            <div className="space-y-3 sm:space-y-4">
              {filteredPeers.length === 0 && searchQuery.trim() !== '' && (
                <div className="flex flex-col md:flex-row items-start md:items-center gap-4 p-5 bg-surface rounded-2xl border border-border shadow-xs">
                  <div className="relative shrink-0">
                    <div className="w-12 h-12 rounded-full bg-primary text-on-primary flex items-center justify-center font-bold text-base shadow-xs">
                      {searchQuery.charAt(0).toUpperCase()}
                    </div>
                    <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-primary rounded-full ring-2 ring-surface" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <h2 className="text-sm font-semibold text-text">Peer Match for "{searchQuery}"</h2>
                      <span className="px-2 py-0.5 bg-primary-tint text-primary-text border border-primary/20 rounded text-xs font-semibold">
                        99% Match
                      </span>
                    </div>
                    <p className="text-xs text-muted leading-relaxed">
                      Offers to teach: <strong className="text-text font-semibold">{searchQuery}</strong>
                      <br />
                      Status: <strong className="text-primary font-semibold">Available for Exchange</strong>
                    </p>
                  </div>
                  <div className="flex gap-2 w-full md:w-auto shrink-0 justify-end">
                    <Button 
                      variant="primary" 
                      size="sm"
                      className="min-h-[40px] px-4 flex items-center gap-1.5" 
                      onClick={() => navigate(`/live/${encodeURIComponent(searchQuery.toLowerCase().replace(/\s+/g, '-'))}`)}
                    >
                      <span className="material-symbols-outlined text-sm">videocam</span>
                      <span>Join Session</span>
                    </Button>
                  </div>
                </div>
              )}

              {filteredPeers.length === 0 && searchQuery.trim() === '' && (
                <EmptyState
                  compact
                  icon="person_search"
                  title="No matched peers found in this category"
                  description="Update your learning interests in your profile to discover more reciprocal swaps."
                  actionLabel="Update Profile"
                  onAction={() => navigate('/profile')}
                />
              )}

              {filteredPeers.map((peer) => {
                const matchScore = getMatchScore(peer);
                const teaches = (peer.userSkills || []).filter((s: any) => s && s.type === 'teaches').map((s: any) => s.skill?.name || 'Skill');
                const learns = (peer.userSkills || []).filter((s: any) => s && s.type === 'wants_to_learn').map((s: any) => s.skill?.name || 'Skill');

                return (
                  <div 
                    key={peer.id} 
                    className="flex flex-col md:flex-row items-start md:items-center gap-4 p-5 bg-surface rounded-2xl border border-border shadow-xs hover:border-primary/40 transition-all"
                  >
                    <div className="relative shrink-0">
                      <img 
                        src={peer.avatar || `https://i.pravatar.cc/150?u=${peer.id}`} 
                        alt={`${peer.name}'s avatar`} 
                        className="w-12 h-12 rounded-xl object-cover border border-border" 
                      />
                      <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-primary rounded-full ring-2 ring-surface" />
                    </div>

                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-sm font-semibold text-text">{peer.name}</h2>
                        <StatusBadge label={`${matchScore}% Match`} status="confirmed" size="sm" />
                        {peer.trustScore > 4.8 && (
                          <span className="material-symbols-outlined text-primary-text text-base" title="Verified Peer Mentor" aria-hidden="true">verified</span>
                        )}
                        <span className="px-2 py-0.5 bg-surface-2 border border-border rounded text-xs font-medium text-muted flex items-center gap-1">
                          <span className="material-symbols-outlined text-accent-text text-xs" aria-hidden="true">star</span>
                          {peer.trustScore.toFixed(2)}
                        </span>
                      </div>
                      
                      {/* Dual-Sided Skills */}
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {teaches.length > 0 && (
                          <div className="flex items-center gap-1 flex-wrap">
                            <span className="text-xs font-medium text-muted">Teaches:</span>
                            {teaches.slice(0, 3).map((t: string) => (
                              <SkillTag key={t} label={t} type="teaching" size="sm" />
                            ))}
                          </div>
                        )}
                        {teaches.length > 0 && learns.length > 0 && <span className="text-muted/40">•</span>}
                        {learns.length > 0 && (
                          <div className="flex items-center gap-1 flex-wrap">
                            <span className="text-xs font-medium text-muted">Learns:</span>
                            {learns.slice(0, 3).map((l: string) => (
                              <SkillTag key={l} label={l} type="learning" size="sm" />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex gap-2 w-full md:w-auto shrink-0 self-stretch md:self-center justify-end pt-2 md:pt-0 border-t md:border-t-0 border-border">
                      <Button 
                        variant="secondary" 
                        size="sm"
                        className="min-h-[40px] px-3.5"
                        onClick={() => navigate(`/messages?peerId=${peer.id}`, { state: { peerId: peer.id } })}
                      >
                        Chat
                      </Button>
                      <Button 
                        variant="primary" 
                        size="sm"
                        className="min-h-[40px] px-4 flex items-center gap-1.5" 
                        onClick={() => handleOpenProposal(peer)}
                      >
                        <span className="material-symbols-outlined text-base">swap_horiz</span>
                        <span>Propose Swap</span>
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: MY SWAPS HUB */}
      {activeMainTab === 'swaps' && (
        <div className="space-y-6">
          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-surface border border-border rounded-2xl p-5 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-muted uppercase tracking-wider">Incoming Offers</p>
                <p className="text-2xl font-bold text-text mt-0.5">{incomingOffers.length}</p>
                <p className="text-xs text-muted mt-1">{incomingOffers.length > 0 ? 'Requires your decision' : 'No pending offers'}</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-surface-2 border border-border text-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-xl">inbox</span>
              </div>
            </div>

            <div className="bg-surface border border-border rounded-2xl p-5 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-muted uppercase tracking-wider">Sent Requests</p>
                <p className="text-2xl font-bold text-text mt-0.5">{sentRequests.length}</p>
                <p className="text-xs text-muted mt-1">Pending peer response</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-surface-2 border border-border text-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-xl">outbox</span>
              </div>
            </div>

            <div className="bg-surface border border-border rounded-2xl p-5 shadow-xs flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-muted uppercase tracking-wider">Confirmed Swaps</p>
                <p className="text-2xl font-bold text-text mt-0.5">{activeSwaps.length}</p>
                <p className="text-xs text-muted mt-1">Ready for live sessions</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-surface-2 border border-border text-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-xl">event_available</span>
              </div>
            </div>
          </div>

          {/* If completely empty */}
          {mySwaps.length === 0 && (
            <EmptyState
              compact
              icon="swap_horiz"
              title="No skill swap proposals yet"
              description="Browse matching peers to initiate your first 1-for-1 skill trade."
              actionLabel="Browse Matching Peers"
              onAction={() => setActiveMainTab('matches')}
            />
          )}

          {/* SECTION 1: INCOMING OFFERS */}
          {incomingOffers.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-text">Incoming Swap Offers</h2>
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-primary-tint text-primary-text border border-primary/20">
                    {incomingOffers.length} Action Needed
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {incomingOffers.map(session => {
                  const details = getSwapSkillDetails(session);
                  const isActing = actionLoadingId === session.id;

                  return (
                    <div 
                      key={session.id} 
                      className="p-5 rounded-2xl bg-surface border border-border shadow-xs flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <img 
                              src={details.peerAvatar} 
                              alt={details.peerName} 
                              className="w-10 h-10 rounded-xl object-cover border border-border" 
                            />
                            <div>
                              <p className="font-semibold text-sm text-text">{details.peerName}</p>
                              <p className="text-xs text-muted">Proposed a Skill Exchange</p>
                            </div>
                          </div>
                          <span className="px-2 py-0.5 bg-surface-2 text-muted rounded-md text-xs font-semibold border border-border">
                            Pending
                          </span>
                        </div>

                        {/* Reciprocal Skills Visualizer */}
                        <div className="bg-surface-2 border border-border rounded-xl p-3">
                          <div className="flex items-center justify-between text-xs">
                            <div className="flex-1 pr-2">
                              <span className="text-xs text-muted block font-medium">You Teach</span>
                              <span className="text-text font-semibold text-sm capitalize">{details.iTeach}</span>
                            </div>
                            <div className="shrink-0 px-2 flex items-center justify-center">
                              <span className="material-symbols-outlined text-primary text-base">swap_horiz</span>
                            </div>
                            <div className="flex-1 pl-2 text-right">
                              <span className="text-xs text-muted block font-medium">{details.peerName} Teaches</span>
                              <span className="text-primary font-semibold text-sm capitalize">{details.peerTeaches}</span>
                            </div>
                          </div>
                        </div>

                        {/* Timing */}
                        <div className="flex items-center gap-3 text-xs text-muted">
                          <div className="flex items-center gap-1">
                            <span className="material-symbols-outlined text-sm">event</span>
                            <span>{new Date(session.scheduledAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="material-symbols-outlined text-sm">schedule</span>
                            <span>{new Date(session.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                          <span className="text-xs font-semibold text-primary ml-auto">Free 1-for-1 Swap</span>
                        </div>
                      </div>

                      {/* Action Buttons */}
                      <div className="flex items-center gap-2 pt-3 border-t border-border">
                        <Button 
                          variant="primary" 
                          size="sm"
                          disabled={isActing}
                          className="flex-1 min-h-[40px] text-xs font-bold flex items-center justify-center gap-1"
                          onClick={() => handleAcceptSwap(session.id)}
                        >
                          <span className="material-symbols-outlined text-base">check_circle</span>
                          <span>{isActing ? 'Accepting...' : 'Accept Swap'}</span>
                        </Button>

                        <button 
                          type="button"
                          disabled={isActing}
                          onClick={() => handleDeclineSwap(session.id)}
                          className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-border text-muted hover:text-danger hover:border-danger/30 transition-all cursor-pointer min-h-[40px]"
                        >
                          Decline
                        </button>

                        <button 
                          type="button"
                          onClick={() => navigate(`/messages?peerId=${details.peerId}`, { state: { peerId: details.peerId } })}
                          className="p-2 rounded-xl text-muted hover:text-text hover:bg-surface-2 transition-all cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center border border-border"
                          title="Message Peer"
                        >
                          <span className="material-symbols-outlined text-base">chat</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* SECTION 2: SENT REQUESTS */}
          {sentRequests.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-text">Sent Swap Requests</h2>
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-surface-2 text-muted border border-border">
                    {sentRequests.length} Awaiting Reply
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {sentRequests.map(session => {
                  const details = getSwapSkillDetails(session);
                  const isActing = actionLoadingId === session.id;

                  return (
                    <div 
                      key={session.id} 
                      className="p-5 rounded-2xl bg-surface border border-border shadow-xs flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <img 
                              src={details.peerAvatar} 
                              alt={details.peerName} 
                              className="w-10 h-10 rounded-xl object-cover border border-border" 
                            />
                            <div>
                              <p className="font-semibold text-sm text-text">{details.peerName}</p>
                              <p className="text-xs text-muted">Request Sent</p>
                            </div>
                          </div>
                          <span className="px-2 py-0.5 bg-surface-2 text-muted rounded-md text-xs font-semibold border border-border">
                            Pending
                          </span>
                        </div>

                        {/* Reciprocal Skills Visualizer */}
                        <div className="bg-surface-2 border border-border rounded-xl p-3">
                          <div className="flex items-center justify-between text-xs">
                            <div className="flex-1 pr-2">
                              <span className="text-xs text-muted block font-medium">You Teach</span>
                              <span className="text-text font-semibold text-sm capitalize">{details.iTeach}</span>
                            </div>
                            <div className="shrink-0 px-2 flex items-center justify-center">
                              <span className="material-symbols-outlined text-primary text-base">swap_horiz</span>
                            </div>
                            <div className="flex-1 pl-2 text-right">
                              <span className="text-xs text-muted block font-medium">{details.peerName} Teaches</span>
                              <span className="text-primary font-semibold text-sm capitalize">{details.peerTeaches}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 text-xs text-muted">
                          <div className="flex items-center gap-1">
                            <span className="material-symbols-outlined text-sm">event</span>
                            <span>{new Date(session.scheduledAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="material-symbols-outlined text-sm">schedule</span>
                            <span>{new Date(session.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-border">
                        <button 
                          type="button"
                          disabled={isActing}
                          onClick={() => handleCancelSwap(session.id)}
                          className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-border text-muted hover:text-danger hover:border-danger/30 transition-all flex items-center gap-1 cursor-pointer min-h-[38px]"
                        >
                          <span className="material-symbols-outlined text-sm">cancel</span>
                          <span>{isActing ? 'Cancelling...' : 'Withdraw Proposal'}</span>
                        </button>

                        <button 
                          type="button"
                          onClick={() => navigate(`/messages?peerId=${details.peerId}`, { state: { peerId: details.peerId } })}
                          className="px-3 py-1.5 text-xs font-semibold rounded-xl bg-surface-2 text-text hover:bg-surface-2/80 border border-border transition-all flex items-center gap-1 cursor-pointer min-h-[38px]"
                        >
                          <span className="material-symbols-outlined text-sm">chat</span>
                          <span>Chat with {details.peerName}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* SECTION 3: CONFIRMED SWAPS */}
          {activeSwaps.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-text">Confirmed Swaps</h2>
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-primary-tint text-primary-text border border-primary/20">
                    {activeSwaps.length} Ready
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeSwaps.map(session => {
                  const details = getSwapSkillDetails(session);
                  const isLive = isSessionLiveNow(session.scheduledAt);

                  return (
                    <div 
                      key={session.id} 
                      className="p-5 rounded-2xl bg-surface border border-border shadow-xs flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <img 
                              src={details.peerAvatar} 
                              alt={details.peerName} 
                              className="w-10 h-10 rounded-xl object-cover border border-border" 
                            />
                            <div>
                              <p className="font-semibold text-sm text-text">{details.peerName}</p>
                              <p className="text-xs text-primary font-medium flex items-center gap-1">
                                <span className="material-symbols-outlined text-xs">verified</span>
                                Confirmed Mutual Swap
                              </p>
                            </div>
                          </div>
                          <span className={clsx(
                            "px-2 py-0.5 rounded-md text-xs font-semibold border",
                            isLive
                              ? "bg-primary text-on-primary border-primary animate-pulse"
                              : "bg-primary-tint text-primary-text border-primary/20"
                          )}>
                            {isLive ? '● Live Classroom Ready' : 'Confirmed'}
                          </span>
                        </div>

                        {/* Reciprocal Skills Visualizer */}
                        <div className="bg-surface-2 border border-border rounded-xl p-3">
                          <div className="flex items-center justify-between text-xs">
                            <div className="flex-1 pr-2">
                              <span className="text-xs text-muted block font-medium">You Teach</span>
                              <span className="text-text font-semibold text-sm capitalize">{details.iTeach}</span>
                            </div>
                            <div className="shrink-0 px-2 flex items-center justify-center">
                              <span className="material-symbols-outlined text-primary text-base">swap_horiz</span>
                            </div>
                            <div className="flex-1 pl-2 text-right">
                              <span className="text-xs text-muted block font-medium">{details.peerName} Teaches</span>
                              <span className="text-primary font-semibold text-sm capitalize">{details.peerTeaches}</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 text-xs text-muted">
                          <div className="flex items-center gap-1">
                            <span className="material-symbols-outlined text-sm">event</span>
                            <span>{new Date(session.scheduledAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="material-symbols-outlined text-sm">schedule</span>
                            <span>{new Date(session.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-3 border-t border-border">
                        <Button 
                          variant="primary" 
                          size="sm"
                          className="flex-1 min-h-[40px] text-xs font-bold flex items-center justify-center gap-1.5"
                          onClick={() => navigate(`/live/${session.id}`)}
                        >
                          <span className="material-symbols-outlined text-base">videocam</span>
                          <span>{isLive ? '● Enter Classroom' : 'Join Classroom'}</span>
                        </Button>

                        <button 
                          type="button"
                          onClick={() => window.open(getGoogleCalendarUrl(session), '_blank')}
                          className="px-3 py-2 text-xs font-semibold rounded-xl border border-border bg-surface hover:bg-surface-2 transition-all flex items-center gap-1 cursor-pointer min-h-[40px]"
                          title="Add to Google Calendar"
                        >
                          <span className="material-symbols-outlined text-sm text-primary">calendar_today</span>
                          <span>Cal</span>
                        </button>

                        <button 
                          type="button"
                          onClick={() => navigate(`/messages?peerId=${details.peerId}`, { state: { peerId: details.peerId } })}
                          className="p-2 rounded-xl text-muted hover:text-text hover:bg-surface-2 transition-all cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center border border-border"
                          title="Message Peer"
                        >
                          <span className="material-symbols-outlined text-base">chat</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Proposal Exchange Modal */}
      <AnimatePresence>
        {proposalPeer && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ duration: 0.15 }}
              className="bg-surface border border-border rounded-2xl w-full max-w-md p-6 shadow-xl relative text-text"
            >
              <button 
                type="button"
                onClick={() => setProposalPeer(null)}
                className="absolute right-4 top-4 text-muted hover:text-text hover:bg-surface-2 rounded-lg p-1 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>

              <h2 className="text-lg font-bold text-text tracking-tight mb-0.5">Propose Skill Exchange</h2>
              <p className="text-xs text-muted mb-4">Create a direct 1-for-1 hour swap with {proposalPeer.name}.</p>

              {successMsg ? (
                <div className="bg-primary-tint border border-primary/20 text-primary-text rounded-xl p-3.5 text-xs font-semibold flex items-center gap-2 mb-4">
                  <span className="material-symbols-outlined text-base shrink-0">check_circle</span>
                  <span>{successMsg}</span>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {errorMsg && (
                    <div className="bg-danger/10 border border-danger/20 text-danger rounded-xl p-3 text-xs font-semibold flex items-center gap-2">
                      <span className="material-symbols-outlined text-base shrink-0">error</span>
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  {conflictData && (
                    <div className="bg-accent-tint border border-accent/20 rounded-xl p-3.5 space-y-2 text-xs">
                      <div className="flex items-center gap-1.5 font-semibold text-accent-text">
                        <span className="material-symbols-outlined text-base">schedule</span>
                        <span>Requested slot booked. Nearest available found:</span>
                      </div>
                      <p className="text-text font-bold text-xs">{conflictData.nearestSlotFormatted}</p>
                      <button
                        type="button"
                        onClick={() => handleSendProposal(conflictData.nearestSlot)}
                        className="w-full py-2 bg-accent hover:opacity-90 text-on-primary font-bold rounded-xl text-xs flex items-center justify-center gap-1 shadow-xs transition-all cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-sm">event_available</span>
                        <span>Book Nearest Slot</span>
                      </button>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-text mb-1">What you will Teach</label>
                    <div className="p-2.5 bg-surface-2 border border-border rounded-xl text-xs text-text font-semibold capitalize">
                      {giveSkill ? (giveSkill.skill?.name || giveSkill.name) : 'React / Coding Skills'}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="match-take-skill" className="block text-xs font-semibold text-text mb-1">What you will Learn in return</label>
                    <select 
                      id="match-take-skill"
                      className="w-full rounded-xl border border-border bg-surface text-text text-xs font-medium p-2.5 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all cursor-pointer"
                      value={takeSkill?.id || takeSkill?.skill?.id || ''}
                      onChange={(e) => {
                        const skill = (proposalPeer.userSkills || []).find((us: any) => (us.id === e.target.value || us.skill?.id === e.target.value));
                        setTakeSkill(skill || null);
                      }}
                    >
                      {(proposalPeer.userSkills || []).filter((us: any) => us && us.type === 'teaches').map((us: any, idx: number) => (
                        <option key={us.id || us.skill?.id || idx} value={us.id || us.skill?.id}>{us.skill?.name || 'Skill'}</option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <span id="match-format-label" className="block text-xs font-semibold text-text">Lecture Format</span>
                    <div role="group" aria-labelledby="match-format-label" className="grid grid-cols-3 gap-1.5">
                      {[
                        { cap: 1, label: '1-on-1', icon: 'person' },
                        { cap: 3, label: '3 (Trio)', icon: 'groups' },
                        { cap: 5, label: '5 (Class)', icon: 'school' }
                      ].map(item => {
                        const isSel = proposalCapacity === item.cap;
                        return (
                          <button
                            key={item.cap}
                            type="button"
                            onClick={() => setProposalCapacity(item.cap)}
                            className={`p-2 min-h-[44px] rounded-xl border text-center transition-all flex flex-col items-center justify-between cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                              isSel ? 'bg-primary-tint border-primary text-primary-text font-semibold shadow-xs' : 'bg-surface-2 border-border text-muted hover:text-text'
                            }`}
                          >
                            <span className="material-symbols-outlined text-base mb-0.5">{item.icon}</span>
                            <span className="text-xs leading-tight">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="match-proposed-date" className="block text-xs font-semibold text-text mb-1">Preferred Date</label>
                      <input 
                        id="match-proposed-date"
                        type="date" 
                        className="w-full rounded-xl border border-border bg-surface text-text text-xs font-medium p-2 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all min-h-[40px]"
                        value={proposedDate}
                        onChange={(e) => setProposedDate(e.target.value)}
                      />
                    </div>
                    <div>
                      <label htmlFor="match-proposed-time" className="block text-xs font-semibold text-text mb-1">Preferred Time</label>
                      <input 
                        id="match-proposed-time"
                        type="time" 
                        className="w-full rounded-xl border border-border bg-surface text-text text-xs font-medium p-2 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all min-h-[40px]"
                        value={proposedTime}
                        onChange={(e) => setProposedTime(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-3 border-t border-border">
                    <Button variant="ghost" size="sm" onClick={() => setProposalPeer(null)}>Cancel</Button>
                    <Button variant="primary" size="sm" onClick={() => handleSendProposal()} className="min-h-[40px] px-4">Submit Proposal</Button>
                  </div>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
