import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getBackendUrl } from '../lib/env';

export default function ForgotPassword() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }

    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      const res = await fetch(`${getBackendUrl()}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to request password reset.');
      }

      setMessage(data.message || 'If an account exists with that email address, a password reset link has been sent.');
    } catch (err: any) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-bg text-text flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center space-y-2">
        <div className="inline-flex items-center justify-center h-12 w-12 rounded-2xl bg-primary-tint text-primary-text border border-primary/20 shadow-xs">
          <span className="material-symbols-outlined text-2xl" aria-hidden="true">lock_reset</span>
        </div>
        <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-text">Reset your password</h1>
        <p className="text-xs text-muted max-w-xs mx-auto leading-relaxed">
          Enter your registered email address and we will send you a link to reset your password.
        </p>
      </div>

      <div className="mt-6 sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-surface border border-border rounded-2xl p-6 sm:p-8 shadow-xs">
          {message ? (
            <div className="space-y-4 text-center">
              <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-primary-tint text-primary-text border border-primary/20">
                <span className="material-symbols-outlined text-xl" aria-hidden="true">mark_email_read</span>
              </div>
              <div className="bg-primary-tint/40 border border-primary/20 text-primary-text rounded-xl p-3.5 text-xs font-semibold leading-relaxed">
                {message}
              </div>
              <p className="text-xs text-muted font-normal">
                Check your inbox and spam folder. The reset link expires in 60 minutes.
              </p>
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="w-full mt-2 py-2.5 px-4 min-h-[44px] bg-surface-2 hover:bg-surface-2/80 text-text border border-border rounded-xl text-xs font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Back to Sign In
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
                <label htmlFor="forgot-email" className="block text-xs font-semibold text-text">Email Address</label>
                <div className="relative">
                  <span className="material-symbols-outlined absolute left-3 top-2.5 text-muted text-lg" aria-hidden="true">mail</span>
                  <input
                    id="forgot-email"
                    type="email"
                    required
                    placeholder="alex@example.com"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    className="w-full pl-9 pr-3.5 py-2.5 min-h-[44px] bg-surface rounded-xl border border-border text-sm sm:text-xs font-medium text-text placeholder:text-muted focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/40 transition-all"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-primary hover:bg-primary-hover text-on-primary rounded-xl text-xs font-bold shadow-xs flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
              >
                {loading ? (
                  <>
                    <span className="material-symbols-outlined text-sm animate-spin">progress_activity</span>
                    <span>Sending Reset Link...</span>
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined text-base">send</span>
                    <span>Send Reset Link</span>
                  </>
                )}
              </button>

              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => navigate('/login')}
                  className="py-2 px-3 min-h-[36px] text-xs font-medium text-muted hover:text-text transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
                >
                  ← Back to Sign In
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
