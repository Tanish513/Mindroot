import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getBackendUrl } from '../lib/env';

export default function ResetPassword() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setError('Missing or invalid password reset token.');
      return;
    }
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`${getBackendUrl()}/api/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to reset password.');
      }

      setSuccess(true);
      setTimeout(() => {
        navigate('/login');
      }, 2500);
    } catch (err: any) {
      setError(err.message || 'Failed to reset password. Token may be expired.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-bg text-text flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center space-y-2">
        <div className="inline-flex items-center justify-center h-12 w-12 rounded-2xl bg-primary-tint text-primary-text border border-primary/20 shadow-xs">
          <span className="material-symbols-outlined text-2xl" aria-hidden="true">key</span>
        </div>
        <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-text">Set new password</h1>
        <p className="text-xs text-muted max-w-xs mx-auto leading-relaxed">
          Please enter your new password below. It must be at least 6 characters.
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-surface border border-border rounded-2xl p-6 sm:p-8 shadow-xs">
          {success ? (
            <div className="space-y-4 text-center">
              <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-primary-tint text-primary-text border border-primary/20">
                <span className="material-symbols-outlined text-2xl" aria-hidden="true">check_circle</span>
              </div>
              <h2 className="text-base font-bold text-text">Password Reset Successful!</h2>
              <p className="text-xs text-muted font-normal">
                Your password has been updated. Redirecting you to sign in...
              </p>
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="w-full mt-2 py-2.5 px-4 min-h-[44px] bg-primary hover:bg-primary-hover text-on-primary rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Sign In Now
              </button>
            </div>
          ) : !token ? (
            <div className="space-y-4 text-center">
              <div role="alert" className="bg-danger/10 text-danger border border-danger/20 rounded-xl p-3.5 text-xs font-semibold">
                Invalid or missing reset token. Please request a new password reset link.
              </div>
              <button
                type="button"
                onClick={() => navigate('/forgot-password')}
                className="w-full py-2.5 px-4 min-h-[44px] bg-primary hover:bg-primary-hover text-on-primary rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Request Password Reset
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div role="alert" className="bg-danger/10 border border-danger/20 text-danger rounded-xl p-3 text-xs font-semibold flex items-center gap-2">
                  <span className="material-symbols-outlined text-base shrink-0" aria-hidden="true">error</span>
                  <span>{error}</span>
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="reset-new-password" className="block text-xs font-semibold text-text">New Password</label>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-muted text-lg" aria-hidden="true">lock</span>
                  <input
                    id="reset-new-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    placeholder="Enter new password (min 6 chars)..."
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    className="w-full pl-9 pr-11 py-2.5 min-h-[44px] bg-surface rounded-xl border border-border text-sm sm:text-xs font-medium text-text placeholder:text-muted focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-muted hover:text-text transition-colors cursor-pointer rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <span className="material-symbols-outlined text-base">{showPassword ? 'visibility_off' : 'visibility'}</span>
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="reset-confirm-password" className="block text-xs font-semibold text-text">Confirm New Password</label>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-muted text-lg" aria-hidden="true">lock_reset</span>
                  <input
                    id="reset-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    placeholder="Re-enter new password..."
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    className="w-full pl-9 pr-10 py-2.5 min-h-[44px] bg-surface rounded-xl border border-border text-sm sm:text-xs font-medium text-text placeholder:text-muted focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 min-h-[44px] bg-primary hover:bg-primary-hover text-on-primary rounded-xl text-xs font-bold shadow-xs flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                {loading ? (
                  <>
                    <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
                    <span>Updating Password...</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-base">check</span>
                    <span>Reset Password</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
