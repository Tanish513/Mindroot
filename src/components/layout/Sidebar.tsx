import { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAppStore } from '../../store/useAppStore';
import { api } from '../../lib/api';
import clsx from 'clsx';
import { usePendingApprovals } from '../../hooks/usePendingApprovals';

interface NavItem {
  path: string;
  icon: string;
  label: string;
  ariaLabel: string;
  shortcut: string;
  roles?: string[];
}

const secondaryNavItems: NavItem[] = [
  { path: '/discussions', icon: 'forum', label: 'Community', ariaLabel: 'Community', shortcut: '⌘U', roles: ['student', 'admin'] },
  { path: '/notes', icon: 'edit_note', label: 'Notes', ariaLabel: 'Notes', shortcut: '⌘N', roles: ['student', 'teacher', 'admin'] },
  { path: '/rewards', icon: 'stars', label: 'Rewards Store', ariaLabel: 'Rewards Store', shortcut: '⌘R', roles: ['student', 'admin'] },
  { path: '/feedback', icon: 'rate_review', label: 'Feedback', ariaLabel: 'Feedback', shortcut: '⌘K', roles: ['student', 'admin'] },
  { path: '/teacher', icon: 'school', label: 'Teacher Portal', ariaLabel: 'Teacher Portal', shortcut: '⌘T', roles: ['teacher'] },
  { path: '/admin', icon: 'admin_panel_settings', label: 'Admin', ariaLabel: 'Admin', shortcut: '⌘A', roles: ['admin'] },
];

interface SidebarProps {
  mobileOpen?: boolean;
  setMobileOpen?: (open: boolean) => void;
}

