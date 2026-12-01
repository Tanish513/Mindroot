import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAppStore } from '../store/useAppStore';
import { getBackendUrl } from '../lib/env';

export default function VerifyEmail() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const { currentUser, setCurrentUser } = useAppStore();

  const [loading, setLoading] = useState(true);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }

    const verifyToken = async () => {
      try {
        const res = await fetch(`${getBackendUrl()}/api/auth/verify-email`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token })
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Failed to verify email.');
        }

        setSuccess(true);
        if (currentUser) {
          setCurrentUser({ ...currentUser, emailVerified: true });
        }
      } catch (err: any) {
        setError(err.message || 'Invalid or expired verification token.');
      } finally {
        setLoading(false);
      }
    };

    verifyToken();
  }, [token]);

  return (
    <div className="min-h-dvh bg-bg text-text flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md">
        <div className="bg-surface border border-border rounded-2xl p-6 sm:p-8 shadow-xs text-center">
          {loading ? (
            <div className="space-y-3 py-6">
              <span className="material-symbols-outlined text-3xl text-primary animate-spin" aria-hidden="true">progress_activity</span>
              <h1 className="text-base font-bold text-text">Verifying Email Address...</h1>
              <p className="text-xs text-muted font-normal">Please wait while we confirm your email token.</p>
            </div>
          ) : success ? (
            <div className="space-y-4 py-2">
              <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-primary-tint text-primary-text border border-primary/20">
                <span className="material-symbols-outlined text-2xl" aria-hidden="true">verified</span>
              </div>
              <h1 className="text-xl font-bold text-text tracking-tight">Email Verified!</h1>
              <p className="text-xs text-muted leading-relaxed">
                Your email address has been successfully confirmed. You now have full access to session bookings, mentor withdrawals, and peer matching!
              </p>
              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="w-full mt-2 py-2.5 px-4 bg-primary hover:bg-primary-hover text-on-primary rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Continue to Dashboard
              </button>
            </div>
          ) : !token ? (
            <div className="space-y-4 py-2" data-testid="verify-email-no-token">
              <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-primary-tint text-primary-text border border-primary/20">
                <span className="material-symbols-outlined text-2xl" aria-hidden="true">mark_email_unread</span>
              </div>
              <h1 className="text-xl font-bold text-text tracking-tight">Email Verification Link Required</h1>
              <p className="text-xs text-muted leading-relaxed">
                It looks like you arrived here without a verification token. To verify your email address, please click the link sent to your registered email inbox.
              </p>
              <p className="text-xs text-muted leading-relaxed">
                If you haven't received an email yet, please check your spam folder or sign in to your dashboard to request a new link.
              </p>
              <div className="pt-2">
                <button
                  type="button"
                  data-testid="return-home-btn"
                  onClick={() => navigate('/')}
                  className="w-full py-2.5 px-4 bg-primary hover:bg-primary-hover text-on-primary rounded-xl text-xs font-bold shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <span className="material-symbols-outlined text-base" aria-hidden="true">home</span>
                  <span>Return Home</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 py-2" data-testid="verify-email-failed">
              <div className="inline-flex items-center justify-center h-12 w-12 rounded-full bg-danger/10 text-danger border border-danger/20">
                <span className="material-symbols-outlined text-2xl" aria-hidden="true">gpp_maybe</span>
              </div>
              <h1 className="text-xl font-bold text-text tracking-tight">Verification Failed</h1>
              <div role="alert" className="bg-danger/10 border border-danger/20 text-danger rounded-xl p-3 text-xs font-semibold">
                {error || 'Invalid or expired verification token.'}
              </div>
              <p className="text-xs text-muted leading-relaxed">
                The link may have expired (24h limit) or already been used. You can request a new verification email from your dashboard.
              </p>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => navigate('/login')}
                  className="flex-1 py-2.5 px-3 min-h-[44px] bg-surface hover:bg-surface-2 text-text border border-border rounded-xl text-xs font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/dashboard')}
                  className="flex-1 py-2.5 px-3 min-h-[44px] bg-primary hover:bg-primary-hover text-on-primary rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  Go to Dashboard
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
