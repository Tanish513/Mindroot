import React, { useState, useEffect } from 'react';
import { getAuthItem } from '../lib/api';
import { useNavigate } from 'react-router-dom';
import { GoogleLogin, useGoogleOneTapLogin } from '@react-oauth/google';
import { Button } from '../components/ui/Button';
import { api } from '../lib/api';
import { useAppStore } from '../store/useAppStore';
import { isValidPrice, calculateBatchPricing } from '../lib/pricing';

export function Login() {
  const [activeTab, setActiveTab] = useState<'signin' | 'signup'>('signin');

  // Sign In states
  const [signInEmail, setSignInEmail] = useState('');
  const [signInPassword, setSignInPassword] = useState('');
  const [showSignInPassword, setShowSignInPassword] = useState(false);
  const [signInError, setSignInError] = useState('');
  const [signInLoading, setSignInLoading] = useState(false);

  // Sign Up states
  const [signUpName, setSignUpName] = useState('');
  const [signUpEmail, setSignUpEmail] = useState('');
  const [signUpPassword, setSignUpPassword] = useState('');
  const [showSignUpPassword, setShowSignUpPassword] = useState(false);
  const [signUpTeaches, setSignUpTeaches] = useState('');
  const [signUpLearns, setSignUpLearns] = useState('');
  const [signUpError, setSignUpError] = useState('');
  const [signUpSuccess, setSignUpSuccess] = useState(false);
  const [signUpLoading, setSignUpLoading] = useState(false);
  const [signUpRole, setSignUpRole] = useState<'student' | 'teacher' | 'both'>('student');
  const [signUpHourlyRate, setSignUpHourlyRate] = useState(499);
  const [signUpUpiId, setSignUpUpiId] = useState('');
  const [signUpOfficialId, setSignUpOfficialId] = useState('');
  const [signUpBatchPricing, setSignUpBatchPricing] = useState<Record<number, number>>({
    1: 499,
    2: 399,
    3: 349,
    4: 299,
    5: 249
  });

  // Google OAuth Onboarding states
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleError, setGoogleError] = useState('');
  const [showNewUserModal, setShowNewUserModal] = useState(false);
  const [pendingUser, setPendingUser] = useState<any>(null);
  const [onboardRole, setOnboardRole] = useState<'student' | 'teacher' | 'both'>('student');
  const [onboardHourlyRate, setOnboardHourlyRate] = useState(499);
  const [onboardUpiId, setOnboardUpiId] = useState('');
  const [onboardOfficialId, setOnboardOfficialId] = useState('');
  const [onboardBatchPricing, setOnboardBatchPricing] = useState<Record<number, number>>({
    1: 499,
    2: 399,
    3: 349,
    4: 299,
    5: 249
  });
  const [onboardTeaches, setOnboardTeaches] = useState('Web Development');
  const [onboardLearns, setOnboardLearns] = useState('Python');
  const [onboardError, setOnboardError] = useState('');

  useEffect(() => {
    if (!showNewUserModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowNewUserModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showNewUserModal]);

  const handleBaseRateChange = (rate: number | string, isOnboard = false) => {
    if (rate === '' || isNaN(Number(rate))) {
      if (isOnboard) {
        setOnboardHourlyRate('' as any);
      } else {
        setSignUpHourlyRate('' as any);
      }
      return;
    }
    const numRate = Number(rate);
    const safeRate = Math.max(1, Math.round(numRate));
    const updated = calculateBatchPricing(safeRate);
    if (isOnboard) {
      setOnboardHourlyRate(safeRate);
      setOnboardBatchPricing(updated);
    } else {
      setSignUpHourlyRate(safeRate);
      setSignUpBatchPricing(updated);
    }
  };

  const loginAction = useAppStore(state => state.login);
  const setCurrentUser = useAppStore(state => state.setCurrentUser);
  const navigate = useNavigate();

  // Auto-redirect if user already has an active authenticated session
  useEffect(() => {
    const token = getAuthItem('mindroot_auth_token');
    const userStr = getAuthItem('mindroot_current_user');
    if (token && userStr) {
      try {
        const u = JSON.parse(userStr);
        if (u && u.id) {
          navigate(u.role === 'teacher' ? '/teacher' : (u.role === 'admin' ? '/admin' : '/dashboard'), { replace: true });
        }
      } catch {}
    }
  }, [navigate]);

  // Instant 1-Click Demo Login handler
  const handleInstantDemoLogin = async (email: string, pass: string) => {
    setSignInLoading(true);
    setSignInError('');
    try {
      const user = await api.loginAuth({ email: email.trim(), password: pass.trim() });
      if (user) {
        const userRole: 'student' | 'teacher' | 'both' | 'admin' = (user.role === 'student' || user.role === 'teacher' || user.role === 'both' || user.role === 'admin')
          ? user.role
          : 'student';
        loginAction(user, userRole);
        setCurrentUser(user);
        if (user.email) {
          localStorage.setItem(`mindroot_onboarded_${user.email.toLowerCase().trim()}`, 'true');
        }
        if (userRole === 'admin') {
          navigate('/admin');
        } else if (userRole === 'teacher') {
          navigate('/teacher');
        } else {
          navigate('/dashboard');
        }
      }
    } catch (err: any) {
      setSignInError(err.message || 'Demo login failed. Please try again.');
    } finally {
      setSignInLoading(false);
    }
  };

  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || '832106431414-q2afhkunmhn52p29merodho4u9ij5uvh.apps.googleusercontent.com';
  const enableGoogleAuth = true;

  // Shared Google OAuth Success/Error handlers
  const handleGoogleSuccess = async (credentialResponse: any) => {
    if (credentialResponse?.credential) {
      if (googleLoading) return;
      setGoogleLoading(true);
      setGoogleError('');
      try {
        const res = await api.loginWithGoogleToken(credentialResponse.credential);
        if (res && res.user) {
          const resolvedRole = res.user.role || 'student';
          loginAction(res.user, resolvedRole);
          setCurrentUser(res.user);

          const email = (res.user.email || '').toLowerCase().trim();
          const isAlreadyOnboarded =
            Boolean(email && localStorage.getItem(`mindroot_onboarded_${email}`) === 'true') ||
            (Array.isArray(res.user.skillsTaught) && res.user.skillsTaught.length > 0 && res.user.skillsTaught[0] !== 'Web Development') ||
            (Array.isArray(res.user.skillsLearned) && res.user.skillsLearned.length > 0 && res.user.skillsLearned[0] !== 'Python');

          if (res.isNewUser && !isAlreadyOnboarded) {
            setPendingUser(res.user);
            setShowNewUserModal(true);
          } else {
            if (email) {
              localStorage.setItem(`mindroot_onboarded_${email}`, 'true');
            }
            if (res.user.role === 'admin') {
              navigate('/admin');
            } else if (res.user.role === 'teacher') {
              navigate('/teacher');
            } else {
              navigate('/dashboard');
            }
          }
        }
      } catch (err: any) {
        setGoogleError(err.message || 'Google Sign-In failed.');
      } finally {
        setGoogleLoading(false);
      }
    }
  };

  const handleGoogleButtonError = () => {
    setGoogleError('Google Sign-In was cancelled or popup closed.');
  };

  const isIpHost = typeof window !== 'undefined' && /^(\d{1,3}\.){3}\d{1,3}$/.test(window.location.hostname);

  // Google One-Tap prompt for returning users
  useGoogleOneTapLogin({
    onSuccess: handleGoogleSuccess,
    onError: () => {
      console.log('[Google One-Tap] Prompt dismissed, suppressed, or unavailable.');
    },
    disabled: !googleClientId || googleLoading || isIpHost,
  });

  // Reusable Google OAuth button renderer
  const renderGoogleOAuthButton = (dividerText: string, isRegister: boolean = false) => {
    if (!enableGoogleAuth) return null;
    return (
      <div className="space-y-3 mb-2">
        {googleClientId && !isIpHost ? (
          <div className="flex justify-center w-full min-h-[44px]">
            {googleLoading ? (
              <div className="flex items-center justify-center gap-3 px-6 py-2.5 bg-surface-2 rounded-full border border-border text-xs font-semibold text-primary animate-pulse w-full max-w-[280px]">
                <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
                <span>Signing in with Google...</span>
              </div>
            ) : (
              <GoogleLogin
                onSuccess={handleGoogleSuccess}
                onError={handleGoogleButtonError}
                theme="outline"
                shape="pill"
                size="large"
                text={isRegister ? "signup_with" : "continue_with"}
              />
            )}
          </div>
        ) : isIpHost ? (
          <div className="bg-surface-2 border border-border text-muted rounded-xl p-2.5 text-xs text-center">
            <span>Google Sign-In is active on <span className="font-semibold text-primary">localhost</span> or domains. Use email/demo login for LAN testing.</span>
          </div>
        ) : null}

        {googleError && (
          <div className="bg-danger/10 border border-danger/20 text-danger rounded-xl p-3 text-xs font-semibold flex items-center gap-2">
            <span className="material-symbols-outlined text-base">error</span>
            <span>{googleError}</span>
          </div>
        )}

        <div className="flex items-center my-3">
          <div className="flex-1 border-t border-border"></div>
          <span className="px-3 text-xs font-semibold text-muted uppercase tracking-wider">{dividerText}</span>
          <div className="flex-1 border-t border-border"></div>
        </div>
      </div>
    );
  };

  // Sign In submit handler
  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signInEmail.trim()) {
      setSignInError('Please enter your email or User ID.');
      return;
    }
    if (!signInPassword.trim()) {
      setSignInError('Please enter your password.');
      return;
    }

    setSignInLoading(true);
    setSignInError('');

    try {
      const user = await api.loginAuth({
        email: signInEmail.trim(),
        password: signInPassword.trim()
      });

      const userRole: 'student' | 'teacher' | 'both' | 'admin' = (user.role === 'student' || user.role === 'teacher' || user.role === 'both' || user.role === 'admin')
        ? user.role
        : 'student';

      loginAction(user, userRole);
      setCurrentUser(user);

      if (userRole === 'admin') {
        navigate('/admin');
      } else if (userRole === 'teacher') {
        navigate('/teacher');
      } else {
        navigate('/dashboard');
      }
    } catch (err: any) {
      setSignInError(err.message || 'Invalid email or password. Please try again.');
    } finally {
      setSignInLoading(false);
    }
  };

  // Sign Up / Registration submit handler
  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signUpName.trim()) {
      setSignUpError('Full Name is required.');
      return;
    }
    if (!signUpEmail.trim()) {
      setSignUpError('Email address is required.');
      return;
    }
    if (!signUpPassword.trim() || signUpPassword.length < 4) {
      setSignUpError('Password must be at least 4 characters.');
      return;
    }

    const teachesArray = (signUpRole === 'teacher' || signUpRole === 'both')
      ? signUpTeaches.split(',').map(s => s.trim()).filter(Boolean)
      : [];

    const learnsArray = (signUpRole === 'student' || signUpRole === 'both')
      ? signUpLearns.split(',').map(s => s.trim()).filter(Boolean)
      : [];

    if (signUpRole === 'teacher' && teachesArray.length === 0) {
      setSignUpError('Please enter at least one skill you can teach.');
      return;
    }

    if (signUpRole === 'student' && learnsArray.length === 0) {
      setSignUpError('Please enter at least one skill you want to learn.');
      return;
    }

    if (signUpRole === 'both' && teachesArray.length === 0 && learnsArray.length === 0) {
      setSignUpError('Please enter at least one skill to teach or learn.');
      return;
    }

    if (signUpRole === 'teacher' || signUpRole === 'both') {
      if (!isValidPrice(signUpHourlyRate)) {
        setSignUpError('Enter a whole amount of ₹1 or more for Base Rate.');
        return;
      }
      for (let cap = 1; cap <= 5; cap++) {
        const p = signUpBatchPricing[cap];
        if (p !== undefined && !isValidPrice(p)) {
          setSignUpError(`Enter a whole amount of ₹1 or more for batch pricing (Capacity ${cap}).`);
          return;
        }
      }
      if (signUpUpiId.trim()) {
        const vpaRegex = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
        if (!vpaRegex.test(signUpUpiId.trim())) {
          setSignUpError('Invalid UPI ID format. Please use format username@bankhandle (e.g. name@okhdfcbank or phone@paytm).');
          return;
        }
      }
    }

    setSignUpLoading(true);
    setSignUpError('');

    try {
      const newUser = await api.registerAuthUser({
        name: signUpName.trim(),
        email: signUpEmail.trim(),
        password: signUpPassword.trim(),
        role: signUpRole,
        teaches: teachesArray,
        learns: learnsArray,
        hourlyRate: signUpHourlyRate,
        batchPricing: signUpBatchPricing
      });

      if (signUpUpiId || signUpOfficialId) {
        try {
          await api.updateUser(newUser.id, {
            upiId: signUpUpiId.trim() || undefined,
            officialIdNumber: signUpOfficialId.trim() || undefined,
            officialIdStatus: signUpOfficialId.trim() ? 'verified' : undefined
          });
          Object.assign(newUser, {
            upiId: signUpUpiId.trim() || undefined,
            officialIdNumber: signUpOfficialId.trim() || undefined,
            officialIdStatus: signUpOfficialId.trim() ? 'verified' : undefined
          });
        } catch {}
      }

      setSignUpSuccess(true);
      loginAction(newUser, signUpRole);
      setCurrentUser(newUser);

      setTimeout(() => {
        if (signUpRole === 'teacher') {
          navigate('/teacher');
        } else {
          navigate('/dashboard');
        }
      }, 1000);
    } catch (err: any) {
      setSignUpError(err.message || 'Registration failed. Please check details and try again.');
    } finally {
      setSignUpLoading(false);
    }
  };

  // Handle Google Onboarding submission for new accounts
  const handleOnboardingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingUser) return;
    setOnboardError('');

    if (onboardRole === 'teacher' || onboardRole === 'both') {
      if (!isValidPrice(onboardHourlyRate)) {
        setOnboardError('Enter a whole amount of ₹1 or more for Base Rate.');
        return;
      }
      for (let cap = 1; cap <= 5; cap++) {
        const p = onboardBatchPricing[cap];
        if (p !== undefined && !isValidPrice(p)) {
          setOnboardError(`Enter a whole amount of ₹1 or more for batch pricing (Capacity ${cap}).`);
          return;
        }
      }
      if (onboardUpiId.trim()) {
        const vpaRegex = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
        if (!vpaRegex.test(onboardUpiId.trim())) {
          setOnboardError('Invalid UPI ID format. Please use format username@bankhandle (e.g. name@okhdfcbank or phone@paytm).');
          return;
        }
      }
    }

    const teachesArray = onboardTeaches.split(',').map(s => s.trim()).filter(Boolean);
    const learnsArray = onboardLearns.split(',').map(s => s.trim()).filter(Boolean);

    const isTeacher = onboardRole === 'teacher' || onboardRole === 'both';
    const rateToSave = isTeacher ? Math.round(onboardHourlyRate) : undefined;
    const batchPricingToSave = isTeacher ? onboardBatchPricing : undefined;

    const updatedUser = {
      ...pendingUser,
      role: onboardRole,
      hourlyRate: rateToSave !== undefined ? rateToSave : pendingUser.hourlyRate,
      batchPricing: batchPricingToSave,
      upiId: onboardUpiId.trim() || undefined,
      officialIdNumber: onboardOfficialId.trim() || undefined,
      officialIdStatus: onboardOfficialId.trim() ? 'verified' : undefined,
      skillsTaught: teachesArray,
      skillsLearned: learnsArray,
      userSkills: [
        ...teachesArray.map(t => ({ type: 'teaches', skill: { id: 's-' + t, name: t, category: 'Software & AI' } })),
        ...learnsArray.map(l => ({ type: 'wants_to_learn', skill: { id: 's-' + l, name: l, category: 'Software & AI' } }))
      ]
    };

    loginAction(updatedUser, onboardRole);
    setCurrentUser(updatedUser);
    api.syncNetworkUser(updatedUser);

    if (pendingUser.id && !pendingUser.id.startsWith('peer-')) {
      try {
        await api.updateUser(pendingUser.id, {
          role: onboardRole,
          hourlyRate: rateToSave,
          batchPricing: batchPricingToSave,
          upiId: onboardUpiId.trim() || undefined,
          officialIdNumber: onboardOfficialId.trim() || undefined,
          officialIdStatus: onboardOfficialId.trim() ? 'verified' : undefined,
          skillsTaught: teachesArray,
          skillsLearned: learnsArray
        });
      } catch (err) {
        console.warn('Failed to persist onboarding update to backend:', err);
      }
    }

    if (pendingUser.email) {
      localStorage.setItem(`mindroot_onboarded_${pendingUser.email.toLowerCase().trim()}`, 'true');
    }

    setShowNewUserModal(false);

    if (onboardRole === 'teacher') {
      navigate('/teacher');
    } else {
      navigate('/dashboard');
    }
  };

  return (
    <div className="min-h-dvh w-full bg-bg text-text grid grid-cols-1 lg:grid-cols-12 font-sans relative overflow-x-hidden">
      {/* Left Column: Focused Authentication Form */}
      <div className="lg:col-span-7 xl:col-span-6 flex flex-col justify-center items-center p-4 sm:p-8 lg:p-12 relative z-10">
        <div className="w-full max-w-[480px] space-y-6">
        {/* Brand Header */}
        <div className="text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-primary/10 border border-primary/20 text-primary-text shadow-sm flex items-center justify-center mx-auto">
            <span className="material-symbols-outlined text-3xl" aria-hidden="true">psychology</span>
          </div>
          <div>
            <h1 className="text-3xl sm:text-4xl font-bold text-text tracking-tight">Mindroot</h1>
            <div className="mt-2 flex items-center justify-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-3 py-1 bg-primary/10 border border-primary/20 text-primary-text rounded-full text-xs font-semibold">
                <span className="material-symbols-outlined text-sm" aria-hidden="true">school</span>
                Peer Skill Exchange
              </span>
              <span className="inline-flex items-center gap-1 px-3 py-1 bg-surface-2 border border-border text-muted rounded-full text-xs font-semibold">
                <span className="material-symbols-outlined text-sm text-primary-text" aria-hidden="true">verified</span>
                Student-to-Student Mentoring
              </span>
            </div>
          </div>
          <p className="text-xs sm:text-sm text-muted font-normal max-w-sm mx-auto leading-relaxed">
            Exchange skills 1-for-1 with campus peers and master new topics together.
          </p>
        </div>

        {/* Main Card */}
        <div className="bg-surface rounded-2xl p-6 sm:p-8 border border-border shadow-sm space-y-6 relative overflow-hidden text-text">
          {/* Card Toggle Tabs: Sign In vs Register */}
          <div className="bg-surface-2 p-1 rounded-xl flex gap-1 border border-border">
            <button
              type="button"
              onClick={() => {
                setActiveTab('signin');
                setSignInError('');
                setSignUpError('');
              }}
              className={`flex-1 py-2 text-center text-sm font-semibold rounded-lg transition-all min-h-[44px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                activeTab === 'signin' 
                  ? 'bg-surface text-text shadow-sm' 
                  : 'text-muted hover:text-text'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('signup');
                setSignInError('');
                setSignUpError('');
              }}
              className={`flex-1 py-2 text-center text-sm font-semibold rounded-lg transition-all min-h-[44px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                activeTab === 'signup' 
                  ? 'bg-surface text-text shadow-sm' 
                  : 'text-muted hover:text-text'
              }`}
            >
              Create Account
            </button>
          </div>

          {activeTab === 'signin' ? (
            /* Sign In Form */
            <form onSubmit={handleSignInSubmit} className="space-y-4">
              {renderGoogleOAuthButton('or sign in with email', false)}

              {/* Error Message Alert */}
              {signInError && (
                <div id="signin-error" role="alert" className="bg-danger/10 border border-danger/20 text-danger rounded-xl p-3 text-xs font-semibold flex items-center gap-2">
                  <span className="material-symbols-outlined text-base shrink-0" aria-hidden="true">error</span>
                  <span>{signInError}</span>
                </div>
              )}

              {/* Email / User ID Input */}
              <div className="space-y-1.5">
                <label htmlFor="signin-email" className="block text-xs font-semibold text-text">Email or User ID</label>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-muted text-lg" aria-hidden="true">mail</span>
                  <input
                    id="signin-email"
                    type="text"
                    aria-describedby={signInError ? 'signin-error' : undefined}
                    placeholder="Enter your email (e.g. alex@gmail.com)"
                    value={signInEmail}
                    onChange={(e) => setSignInEmail(e.target.value)}
                    className="w-full pl-11 pr-4 py-2.5 bg-surface rounded-xl border border-border text-sm font-normal text-text placeholder:text-muted focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 min-h-[44px] transition-all"
                  />
                </div>
              </div>

              {/* Password Input */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label htmlFor="signin-password" className="block text-xs font-semibold text-text">Password</label>
                  <button
                    type="button"
                    onClick={() => navigate('/forgot-password')}
                    className="py-1.5 px-1 inline-flex items-center text-xs font-medium text-primary-text hover:underline transition-colors rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-muted text-lg" aria-hidden="true">lock</span>
                  <input
                    id="signin-password"
                    type={showSignInPassword ? "text" : "password"}
                    aria-describedby={signInError ? 'signin-error' : undefined}
                    placeholder="Enter your password..."
                    value={signInPassword}
                    onChange={(e) => setSignInPassword(e.target.value)}
                    className="w-full pl-11 pr-12 py-2.5 bg-surface rounded-xl border border-border text-sm font-normal text-text placeholder:text-muted focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 min-h-[44px] transition-all"
                  />
                  <button
                    type="button"
                    aria-label={showSignInPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowSignInPassword(!showSignInPassword)}
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-muted hover:text-text transition-colors rounded-xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    title={showSignInPassword ? "Hide password" : "Show password"}
                  >
                    <span className="material-symbols-outlined text-lg">
                      {showSignInPassword ? 'visibility_off' : 'visibility'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Submit Button */}
              <div className="pt-2">
                <Button
                  type="submit"
                  className="w-full py-2.5 font-semibold text-sm rounded-xl text-on-primary bg-primary hover:bg-primary-hover min-h-[44px] transition-all"
                  disabled={signInLoading}
                >
                  {signInLoading ? 'Authenticating...' : 'Sign In to Mindroot'}
                </Button>
              </div>

              {/* Quick Fill Credentials for Fast Testing */}
              <div className="pt-4 border-t border-border text-center space-y-2">
                <p className="text-xs font-semibold text-muted flex items-center justify-center gap-1">
                  <span className="material-symbols-outlined text-sm text-primary-text" aria-hidden="true">bolt</span>
                  Instant One-Click Demo Access
                </p>
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleInstantDemoLogin('student.demo@mindroot.edu', 'student123')}
                    disabled={signInLoading}
                    className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-primary/25 bg-primary-tint text-primary-text hover:bg-primary/20 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 min-h-[40px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span className="material-symbols-outlined text-sm" aria-hidden="true">school</span>
                    <span>Demo Student (Alex)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInstantDemoLogin('mentor.demo@mindroot.edu', 'mentor123')}
                    disabled={signInLoading}
                    className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-accent/25 bg-accent-tint text-accent-text hover:bg-accent/20 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 min-h-[40px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span className="material-symbols-outlined text-sm" aria-hidden="true">psychology</span>
                    <span>Demo Mentor (Dr. Marcus)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInstantDemoLogin('admin@mindroot.com', 'admin123')}
                    disabled={signInLoading}
                    className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-border bg-surface-2 text-text hover:bg-surface transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50 min-h-[40px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span className="material-symbols-outlined text-sm text-primary-text" aria-hidden="true">admin_panel_settings</span>
                    <span>Demo Admin</span>
                  </button>
                </div>
              </div>
            </form>
          ) : (
            /* Sign Up / Registration Form */
            <form onSubmit={handleSignUpSubmit} noValidate className="space-y-4">
              {renderGoogleOAuthButton('or register with email', true)}

              {signUpSuccess ? (
                <div className="bg-primary/10 border border-primary/20 text-primary-text rounded-xl p-4 font-semibold text-sm flex items-center gap-2">
                  <span className="material-symbols-outlined text-primary-text text-lg" aria-hidden="true">check_circle</span>
                  Account created successfully! Redirecting to your dashboard...
                </div>
              ) : (
                <>
                  {signUpError && (
                    <div id="signup-error" role="alert" className="bg-danger/10 border border-danger/20 text-danger rounded-xl p-3 text-xs font-semibold flex items-center gap-2">
                      <span className="material-symbols-outlined text-base shrink-0" aria-hidden="true">error</span>
                      <span>{signUpError}</span>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label htmlFor="signup-name" className="block text-xs font-semibold text-text">Full Name</label>
                    <input 
                      id="signup-name"
                      type="text" 
                      placeholder="e.g. Alex Rivera"
                      className="w-full rounded-xl border border-border bg-surface text-sm font-normal text-text placeholder:text-muted px-4 py-2.5 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 min-h-[44px] transition-all"
                      value={signUpName}
                      onChange={(e) => setSignUpName(e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label htmlFor="signup-email" className="block text-xs font-semibold text-text">Email Address</label>
                      <input 
                        id="signup-email"
                        type="email" 
                        placeholder="e.g. alex@gmail.com"
                        className="w-full rounded-xl border border-border bg-surface text-sm font-normal text-text placeholder:text-muted px-4 py-2.5 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 min-h-[44px] transition-all"
                        value={signUpEmail}
                        onChange={(e) => setSignUpEmail(e.target.value)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="signup-password" className="block text-xs font-semibold text-text">Password</label>
                      <div className="relative">
                        <input 
                          id="signup-password"
                          type={showSignUpPassword ? "text" : "password"} 
                          placeholder="Min 4 characters..."
                          className="w-full rounded-xl border border-border bg-surface text-sm font-normal text-text placeholder:text-muted pl-4 pr-12 py-2.5 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 min-h-[44px] transition-all"
                          value={signUpPassword}
                          onChange={(e) => setSignUpPassword(e.target.value)}
                        />
                        <button
                          type="button"
                          aria-label={showSignUpPassword ? "Hide password" : "Show password"}
                          onClick={() => setShowSignUpPassword(!showSignUpPassword)}
                          className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-muted hover:text-text transition-colors rounded-xl cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          title={showSignUpPassword ? "Hide password" : "Show password"}
                        >
                          <span className="material-symbols-outlined text-base">
                            {showSignUpPassword ? 'visibility_off' : 'visibility'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span id="signup-role-label" className="block text-xs font-semibold text-text">I want to</span>
                    <div role="group" aria-labelledby="signup-role-label" className="grid grid-cols-3 gap-2.5">
                      {[
                        { key: 'student', label: 'Learn', icon: 'school' },
                        { key: 'teacher', label: 'Teach', icon: 'workspace_premium' },
                        { key: 'both', label: 'Both', icon: 'swap_horiz' }
                      ].map(r => (
                        <button
                          key={r.key}
                          onClick={() => setSignUpRole(r.key as any)}
                          type="button"
                          className={`flex flex-col items-center justify-center p-2.5 rounded-xl border text-center transition-all min-h-[44px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                            signUpRole === r.key 
                              ? 'border-primary bg-primary/10 text-primary-text font-semibold' 
                              : 'border-border bg-surface-2 text-muted hover:text-text'
                          }`}
                        >
                          <span className="material-symbols-outlined text-lg mb-0.5">{r.icon}</span>
                          <span className="text-xs font-semibold">{r.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {(signUpRole === 'teacher' || signUpRole === 'both') && (
                    <>
                      <div className="space-y-1.5">
                        <label htmlFor="signup-teaches" className="block text-xs font-semibold text-text">Skills you can Teach (comma-separated)</label>
                        <input 
                          id="signup-teaches"
                          type="text" 
                          placeholder="e.g. Java, Web Development, UI/UX"
                          className="w-full rounded-xl border border-border bg-surface text-sm font-normal text-text placeholder:text-muted px-4 py-2.5 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 min-h-[44px] transition-all"
                          value={signUpTeaches}
                          onChange={(e) => setSignUpTeaches(e.target.value)}
                        />
                      </div>

                      <div className="space-y-2">
                        <div className="flex justify-between items-center">
                          <label htmlFor="signup-base-rate" className="block text-xs font-semibold text-text">Base Rate (1-on-1 Private Session)</label>
                          <span className="text-xs text-primary-text font-semibold bg-primary/10 px-2 py-0.5 rounded">₹ / Hour</span>
                        </div>
                        <div className="relative">
                          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-muted text-sm">₹</span>
                          <input 
                            id="signup-base-rate"
                            type="number" 
                            min={1}
                            max={100000}
                            step={1}
                            placeholder="e.g. 499"
                            className={`w-full pl-8 pr-4 py-2.5 rounded-xl border ${!isValidPrice(signUpHourlyRate) ? 'border-danger' : 'border-border'} bg-surface text-sm font-semibold text-text placeholder:text-muted focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 min-h-[44px] transition-all`}
                            value={signUpHourlyRate}
                            onChange={(e) => handleBaseRateChange(e.target.value)}
                            onInvalid={(e) => e.preventDefault()}
                          />
                        </div>
                        {!isValidPrice(signUpHourlyRate) && (
                          <p className="text-danger text-xs font-semibold mt-1 flex items-center gap-1">
                            <span className="material-symbols-outlined text-xs">error</span>
                            <span>Enter a whole amount of ₹1 or more</span>
                          </p>
                        )}
                        <div className="flex gap-2 pt-0.5">
                          {[299, 499, 799, 999].map(rate => (
                            <button
                              key={rate}
                              type="button"
                              onClick={() => handleBaseRateChange(rate)}
                              className={`px-2.5 py-1 text-xs font-semibold rounded-lg border transition-all min-h-[36px] ${signUpHourlyRate === rate ? 'bg-primary text-on-primary border-primary' : 'bg-surface-2 border-border text-muted hover:text-text'}`}
                            >
                              ₹{rate}/hr
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Custom Batch Pricing for All 5 Cohort Formats */}
                      <div className="space-y-2 pt-2 border-t border-border">
                        <div className="flex justify-between items-center">
                          <label className="block text-xs font-semibold text-text flex items-center gap-1">
                            <span className="material-symbols-outlined text-sm text-primary">groups</span>
                            <span>Batch Pricing (Price per Student / Hour)</span>
                          </label>
                          <span className="text-xs text-primary font-semibold bg-primary/10 px-2 py-0.5 rounded">Customizable</span>
                        </div>
                        <p className="text-xs text-muted">Specify how much each student pays per seat. Your total earnings per hour are shown for each batch size:</p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {[
                            { cap: 1, label: '1-on-1 Lecture', icon: 'person' },
                            { cap: 2, label: 'Duo Study', icon: 'group' },
                            { cap: 3, label: 'Trio Batch', icon: 'groups' },
                            { cap: 4, label: 'Small Cohort', icon: 'diversity_3' },
                            { cap: 5, label: 'Masterclass Batch', icon: 'school' },
                          ].map(tier => {
                            const defaultPrice = calculateBatchPricing(Number(signUpHourlyRate) || 499)[tier.cap];
                            const seatPrice = signUpBatchPricing[tier.cap] !== undefined ? signUpBatchPricing[tier.cap] : defaultPrice;
                            const totalEarnings = isValidPrice(seatPrice) ? Number(seatPrice) * tier.cap : 0;
                            const isTierValid = isValidPrice(seatPrice);
                            return (
                              <div key={tier.cap} className={`p-2.5 rounded-xl border bg-surface-2 border-border ${tier.cap === 5 ? 'sm:col-span-2' : ''}`}>
                                <div className="flex items-center justify-between mb-1">
                                  <span className="text-xs font-semibold text-text flex items-center gap-1">
                                    <span className="material-symbols-outlined text-sm text-primary">{tier.icon}</span>
                                    {tier.label}
                                  </span>
                                  <span className="text-xs font-bold text-primary">
                                    Earns ₹{totalEarnings}/hr
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <div className="relative flex-1">
                                    <span className="absolute left-2.5 top-1.5 font-bold text-muted text-xs">₹</span>
                                    <input 
                                      type="number" 
                                      min={1}
                                      max={100000}
                                      step={1}
                                      value={seatPrice}
                                      onChange={(e) => {
                                        const raw = e.target.value;
                                        const val = raw === '' ? ('' as any) : Number(raw);
                                        setSignUpBatchPricing(prev => ({ ...prev, [tier.cap]: val }));
                                        if (tier.cap === 1 && isValidPrice(val)) setSignUpHourlyRate(Number(val));
                                      }}
                                      onInvalid={(e) => e.preventDefault()}
                                      className={`w-full pl-6 pr-2 py-1.5 rounded-lg border ${!isTierValid ? 'border-danger' : 'border-border'} bg-surface text-xs font-semibold text-text outline-none focus:border-primary`}
                                    />
                                  </div>
                                  <span className="text-xs font-medium text-muted whitespace-nowrap">/ student</span>
                                </div>
                                {!isTierValid && (
                                  <p className="text-danger text-xs font-semibold mt-1 flex items-center gap-0.5">
                                    <span>Enter a whole amount of ₹1 or more</span>
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Teacher Verification & UPI Details (Optional) */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-border">
                        <div className="space-y-1">
                          <label htmlFor="signup-upi" className="block text-xs font-semibold text-text">Personal UPI ID (VPA)</label>
                          <input
                            id="signup-upi"
                            type="text"
                            placeholder="e.g. yourname@okhdfcbank"
                            value={signUpUpiId}
                            onChange={(e) => setSignUpUpiId(e.target.value)}
                            className="w-full rounded-xl border border-border bg-surface text-xs font-mono font-normal text-text px-3 py-2 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 min-h-[40px]"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="signup-official-id" className="block text-xs font-semibold text-text">College / Faculty ID (Optional)</label>
                          <input
                            id="signup-official-id"
                            type="text"
                            placeholder="e.g. 2024-CS-0941"
                            value={signUpOfficialId}
                            onChange={(e) => setSignUpOfficialId(e.target.value)}
                            className="w-full rounded-xl border border-border bg-surface text-xs font-normal text-text px-3 py-2 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 min-h-[40px]"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  {(signUpRole === 'student' || signUpRole === 'both') && (
                    <div className="space-y-1.5">
                      <label htmlFor="signup-learns" className="block text-xs font-semibold text-text">Skills you want to Learn (comma-separated)</label>
                      <input 
                        id="signup-learns"
                        type="text" 
                        placeholder="e.g. Python, SQL Database, React"
                        className="w-full rounded-xl border border-border bg-surface text-sm font-normal text-text placeholder:text-muted px-4 py-2.5 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 min-h-[44px] transition-all"
                        value={signUpLearns}
                        onChange={(e) => setSignUpLearns(e.target.value)}
                      />
                    </div>
                  )}

                  <div className="pt-2">
                    <Button 
                      type="submit"
                      className="w-full py-2.5 font-semibold text-sm rounded-xl text-on-primary bg-primary hover:bg-primary-hover min-h-[44px] transition-all" 
                      variant="primary"
                      disabled={signUpLoading}
                    >
                      {signUpLoading ? 'Creating Account...' : 'Create Account & Start Learning'}
                    </Button>
                  </div>
                </>
              )}
            </form>
          )}
        </div>

        {/* Trust Badges Footer */}
        <div className="flex items-center justify-center gap-4 text-xs text-muted font-normal">
          <span className="flex items-center gap-1">
            <span className="material-symbols-outlined text-sm text-primary">lock</span>
            Secure Campus Auth
          </span>
          <span>•</span>
          <span className="flex items-center gap-1">
            <span className="material-symbols-outlined text-sm text-primary">group</span>
            100% Student-to-Student
          </span>
        </div>
      </div>
      </div>

      {/* Right Column: Branded Editorial Product Showcase (Desktop Tier-1 SaaS) */}
      <div className="hidden lg:flex lg:col-span-5 xl:col-span-6 flex-col justify-between p-10 xl:p-14 bg-gradient-to-br from-[#022318] via-[#090A10] to-[#0D101D] text-white border-l border-white/[0.08] relative overflow-hidden">
        {/* Ambient background glows */}
        <div className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-emerald-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 w-96 h-96 rounded-full bg-amber-500/15 blur-3xl" />

        {/* Top: Brand Mark & Tagline */}
        <div className="relative z-10 space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold uppercase tracking-wider">
            <span className="material-symbols-outlined text-sm">verified</span>
            Peer-to-Peer Campus Network
          </div>
          <h2 className="text-2xl xl:text-3xl font-extrabold text-white tracking-tight leading-snug">
            Exchange skills 1-for-1. Master difficult concepts together.
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed max-w-lg">
            Mindroot connects verified students across campus for interactive live WebRTC lectures. Learn calculus, system design, or Python with ₹0 upfront seat risk.
          </p>
        </div>

        {/* Center: Live Platform Metrics Trio */}
        <div className="relative z-10 grid grid-cols-3 gap-3 my-8">
          <div className="p-4 rounded-xl bg-white/[0.05] border border-white/[0.1] backdrop-blur-sm space-y-1">
            <div className="text-2xl font-black text-emerald-400">450+</div>
            <div className="text-xs font-semibold text-slate-300">Sessions Held</div>
          </div>
          <div className="p-4 rounded-xl bg-white/[0.05] border border-white/[0.1] backdrop-blur-sm space-y-1">
            <div className="text-2xl font-black text-amber-400">₹0</div>
            <div className="text-xs font-semibold text-slate-300">Upfront Risk</div>
          </div>
          <div className="p-4 rounded-xl bg-white/[0.05] border border-white/[0.1] backdrop-blur-sm space-y-1">
            <div className="text-2xl font-black text-emerald-400">4.95★</div>
            <div className="text-xs font-semibold text-slate-300">Peer Trust</div>
          </div>
        </div>

        {/* Bottom: Authentic Student Testimonial Quote */}
        <div className="relative z-10 p-5 rounded-2xl bg-white/[0.04] border border-white/[0.08] backdrop-blur-md space-y-3">
          <div className="flex items-center gap-1 text-amber-400">
            <span className="material-symbols-outlined text-sm">star</span>
            <span className="material-symbols-outlined text-sm">star</span>
            <span className="material-symbols-outlined text-sm">star</span>
            <span className="material-symbols-outlined text-sm">star</span>
            <span className="material-symbols-outlined text-sm">star</span>
          </div>
          <p className="text-xs text-slate-200 italic leading-relaxed">
            "Saved 12 hours studying compiler design for my midterms with a campus senior. The live WebRTC collaborative whiteboard made data structures click immediately."
          </p>
          <div className="flex items-center gap-2.5 pt-1">
            <img src="https://i.pravatar.cc/150?img=33" alt="Student avatar" className="w-8 h-8 rounded-full border border-white/20 object-cover" />
            <div>
              <div className="text-xs font-bold text-white">Aarav S.</div>
              <div className="text-xs text-slate-300">Computer Science • Batch of '25</div>
            </div>
          </div>
        </div>
      </div>

      {/* New Google User Onboarding Modal */}
      {showNewUserModal && pendingUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="onboarding-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
        >
          <div className="bg-surface border border-border text-text rounded-2xl p-6 max-w-md w-full max-h-[90dvh] overflow-y-auto shadow-lg space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3">
              <img
                src={pendingUser.avatar || 'https://lh3.googleusercontent.com/a/default-user=s120-c'}
                alt={pendingUser.name}
                className="w-10 h-10 rounded-full border border-border object-cover shrink-0"
              />
              <div className="min-w-0 flex-1">
                <h2 id="onboarding-modal-title" className="text-sm font-semibold text-text truncate">Welcome, {pendingUser.name}!</h2>
                <p className="text-xs text-muted">Configure your peer learning profile</p>
              </div>
            </div>

            {onboardError && (
              <div role="alert" className="bg-danger/10 border border-danger/20 text-danger rounded-xl p-3 text-xs font-semibold flex items-center gap-2">
                <span className="material-symbols-outlined text-base shrink-0" aria-hidden="true">error</span>
                <span>{onboardError}</span>
              </div>
            )}

            <form onSubmit={handleOnboardingSubmit} noValidate className="space-y-3.5">
              <div className="space-y-1.5">
                <span id="onboard-role-label" className="block text-xs font-semibold text-text">Your Role</span>
                <div role="group" aria-labelledby="onboard-role-label" className="grid grid-cols-3 gap-2">
                  {[
                    { key: 'student', label: 'Student' },
                    { key: 'teacher', label: 'Teacher' },
                    { key: 'both', label: 'Both' }
                  ].map(r => (
                    <button
                      key={r.key}
                      type="button"
                      onClick={() => setOnboardRole(r.key as any)}
                      className={`py-2 px-3 rounded-xl border text-center text-xs font-semibold transition-all min-h-[40px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                        onboardRole === r.key
                          ? 'border-primary bg-primary/10 text-primary-text font-bold'
                          : 'border-border bg-surface-2 text-muted hover:text-text'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              {(onboardRole === 'teacher' || onboardRole === 'both') && (
                <>
                  <div className="space-y-1">
                    <label htmlFor="onboard-teaches" className="block text-xs font-semibold text-text">Skills you can Teach</label>
                    <input
                      id="onboard-teaches"
                      type="text"
                      value={onboardTeaches}
                      onChange={(e) => setOnboardTeaches(e.target.value)}
                      className="w-full rounded-xl border border-border bg-surface text-xs font-normal text-text p-2.5 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 min-h-[40px]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="onboard-rate" className="block text-xs font-semibold text-text">Base Mentoring Rate (1-on-1 ₹/Hour)</label>
                    <input
                      id="onboard-rate"
                      type="number"
                      min={1}
                      max={100000}
                      step={1}
                      value={onboardHourlyRate}
                      onChange={(e) => handleBaseRateChange(e.target.value, true)}
                      onInvalid={(e) => e.preventDefault()}
                      className={`w-full rounded-xl border ${!isValidPrice(onboardHourlyRate) ? 'border-danger' : 'border-border'} bg-surface text-xs font-semibold text-text p-2.5 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 min-h-[40px]`}
                    />
                    {!isValidPrice(onboardHourlyRate) && (
                      <p className="text-danger text-xs font-semibold mt-1 flex items-center gap-1">
                        <span className="material-symbols-outlined text-xs">error</span>
                        <span>Enter a whole amount of ₹1 or more</span>
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <label className="block text-xs font-semibold text-text flex items-center justify-between">
                      <span>Batch Pricing (Per Student):</span>
                      <span className="text-xs text-primary font-bold">All 5 Batches</span>
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        { cap: 1, label: '1-on-1', icon: 'person' },
                        { cap: 2, label: 'Duo (2)', icon: 'group' },
                        { cap: 3, label: 'Trio (3)', icon: 'groups' },
                        { cap: 4, label: 'Cohort (4)', icon: 'diversity_3' },
                        { cap: 5, label: 'Masterclass (5)', icon: 'school' }
                      ].map(tier => {
                        const defaultPrice = calculateBatchPricing(Number(onboardHourlyRate) || 499)[tier.cap];
                        const seatPrice = onboardBatchPricing[tier.cap] !== undefined ? onboardBatchPricing[tier.cap] : defaultPrice;
                        const totalEarnings = isValidPrice(seatPrice) ? Number(seatPrice) * tier.cap : 0;
                        const isTierValid = isValidPrice(seatPrice);
                        return (
                          <div key={tier.cap} className={`p-2 rounded-xl border bg-surface-2 ${tier.cap === 5 ? 'col-span-2' : ''} ${!isTierValid ? 'border-danger' : 'border-border'}`}>
                            <div className="flex justify-between items-center text-xs font-semibold mb-1">
                              <span className="flex items-center gap-0.5 text-text">
                                <span className="material-symbols-outlined text-xs text-primary">{tier.icon}</span>
                                {tier.label}
                              </span>
                              <span className="text-primary font-bold">₹{totalEarnings}/hr</span>
                            </div>
                            <div className="relative">
                              <span className="absolute left-2 top-1 text-xs font-bold text-muted">₹</span>
                              <input 
                                type="number" 
                                min={1}
                                max={100000}
                                step={1}
                                value={seatPrice}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  const val = raw === '' ? ('' as any) : Number(raw);
                                  setOnboardBatchPricing(prev => ({ ...prev, [tier.cap]: val }));
                                  if (tier.cap === 1 && isValidPrice(val)) setOnboardHourlyRate(Number(val));
                                }}
                                onInvalid={(e) => e.preventDefault()}
                                className="w-full pl-5 pr-1 py-1 text-xs font-semibold rounded border border-border bg-surface text-text outline-none focus:border-primary"
                              />
                            </div>
                            {!isTierValid && (
                              <p className="text-danger text-xs font-semibold mt-1 flex items-center gap-0.5">
                                <span>Enter a whole amount of ₹1 or more</span>
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Onboard UPI & Official ID */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-border">
                    <div className="space-y-1">
                      <label htmlFor="onboard-upi" className="block text-xs font-semibold text-text">Personal UPI ID (VPA)</label>
                      <input
                        id="onboard-upi"
                        type="text"
                        placeholder="e.g. name@okhdfcbank"
                        value={onboardUpiId}
                        onChange={(e) => setOnboardUpiId(e.target.value)}
                        className="w-full rounded-xl border border-border bg-surface text-xs font-mono font-normal text-text p-2 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 min-h-[40px]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="onboard-official-id" className="block text-xs font-semibold text-text">College / Faculty ID (Optional)</label>
                      <input
                        id="onboard-official-id"
                        type="text"
                        placeholder="e.g. 2024-CS-0941"
                        value={onboardOfficialId}
                        onChange={(e) => setOnboardOfficialId(e.target.value)}
                        className="w-full rounded-xl border border-border bg-surface text-xs font-normal text-text p-2 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 min-h-[40px]"
                      />
                    </div>
                  </div>
                </>
              )}

              {(onboardRole === 'student' || onboardRole === 'both') && (
                <div className="space-y-1">
                  <label htmlFor="onboard-learns" className="block text-xs font-semibold text-text">Skills you want to Learn</label>
                  <input
                    id="onboard-learns"
                    type="text"
                    value={onboardLearns}
                    onChange={(e) => setOnboardLearns(e.target.value)}
                    className="w-full rounded-xl border border-border bg-surface text-xs font-normal text-text p-2.5 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 min-h-[40px]"
                  />
                </div>
              )}

              <Button
                type="submit"
                className="w-full py-2.5 font-semibold text-xs rounded-xl shadow-sm min-h-[40px]"
                variant="primary"
              >
                Complete Setup
              </Button>
              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => {
                    if (pendingUser?.email) {
                      localStorage.setItem(`mindroot_onboarded_${pendingUser.email.toLowerCase().trim()}`, 'true');
                    }
                    setShowNewUserModal(false);
                    navigate(pendingUser?.role === 'teacher' ? '/teacher' : '/dashboard');
                  }}
                  className="text-xs text-muted hover:text-text font-normal underline transition-colors cursor-pointer"
                >
                  Skip for now — explore platform first
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default Login;