export function Sidebar({ mobileOpen = false, setMobileOpen }: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const toggleRole = useAppStore(state => state.toggleRole);
  const role = useAppStore(state => state.role);
  const loginRole = useAppStore(state => state.loginRole);
  const logout = useAppStore(state => state.logout);
  const currentUser = useAppStore(state => state.currentUser);
  const isSidebarCollapsed = useAppStore(state => state.isSidebarCollapsed);
  const toggleSidebarCollapsed = useAppStore(state => state.toggleSidebarCollapsed);
  const theme = useAppStore(state => state.theme);
  const setTheme = useAppStore(state => state.setTheme);

  const [isHovered, setIsHovered] = useState(false);
  const [moreExpanded, setMoreExpanded] = useState(false);
  const [flyoutOpen, setFlyoutOpen] = useState(false);
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen?.(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, setMobileOpen]);

  useEffect(() => {
    if (!confirmingLogout) return;
    const timer = setTimeout(() => setConfirmingLogout(false), 4000);
    return () => clearTimeout(timer);
  }, [confirmingLogout]);

  // Check for currently joinable session to display pulsing dot on Live Room icon
  const [hasJoinableSession, setHasJoinableSession] = useState(false);

  const { pendingCount } = usePendingApprovals();
  const canSwitchRole = loginRole === 'both' || currentUser?.role === 'both';
  const activeRole = canSwitchRole
    ? role
    : (currentUser?.role === 'teacher' || loginRole === 'teacher' ? 'teacher' : 'student');

  // Role-adaptive primary navigation: teachers get Teacher Portal in slot 2 and Notes in slot 7; students get Find Peers
  const primaryNavItems: NavItem[] = [
    { path: '/dashboard', icon: 'dashboard', label: 'Home', ariaLabel: 'Dashboard', shortcut: '⌘D' },
    activeRole === 'teacher'
      ? { path: '/teacher', icon: 'school', label: 'Teacher Portal', ariaLabel: 'Teacher Portal & Mentoring Hub', shortcut: '⌘T' }
      : { path: '/marketplace', icon: 'storefront', label: 'Find Peers', ariaLabel: 'Find Peers & Mentors', shortcut: '⌘M' },
    { path: '/schedule', icon: 'calendar_today', label: 'Schedule', ariaLabel: 'Schedule', shortcut: '⌘S' },
    { path: '/live-room', icon: 'video_chat', label: 'Live Room', ariaLabel: 'Live Room', shortcut: '⌘L' },
    { path: '/messages', icon: 'chat_bubble', label: 'Messages', ariaLabel: 'Messages', shortcut: '⌘E' },
    { path: '/wallet', icon: 'account_balance_wallet', label: 'Wallet', ariaLabel: 'Payments & Wallet', shortcut: '⌘W' },
    ...(activeRole === 'teacher'
      ? [{ path: '/notes', icon: 'edit_note', label: 'Notes', ariaLabel: 'Notes', shortcut: '⌘N' }]
      : []),
  ];

  // Filter secondary items based on role
  const filteredSecondaryItems = secondaryNavItems.filter(item => {
    if (!item.roles) return true;
    if (item.path === '/teacher') {
      // If already shown in primary navigation, do not duplicate in "More"
      if (activeRole === 'teacher') return false;
      // In student mode, dual-role users can access Teacher Portal from "More"
      return canSwitchRole;
    }
    if (item.path === '/notes') {
      // For teachers, Notes is directly in primary navigation; do not duplicate in "More"
      if (activeRole === 'teacher') return false;
    }
    if (item.path === '/admin') {
      return currentUser?.role === 'admin';
    }
    return item.roles.includes(activeRole);
  });

  const isSecondaryActive = filteredSecondaryItems.some(item => location.pathname === item.path);

  // Auto-expand "More" in expanded view if on a secondary route
  useEffect(() => {
    if (isSecondaryActive) {
      setMoreExpanded(true);
    }
  }, [location.pathname, isSecondaryActive]);

  useEffect(() => {
    let active = true;
    const checkJoinable = async () => {
      try {
        if (!currentUser?.id) {
          if (active) setHasJoinableSession(false);
          return;
        }
        const sessions = await api.getSessions();
        if (!Array.isArray(sessions) || !active) return;
        const now = Date.now();
        const joinable = sessions.some((s: any) => {
          if (!s || (s.status !== 'confirmed' && s.status !== 'live')) return false;
          const isT = s.teacherId === currentUser.id || s.teacher?.id === currentUser.id;
          const isS = s.studentId === currentUser.id || s.student?.id === currentUser.id ||
            (Array.isArray(s.students) && s.students.some((st: any) => (st.id || st) === currentUser.id));
          if (!isT && !isS) return false;

          const rawDate = s.scheduledAt || s.date || s.time;
          if (!rawDate) return false;
          const start = new Date(rawDate).getTime();
          if (isNaN(start)) return false;

          const dur = (s.durationMin || s.duration || 60) * 60 * 1000;
          const grace = 15 * 60 * 1000;
          const ended = now > start + dur + grace;
          if (ended) return false;

          if (isT) return true; // Teacher may join anytime before end + grace
          return now >= start - 10 * 60 * 1000;
        });

        if (active) {
          setHasJoinableSession(joinable);
        }
      } catch {
        // Ignore network errors
      }
    };

    checkJoinable();
    const interval = setInterval(checkJoinable, 15000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [currentUser?.id]);

  const handleMouseEnter = () => {
    if (leaveTimer.current) {
      clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
    if (isSidebarCollapsed) {
      hoverTimer.current = setTimeout(() => {
        setIsHovered(true);
      }, 100);
    }
  };

  const handleMouseLeave = () => {
    if (hoverTimer.current) {
      clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
    if (isSidebarCollapsed) {
      leaveTimer.current = setTimeout(() => {
        setIsHovered(false);
      }, 160);
    } else {
      setIsHovered(false);
    }
    setFlyoutOpen(false);
  };

  const handleNavClick = () => {
    setMobileOpen?.(false);
    setFlyoutOpen(false);
    if (isHovered) {
      setIsHovered(false);
    }
  };

  const isExpanded = !isSidebarCollapsed || isHovered;
  const isFloatingOverlay = isSidebarCollapsed && isHovered;

  const handleLogout = () => {
    if (!confirmingLogout) {
      setConfirmingLogout(true);
      return;
    }
    setConfirmingLogout(false);
    logout();
    navigate('/login');
  };

  const renderNavContent = (isCollapsed: boolean) => (
    <div style={{ backgroundColor: "var(--sidebar-bg)" }} className="flex flex-col h-full py-4 bg-sidebar-bg text-sidebar-icon px-3.5 overflow-hidden">
      {/* Brand Header */}
      <div className="flex items-center mb-4 h-11 w-full justify-between overflow-hidden">
        {isCollapsed ? (
          <button
            type="button"
            className="flex items-center gap-3 overflow-hidden cursor-pointer group/brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-xl"
            onClick={() => toggleSidebarCollapsed()}
            title="Expand sidebar (⌘[)"
            aria-label="Expand sidebar"
          >
            <div className="w-11 h-11 rounded-xl bg-sidebar-logo-tile border border-sidebar-border flex items-center justify-center text-sidebar-icon shadow-xs shrink-0 group-hover/brand:scale-105 transition-transform">
              <span className="material-symbols-outlined text-2xl text-sidebar-icon" aria-hidden="true">psychology</span>
            </div>
          </button>
        ) : (
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-11 h-11 rounded-xl bg-sidebar-logo-tile border border-sidebar-border flex items-center justify-center text-sidebar-icon shadow-xs shrink-0">
              <span className="material-symbols-outlined text-2xl text-sidebar-icon" aria-hidden="true">psychology</span>
            </div>
            <div className="min-w-0 overflow-hidden whitespace-nowrap">
              <span className="block text-base font-black tracking-tight text-sidebar-active-text leading-none truncate">
                Mindroot
              </span>
              <span className="inline-block text-xs font-bold text-sidebar-icon opacity-85 mt-0.5 tracking-wider uppercase truncate">
                Skill Exchange
              </span>
            </div>
          </div>
        )}

        {/* Desktop Collapse / Pin Button */}
        {!isCollapsed && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleSidebarCollapsed();
              setIsHovered(false);
            }}
            title={isSidebarCollapsed ? "Pin sidebar open (⌘[)" : "Collapse sidebar (⌘[)"}
            aria-label={isSidebarCollapsed ? "Pin sidebar open" : "Collapse sidebar"}
            className="hidden md:flex items-center justify-center text-sidebar-icon hover:text-sidebar-icon-hover p-1.5 rounded-xl hover:bg-sidebar-hover-bg transition-colors shrink-0 cursor-pointer"
          >
            <span className="material-symbols-outlined text-xl">
              {isSidebarCollapsed ? 'push_pin' : 'menu_open'}
            </span>
          </button>
        )}

        {/* Mobile Close Button */}
        {setMobileOpen && (
          <button 
            onClick={() => setMobileOpen(false)} 
            aria-label="Close navigation menu"
            className="md:hidden text-sidebar-icon hover:text-sidebar-icon-hover p-2.5 rounded-xl hover:bg-sidebar-hover-bg transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center"
          >
            <span className="material-symbols-outlined text-xl">close</span>
          </button>
        )}
      </div>

      {/* Nav Links - Exactly 7 Top-Level Items */}
      <nav className="flex-1 flex flex-col gap-1 overflow-y-auto custom-scrollbar overflow-x-hidden pt-1">
        {/* 1 to 6: Core Primary Navigation Items */}
        {primaryNavItems.map((item) => {
          const isActive = location.pathname === item.path || 
            (location.pathname === '/' && item.path === '/dashboard') ||
            (item.path === '/teacher' && (location.pathname === '/teacher' || location.pathname.startsWith('/teacher/'))) ||
            (item.path === '/marketplace' && (location.pathname === '/marketplace' || location.pathname === '/match-finder')) ||
            (item.path === '/notes' && (location.pathname === '/notes' || location.pathname.startsWith('/notes/'))) ||
            (item.path === '/live-room' && (location.pathname.startsWith('/live') || location.pathname.startsWith('/room') || location.pathname.startsWith('/classroom')));
          return (
            <Link
              key={item.path}
              to={item.path}
              onClick={handleNavClick}
              aria-label={item.ariaLabel}
              className={clsx(
                "group relative flex items-center h-11 w-full rounded-xl font-semibold text-xs transition-colors duration-150 cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar-bg",
                isActive 
                  ? "bg-primary-tint text-primary-text font-bold before:absolute before:left-0 before:top-2 before:bottom-2 before:w-[3px] before:bg-primary before:rounded-r" 
                  : "text-sidebar-icon [@media(hover:hover)]:hover:bg-nav-hover [@media(hover:hover)]:hover:text-text focus-visible:bg-nav-hover focus-visible:text-text"
              )}
            >
              <div className="w-11 h-11 flex items-center justify-center shrink-0 relative">
                <div className={clsx(
                  "w-8 h-8 rounded-lg flex items-center justify-center transition-colors duration-150",
                  isActive ? "bg-sidebar-active-icon-bg shadow-xs" : ""
                )}>
                  <span
                    className={clsx(
                      "material-symbols-outlined text-xl transition-colors duration-150",
                      isActive 
                        ? "text-primary-text" 
                        : "text-sidebar-icon [@media(hover:hover)]:group-hover:text-primary-text group-focus-visible:text-primary-text"
                    )}
                    style={isActive ? { fontVariationSettings: "'FILL' 1" } : {}}
                  >
                    {item.icon}
                  </span>
                </div>

                {/* Pulsing joinable session dot on Live Room icon */}
                {item.label === 'Live Room' && hasJoinableSession && (
                  <span className="absolute top-2.5 right-2.5 flex h-2.5 w-2.5" title="Live lecture joinable now">
                    <span className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-primary ring-2 ring-sidebar-bg"></span>
                  </span>
                )}

                {/* Pending approvals badge on Teacher Portal icon when collapsed */}
                {item.path === '/teacher' && pendingCount > 0 && (
                  <span className="absolute top-2.5 right-2 flex h-2.5 w-2.5" title={`${pendingCount} pending approvals`}>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500 ring-2 ring-sidebar-bg"></span>
                  </span>
                )}
              </div>

              {/* Accessible Hover / Keyboard Focus Tooltip */}
              <div 
                role="tooltip" 
                className={clsx(
                  "pointer-events-none absolute left-full ml-2.5 z-50 items-center px-2.5 py-1 text-xs font-semibold text-text bg-surface rounded-lg shadow border border-border whitespace-nowrap transition-opacity duration-150",
                  isCollapsed ? "hidden group-hover:flex group-focus-visible:flex" : "hidden"
                )}
              >
                <span>{item.ariaLabel}</span>
                {item.shortcut && (
                  <span className="ml-1.5 text-muted font-mono text-xs bg-surface-2 px-1.5 py-0.5 rounded border border-border">
                    {item.shortcut}
                  </span>
                )}
              </div>

              {/* Smooth Expanding Label + Shortcut Wrapper */}
              <div
                className={clsx(
                  "flex-1 flex items-center justify-between min-w-0 pr-3 pl-1 transition-all duration-300 ease-[cubic-bezier(0.2,0,0,1)] overflow-hidden whitespace-nowrap",
                  isCollapsed ? "max-w-0 opacity-0 -translate-x-2 pointer-events-none" : "max-w-[180px] opacity-100 translate-x-0"
                )}
              >
                <div className="flex items-center gap-1.5 truncate">
                  <span className={clsx(
                    "truncate transition-colors duration-150",
                    isActive 
                      ? "text-primary-text" 
                      : "text-sidebar-icon [@media(hover:hover)]:group-hover:text-text group-focus-visible:text-text"
                  )}>
                    {item.label}
                  </span>
                  {item.label === 'Live Room' && hasJoinableSession && (
                    <span className="px-1.5 py-0.5 text-xs uppercase font-bold bg-primary text-on-primary rounded-full animate-pulse motion-reduce:animate-none shrink-0">
                      LIVE
                    </span>
                  )}
                  {item.path === '/teacher' && pendingCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-xs font-black bg-accent text-slate-950 shrink-0">
                      {pendingCount}
                    </span>
                  )}
                </div>
                <span
                  className={clsx(
                    "text-xs font-mono px-1.5 py-0.5 rounded transition-all duration-150 shrink-0 ml-2",
                    "bg-surface border border-border text-muted opacity-0 [@media(hover:hover)]:group-hover:opacity-100 group-focus-visible:opacity-100"
                  )}
                >
                  {item.shortcut}
                </span>
              </div>
            </Link>
          );
        })}

        {/* Secondary Items: More (with Collapsible Sub-Items & Flyout) - rendered only if secondary items exist */}
        {filteredSecondaryItems.length > 0 && (
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (isCollapsed) {
                  setFlyoutOpen(prev => !prev);
                } else {
                  setMoreExpanded(prev => !prev);
                }
              }}
              aria-label="More navigation items"
              aria-expanded={isCollapsed ? flyoutOpen : moreExpanded}
              className={clsx(
                "group relative flex items-center h-11 w-full rounded-xl font-semibold text-xs transition-colors duration-150 cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar-bg",
                isSecondaryActive 
                  ? "bg-primary-tint/70 text-primary-text font-bold" 
                  : "text-sidebar-icon [@media(hover:hover)]:hover:bg-nav-hover [@media(hover:hover)]:hover:text-text focus-visible:bg-nav-hover focus-visible:text-text"
              )}
            >
              <div className="w-11 h-11 flex items-center justify-center shrink-0">
                <div className={clsx(
                  "w-8 h-8 rounded-lg flex items-center justify-center transition-colors duration-150",
                  isSecondaryActive ? "bg-sidebar-active-icon-bg shadow-xs" : ""
                )}>
                  <span
                    className={clsx(
                      "material-symbols-outlined text-xl transition-colors duration-150",
                      isSecondaryActive ? "text-primary-text" : "text-sidebar-icon [@media(hover:hover)]:group-hover:text-primary-text group-focus-visible:text-primary-text"
                    )}
                  >
                    more_horiz
                  </span>
                </div>
              </div>

              {/* Collapsed Tooltip */}
              <div 
                role="tooltip" 
                className={clsx(
                  "pointer-events-none absolute left-full ml-2.5 z-50 items-center px-2.5 py-1 text-xs font-semibold text-text bg-surface rounded-lg shadow border border-border whitespace-nowrap transition-opacity duration-150",
                  isCollapsed && !flyoutOpen ? "hidden group-hover:flex group-focus-visible:flex" : "hidden"
                )}
              >
                <span>More ({filteredSecondaryItems.length} items)</span>
              </div>

              {/* Expanded Label & Expand Icon */}
              <div
                className={clsx(
                  "flex-1 flex items-center justify-between min-w-0 pr-3 pl-1 transition-all duration-300 ease-[cubic-bezier(0.2,0,0,1)] overflow-hidden whitespace-nowrap",
                  isCollapsed ? "max-w-0 opacity-0 -translate-x-2 pointer-events-none" : "max-w-[180px] opacity-100 translate-x-0"
                )}
              >
                <span className={clsx(
                  "truncate transition-colors duration-150",
                  isSecondaryActive ? "text-primary-text" : "text-sidebar-icon [@media(hover:hover)]:group-hover:text-text group-focus-visible:text-text"
                )}>
                  More
                </span>
                <span className="material-symbols-outlined text-base text-muted transition-transform duration-200">
                  {moreExpanded ? 'expand_less' : 'expand_more'}
                </span>
              </div>
            </button>

            {/* Expanded Inline Sub-Items Accordion */}
            {!isCollapsed && moreExpanded && (
              <div className="pl-4 pr-1 py-1 space-y-0.5 border-l border-sidebar-border ml-5 mt-0.5 animate-in fade-in duration-150">
                {filteredSecondaryItems.map((item) => {
                  const isSubActive = location.pathname === item.path;
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={handleNavClick}
                      aria-label={item.ariaLabel}
                      className={clsx(
                        "flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors",
                        isSubActive 
                          ? "bg-primary-tint text-primary-text font-bold" 
                          : "text-sidebar-icon hover:bg-nav-hover hover:text-text"
                      )}
                    >
                      <div className="flex items-center gap-2 truncate">
                        <span className="material-symbols-outlined text-base shrink-0">{item.icon}</span>
                        <span className="truncate">{item.label}</span>
                      </div>
                      {item.path === '/teacher' && pendingCount > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full text-xs font-black bg-amber-500 text-white shrink-0">
                          {pendingCount}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            )}

            {/* Collapsed Mode Flyout Popover */}
            {isCollapsed && flyoutOpen && (
              <div className="absolute left-full ml-2.5 top-0 w-48 bg-surface border border-border rounded-xl shadow-lg z-50 p-1.5 space-y-0.5 animate-in fade-in zoom-in-95 duration-150">
                <div className="px-2 py-1 text-xs font-bold text-muted uppercase tracking-wider border-b border-border mb-1">
                  More Features
                </div>
                {filteredSecondaryItems.map((item) => {
                  const isSubActive = location.pathname === item.path;
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={handleNavClick}
                      aria-label={item.ariaLabel}
                      className={clsx(
                        "flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition-colors",
                        isSubActive 
                          ? "bg-primary-tint text-primary-text font-bold" 
                          : "text-text hover:bg-surface-2"
                      )}
                    >
                      <div className="flex items-center gap-2 truncate">
                        <span className="material-symbols-outlined text-base shrink-0">{item.icon}</span>
                        <span className="truncate">{item.label}</span>
                      </div>
                      {item.path === '/teacher' && pendingCount > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full text-xs font-black bg-amber-500 text-white shrink-0">
                          {pendingCount}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </nav>

      {/* User Info & Footer Controls */}
      <div className="mt-auto pt-3 space-y-1.5 border-t border-sidebar-border overflow-hidden">
        {/* User Mini Profile Card */}
        {currentUser && (() => {
          const isProfileActive = location.pathname === '/profile';
          return (
            <Link
              to="/profile"
              onClick={handleNavClick}
              aria-label="Open your profile"
              className={clsx(
                "group relative flex items-center h-11 w-full rounded-xl transition-colors duration-150 cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar-bg",
                isProfileActive 
                  ? "bg-primary-tint text-primary-text font-bold before:absolute before:left-0 before:top-2 before:bottom-2 before:w-[3px] before:bg-primary before:rounded-r shadow-xs" 
                  : "text-sidebar-icon [@media(hover:hover)]:hover:bg-nav-hover [@media(hover:hover)]:hover:text-text focus-visible:bg-nav-hover focus-visible:text-text"
              )}
            >
              <div className="w-11 h-11 flex items-center justify-center shrink-0">
                <div className="relative w-8 h-8">
                  <img 
                    src={currentUser.avatar || "https://i.pravatar.cc/150?img=11"} 
                    alt={currentUser.name} 
                    className={clsx(
                      "w-8 h-8 rounded-full object-cover border transition-colors duration-150",
                      isProfileActive 
                        ? "border-primary" 
                        : "border-sidebar-border [@media(hover:hover)]:group-hover:border-primary group-focus-visible:border-primary"
                    )} 
                  />
                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-primary ring-2 ring-sidebar-bg" />
                </div>
              </div>

              {/* Tooltip on collapsed profile */}
              <div 
                role="tooltip" 
                className={clsx(
                  "pointer-events-none absolute left-full ml-2.5 z-50 items-center px-2.5 py-1 text-xs font-semibold text-text bg-surface rounded-lg shadow border border-border whitespace-nowrap transition-opacity duration-150",
                  isCollapsed ? "hidden group-hover:flex group-focus-visible:flex" : "hidden"
                )}
              >
                <span>View profile</span>
              </div>

              <div
                className={clsx(
                  "flex-1 min-w-0 pr-2.5 pl-1 transition-all duration-300 ease-[cubic-bezier(0.2,0,0,1)] overflow-hidden whitespace-nowrap flex items-center justify-between gap-1",
                  isCollapsed ? "max-w-0 opacity-0 -translate-x-2 pointer-events-none" : "max-w-[170px] opacity-100 translate-x-0"
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className={clsx(
                    "text-xs font-bold truncate transition-colors duration-150",
                    isProfileActive 
                      ? "text-primary-text" 
                      : "text-sidebar-icon [@media(hover:hover)]:group-hover:text-text group-focus-visible:text-text"
                  )}>
                    {currentUser.name}
                  </p>
                  <p className={clsx(
                    "text-xs capitalize font-medium truncate transition-colors duration-150",
                    isProfileActive ? "text-primary-text/80" : "text-muted"
                  )}>
                    {activeRole} • {activeRole === 'student' ? `${Math.min(100, Math.round((currentUser.trustScore || 5) * 20))}%` : `${currentUser.trustScore || '4.95'}⭐`}
                  </p>
                </div>

                <span className={clsx(
                  "material-symbols-outlined text-base shrink-0 transition-colors duration-150",
                  isProfileActive 
                    ? "text-primary-text" 
                    : "text-muted [@media(hover:hover)]:group-hover:text-primary-text group-focus-visible:text-primary-text"
                )}>
                  chevron_right
                </span>
              </div>
            </Link>
          );
        })()}

        {/* Mobile-Only Theme Toggle in Drawer */}
        <button
          onClick={() => {
            const currentDark = document.documentElement.getAttribute('data-theme') === 'dark' || document.documentElement.classList.contains('dark');
            setTheme(currentDark ? 'light' : 'dark');
          }}
          aria-label="Toggle Theme"
          className="md:hidden group relative w-full min-h-[44px] rounded-xl text-xs font-semibold border border-sidebar-border text-sidebar-icon hover:bg-nav-hover hover:text-text transition-colors duration-150 flex items-center cursor-pointer mb-2"
        >
          <div className="w-11 min-h-[44px] md:min-h-0 md:h-10 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-lg text-sidebar-icon">
              {theme === 'dark' ? 'light_mode' : 'dark_mode'}
            </span>
          </div>
          <div className="flex-1 min-w-0 pr-2 pl-1 text-left">
            <span>{theme === 'dark' ? 'Light Theme' : 'Dark Theme'}</span>
          </div>
        </button>

        {/* Switch Role Button: Only available if account is both/hybrid */}
        {canSwitchRole && (
          <button 
            onClick={() => {
              toggleRole();
              setMobileOpen?.(false);
            }}
            aria-label={`Switch to ${activeRole === 'student' ? 'Teacher' : 'Student'}`}
            className="group relative w-full min-h-[44px] md:min-h-0 md:h-10 rounded-xl text-xs font-bold transition-colors duration-150 flex items-center active:scale-98 cursor-pointer focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar-bg border border-sidebar-border text-sidebar-icon [@media(hover:hover)]:hover:bg-nav-hover [@media(hover:hover)]:hover:text-text focus-visible:bg-nav-hover focus-visible:text-text"
          >
            <div className="w-11 min-h-[44px] md:min-h-0 md:h-10 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-lg text-sidebar-icon [@media(hover:hover)]:group-hover:text-primary-text group-focus-visible:text-primary-text transition-colors duration-150">swap_horiz</span>
            </div>

            {/* Tooltip on collapsed switch role */}
            <div 
              role="tooltip" 
              className={clsx(
                "pointer-events-none absolute left-full ml-2.5 z-50 items-center px-2.5 py-1 text-xs font-semibold text-text bg-surface rounded-lg shadow border border-border whitespace-nowrap transition-opacity duration-150",
                isCollapsed ? "hidden group-hover:flex group-focus-visible:flex" : "hidden"
              )}
            >
              <span>Switch to {activeRole === 'student' ? 'Teacher' : 'Student'}</span>
              {activeRole === 'student' && pendingCount > 0 && (
                <span className="ml-1 text-xs text-accent-text font-bold">({pendingCount})</span>
              )}
            </div>

            <div
              className={clsx(
                "flex-1 min-w-0 pr-2 pl-1 transition-all duration-300 ease-[cubic-bezier(0.2,0,0,1)] overflow-hidden whitespace-nowrap text-left",
                isCollapsed ? "max-w-0 opacity-0 -translate-x-2 pointer-events-none" : "max-w-[170px] opacity-100 translate-x-0"
              )}
            >
              <span className="[@media(hover:hover)]:group-hover:text-text group-focus-visible:text-text transition-colors duration-150">Switch to {activeRole === 'student' ? 'Teacher' : 'Student'}</span>
            </div>
          </button>
        )}

        {/* Logout Button */}
        <button 
          type="button"
          onClick={handleLogout}
          aria-label={confirmingLogout ? "Confirm sign out" : "Sign Out"}
          className={clsx(
            "group relative w-full min-h-[44px] md:min-h-0 md:h-10 rounded-xl text-xs font-semibold border transition-colors duration-150 flex items-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-sidebar-bg",
            confirmingLogout
              ? "border-danger/60 bg-danger/10 text-danger"
              : "border-sidebar-border text-sidebar-icon [@media(hover:hover)]:hover:bg-nav-hover [@media(hover:hover)]:hover:text-text focus-visible:bg-nav-hover focus-visible:text-text"
          )}
        >
          <div className="w-11 min-h-[44px] md:min-h-0 md:h-10 flex items-center justify-center shrink-0">
            <span className={clsx("material-symbols-outlined text-lg transition-colors duration-150", confirmingLogout ? "text-danger" : "text-sidebar-icon [@media(hover:hover)]:group-hover:text-primary-text group-focus-visible:text-primary-text")}>logout</span>
          </div>

          {/* Tooltip on collapsed logout */}
          <div 
            role="tooltip" 
            className={clsx(
              "pointer-events-none absolute left-full ml-2.5 z-50 items-center px-2.5 py-1 text-xs font-semibold text-text bg-surface rounded-lg shadow border border-border whitespace-nowrap transition-opacity duration-150",
              isCollapsed ? "hidden group-hover:flex group-focus-visible:flex" : "hidden"
            )}
          >
            <span>{confirmingLogout ? 'Click again to Sign Out' : 'Sign Out'}</span>
          </div>

          <div
            className={clsx(
              "flex-1 min-w-0 pr-2 pl-1 transition-all duration-300 ease-[cubic-bezier(0.2,0,0,1)] overflow-hidden whitespace-nowrap text-left",
              isCollapsed ? "max-w-0 opacity-0 -translate-x-2 pointer-events-none" : "max-w-[170px] opacity-100 translate-x-0"
            )}
          >
            <span className={clsx("transition-colors duration-150", confirmingLogout ? "text-danger font-bold" : "[@media(hover:hover)]:group-hover:text-text group-focus-visible:text-text")}>
              {confirmingLogout ? 'Confirm Sign Out?' : 'Sign Out'}
            </span>
          </div>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar with cubic-bezier transition */}
      <aside 
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        style={{ backgroundColor: "var(--sidebar-bg)" }}
        className={clsx(
          "hidden md:block h-full fixed left-0 top-0 border-r border-sidebar-border bg-sidebar-bg transition-all duration-300 ease-[cubic-bezier(0.2,0,0,1)] will-change-[width] overflow-hidden",
          isFloatingOverlay
            ? "w-[260px] z-[70] shadow-2xl border-r border-sidebar-border bg-sidebar-bg"
            : (isSidebarCollapsed 
                ? "w-[72px] z-40 shadow-elevation-1" 
                : "w-[260px] z-40 shadow-elevation-1")
        )}
      >
        {renderNavContent(!isExpanded)}
      </aside>

      {/* Mobile Drawer Overlay */}
      <div 
        aria-hidden={!mobileOpen}
        inert={!mobileOpen ? ('' as any) : undefined}
        className={clsx(
          "md:hidden fixed inset-0 z-50 transition-opacity duration-300 ease-[cubic-bezier(0.2,0,0,1)]",
          mobileOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        )}
      >
        <div 
          className="fixed inset-0 bg-black/60 backdrop-blur-xs" 
          onClick={() => setMobileOpen?.(false)}
        />
        <aside 
          role={mobileOpen ? "dialog" : undefined}
          aria-modal={mobileOpen ? "true" : undefined}
          aria-label="Mobile navigation drawer"
          className={clsx(
            "relative w-[280px] max-w-[85vw] h-full bg-sidebar-bg border-r border-sidebar-border shadow-elevation-3 z-50 transform transition-transform duration-300 ease-[cubic-bezier(0.2,0,0,1)]",
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          )}
        >
          {renderNavContent(false)}
        </aside>
      </div>
    </>
  );
}
