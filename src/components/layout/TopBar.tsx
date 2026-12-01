import clsx from 'clsx';
import { useAppStore } from '../../store/useAppStore';
import { useEffect, useState, useRef } from 'react';
import { api, globalSocket, setAuthItem, isSocketConnected, onSocketConnectionChange, updateSocketAuth } from '../../lib/api';
import { usePendingApprovals } from '../../hooks/usePendingApprovals';
import { Link, useNavigate } from 'react-router-dom';

import { useDebounce } from '../../hooks/useDebounce';

interface TopBarProps {
  onOpenMobileMenu?: () => void;
}

const COMMON_SKILLS = [
  'React', 'Python', 'UI Design', 'Figma', 'TypeScript', 'JavaScript', 
  'Java', 'Spring Boot', 'Node.js', 'Machine Learning', 'Data Structures', 
  'Web Development', 'Next.js', 'Tailwind CSS', 'Docker', 'AWS'
];

const NAVIGATION_PAGES = [
  { label: 'My Profile', icon: 'person', path: '/profile', desc: 'Edit bio, skills portfolio, and rate' },
  { label: 'Marketplace & Mentors', icon: 'storefront', path: '/marketplace', desc: 'Find peer mentors and group cohorts' },
  { label: 'Teacher Portal & Hub', icon: 'school', path: '/teacher', desc: 'Manage teaching schedule, slots, and bookings' },
  { label: 'Schedule & Bookings', icon: 'calendar_month', path: '/schedule', desc: 'View calendar and upcoming classes' },
  { label: 'Match Finder', icon: 'handshake', path: '/match-finder', desc: 'AI skill barter and exchange matches' },
  { label: 'Messages & Chat', icon: 'chat', path: '/messages', desc: 'Direct chat with peers and mentors' },
  { label: 'Payments & Wallet', icon: 'payments', path: '/wallet', desc: 'Direct UPI payment receipts and earnings' },
  { label: 'Live Studio Room', icon: 'videocam', path: '/live/session-trio-batch-101', desc: 'Join active batch classroom' },
];

