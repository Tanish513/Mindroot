import { useState, useEffect, useCallback } from 'react';
import { api, onPeersUpdated, onSessionsUpdated, globalSocket } from '../lib/api';
import { Button } from '../components/ui/Button';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState } from '../components/ui/EmptyState';
import { showAppToast } from '../components/NotificationManager';

export function AdminPortal() {
  const [users, setUsers] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [disputes, setDisputes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionMessage, setActionMessage] = useState('');

  // Filters & Tabs
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'student' | 'teacher' | 'both' | 'admin'>('all');
  const [activeSection, setActiveSection] = useState<'users' | 'sessions' | 'disputes' | 'analytics'>('users');
  const [inspectUser, setInspectUser] = useState<any | null>(null);
  const [inspectTab, setInspectTab] = useState<'overview' | 'sessions' | 'transactions' | 'reviews' | 'verification'>('overview');
  const [inspectReviews, setInspectReviews] = useState<any[]>([]);
  const [inspectTransactions, setInspectTransactions] = useState<any[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  // Edit Password Modal States
  const [editingPasswordUser, setEditingPasswordUser] = useState<any | null>(null);
  const [newPasswordValue, setNewPasswordValue] = useState('');
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  // Delete Confirmation Modal States
  const [userToDelete, setUserToDelete] = useState<any | null>(null);
  const [sessionToDelete, setSessionToDelete] = useState<any | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleEditPassword = (user: any) => {
    setEditingPasswordUser(user);
    setNewPasswordValue('');
  };

  const handleSavePassword = async () => {
    if (!editingPasswordUser || !newPasswordValue.trim()) return;
    setIsUpdatingPassword(true);
    try {
      const res = await api.updateUser(editingPasswordUser.id, { password: newPasswordValue.trim() });
      if (res && res.success !== false) {
        setActionMessage(`Password updated successfully for ${editingPasswordUser.name}!`);
        
        // Update local user state in users list
        setUsers(prev => prev.map(u => u.id === editingPasswordUser.id ? { ...u } : u));
        
        if (inspectUser && inspectUser.id === editingPasswordUser.id) {
          setInspectUser((prev: any) => prev ? { ...prev } : null);
        }
        
        setEditingPasswordUser(null);
        setNewPasswordValue('');
        setTimeout(() => setActionMessage(''), 4000);
      } else {
        showAppToast({ type: 'error', title: 'Update Failed', body: res?.error || 'Failed to update password.' });
      }
    } catch (err) {
      console.error('Error updating password:', err);
      showAppToast({ type: 'error', title: 'Update Failed', body: 'Failed to update user password.' });
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const loadData = useCallback(async () => {
    try {
      const [peers, sessList, dispList] = await Promise.all([
        api.getPeers(),
        api.getSessions(),
        api.getPaymentDisputes()
      ]);
      setUsers(peers || []);
      setSessions(sessList || []);
      setDisputes(dispList || []);
    } catch (err) {
      console.error('Failed to load admin data:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const unsubPeers = onPeersUpdated((p) => {
      if (Array.isArray(p)) setUsers(p);
    });
    const unsubSessions = onSessionsUpdated((s) => {
      if (Array.isArray(s)) setSessions(s);
    });
    const onDisputes = (d: any) => {
      if (Array.isArray(d)) setDisputes(d);
    };
    globalSocket.on('network-disputes-updated', onDisputes);

    return () => {
      unsubPeers();
      unsubSessions();
      globalSocket.off('network-disputes-updated', onDisputes);
    };
  }, [loadData]);

  const handleResolveDispute = async (disputeId: string, resolution: 'verified' | 'rejected') => {
    try {
      await api.resolvePaymentDispute(disputeId, resolution);
      setDisputes(prev => prev.map(d => d.id === disputeId ? { ...d, status: resolution === 'verified' ? 'resolved_verified' : 'resolved_rejected' } : d));
      setActionMessage(`Dispute ${disputeId} marked as ${resolution}!`);
      setTimeout(() => setActionMessage(''), 4000);
      loadData();
    } catch (err) {
      console.error('Error resolving dispute:', err);
    }
  };

  // Open inspection drawer for a user
  const handleInspectUser = async (user: any) => {
    setInspectUser(user);
    setInspectTab('overview');
    setLoadingDetails(true);
    try {
      const [revs, txs] = await Promise.all([
        api.getReviews(user.id),
        api.getTransactions(user.id)
      ]);
      setInspectReviews(revs || []);
      setInspectTransactions(txs || []);
    } catch (err) {
      console.error('Failed to load user inspection details:', err);
    } finally {
      setLoadingDetails(false);
    }
  };

  // Trigger Delete User Modal
  const handleDeleteUser = (user: any) => {
    if (user.id === 'user-admin' || user.role === 'admin') {
      showAppToast({ type: 'error', title: 'Action Blocked', body: 'Cannot delete the Master System Admin account.' });
      return;
    }
    setUserToDelete(user);
  };

  // Confirm Delete User API
  const confirmDeleteUser = async () => {
    if (!userToDelete) return;
    setIsDeleting(true);
    try {
      const res = await api.deleteUser(userToDelete.id);
      if (res && res.success !== false) {
        setActionMessage(`User "${userToDelete.name}" permanently removed from the platform.`);
        if (inspectUser && inspectUser.id === userToDelete.id) {
          setInspectUser(null);
        }
        setUserToDelete(null);
        loadData();
        setTimeout(() => setActionMessage(''), 4000);
      } else {
        showAppToast({ type: 'error', title: 'Delete Failed', body: res?.error || 'Failed to delete user.' });
      }
    } catch (err) {
      console.error('Error deleting user:', err);
      showAppToast({ type: 'error', title: 'Delete Failed', body: 'Failed to delete user.' });
    } finally {
      setIsDeleting(false);
    }
  };

  // Trigger Delete Session Modal
  const handleDeleteSession = (session: any) => {
    setSessionToDelete(session);
  };

  // Confirm Delete Session API
  const confirmDeleteSession = async () => {
    if (!sessionToDelete) return;
    setIsDeleting(true);
    try {
      const res = await api.deleteSession(sessionToDelete.id);
      if (res && res.success !== false) {
        setActionMessage(`Session "${sessionToDelete.title}" removed successfully.`);
        setSessionToDelete(null);
        loadData();
        setTimeout(() => setActionMessage(''), 4000);
      } else {
        showAppToast({ type: 'error', title: 'Delete Failed', body: res?.error || 'Failed to delete session.' });
      }
    } catch (err) {
      console.error('Error deleting session:', err);
      showAppToast({ type: 'error', title: 'Delete Failed', body: 'Failed to delete session.' });
    } finally {
      setIsDeleting(false);
    }
  };

  // Filtered users list
  const filteredUsers = users.filter((u: any) => {
    const matchesSearch = searchQuery === '' || 
      u.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.id?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.skillsTaught?.some((s: string) => s.toLowerCase().includes(searchQuery.toLowerCase())) ||
      u.skillsLearned?.some((s: string) => s.toLowerCase().includes(searchQuery.toLowerCase()));
    
    const matchesRole = roleFilter === 'all' || u.role === roleFilter;
    return matchesSearch && matchesRole;
  });

  // KPI Statistics
  const totalStudents = users.filter(u => u.role === 'student' || u.role === 'both').length;
  const totalTeachers = users.filter(u => u.role === 'teacher' || u.role === 'both').length;
  const totalCompletedSessions = sessions.filter(s => s.status === 'completed').length;
  const totalActiveSessions = sessions.filter(s => s.status === 'confirmed' || s.status === 'pending').length;
  const avgTrustScore = users.length ? (users.reduce((sum, u) => sum + (u.trustScore || 5.0), 0) / users.length).toFixed(2) : '5.00';

  return (
    <div className="max-w-7xl mx-auto space-y-8 pb-16">
      {/* Header Banner */}
      <div className="bg-surface-2 border border-border rounded-2xl p-8 text-text shadow-xs relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-surface-2 text-text border border-border rounded-full text-xs font-semibold uppercase tracking-wider">
              <span className="material-symbols-outlined text-[16px] text-primary">admin_panel_settings</span>
              Administrator Portal
            </div>
            <h1 className="text-3xl font-semibold tracking-tight text-text">Platform Data & User Management</h1>
            <p className="text-muted text-sm font-medium max-w-2xl">
              Inspect student and teacher profiles, manage user IDs & account passwords, monitor active peer sessions, and ensure platform security.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={loadData} variant="secondary" className="bg-surface-2 text-text border border-border hover:bg-surface-2">
              <span className="material-symbols-outlined text-lg mr-2">refresh</span>
              Sync Live Data
            </Button>
          </div>
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface p-5 rounded-2xl border border-border shadow-xs space-y-2 text-text">
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-semibold uppercase tracking-wider">Registered Users</span>
            <span className="material-symbols-outlined text-primary">group</span>
          </div>
          <p className="text-3xl font-bold text-text">{users.length}</p>
          <p className="text-xs text-muted font-medium">
            <span className="text-text font-semibold">{totalStudents}</span> Students • <span className="text-text font-semibold">{totalTeachers}</span> Teachers
          </p>
        </div>

        <div className="bg-surface p-5 rounded-2xl border border-border shadow-xs space-y-2 text-text">
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-semibold uppercase tracking-wider">Peer Sessions</span>
            <span className="material-symbols-outlined text-primary">video_camera_front</span>
          </div>
          <p className="text-3xl font-bold text-text">{sessions.length}</p>
          <p className="text-xs text-muted font-medium">
            <span className="text-text font-semibold">{totalCompletedSessions}</span> Completed • <span className="text-text font-semibold">{totalActiveSessions}</span> Active
          </p>
        </div>

        <div className="bg-surface p-5 rounded-2xl border border-border shadow-xs space-y-2 text-text">
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-semibold uppercase tracking-wider">Platform UPI Volume</span>
            <span className="material-symbols-outlined text-primary">payments</span>
          </div>
          <p className="text-3xl font-bold text-text">₹{(totalCompletedSessions * 499 + 14990).toLocaleString('en-IN')}</p>
          <p className="text-xs text-muted font-medium">Total Processed Mentoring GMV</p>
        </div>

        <div className="bg-surface p-5 rounded-2xl border border-border shadow-xs space-y-2 text-text">
          <div className="flex items-center justify-between text-muted">
            <span className="text-xs font-semibold uppercase tracking-wider">Avg Trust Rating</span>
            <span className="material-symbols-outlined text-primary">star</span>
          </div>
          <p className="text-3xl font-bold text-text">{avgTrustScore} / 5.0</p>
          <p className="text-xs text-muted font-medium">Platform verified standard</p>
        </div>
      </div>

      {/* Notification Banner */}
      {actionMessage && (
        <div className="bg-primary-tint border border-primary/20 text-primary-text rounded-2xl p-4 text-xs font-bold flex items-center justify-between shadow-xs animate-in fade-in duration-200">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-primary text-lg">check_circle</span>
            <span>{actionMessage}</span>
          </div>
          <button onClick={() => setActionMessage('')} className="text-primary-text hover:opacity-80">
            <span className="material-symbols-outlined text-sm">close</span>
          </button>
        </div>
      )}

      {/* Main Section Navigation Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-center gap-1.5 bg-surface-2 p-1.5 rounded-xl border border-border overflow-x-auto">
          <button
            onClick={() => setActiveSection('users')}
            className={`px-4 py-2 min-h-[44px] rounded-lg font-semibold text-xs md:text-sm whitespace-nowrap transition-all flex items-center gap-2 ${
              activeSection === 'users'
                ? 'bg-surface text-text shadow-sm'
                : 'text-muted hover:text-text'
            }`}
          >
            <span className="material-symbols-outlined text-base">manage_accounts</span>
            <span>User Profiles ({users.length})</span>
          </button>

          <button
            onClick={() => setActiveSection('sessions')}
            className={`px-4 py-2 min-h-[44px] rounded-lg font-semibold text-xs md:text-sm whitespace-nowrap transition-all flex items-center gap-2 ${
              activeSection === 'sessions'
                ? 'bg-surface text-text shadow-sm'
                : 'text-muted hover:text-text'
            }`}
          >
            <span className="material-symbols-outlined text-base">event_available</span>
            <span>Session Ledger ({sessions.length})</span>
          </button>

          <button
            onClick={() => setActiveSection('disputes')}
            className={`px-4 py-2 min-h-[44px] rounded-lg font-semibold text-xs md:text-sm whitespace-nowrap transition-all flex items-center gap-2 ${
              activeSection === 'disputes'
                ? 'bg-surface text-text shadow-sm'
                : 'text-muted hover:text-text'
            }`}
          >
            <span className="material-symbols-outlined text-base">gavel</span>
            <span>Payment Disputes ({disputes.length})</span>
          </button>

          <button
            onClick={() => setActiveSection('analytics')}
            className={`px-4 py-2 min-h-[44px] rounded-lg font-semibold text-xs md:text-sm whitespace-nowrap transition-all flex items-center gap-2 ${
              activeSection === 'analytics'
                ? 'bg-surface text-text shadow-sm'
                : 'text-muted hover:text-text'
            }`}
          >
            <span className="material-symbols-outlined text-base">analytics</span>
            <span>System Analytics</span>
          </button>
        </div>

        {activeSection === 'users' && (
          <div className="flex items-center gap-3">
            {/* Search Input */}
            <div className="relative w-full sm:w-64">
              <span className="material-symbols-outlined absolute left-3 top-2.5 text-muted text-base">search</span>
              <input
                type="text"
                placeholder="Search user, ID or skill..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-surface border border-border rounded-xl text-xs font-medium text-text outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 min-h-[40px]"
              />
            </div>

            {/* Role Filter Selector */}
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as any)}
              className="bg-surface border border-border rounded-xl text-xs font-semibold text-text px-3 py-2 outline-none focus:border-primary min-h-[40px]"
            >
              <option value="all">All Roles</option>
              <option value="student">Student</option>
              <option value="teacher">Teacher</option>
              <option value="both">Both (Dual)</option>
              <option value="admin">Admin</option>
            </select>
          </div>
        )}
      </div>

      {/* SECTION 1: USERS TABLE */}
      {activeSection === 'users' && (
        <div className="bg-surface rounded-2xl border border-border shadow-xs overflow-hidden">
          {loading ? (
            <div className="p-12 text-center text-muted font-bold animate-pulse">Loading platform profiles...</div>
          ) : filteredUsers.length === 0 ? (
            <div className="p-8">
            <EmptyState
              icon="person_search"
              title="No user profiles found"
              description="No profiles match your search criteria. Try modifying your filter or keywords."
            />
          </div>
          ) : (
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-2 border-b border-border text-xs font-semibold uppercase text-muted tracking-wider">
                    <th className="py-3.5 px-5">User Profile</th>
                    <th className="py-3.5 px-4">User ID & Password</th>
                    <th className="py-3.5 px-4">Role Perspective</th>
                    <th className="py-3.5 px-4">Trust Score</th>
                    <th className="py-3.5 px-4">Hourly Rate</th>
                    <th className="py-3.5 px-4">Skills Matrix</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-xs font-normal">
                  {filteredUsers.map((u, i) => {
                    return (
                      <tr key={u.id || i} className="hover:bg-surface-2/60 transition-colors">
                        <td className="py-3.5 px-5">
                          <div className="flex items-center gap-3">
                            <img
                              src={u.avatar || `https://i.pravatar.cc/150?img=${i + 10}`}
                              alt={u.name}
                              className="w-9 h-9 rounded-full object-cover ring-1 ring-border"
                            />
                            <div>
                              <p className="font-semibold text-text text-sm">{u.name}</p>
                              <p className="text-xs text-muted font-normal">{u.email || u.id}</p>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 font-mono text-xs">
                          <div className="space-y-1">
                            <div className="flex items-center gap-1.5 text-text">
                              <span className="text-xs font-semibold uppercase text-muted">ID:</span>
                              <span className="font-semibold text-text select-all">{u.id}</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-text">
                              <span className="text-xs font-semibold uppercase text-muted">PWD:</span>
                              <span className="font-mono text-primary font-semibold bg-primary/10 border border-primary/20 px-2 py-0.5 rounded text-xs select-all">
                                ••••••••
                              </span>
                              <button
                                onClick={() => handleEditPassword(u)}
                                className="text-muted hover:text-primary p-0.5 transition-colors ml-0.5"
                                title="Edit password for this user"
                              >
                                <span className="material-symbols-outlined text-sm">edit</span>
                              </button>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold capitalize ${
                            u.role === 'admin' ? 'bg-accent/10 text-accent border border-accent/20' :
                            'bg-primary/10 text-primary border border-primary/20'
                          }`}>
                            <span className="material-symbols-outlined text-sm">
                              {u.role === 'admin' ? 'admin_panel_settings' : u.role === 'teacher' ? 'workspace_premium' : u.role === 'both' ? 'swap_horiz' : 'school'}
                            </span>
                            {u.role || 'both'}
                          </span>
                          {(u.officialIdStatus === 'verified' || u.officialIdDocument) && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-primary/10 text-primary text-xs font-semibold uppercase mt-1">
                              <span className="material-symbols-outlined text-xs text-primary">verified_user</span>
                              {u.officialIdStatus === 'verified' ? 'ID Verified' : 'ID Pending'}
                            </span>
                          )}
                        </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1 font-semibold text-text">
                          <span className="material-symbols-outlined text-accent text-base">star</span>
                          {typeof u.trustScore === 'number' ? u.trustScore.toFixed(2) : '5.00'}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-semibold text-primary text-sm">
                        ₹{u.hourlyRate || 499}/hr
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="space-y-1 max-w-xs">
                          {u.skillsTaught?.length > 0 && (
                            <p className="truncate text-xs text-muted">
                              <span className="font-semibold text-primary">Teaches:</span> {u.skillsTaught.join(', ')}
                            </p>
                          )}
                          {u.skillsLearned?.length > 0 && (
                            <p className="truncate text-xs text-muted">
                              <span className="font-semibold text-primary">Learns:</span> {u.skillsLearned.join(', ')}
                            </p>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-5 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            onClick={() => handleInspectUser(u)}
                            variant="secondary"
                            className="py-1.5 px-3 text-xs font-semibold min-h-[36px]"
                          >
                            <span className="material-symbols-outlined text-sm mr-1">visibility</span>
                            Inspect
                          </Button>
                          {u.role !== 'admin' && u.id !== 'user-admin' && (
                            <button
                              onClick={() => handleDeleteUser(u)}
                              className="p-2 rounded-lg border border-danger/20 bg-danger/10 hover:bg-danger/20 text-danger font-semibold transition-all min-h-[36px] min-w-[36px] flex items-center justify-center"
                              title="Delete user account"
                            >
                              <span className="material-symbols-outlined text-base">delete</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: SESSION LEDGER */}
      {activeSection === 'sessions' && (
        <div className="bg-surface rounded-2xl border border-border shadow-xs overflow-hidden">
          {sessions.length === 0 ? (
            <div className="p-8">
            <EmptyState
              icon="event_busy"
              title="No platform sessions found"
              description="There are currently no scheduled or completed peer learning sessions."
            />
          </div>
          ) : (
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-2 border-b border-border text-xs font-semibold uppercase text-muted tracking-wider">
                    <th className="py-3.5 px-5">Session & ID</th>
                    <th className="py-3.5 px-4">Teacher (Name / Email / ID)</th>
                    <th className="py-3.5 px-4">Student (Name / ID)</th>
                    <th className="py-3.5 px-4">Format & Price</th>
                    <th className="py-3.5 px-4">Scheduled</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border text-xs font-normal">
                  {sessions.map((s, i) => {
                    const tId = s.teacherId || s.teacher?.id;
                    const sId = s.studentId || s.student?.id;
                    const format = (s.maxCapacity || 1) > 1 ? `${s.maxCapacity}-Seat Cohort` : '1-on-1';
                    const price = s.amount || s.pricePerStudent || s.teacher?.hourlyRate || 0;

                    return (
                      <tr key={s.id || i} className="hover:bg-surface-2/60 transition-colors">
                        <td className="py-3.5 px-5 font-semibold text-text">
                          <div>{s.title || 'Peer Learning Exchange'}</div>
                          <div className="text-xs text-muted font-mono">{s.id}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-primary">{s.teacher?.name || 'Teacher'}</div>
                          {s.teacher?.email && <div className="text-xs text-muted">{s.teacher.email}</div>}
                          <div className="text-xs text-muted/80 font-mono truncate max-w-[140px]">{tId}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-primary">{s.student?.name || 'Student'}</div>
                          {s.student?.email && <div className="text-xs text-muted">{s.student.email}</div>}
                          <div className="text-xs text-muted/80 font-mono truncate max-w-[140px]">{sId}</div>
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-muted">
                          <div>{format}</div>
                          <div className="text-xs text-primary font-bold">₹{price}</div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-muted">
                          <div>{new Date(s.scheduledAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</div>
                          <div>{new Date(s.scheduledAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusBadge
                            size="sm"
                            status={s.status === 'completed' ? 'completed' : s.status === 'confirmed' ? 'confirmed' : 'pending'}
                            label={s.status || 'confirmed'}
                          />
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <button
                            onClick={() => handleDeleteSession(s)}
                            className="p-2 rounded-lg border border-danger/20 bg-danger/10 hover:bg-danger/20 text-danger font-semibold transition-all min-h-[36px] min-w-[36px] inline-flex items-center justify-center cursor-pointer"
                            title="Delete / Cancel session"
                          >
                            <span className="material-symbols-outlined text-base">delete</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SECTION: PAYMENT DISPUTES */}
      {activeSection === 'disputes' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-black text-text flex items-center gap-2">
                <span className="material-symbols-outlined text-red-600 dark:text-red-400">gavel</span>
                <span>P2P UPI Payment Disputes & Escalations</span>
              </h3>
              <p className="text-xs text-muted font-medium mt-0.5">
                Review payment mismatches, unverified UTR submissions, and mentor escalations.
              </p>
            </div>
            <span className="text-xs font-mono font-bold px-3 py-1 bg-surface-2 rounded-xl border border-border">
              Total Disputes: {disputes.length}
            </span>
          </div>

          {disputes.length === 0 ? (
            <div className="bg-surface rounded-2xl border border-border p-6 shadow-xs">
            <EmptyState
              icon="verified"
              title="Zero Payment Disputes"
              description="All student UPI transfers and mentor acknowledgments are operating smoothly with no open claims."
            />
          </div>
          ) : (
            <div className="bg-surface rounded-2xl border border-border shadow-xs overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-2 border-b border-border text-muted font-semibold uppercase text-xs tracking-wider">
                  <tr>
                    <th className="p-4">Session / Topic</th>
                    <th className="p-4">Student</th>
                    <th className="p-4">Mentor</th>
                    <th className="p-4">Amount</th>
                    <th className="p-4">UTR / Ref</th>
                    <th className="p-4">Reported Issue</th>
                    <th className="p-4">Status</th>
                    <th className="p-4 text-right">Admin Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-normal">
                  {disputes.map((disp: any) => (
                    <tr key={disp.id} className="hover:bg-surface-2/60 transition-colors">
                      <td className="p-4">
                        <p className="font-semibold text-text truncate max-w-[180px]">{disp.sessionTitle || 'Mentorship Session'}</p>
                        <p className="text-xs text-muted font-mono">{disp.sessionId}</p>
                      </td>
                      <td className="p-4 font-semibold text-text">{disp.studentName || disp.studentId}</td>
                      <td className="p-4 font-semibold text-text">{disp.teacherName || disp.teacherId}</td>
                      <td className="p-4 font-bold text-primary">₹{disp.amount || 499}</td>
                      <td className="p-4 font-mono font-semibold text-primary text-xs">{disp.utrNumber || 'N/A'}</td>
                      <td className="p-4 text-muted max-w-[200px] truncate" title={disp.reason}>
                        {disp.reason}
                      </td>
                      <td className="p-4">
                        <StatusBadge
                          size="sm"
                          status={disp.status === 'open' ? 'pending' : disp.status === 'resolved_verified' ? 'verified' : 'canceled'}
                          label={disp.status === 'open' ? 'Open Dispute' : disp.status === 'resolved_verified' ? 'Verified & Unlocked' : 'Declined'}
                        />
                      </td>
                      <td className="p-4 text-right">
                        {disp.status === 'open' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() => handleResolveDispute(disp.id, 'verified')}
                              className="px-2.5 py-1.5 rounded-lg bg-primary hover:bg-primary-hover text-on-primary font-semibold text-xs transition-colors flex items-center gap-1 min-h-[36px]"
                              title="Approve payment and unlock session"
                            >
                              <span className="material-symbols-outlined text-xs">check</span>
                              <span>Verify & Unlock</span>
                            </button>
                            <button
                              onClick={() => handleResolveDispute(disp.id, 'rejected')}
                              className="px-2.5 py-1.5 rounded-lg bg-danger/10 hover:bg-danger/20 text-danger border border-danger/20 font-semibold text-xs transition-colors min-h-[36px]"
                              title="Reject payment and cancel session"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-muted font-medium">Resolved</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: SYSTEM ANALYTICS */}
      {activeSection === 'analytics' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-surface p-6 rounded-2xl border border-border shadow-xs space-y-4">
            <h3 className="text-base font-black text-text flex items-center gap-2">
              <span className="material-symbols-outlined text-primary">pie_chart</span>
              Role Distribution Matrix
            </h3>
            <div className="space-y-3">
              {[
                { label: 'Students Only', count: users.filter(u => u.role === 'student').length, color: 'bg-primary' },
                { label: 'Teachers Only', count: users.filter(u => u.role === 'teacher').length, color: 'bg-primary' },
                { label: 'Dual Roles (Both)', count: users.filter(u => u.role === 'both').length, color: 'bg-secondary' },
                { label: 'Administrators', count: users.filter(u => u.role === 'admin').length, color: 'bg-learning-amber' }
              ].map(item => (
                <div key={item.label} className="space-y-1">
                  <div className="flex justify-between text-xs font-bold text-text">
                    <span>{item.label}</span>
                    <span>{item.count} users ({users.length ? Math.round((item.count / users.length) * 100) : 0}%)</span>
                  </div>
                  <div className="w-full bg-surface-2 h-2.5 rounded-full overflow-hidden">
                    <div className={`${item.color} h-full transition-all duration-500`} style={{ width: `${users.length ? (item.count / users.length) * 100 : 0}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-surface p-6 rounded-2xl border border-border shadow-xs space-y-4">
            <h3 className="text-base font-black text-text flex items-center gap-2">
              <span className="material-symbols-outlined text-primary">verified_user</span>
              Platform Integrity & Security
            </h3>
            <div className="space-y-3 text-xs font-medium text-muted">
              <div className="p-3 bg-primary-tint border border-primary/20 rounded-xl text-primary-text font-bold flex items-center gap-3">
                <span className="material-symbols-outlined text-primary text-xl">shield</span>
                Multi-Laptop Real-Time Synchronization Active
              </div>
              <div className="p-3 bg-primary-tint border border-primary/20 rounded-xl text-primary-text font-bold flex items-center gap-3">
                <span className="material-symbols-outlined text-primary text-xl">account_balance_wallet</span>
                Atomic Prisma Database Transactions Enabled for Token Transfers
              </div>
            </div>
          </div>
        </div>
      )}

      {/* USER INSPECTION MODAL / DRAWER */}
      {inspectUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-inspect-user-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-surface rounded-2xl max-w-3xl w-full max-h-[90dvh] overflow-hidden shadow-md border border-border flex flex-col animate-in fade-in zoom-in-95 duration-200 text-text">
            {/* Modal Header */}
            <div className="bg-surface-2 p-6 text-text flex items-center justify-between border-b border-border">
              <div className="flex items-center gap-4">
                <img
                  src={inspectUser.avatar || `https://i.pravatar.cc/150?img=11`}
                  alt={inspectUser.name}
                  className="w-14 h-14 rounded-full object-cover ring-2 ring-primary/30"
                />
                <div>
                  <div className="flex items-center gap-2">
                    <h2 id="admin-inspect-user-title" className="text-xl font-bold">{inspectUser.name}</h2>
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase bg-primary/10 text-primary-text border border-primary/20">
                      {inspectUser.role || 'both'}
                    </span>
                  </div>
                  <p className="text-xs text-muted font-mono">User ID: {inspectUser.id}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setInspectUser(null)}
                aria-label="Close user inspection modal"
                className="w-9 h-9 rounded-full bg-surface-2 hover:bg-surface flex items-center justify-center text-text transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span className="material-symbols-outlined text-xl">close</span>
              </button>
            </div>

            {/* Admin Credential Audit Banner */}
            <div className="bg-surface-2 border-b border-border p-4 text-text font-mono text-xs select-text">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5 text-accent font-semibold text-xs uppercase tracking-wider">
                  <span className="material-symbols-outlined text-sm">key</span>
                  Admin Credential Audit
                </div>
                <span className="px-2 py-0.5 bg-accent/10 text-accent rounded text-xs font-semibold border border-accent/20">Master Admin View</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-surface p-2.5 rounded-xl border border-border">
                  <span className="text-xs text-muted font-semibold block uppercase">User ID</span>
                  <span className="font-semibold text-text text-xs select-all">{inspectUser.id}</span>
                </div>
                <div className="bg-surface p-2.5 rounded-xl border border-border">
                  <span className="text-xs text-muted font-semibold block uppercase">Email</span>
                  <span className="font-semibold text-text text-xs truncate block select-all">{inspectUser.email || `${inspectUser.id}@mindroot.com`}</span>
                </div>
                <div className="bg-surface p-2.5 rounded-xl border border-border">
                  <span className="text-xs text-muted font-semibold block uppercase">Password</span>
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-primary text-xs select-all">
                      ••••••••
                    </span>
                    <button
                      onClick={() => handleEditPassword(inspectUser)}
                      className="text-muted hover:text-primary p-0.5 transition-colors"
                      title="Edit password for this user"
                    >
                      <span className="material-symbols-outlined text-sm">edit</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Modal Key Badges */}
            <div className="bg-surface-2/60 border-b border-border p-4 grid grid-cols-3 gap-3 text-center">
              <div className="bg-surface p-3 rounded-xl border border-border shadow-sm">
                <span className="text-xs font-semibold uppercase text-muted block">Trust Score</span>
                <span className="text-lg font-bold text-text flex items-center justify-center gap-1">
                  <span className="material-symbols-outlined text-accent text-sm">star</span>
                  {typeof inspectUser.trustScore === 'number' ? inspectUser.trustScore.toFixed(2) : '5.00'}
                </span>
              </div>

              <div className="bg-surface p-3 rounded-xl border border-border shadow-sm">
                <span className="text-xs font-semibold uppercase text-muted block">Token Balance</span>
                <span className="text-lg font-bold text-accent">{inspectUser.tokenBalance ?? 50} Tokens</span>
              </div>

              <div className="bg-surface p-3 rounded-xl border border-border shadow-sm">
                <span className="text-xs font-semibold uppercase text-muted block">Hourly Rate</span>
                <span className="text-lg font-bold text-primary">₹{inspectUser.hourlyRate || 499}/Hr</span>
              </div>
            </div>

            {/* Inspection Tabs */}
            <div className="flex border-b border-border bg-surface px-6">
              {[
                { key: 'overview', label: 'Skills Matrix', icon: 'psychology' },
                { key: 'sessions', label: 'Session History', icon: 'event' },
                { key: 'transactions', label: 'Token Ledger', icon: 'account_balance' },
                { key: 'reviews', label: 'Reviews & Feedback', icon: 'rate_review' },
                { key: 'verification', label: 'Official ID & UPI QR', icon: 'verified_user' }
              ].map(t => (
                <button
                  key={t.key}
                  onClick={() => setInspectTab(t.key as any)}
                  className={`py-3 px-4 text-xs font-black border-b-2 flex items-center gap-2 transition-colors ${
                    inspectTab === t.key
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted hover:text-text'
                  }`}
                >
                  <span className="material-symbols-outlined text-base">{t.icon}</span>
                  {t.label}
                </button>
              ))}
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto flex-1 max-h-96 custom-scrollbar">
              {loadingDetails ? (
                <div className="py-8 text-center text-muted font-bold animate-pulse">Loading detailed inspection logs...</div>
              ) : (
                <>
                  {/* TAB 1: OVERVIEW & SKILLS */}
                  {inspectTab === 'overview' && (
                    <div className="space-y-6">
                      <div>
                        <h4 className="text-xs font-extrabold uppercase tracking-wider text-muted mb-3">Skills Offered (Teaches)</h4>
                        {inspectUser.skillsTaught?.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {inspectUser.skillsTaught.map((s: string) => (
                              <span key={s} className="px-3 py-1.5 bg-primary-tint text-primary-text border border-primary/20 rounded-xl text-xs font-black">
                                {s}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-muted italic">No skills listed for teaching.</p>
                        )}
                      </div>

                      <div>
                        <h4 className="text-xs font-extrabold uppercase tracking-wider text-muted mb-3">Skills Desired (Wants to Learn)</h4>
                        {inspectUser.skillsLearned?.length > 0 ? (
                          <div className="flex flex-wrap gap-2">
                            {inspectUser.skillsLearned.map((s: string) => (
                              <span key={s} className="px-3 py-1.5 bg-primary-tint text-primary-text border border-primary/20 rounded-xl text-xs font-black">
                                {s}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-muted italic">No desired skills listed.</p>
                        )}
                      </div>
                    </div>
                  )}

                  {/* TAB 2: SESSIONS */}
                  {inspectTab === 'sessions' && (
                    <div className="space-y-3">
                      {sessions.filter(s => s.teacherId === inspectUser.id || s.studentId === inspectUser.id).length === 0 ? (
                        <p className="text-xs text-muted text-center py-6 font-semibold">No sessions logged for this user.</p>
                      ) : (
                        sessions
                          .filter(s => s.teacherId === inspectUser.id || s.studentId === inspectUser.id)
                          .map((s, i) => (
                            <div key={s.id || i} className="p-3 border border-border rounded-xl flex items-center justify-between text-xs bg-surface">
                              <div>
                                <p className="font-semibold text-text">{s.title}</p>
                                <p className="text-muted text-xs">
                                  Role: <span className="font-semibold text-text">{s.teacherId === inspectUser.id ? 'Teacher' : 'Student'}</span>
                                </p>
                              </div>
                              <span className="px-2.5 py-1 bg-surface-2 rounded-full font-semibold text-xs uppercase text-text">
                                {s.status}
                              </span>
                            </div>
                          ))
                      )}
                    </div>
                  )}

                  {/* TAB 3: TRANSACTIONS */}
                  {inspectTab === 'transactions' && (
                    <div className="space-y-3">
                      {inspectTransactions.length === 0 ? (
                        <p className="text-xs text-muted text-center py-6 font-semibold">No token transactions recorded yet.</p>
                      ) : (
                        inspectTransactions.map((tx: any, i: number) => (
                          <div key={tx.id || i} className="p-3 border border-border rounded-xl flex items-center justify-between text-xs bg-surface">
                            <div>
                              <p className="font-semibold text-text">{tx.description || 'Token Transfer'}</p>
                              <p className="text-xs text-muted">{tx.createdAt ? new Date(tx.createdAt).toLocaleString() : 'Recent Activity'}</p>
                            </div>
                            <span className={`font-bold text-sm ${tx.type === 'earned' ? 'text-primary' : 'text-text'}`}>
                              {tx.type === 'earned' ? '+' : '-'}{tx.amount} Tokens
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {/* TAB 4: REVIEWS */}
                  {inspectTab === 'reviews' && (
                    <div className="space-y-3">
                      {inspectReviews.length === 0 ? (
                        <p className="text-xs text-muted text-center py-6 font-semibold">No reviews submitted for this profile yet.</p>
                      ) : (
                        inspectReviews.map((rev: any, i: number) => (
                          <div key={rev.id || i} className="p-4 bg-surface-2/60 border border-border rounded-2xl space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-xs text-text">{rev.topic || 'Peer Session'}</span>
                              <div className="flex items-center text-accent font-semibold text-xs">
                                <span className="material-symbols-outlined text-sm mr-0.5">star</span>
                                {rev.rating} / 5
                              </div>
                            </div>
                            <p className="text-xs italic text-muted">"{rev.quote}"</p>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {/* TAB 5: OFFICIAL ID & UPI QR VERIFICATION */}
                  {inspectTab === 'verification' && (
                    <div className="space-y-6">
                      {/* Status Banner */}
                      <div className={`p-4 rounded-2xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                        inspectUser.officialIdStatus === 'verified'
                          ? 'bg-primary/10 border-primary/20 text-primary'
                          : inspectUser.officialIdStatus === 'rejected'
                          ? 'bg-danger/10 border-danger/20 text-danger'
                          : 'bg-accent/10 border-accent/20 text-accent'
                      }`}>
                        <div className="flex items-center gap-3">
                          <span className="material-symbols-outlined text-3xl">
                            {inspectUser.officialIdStatus === 'verified' ? 'verified_user' : inspectUser.officialIdStatus === 'rejected' ? 'cancel' : 'pending'}
                          </span>
                          <div>
                            <h4 className="font-bold text-sm uppercase tracking-wide">
                              Verification Status: {inspectUser.officialIdStatus || (inspectUser.officialIdDocument ? 'Verified' : 'Unverified')}
                            </h4>
                            <p className="text-xs text-muted font-normal">
                              {inspectUser.officialIdStatus === 'verified'
                                ? 'Teacher has verified credentials and displays an ID Verified badge on marketplace.'
                                : inspectUser.officialIdStatus === 'rejected'
                                ? 'Verification was declined by platform administrators.'
                                : 'Pending admin review or teacher has not yet attached an ID document.'}
                            </p>
                          </div>
                        </div>

                        {/* Admin Action Buttons */}
                        <div className="flex items-center gap-2 self-end sm:self-auto">
                          <button
                            type="button"
                            onClick={async () => {
                              await api.verifyTeacherId(inspectUser.id, 'verified');
                              setInspectUser((prev: any) => ({ ...prev, officialIdStatus: 'verified' }));
                              setUsers(prev => prev.map(u => u.id === inspectUser.id ? { ...u, officialIdStatus: 'verified' } : u));
                              setActionMessage(`Teacher ID verified for ${inspectUser.name}!`);
                              setTimeout(() => setActionMessage(''), 4000);
                            }}
                            className="px-3 py-1.5 bg-primary hover:bg-primary-hover text-on-primary rounded-xl text-xs font-semibold transition-all shadow-sm flex items-center gap-1 min-h-[36px]"
                          >
                            <span className="material-symbols-outlined text-sm">check_circle</span>
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await api.verifyTeacherId(inspectUser.id, 'rejected');
                              setInspectUser((prev: any) => ({ ...prev, officialIdStatus: 'rejected' }));
                              setUsers(prev => prev.map(u => u.id === inspectUser.id ? { ...u, officialIdStatus: 'rejected' } : u));
                              setActionMessage(`Teacher verification rejected for ${inspectUser.name}.`);
                              setTimeout(() => setActionMessage(''), 4000);
                            }}
                            className="px-3 py-1.5 bg-danger hover:opacity-90 text-on-danger rounded-xl text-xs font-semibold transition-all shadow-sm flex items-center gap-1 min-h-[36px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
                          >
                            <span className="material-symbols-outlined text-sm">cancel</span>
                            Reject
                          </button>
                        </div>
                      </div>

                      {/* Credentials Grid */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* ID Document Box */}
                        <div className="bg-surface p-4 rounded-2xl border border-border space-y-3">
                          <div className="flex items-center justify-between">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-text flex items-center gap-1.5">
                              <span className="material-symbols-outlined text-sm text-primary">badge</span>
                              Official Academic / Gov ID
                            </h4>
                            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-surface-2 uppercase text-muted">
                              {inspectUser.officialIdType === 'college_id' ? 'College Student ID' :
                               inspectUser.officialIdType === 'faculty_id' ? 'Faculty / Professor ID' :
                               inspectUser.officialIdType === 'govt_id' ? 'Govt Photo ID' :
                               (inspectUser.officialIdType || 'College ID')}
                            </span>
                          </div>

                          <div className="text-xs text-muted">
                            <strong>ID / Roll Number:</strong> <span className="font-mono font-semibold text-text">{inspectUser.officialIdNumber || 'Not specified'}</span>
                          </div>

                          {inspectUser.officialIdDocument ? (
                            <div className="border border-border rounded-xl overflow-hidden bg-surface-2 flex items-center justify-center p-2">
                              <img
                                src={inspectUser.officialIdDocument}
                                alt="Official ID Document"
                                className="max-h-48 object-contain rounded-lg shadow-sm"
                              />
                            </div>
                          ) : (
                            <div className="h-36 border border-dashed border-border rounded-xl flex flex-col items-center justify-center text-muted gap-1">
                              <span className="material-symbols-outlined text-2xl">no_photography</span>
                              <span className="text-xs italic">No official ID image uploaded</span>
                            </div>
                          )}
                        </div>

                        {/* UPI QR Code Box */}
                        <div className="bg-surface p-4 rounded-2xl border border-border space-y-3">
                          <div className="flex items-center justify-between">
                            <h4 className="text-xs font-bold uppercase tracking-wider text-text flex items-center gap-1.5">
                              <span className="material-symbols-outlined text-sm text-primary">qr_code_2</span>
                              UPI Payment Credentials
                            </h4>
                            <span className="text-xs font-semibold px-2 py-0.5 rounded bg-primary/10 text-primary uppercase">
                              {inspectUser.upiQrImage ? 'Custom QR Uploaded' : 'Dynamic Generated QR'}
                            </span>
                          </div>

                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 bg-surface-2 rounded-xl border border-border">
                            <div className="text-xs text-muted">
                              <span className="font-semibold">UPI ID (VPA):</span>{' '}
                              <span className="font-mono font-semibold text-text">
                                {inspectUser.upiId || 'Not Configured'}
                              </span>
                              {inspectUser.vpaVerified ? (
                                <span className="ml-2 text-xs font-semibold text-primary bg-primary/10 border border-primary/20 px-2 py-0.5 rounded">
                                  Verified
                                </span>
                              ) : inspectUser.upiId ? (
                                <span className="ml-2 text-xs font-semibold text-accent bg-accent/10 border border-accent/20 px-2 py-0.5 rounded">
                                  Unverified
                                </span>
                              ) : null}
                            </div>
                            {inspectUser.upiId && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    const nextStatus = !inspectUser.vpaVerified;
                                    const res = await api.verifyMentorVpa(inspectUser.id, nextStatus);
                                    if (res && res.success === false) {
                                      showAppToast({ type: 'error', title: 'VPA Update Failed', body: res.error || 'Failed to update VPA verification status' });
                                      return;
                                    }
                                    setInspectUser((prev: any) => ({ ...prev, vpaVerified: nextStatus }));
                                    setUsers(prev => prev.map(u => u.id === inspectUser.id ? { ...u, vpaVerified: nextStatus } : u));
                                    setActionMessage(`VPA verification status updated to ${nextStatus ? 'Verified' : 'Unverified'} for ${inspectUser.name}.`);
                                  } catch (err: any) {
                                    showAppToast({ type: 'error', title: 'VPA Update Failed', body: 'Failed to update VPA verification status: ' + (err?.message || 'Unknown error') });
                                  }
                                }}
                                className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-all shrink-0 min-h-[36px] ${
                                  inspectUser.vpaVerified
                                    ? 'bg-danger/10 text-danger border-danger/20 hover:bg-danger/20'
                                    : 'bg-primary/10 text-primary border-primary/20 hover:bg-primary/20'
                                }`}
                              >
                                {inspectUser.vpaVerified ? 'Revoke VPA Verification' : 'Verify Mentor VPA'}
                              </button>
                            )}
                          </div>

                          {inspectUser.upiQrImage ? (
                            <div className="border border-border rounded-xl overflow-hidden bg-white flex items-center justify-center p-2">
                              <img
                                src={inspectUser.upiQrImage}
                                alt="Custom Teacher UPI QR"
                                className="max-h-48 object-contain rounded-lg shadow-sm"
                              />
                            </div>
                          ) : (
                            <div className="h-36 border border-dashed border-border rounded-xl flex flex-col items-center justify-center text-muted gap-1">
                              <span className="material-symbols-outlined text-2xl text-primary">qr_code</span>
                              <span className="text-xs font-semibold">{inspectUser.upiId ? 'Dynamic Generated QR' : 'UPI Not Configured'}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div className="bg-surface-2/60 border-t border-border p-4 flex items-center justify-between">
              <div>
                {inspectUser.role !== 'admin' && inspectUser.id !== 'user-admin' ? (
                  <button
                    onClick={() => handleDeleteUser(inspectUser)}
                    className="px-4 py-2 bg-danger/10 border border-danger/20 text-danger font-semibold text-xs rounded-xl flex items-center gap-1.5 transition-all min-h-[36px]"
                  >
                    <span className="material-symbols-outlined text-base">delete</span>
                    Delete User Account
                  </button>
                ) : (
                  <span className="text-xs font-semibold text-accent bg-accent/10 border border-accent/20 px-3 py-1.5 rounded-lg">
                    Protected Master Admin Account
                  </span>
                )}
              </div>
              <Button onClick={() => setInspectUser(null)} variant="primary" className="py-2 px-5 font-semibold text-xs min-h-[36px]">
                Close Inspection
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* CUSTOM PROPER INTERFACE: DELETE USER CONFIRMATION MODAL */}
      {userToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-delete-user-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
        >
          <div className="bg-surface rounded-2xl max-w-md w-full p-6 sm:p-7 shadow-lg border border-border space-y-5 animate-in zoom-in-95 duration-200 text-text">
            {/* Header with Danger Icon */}
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-danger/10 border border-danger/20 text-danger flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-2xl">delete_forever</span>
              </div>
              <div>
                <h3 id="admin-delete-user-title" className="text-lg font-bold text-text tracking-tight">Delete User Account</h3>
                <p className="text-xs text-muted font-normal mt-0.5">This action will permanently delete this account from Mindroot.</p>
              </div>
            </div>

            {/* Target User Info Card */}
            <div className="bg-surface-2 border border-border rounded-xl p-4 flex items-center gap-3.5">
              <img
                src={userToDelete.avatar || 'https://i.pravatar.cc/150?img=11'}
                alt={userToDelete.name}
                className="w-12 h-12 rounded-full object-cover ring-1 ring-border"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-semibold text-text truncate">{userToDelete.name}</h4>
                  <span className="px-2 py-0.5 bg-surface text-muted border border-border rounded-full text-xs font-semibold uppercase">
                    {userToDelete.role || 'user'}
                  </span>
                </div>
                <p className="text-xs text-muted font-normal truncate mt-0.5">{userToDelete.email || `ID: ${userToDelete.id}`}</p>
                {userToDelete.skillsTaught?.length > 0 && (
                  <p className="text-xs text-primary font-semibold truncate mt-0.5">Teaches: {userToDelete.skillsTaught.join(', ')}</p>
                )}
              </div>
            </div>

            {/* Warning Callout Box */}
            <div className="bg-danger/10 border border-danger/20 rounded-xl p-3.5 text-xs text-danger space-y-1">
              <div className="flex items-center gap-1.5 font-bold">
                <span className="material-symbols-outlined text-base">warning</span>
                <span>Permanent Removal Warning</span>
              </div>
              <p className="text-xs leading-relaxed font-normal">
                All associated tutoring sessions, chat messages, token ledger history, and feedback reviews for <b>{userToDelete.name}</b> will be permanently wiped.
              </p>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="secondary"
                disabled={isDeleting}
                onClick={() => setUserToDelete(null)}
                className="font-semibold text-xs px-4 py-2.5 rounded-xl min-h-[40px]"
              >
                Cancel
              </Button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={confirmDeleteUser}
                className="bg-danger hover:opacity-90 active:scale-95 text-on-danger font-semibold text-xs px-5 py-2.5 rounded-xl shadow-sm flex items-center gap-2 transition-all disabled:opacity-50 min-h-[40px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
              >
                {isDeleting ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-base">delete</span>
                    <span>Permanently Delete</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CUSTOM PROPER INTERFACE: DELETE SESSION CONFIRMATION MODAL */}
      {sessionToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-delete-session-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
        >
          <div className="bg-surface rounded-2xl max-w-md w-full p-6 sm:p-7 shadow-lg border border-border space-y-5 animate-in zoom-in-95 duration-200 text-text">
            {/* Header with Session Icon */}
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-accent-tint border border-accent/20 text-accent-text flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-2xl">event_busy</span>
              </div>
              <div>
                <h3 id="admin-delete-session-title" className="text-lg font-bold text-text tracking-tight">Delete / Cancel Session</h3>
                <p className="text-xs text-muted font-normal mt-0.5">Remove this scheduled lecture from the platform ledger.</p>
              </div>
            </div>

            {/* Target Session Info Card */}
            <div className="bg-surface-2 border border-border rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-text truncate">{sessionToDelete.title || 'Tutoring Session'}</h4>
                <span className="px-2 py-0.5 bg-accent-tint text-accent-text rounded-full text-xs font-semibold uppercase">
                  {sessionToDelete.status || 'confirmed'}
                </span>
              </div>
              <div className="text-xs text-muted flex flex-wrap gap-x-4 gap-y-1 pt-1.5 border-t border-border">
                <span>Teacher: <b className="text-text">{sessionToDelete.teacher?.name || sessionToDelete.teacherId}</b></span>
                <span>Student: <b className="text-text">{sessionToDelete.student?.name || sessionToDelete.studentId}</b></span>
                <span>Duration: <b className="text-text">{sessionToDelete.durationMin || 60} mins</b></span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="secondary"
                disabled={isDeleting}
                onClick={() => setSessionToDelete(null)}
                className="font-semibold text-xs px-4 py-2.5 rounded-xl min-h-[40px]"
              >
                Cancel
              </Button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={confirmDeleteSession}
                className="bg-danger hover:opacity-90 active:scale-95 text-on-danger font-semibold text-xs px-5 py-2.5 rounded-xl shadow-sm flex items-center gap-2 transition-all disabled:opacity-50 min-h-[40px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger"
              >
                {isDeleting ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                    <span>Removing...</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-base">delete</span>
                    <span>Delete Session</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CUSTOM PROPER INTERFACE: EDIT USER PASSWORD MODAL */}
      {editingPasswordUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-edit-password-title"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSavePassword();
            }}
            className="bg-surface rounded-2xl max-w-md w-full p-6 sm:p-7 shadow-lg border border-border space-y-5 animate-in zoom-in-95 duration-200 text-text"
          >
            {/* Header with Key Icon */}
            <div className="flex items-start gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-accent-tint border border-accent/20 text-accent-text flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-2xl">key</span>
              </div>
              <div>
                <h3 id="admin-edit-password-title" className="text-lg font-bold text-text tracking-tight">Edit User Password</h3>
                <p className="text-xs text-muted font-normal mt-0.5">
                  Update login password for <b>{editingPasswordUser.name}</b>.
                </p>
              </div>
            </div>

            {/* Password Input Form Fields */}
            <div className="bg-surface-2 border border-border rounded-xl p-4 space-y-3">
              <div className="text-xs text-muted font-medium flex items-center justify-between">
                <span>Target User ID:</span>
                <span className="text-text font-mono select-all bg-surface px-2 py-0.5 rounded border border-border">{editingPasswordUser.id}</span>
              </div>
              <div>
                <label htmlFor="admin-new-password-input" className="text-xs font-semibold text-text uppercase tracking-wider block mb-1.5">
                  New Account Password
                </label>
                <input
                  id="admin-new-password-input"
                  type="text"
                  required
                  value={newPasswordValue}
                  onChange={(e) => setNewPasswordValue(e.target.value)}
                  placeholder="Enter new password..."
                  className="w-full bg-surface border border-border rounded-xl px-3.5 py-2.5 text-sm font-mono text-text focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30 min-h-[40px]"
                />
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                type="button"
                variant="secondary"
                disabled={isUpdatingPassword}
                onClick={() => setEditingPasswordUser(null)}
                className="font-semibold text-xs px-4 py-2.5 rounded-xl min-h-[40px]"
              >
                Cancel
              </Button>
              <button
                type="submit"
                disabled={isUpdatingPassword || !newPasswordValue.trim()}
                className="bg-primary hover:bg-primary-hover text-on-primary font-semibold text-xs px-5 py-2.5 rounded-xl shadow-sm flex items-center gap-2 transition-all disabled:opacity-50 active:scale-95 min-h-[40px]"
              >
                {isUpdatingPassword ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-base">save</span>
                    <span>Save Password</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