export function TopBar({ onOpenMobileMenu }: TopBarProps) {
  const role = useAppStore(state => state.role);
  const loginRole = useAppStore(state => state.loginRole);
  const toggleRole = useAppStore(state => state.toggleRole);
  const theme = useAppStore(state => state.theme);
  const setTheme = useAppStore(state => state.setTheme);
  const searchQuery = useAppStore(state => state.searchQuery);
  const setSearchQuery = useAppStore(state => state.setSearchQuery);
  const currentUser = useAppStore(state => state.currentUser);
  const setCurrentUser = useAppStore(state => state.setCurrentUser);
  const notifications = useAppStore(state => state.notifications);
  const markNotificationsAsRead = useAppStore(state => state.markNotificationsAsRead);
  const clearNotifications = useAppStore(state => state.clearNotifications);

  const debouncedSearchQuery = useDebounce(searchQuery, 300);

  const [showNotifications, setShowNotifications] = useState(false);
  const [showThemeMenu, setShowThemeMenu] = useState(false);
  const [showDemoMenu, setShowDemoMenu] = useState(false);
  const [showArchitectureModal, setShowArchitectureModal] = useState(false);
  const [incomingPaymentAlert, setIncomingPaymentAlert] = useState<any>(null);
  const [seedingDemo, setSeedingDemo] = useState(false);
  const [demoMessage, setDemoMessage] = useState<string | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const { pendingCount } = usePendingApprovals();
  const [socketConnected, setSocketConnected] = useState<boolean>(isSocketConnected());
  const [socketBannerDismissed, setSocketBannerDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem('mindroot_socket_banner_dismissed') === 'true';
    } catch {
      return false;
    }
  });

  const isAdmin = currentUser?.role === 'admin';
  const showDemoAndSpecs = isAdmin || demoMode;
  const canSwitchRole = loginRole === 'both' || currentUser?.role === 'both';

  useEffect(() => {
    const unsub = onSocketConnectionChange((connected) => {
      setSocketConnected(connected);
    });
    return () => unsub();
  }, []);

  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const [peers, setPeers] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const themeContainerRef = useRef<HTMLDivElement>(null);
  const demoContainerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!currentUser) {
      api.getMe().then(setCurrentUser).catch(console.error);
    }
    api.getPeers().then(setPeers).catch(console.error);
    api.getSessions().then(setSessions).catch(console.error);
    api.getConfig().then(cfg => setDemoMode(Boolean(cfg?.demoMode))).catch(() => setDemoMode(false));
  }, [currentUser, setCurrentUser]);

  // Global keyboard shortcut: Cmd+K / Ctrl+K
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setIsSearchFocused(true);
      }
      if (e.key === 'Escape') {
        setIsSearchFocused(false);
        setShowThemeMenu(false);
        setShowNotifications(false);
        setShowDemoMenu(false);
        setShowArchitectureModal(false);
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Listen for real-time payment alerts from students
  useEffect(() => {
    const onPaymentAlert = (data: any) => {
      setIncomingPaymentAlert(data);
    };
    globalSocket.on('teacher-payment-alert', onPaymentAlert);
    return () => {
      globalSocket.off('teacher-payment-alert', onPaymentAlert);
    };
  }, []);

  // Close dropdowns on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsSearchFocused(false);
      }
      if (themeContainerRef.current && !themeContainerRef.current.contains(e.target as Node)) {
        setShowThemeMenu(false);
      }
      if (demoContainerRef.current && !demoContainerRef.current.contains(e.target as Node)) {
        setShowDemoMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleConfirmPaymentAlert = async () => {
    if (!incomingPaymentAlert) return;
    try {
      await api.confirmSessionPayment(incomingPaymentAlert.sessionId);
      setDemoMessage('Payment confirmed! Classroom access unlocked.');
      setIncomingPaymentAlert(null);
      setTimeout(() => setDemoMessage(null), 4000);
    } catch (err) {
      console.error(err);
    }
  };

  const handleDisputePaymentAlert = async () => {
    if (!incomingPaymentAlert) return;
    try {
      await api.raisePaymentDispute(
        incomingPaymentAlert.sessionId,
        'Mentor reported payment not received / UTR mismatch',
        incomingPaymentAlert.utrNumber,
        'mentor'
      );
      setDemoMessage('Dispute submitted to Admin.');
      setIncomingPaymentAlert(null);
      setTimeout(() => setDemoMessage(null), 4000);
    } catch (err) {
      console.error(err);
    }
  };

  const handleQuickSwitchRole = (newRole: 'student' | 'teacher' | 'admin') => {
    if (newRole === 'student') {
      const student = {
        id: 'user-demo-student',
        name: 'Aarav Patel',
        email: 'aarav.patel@mindroot.com',
        role: 'student',
        trustScore: 4.95,
        avatar: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?auto=format&fit=crop&w=256&q=80',
        tokenBalance: 250,
        rewardPoints: 120
      };
      setAuthItem('mindroot_auth_token', `dev-token-${student.id}`);
      setCurrentUser(student);
      setAuthItem('mindroot_user_id', student.id);
      setAuthItem('mindroot_user_name', student.name);
      setAuthItem('mindroot_user_role', 'student');
      navigate('/dashboard');
    } else if (newRole === 'teacher') {
      const teacher = {
        id: 'user-demo-priya-mentor',
        name: 'Dr. Priya Sharma',
        email: 'priya.sharma@mindroot.com',
        role: 'teacher',
        trustScore: 4.98,
        avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=256&q=80',
        tokenBalance: 480,
        hourlyRate: 499,
        officialIdType: 'faculty_id',
        officialIdNumber: 'FAC-2026-ENG-849',
        officialIdStatus: 'verified',
        upiId: 'priya.sharma@okaxis'
      };
      setAuthItem('mindroot_auth_token', `dev-token-${teacher.id}`);
      setCurrentUser(teacher);
      setAuthItem('mindroot_user_id', teacher.id);
      setAuthItem('mindroot_user_name', teacher.name);
      setAuthItem('mindroot_user_role', 'teacher');
      navigate('/dashboard');
    } else if (newRole === 'admin') {
      const admin = {
        id: 'user-admin',
        name: 'System Admin',
        email: 'admin@mindroot.com',
        role: 'admin',
        trustScore: 5.0,
        tokenBalance: 9999
      };
      setAuthItem('mindroot_auth_token', `dev-token-${admin.id}`);
      setCurrentUser(admin);
      setAuthItem('mindroot_user_id', admin.id);
      setAuthItem('mindroot_user_name', admin.name);
      setAuthItem('mindroot_user_role', 'admin');
      navigate('/admin');
    }
    setShowDemoMenu(false);
  };

  const handleSeedDemo = async () => {
    setSeedingDemo(true);
    try {
      const res = await api.seedDemoSession();
      if (res?.success) {
        setDemoMessage('⚡ Live Demo Session created! Scheduled for Now.');
        setTimeout(() => setDemoMessage(null), 5000);
        navigate('/schedule');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSeedingDemo(false);
    }
  };

  const unreadCount = notifications.filter(n => !n.read).length;
  const query = debouncedSearchQuery.trim().toLowerCase();

  // Filter Matching Peers
  const matchingPeers = peers.filter(p => {
    if (!query) return false;
    const nameMatch = p.name?.toLowerCase().includes(query);
    const skillMatch = Array.isArray(p.skillsTaught) && p.skillsTaught.some((s: string) => s.toLowerCase().includes(query));
    const userSkillMatch = Array.isArray(p.userSkills) && p.userSkills.some((us: any) => us.skill?.name?.toLowerCase().includes(query));
    return nameMatch || skillMatch || userSkillMatch;
  }).slice(0, 4);

  // Filter Matching Skills
  const matchingSkills = COMMON_SKILLS.filter(s => {
    if (!query) return false;
    return s.toLowerCase().includes(query);
  }).slice(0, 5);

  // Filter Matching Sessions
  const matchingSessions = sessions.filter(s => {
    if (!query) return false;
    const titleMatch = s.title?.toLowerCase().includes(query);
    const teacherMatch = s.teacher?.name?.toLowerCase().includes(query);
    return titleMatch || teacherMatch;
  }).slice(0, 3);

  // Filter Matching Platform Navigation Pages
  const matchingPages = NAVIGATION_PAGES.filter(p => {
    if (!query) return true;
    return p.label.toLowerCase().includes(query) || p.desc.toLowerCase().includes(query);
  }).slice(0, 4);

  const hasAnyResults = matchingPeers.length > 0 || matchingSkills.length > 0 || matchingSessions.length > 0 || matchingPages.length > 0;

  const handleSelectResult = (path: string) => {
    setIsSearchFocused(false);
    setIsMobileSearchOpen(false);
    setSearchQuery('');
    navigate(path);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query) {
      setIsSearchFocused(false);
      setIsMobileSearchOpen(false);
      navigate(`/marketplace?q=${encodeURIComponent(query)}`);
    }
  };

  return (
    <>
      {!socketConnected && currentUser && !socketBannerDismissed && (
        <div className="w-full bg-amber-500/15 border-b border-amber-500/30 px-3 sm:px-4 py-1.5 flex items-center justify-between text-xs text-amber-900 dark:text-amber-200 z-30 shrink-0 gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-base text-accent-text animate-pulse motion-reduce:animate-none shrink-0">cloud_off</span>
            <span className="truncate sm:whitespace-normal">
              <strong>Live socket disconnected.</strong> <span className="hidden sm:inline">Updates continue automatically over REST background refresh.</span>
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => updateSocketAuth()}
              className="px-2.5 py-1 min-h-[44px] sm:min-h-[28px] inline-flex items-center justify-center rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-950 dark:text-amber-100 font-bold text-xs border border-amber-500/30 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Reconnect
            </button>
            <button
              type="button"
              onClick={() => {
                setSocketBannerDismissed(true);
                try {
                  sessionStorage.setItem('mindroot_socket_banner_dismissed', 'true');
                } catch {}
              }}
              aria-label="Dismiss banner"
              className="p-1 min-h-[44px] sm:min-h-[28px] min-w-[44px] sm:min-w-[28px] inline-flex items-center justify-center rounded-lg hover:bg-amber-500/20 text-amber-900 dark:text-amber-200 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              title="Dismiss"
            >
              <span className="material-symbols-outlined text-sm leading-none block">close</span>
            </button>
          </div>
        </div>
      )}
      <header className="h-[50px] md:h-[64px] flex items-center justify-between px-3 sm:px-4 md:px-8 w-full bg-surface-2 border-b border-border z-40 shrink-0">
      <div className="flex items-center gap-2 sm:gap-4 flex-1">
        {/* Mobile Menu Hamburger Button */}
        {onOpenMobileMenu && (
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open Navigation Menu"
            className="md:hidden p-2 text-text hover:bg-surface rounded-xl flex items-center justify-center min-w-[44px] min-h-[44px] shrink-0"
            title="Open Menu"
          >
            <span className="material-symbols-outlined text-xl">menu</span>
          </button>
        )}

        {/* Mobile Brand Logo & Name */}
        <Link 
          to="/dashboard"
          className="md:hidden flex items-center gap-2 select-none group mr-1 shrink-0 min-h-[44px]"
          title="Mindroot Home"
        >
          <div className="w-7 h-7 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary font-black shrink-0 group-hover:scale-105 transition-transform">
            <span className="material-symbols-outlined text-base">psychology</span>
          </div>
          <span className="text-sm font-black tracking-tight text-text">Mindroot</span>
        </Link>

        {/* Mobile Search Toggle Button */}
        <button
          type="button"
          onClick={() => {
            setIsMobileSearchOpen(true);
            setIsSearchFocused(true);
            setTimeout(() => searchInputRef.current?.focus(), 50);
          }}
          aria-label="Search"
          className="md:hidden text-text hover:text-text p-2 rounded-xl hover:bg-surface transition-colors shrink-0 min-w-[44px] min-h-[44px] flex items-center justify-center"
          title="Search"
        >
          <span className="material-symbols-outlined text-lg">search</span>
        </button>

        {/* Global Spotlight Search Input & Dropdown */}
        <div 
          ref={searchContainerRef} 
          className={clsx(
            isMobileSearchOpen
              ? "fixed inset-x-0 top-0 h-16 z-50 bg-surface px-4 flex items-center gap-2 border-b border-border shadow-md"
              : "hidden md:block relative w-full max-w-xs sm:max-w-sm md:max-w-md"
          )}
        >
          <form onSubmit={handleSearchSubmit} className="relative flex-1">
            <label htmlFor="global-spotlight-search" className="sr-only">Search skills, peers, and sessions</label>
            <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-muted text-sm" aria-hidden="true">search</span>
            <input 
              id="global-spotlight-search"
              ref={searchInputRef}
              aria-label="Search skills, peers, and sessions"
              className="w-full pl-9 pr-16 py-2 bg-surface hover:bg-surface border border-border rounded-xl text-base md:text-xs font-medium text-text placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary focus:bg-surface transition-all" 
              placeholder="Search skills, peers, sessions..." 
              type="text" 
              value={searchQuery}
              onFocus={() => setIsSearchFocused(true)}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearchQuery('');
                  searchInputRef.current?.focus();
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 min-w-[28px] min-h-[28px] flex items-center justify-center text-muted hover:text-text rounded-full cursor-pointer"
                title="Clear Search"
              >
                <span className="material-symbols-outlined text-sm">close</span>
              </button>
            ) : (
              <span className="hidden sm:inline-flex items-center gap-0.5 absolute right-2.5 top-1/2 -translate-y-1/2 px-1.5 py-0.5 text-xs font-mono text-muted bg-surface-2 border border-border rounded pointer-events-none">
                ⌘K
              </span>
            )}
          </form>

          {/* Close button for expanded mobile search */}
          {isMobileSearchOpen && (
            <button
              type="button"
              onClick={() => {
                setIsMobileSearchOpen(false);
                setIsSearchFocused(false);
              }}
              className="md:hidden p-2 text-muted hover:text-text rounded-xl shrink-0 min-w-[44px] min-h-[44px] flex items-center justify-center"
              title="Close search"
            >
              <span className="material-symbols-outlined text-lg">close</span>
            </button>
          )}

          {/* Spotlight Search Results Dropdown */}
          {isSearchFocused && (
            <div className="absolute top-full left-0 right-0 mt-1 md:mt-2 bg-surface border border-border rounded-2xl shadow-lg z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150 max-h-[70vh] md:max-h-[460px] overflow-y-auto custom-scrollbar">
              {query && !hasAnyResults ? (
                <div className="p-6 text-center text-muted text-xs">
                  <span className="material-symbols-outlined text-3xl text-muted mb-1">search_off</span>
                  <p className="font-bold text-text">No results found for "{searchQuery}"</p>
                  <p className="text-xs text-muted mt-1">Try searching for "React", "Python", "Maya", or "Cohort"</p>
                </div>
              ) : (
                <div className="p-2 space-y-3">
                  {/* Matching Peers / Mentors */}
                  {matchingPeers.length > 0 && (
                    <div>
                      <div className="text-xs font-black uppercase tracking-wider text-muted px-2.5 py-1 flex items-center gap-1">
                        <span className="material-symbols-outlined text-xs text-primary">group</span>
                        <span>Mentors &amp; Peers</span>
                      </div>
                      <div className="space-y-0.5 mt-1">
                        {matchingPeers.map(peer => (
                          <button
                            key={peer.id}
                            type="button"
                            data-testid={`search-result-peer-${peer.id}`}
                            onClick={() => handleSelectResult(`/marketplace?peer=${peer.id}`)}
                            className="w-full text-left flex items-center justify-between p-2 rounded-xl hover:bg-surface-2 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img src={peer.avatar || 'https://i.pravatar.cc/150?img=11'} alt={peer.name} className="w-7 h-7 rounded-full object-cover border border-border" />
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-text truncate">{peer.name}</p>
                                <p className="text-xs text-muted truncate">
                                  Teaches: {Array.isArray(peer.skillsTaught) ? peer.skillsTaught.join(', ') : 'Coding & Design'}
                                </p>
                              </div>
                            </div>
                            <span className="text-xs font-bold text-primary-text shrink-0">
                              ₹{peer.hourlyRate || 399}/hr
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Matching Skills */}
                  {matchingSkills.length > 0 && (
                    <div>
                      <div className="text-xs font-black uppercase tracking-wider text-muted px-2.5 py-1 flex items-center gap-1">
                        <span className="material-symbols-outlined text-xs text-primary">school</span>
                        <span>Skills &amp; Topics</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5 px-2 mt-1">
                        {matchingSkills.map(skill => (
                          <button
                            key={skill}
                            type="button"
                            onClick={() => handleSelectResult(`/marketplace?skill=${encodeURIComponent(skill)}`)}
                            className="px-2.5 py-1.5 min-h-[30px] bg-primary-tint text-primary-text border border-primary/20 rounded-lg text-xs font-bold transition-all flex items-center gap-1 hover:bg-primary-tint/80 cursor-pointer"
                          >
                            <span>{skill}</span>
                            <span className="material-symbols-outlined text-[13px]">arrow_forward</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Matching Sessions */}
                  {matchingSessions.length > 0 && (
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-muted px-2.5 py-1 flex items-center gap-1">
                        <span className="material-symbols-outlined text-xs text-primary">videocam</span>
                        <span>Live Classes &amp; Cohorts</span>
                      </div>
                      <div className="space-y-0.5 mt-1">
                        {matchingSessions.map(session => (
                          <button
                            key={session.id}
                            type="button"
                            onClick={() => handleSelectResult(`/live/${session.id}`)}
                            className="w-full text-left flex items-center justify-between p-2 rounded-xl hover:bg-surface-2 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-text truncate">{session.title}</p>
                              <p className="text-xs text-muted">
                                {session.maxCapacity ? `${session.maxCapacity}-Student Batch` : '1-on-1'} · Teacher: {session.teacher?.name || 'Mentor'}
                              </p>
                            </div>
                            <span className="px-2 py-0.5 bg-surface-2 text-primary-text border border-border text-xs font-semibold rounded-md shrink-0">
                              Join Room
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Quick Platform Navigation Pages */}
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider text-muted px-2.5 py-1 flex items-center gap-1">
                      <span className="material-symbols-outlined text-xs text-muted">explore</span>
                      <span>Quick Navigation</span>
                    </div>
                    <div className="space-y-0.5 mt-1">
                      {matchingPages.map(page => (
                        <button
                          key={page.path}
                          type="button"
                          onClick={() => handleSelectResult(page.path)}
                          className="w-full text-left flex items-center gap-2.5 p-2 rounded-xl hover:bg-surface-2 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <span className="material-symbols-outlined text-base text-muted">{page.icon}</span>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-text">{page.label}</p>
                            <p className="text-xs text-muted truncate">{page.desc}</p>
                          </div>
                          <span className="material-symbols-outlined text-xs text-muted">chevron_right</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Dropdown Footer */}
              <div className="p-2 border-t border-border bg-surface-2 flex items-center justify-between text-xs text-muted font-medium px-3">
                <span>Press <strong className="font-mono text-text">Enter</strong> to search all in Marketplace</span>
                <span><strong className="font-mono text-text">Esc</strong> to close</span>
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* Role Mode Switch: Only shown if user has 'both' role */}
        {canSwitchRole && (
          <button
            onClick={toggleRole}
            className="hidden sm:block px-3 py-1 bg-surface hover:bg-primary-tint hover:text-primary-text rounded-xl border border-border text-text transition-colors cursor-pointer"
            title="Switch between Student and Teacher Mode"
          >
            <span className="text-xs font-semibold capitalize">{role} Mode</span>
          </button>
        )}

        {/* Demo Suite: Only shown for admin or when DEMO_MODE is true */}
        {showDemoAndSpecs && (
          <div ref={demoContainerRef} className="relative">
            <button
              onClick={() => setShowDemoMenu(prev => !prev)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 bg-surface hover:bg-primary-tint hover:text-primary-text text-text border border-border rounded-xl text-xs font-bold transition-colors cursor-pointer min-h-[44px] md:min-h-0"
              title="Switch Demo Persona or Seed 1-Minute Live Demo"
            >
              <span className="material-symbols-outlined text-base">bolt</span>
              <span className="hidden md:inline">Demo Suite</span>
              <span className="material-symbols-outlined text-xs">arrow_drop_down</span>
            </button>

            {showDemoMenu && (
              <div className="absolute right-0 mt-2 w-64 bg-surface border border-border rounded-2xl shadow-lg z-50 p-2 space-y-1.5 animate-in fade-in zoom-in-95 duration-150">
                <div className="px-2 py-1 border-b border-border/60">
                  <p className="text-xs font-black uppercase tracking-wider text-primary">Demo Suite</p>
                  <p className="text-xs text-muted font-medium">Switch persona or seed 1-min live demo</p>
                </div>

                <div className="space-y-0.5">
                  <button
                    onClick={() => handleQuickSwitchRole('student')}
                    className="w-full flex items-center justify-between p-2 rounded-xl text-xs font-bold text-text hover:bg-surface-2 transition-colors text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-base text-primary">school</span>
                      <div>
                        <p className="leading-tight">Aarav Patel</p>
                        <p className="text-xs text-muted font-normal">Student Persona</p>
                      </div>
                    </div>
                    <span className="text-xs px-1.5 py-0.5 bg-primary-tint text-primary-text rounded font-mono">Learner</span>
                  </button>

                  <button
                    onClick={() => handleQuickSwitchRole('teacher')}
                    className="w-full flex items-center justify-between p-2 rounded-xl text-xs font-bold text-text hover:bg-surface-2 transition-colors text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-base text-primary">workspace_premium</span>
                      <div>
                        <p className="leading-tight">Dr. Priya Sharma</p>
                        <p className="text-xs text-muted font-normal">Verified Mentor (Faculty ID)</p>
                      </div>
                    </div>
                    <span className="text-xs px-1.5 py-0.5 bg-primary-tint text-primary-text rounded font-mono">Mentor</span>
                  </button>

                  <button
                    onClick={() => handleQuickSwitchRole('admin')}
                    className="w-full flex items-center justify-between p-2 rounded-xl text-xs font-bold text-text hover:bg-surface-2 transition-colors text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-base text-muted">admin_panel_settings</span>
                      <div>
                        <p className="leading-tight">System Admin</p>
                        <p className="text-xs text-muted font-normal">Approvals & Disputes</p>
                      </div>
                    </div>
                    <span className="text-xs px-1.5 py-0.5 bg-surface-2 text-muted rounded font-mono">Admin</span>
                  </button>
                </div>

                <div className="pt-1 border-t border-border/60">
                  <button
                    onClick={handleSeedDemo}
                    disabled={seedingDemo}
                    className="w-full py-2 px-3 bg-primary hover:bg-primary-hover text-on-primary rounded-xl text-xs font-bold shadow-xs flex items-center justify-center gap-1.5 disabled:opacity-50 transition-all"
                  >
                    <span className="material-symbols-outlined text-sm">rocket_launch</span>
                    <span>{seedingDemo ? 'Seeding Demo...' : '⚡ Seed 1-Min Live Demo'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Project Specs & Architecture Button: Only shown for admin or when DEMO_MODE is true */}
        {showDemoAndSpecs && (
          <button
            onClick={() => setShowArchitectureModal(true)}
            className="hidden md:flex items-center gap-1 px-2.5 py-1.5 bg-surface hover:bg-primary-tint hover:text-primary-text text-text border border-border rounded-xl text-xs font-bold transition-colors cursor-pointer"
            title="Project Architecture & Syllabus Specs for Professor Evaluation"
          >
            <span className="material-symbols-outlined text-base">architecture</span>
            <span>Specs</span>
          </button>
        )}

        {/* Theme Toggle Button & Accessible Dropdown Menu */}
        <div ref={themeContainerRef} className="hidden md:flex items-center relative">
          <button
            type="button"
            onClick={() => {
              const currentDark = document.documentElement.getAttribute('data-theme') === 'dark' || document.documentElement.classList.contains('dark');
              setTheme(currentDark ? 'light' : 'dark');
            }}
            aria-label="Toggle theme mode"
            className="p-2 min-w-[36px] min-h-[36px] bg-transparent text-text hover:bg-surface rounded-l-full transition-colors relative flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            title={`Theme: ${theme.charAt(0).toUpperCase() + theme.slice(1)} (Switch Light/Dark)`}
          >
            <span className="material-symbols-outlined text-text transition-transform duration-200">
              {theme === 'dark' ? 'light_mode' : 'dark_mode'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowThemeMenu(prev => !prev)}
            aria-label="Theme options"
            aria-expanded={showThemeMenu}
            aria-haspopup="menu"
            className="px-1 py-2 min-w-[24px] min-h-[36px] bg-transparent text-muted hover:text-text hover:bg-surface rounded-r-full transition-colors flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            title="Select Light, Dark, or System theme"
          >
            <span className="material-symbols-outlined text-base">expand_more</span>
          </button>

          {showThemeMenu && (
            <div role="menu" aria-label="Theme mode options" className="absolute right-0 top-full mt-2 w-36 bg-surface border border-border rounded-2xl shadow z-50 p-1.5 space-y-0.5 animate-in fade-in zoom-in-95 duration-150">
              <button
                type="button"
                role="menuitem"
                onClick={() => { setTheme('light'); setShowThemeMenu(false); }}
                className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  theme === 'light' ? 'bg-primary-tint text-primary-text' : 'text-muted hover:bg-surface-2 hover:text-text'
                }`}
              >
                <span className="material-symbols-outlined text-base">light_mode</span>
                <span>Light</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => { setTheme('dark'); setShowThemeMenu(false); }}
                className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  theme === 'dark' ? 'bg-primary-tint text-primary-text' : 'text-muted hover:bg-surface-2 hover:text-text'
                }`}
              >
                <span className="material-symbols-outlined text-base">dark_mode</span>
                <span>Dark</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => { setTheme('system'); setShowThemeMenu(false); }}
                className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  theme === 'system' ? 'bg-primary-tint text-primary-text' : 'text-muted hover:bg-surface-2 hover:text-text'
                }`}
              >
                <span className="material-symbols-outlined text-base">desktop_windows</span>
                <span>System</span>
              </button>
            </div>
          )}
        </div>

        {/* Pending Requests Badge Button for Mentors/Approvers */}
        {pendingCount > 0 && (
          <Link
            to="/teacher"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 transition-all text-xs font-bold shrink-0 animate-in fade-in"
            title={`${pendingCount} pending student booking request(s) awaiting your review`}
          >
            <span className="material-symbols-outlined text-sm">mark_email_unread</span>
            <span className="hidden sm:inline">Requests</span>
            <span className="min-w-4 h-4 px-1 rounded-full bg-accent text-slate-950 text-xs font-black flex items-center justify-center">
              {pendingCount > 9 ? '9+' : pendingCount}
            </span>
          </Link>
        )}

        {/* Notifications Icon and Dropdown Panel */}
        <div className="relative">
          <button 
            type="button"
            onClick={() => {
              setShowNotifications((prev: boolean) => !prev);
              if (!showNotifications && unreadCount > 0) {
                markNotificationsAsRead();
              }
            }}
            aria-label="Notifications"
            aria-expanded={showNotifications}
            className="p-2 bg-transparent text-text hover:bg-surface rounded-full transition-colors relative cursor-pointer min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 flex md:inline-block items-center justify-center"
            title="View Notifications"
          >
            <span className="material-symbols-outlined text-text">notifications</span>
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 w-4 h-4 bg-danger text-on-danger rounded-full text-xs font-bold flex items-center justify-center ring-2 ring-surface-2">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>

          {showNotifications && (
            <div className="fixed inset-0 z-50 bg-surface flex flex-col md:inset-auto md:absolute md:right-0 md:mt-2 md:w-80 sm:md:w-96 md:rounded-2xl border border-border shadow-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150">
              <div className="p-3.5 border-b border-border bg-surface-2 flex items-center justify-between shrink-0">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-bold text-text">Notifications</h4>
                  {unreadCount > 0 && (
                    <span className="bg-primary-tint text-primary-text text-xs font-bold px-2 py-0.5 rounded-full">
                      {unreadCount} new
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {notifications.length > 0 && (
                    <button 
                      type="button"
                      onClick={clearNotifications}
                      className="text-xs font-semibold text-muted hover:text-text transition-colors min-h-[44px] sm:min-h-0 flex items-center px-2 cursor-pointer"
                    >
                      Clear all
                    </button>
                  )}
                  <button 
                    type="button"
                    onClick={() => setShowNotifications(false)}
                    aria-label="Close notifications"
                    className="text-muted hover:text-text p-2 rounded-xl min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-xl">close</span>
                  </button>
                </div>
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-border bg-surface">
                {notifications.length === 0 ? (
                  <div className="p-8 text-center text-muted space-y-2">
                    <span className="material-symbols-outlined text-3xl text-muted">notifications_off</span>
                    <p className="text-xs font-semibold text-text">No notifications yet</p>
                    <p className="text-xs text-muted">You'll receive alerts for messages &amp; session reminders here.</p>
                  </div>
                ) : (
                  notifications.map((item) => (
                    <Link
                      key={item.id}
                      to={item.link || '#'}
                      onClick={() => setShowNotifications(false)}
                      className={`p-3.5 flex items-start gap-3 hover:bg-surface-2 transition-colors ${!item.read ? 'bg-primary-tint/30' : ''}`}
                    >
                      <div className={`w-8 h-8 rounded-full shrink-0 flex items-center justify-center ${item.type === 'reminder' ? 'bg-accent text-slate-950' : 'bg-primary text-on-primary'}`}>
                        <span className="material-symbols-outlined text-sm">{item.type === 'reminder' ? 'alarm' : 'chat'}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-baseline mb-0.5">
                          <h5 className="text-xs font-bold text-text truncate">{item.title}</h5>
                          <span className="text-xs font-medium text-muted shrink-0">{item.time}</span>
                        </div>
                        <p className="text-xs text-muted font-medium line-clamp-2 leading-relaxed">{item.body}</p>
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <Link to="/profile" className="flex items-center gap-2.5 pl-2 border-l border-border group cursor-pointer min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0">
          <div className="relative">
            <img 
              alt="User Profile"
              className="w-8 h-8 rounded-full object-cover border border-border group-hover:border-primary transition-colors" 
              src={currentUser?.avatar || "https://lh3.googleusercontent.com/aida-public/AB6AXuAaAgIRwgg6AHDtczrU68mOSN4JcfnjovtSCOiLGT7b9aHQCCSmWVuhAowg82R3WeVuVFHWlSJCTam-aKq6HmH9QkteM5OmXlo5HupxoJgAQbhfykTOUjpS9nDTbUCsSltlwdhwMOFZs_TfIAC5jK9XGG5vjaH5AjFw4YeTAltPCkVfGvG5iu96iuovUv1BOnte-ybUhtOGFPRZJjrrUjcCKz4MN4fI8bDiKqAzLSz-NAtJkERLcuf7"} 
            />
            <span className="absolute bottom-0 right-0 w-2 h-2 bg-primary rounded-full ring-2 ring-surface-2" />
          </div>
          {currentUser && (
            <div className="hidden lg:flex flex-col text-left">
              <span className="text-xs font-semibold text-text group-hover:text-primary transition-colors">{currentUser.name}</span>
              <span className="text-xs text-muted capitalize font-medium">
                {currentUser?.role === 'both' ? `${role} (Hybrid)` : (currentUser?.role || role)}
              </span>
            </div>
          )}
        </Link>
      </div>

      {/* Real-time Student Payment Alert Floating Toast for Teacher */}
      {incomingPaymentAlert && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 w-full max-w-lg px-4 animate-in slide-in-from-top-3 duration-200">
          <div className="bg-surface border-2 border-learning-amber shadow-elevation-4 rounded-2xl p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-10 w-10 rounded-xl bg-learning-amber/15 text-learning-amber flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-xl">payments</span>
              </div>
              <div className="min-w-0">
                <p className="text-xs font-black text-on-surface flex items-center gap-1.5">
                  <span>Student UPI Payment Submitted</span>
                  <span className="px-1.5 py-0.5 bg-learning-amber/20 text-accent-text rounded text-xs font-mono font-bold">
                    UTR: {incomingPaymentAlert.utrNumber}
                  </span>
                </p>
                <p className="text-xs text-on-surface-variant truncate">
                  <strong>{incomingPaymentAlert.studentName}</strong> sent <strong>₹{incomingPaymentAlert.amount}</strong> via UPI.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleConfirmPaymentAlert}
                className="px-3 py-1.5 bg-primary hover:bg-primary-hover text-on-primary rounded-xl text-xs font-bold transition-colors flex items-center gap-1 shadow-xs cursor-pointer"
              >
                <span className="material-symbols-outlined text-sm">check</span>
                <span>Confirm</span>
              </button>
              <button
                type="button"
                onClick={handleDisputePaymentAlert}
                aria-label="Dispute payment"
                className="px-2.5 py-1.5 min-w-[36px] min-h-[36px] bg-alert-rose/10 hover:bg-alert-rose/20 text-alert-rose rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center justify-center"
                title="Dispute payment"
              >
                <span className="material-symbols-outlined text-sm">flag</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Demo Status Message Toast */}
      {demoMessage && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 w-auto px-4 animate-in fade-in duration-200">
          <div className="bg-primary text-on-primary shadow-elevation-3 px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2">
            <span className="material-symbols-outlined text-sm">info</span>
            <span>{demoMessage}</span>
          </div>
        </div>
      )}

      {/* Project Specs & Architecture Modal for Professor Evaluation */}
      {showArchitectureModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="specs-modal-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-surface border border-outline-variant rounded-3xl w-full max-w-2xl max-h-[90dvh] overflow-y-auto shadow-elevation-3 p-6 space-y-5">
            <div className="flex items-start justify-between border-b border-outline-variant/60 pb-3">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary/10 text-primary-text text-xs font-bold mb-1">
                  <span className="material-symbols-outlined text-xs">school</span>
                  <span>5th Semester Academic Project Specifications</span>
                </div>
                <h3 id="specs-modal-title" className="text-xl font-black text-on-surface">Mindroot: Peer-to-Peer Academic Skill Exchange</h3>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Decentralized Student-to-Student Mentorship with Direct P2P UPI Settlements
                </p>
              </div>
              <button
                type="button"
                aria-label="Close specifications modal"
                onClick={() => setShowArchitectureModal(false)}
                className="p-2 min-w-[36px] min-h-[36px] text-on-surface-variant hover:text-on-surface rounded-lg hover:bg-surface-container transition-colors flex items-center justify-center cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {/* Architecture Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div className="p-4 bg-surface-container rounded-2xl border border-outline-variant/60 space-y-1.5">
                <div className="flex items-center gap-2 text-primary-text font-bold text-xs">
                  <span className="material-symbols-outlined text-base">devices</span>
                  <span>Frontend Architecture</span>
                </div>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  React 19 with TypeScript, Vite bundler, Tailwind CSS design system, and Zustand global state store. Responsive across mobile and desktop.
                </p>
              </div>

              <div className="p-4 bg-surface-container rounded-2xl border border-outline-variant/60 space-y-1.5">
                <div className="flex items-center gap-2 text-primary-text font-bold text-xs">
                  <span className="material-symbols-outlined text-base">dns</span>
                  <span>Backend &amp; Real-Time Engine</span>
                </div>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Node.js Express REST API, Socket.io bidirectional signaling channel, WebRTC peer-to-peer video mesh, and automated email trigger workers.
                </p>
              </div>

              <div className="p-4 bg-surface-container rounded-2xl border border-outline-variant/60 space-y-1.5">
                <div className="flex items-center gap-2 text-accent-text font-bold text-xs">
                  <span className="material-symbols-outlined text-base">qr_code_scanner</span>
                  <span>P2P UPI Settlement Layer</span>
                </div>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Zero-fee student-to-mentor direct UPI transfers with dynamic QR generation, UTR verification, provisional access, and Admin dispute escalation.
                </p>
              </div>

              <div className="p-4 bg-surface-container rounded-2xl border border-outline-variant/60 space-y-1.5">
                <div className="flex items-center gap-2 text-primary-text font-bold text-xs">
                  <span className="material-symbols-outlined text-base">verified_user</span>
                  <span>Academic Credential Verification</span>
                </div>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  College/Faculty ID upload and validation, verified trust badges, downloadable mentorship certificates, and community moderation.
                </p>
              </div>
            </div>

            {/* Quick Summary for Professor */}
            <div className="p-4 bg-primary/5 rounded-2xl border border-primary/20 space-y-1">
              <p className="text-xs font-black text-primary-text">Academic Evaluation Highlights:</p>
              <ul className="text-xs text-on-surface-variant space-y-1 list-disc list-inside">
                <li>Eliminates corporate intermediary fees by routing funds peer-to-peer directly into mentor accounts.</li>
                <li>Built-in collaborative study scratchpad that auto-saves session notes to student dashboards.</li>
                <li>Standard RFC-5545 `.ics` and Google Calendar 1-click scheduling sync.</li>
                <li>Comprehensive Admin moderation dashboard with audit logging and dispute resolution.</li>
              </ul>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowArchitectureModal(false)}
                className="px-5 py-2.5 bg-primary hover:bg-primary-hover text-on-primary rounded-xl text-xs font-bold transition-colors cursor-pointer"
              >
                Close Specs
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
    </>
  );
}
