import { useState, useEffect } from 'react';
import { api, globalSocket, getAuthItem } from '../../lib/api';

export interface UpiPaymentSession {
  id?: string;
  title?: string;
  amount?: number;
  pricePerStudent?: number;
  teacherId?: string;
  teacherName?: string;
  teacherAvatar?: string;
  teacherUpiId?: string;
}

interface UpiPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  session: UpiPaymentSession | null;
  onSuccess?: (details: { paymentId: string; utr: string; amount: number; isDemo: boolean }) => void;
}

export function UpiPaymentModal({ isOpen, onClose, session, onSuccess }: UpiPaymentModalProps) {
  const [activeTab, setActiveTab] = useState<'qr' | 'demo'>('qr');
  const [demoModeEnabled, setDemoModeEnabled] = useState(false);
  const [mentorUpi, setMentorUpi] = useState<string>('');
  const [mentorDetails, setMentorDetails] = useState<any>(null);
  const [copied, setCopied] = useState(false);
  const [utrInput, setUtrInput] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successDetails, setSuccessDetails] = useState<{
    paymentId: string;
    utr: string;
    amount: number;
    isDemo: boolean;
  } | null>(null);

  const amount = Math.max(1, Number(session?.amount || 499));
  const mentorName = session?.teacherName || 'Mentor';
  const sessionTitle = session?.title || 'Cohort Mentoring Session';

  // Check server configuration for demoMode gating
  useEffect(() => {
    if (!isOpen) return;
    api.getConfig().then((cfg) => {
      setDemoModeEnabled(Boolean(cfg?.demoMode));
      if (!cfg?.demoMode) {
        setActiveTab('qr');
      }
    }).catch(() => {
      setDemoModeEnabled(false);
      setActiveTab('qr');
    });
  }, [isOpen]);

  // Load mentor's registered UPI ID & Official Verification
  useEffect(() => {
    if (!isOpen || !session) return;
    setSuccessDetails(null);
    setUtrInput('');
    setIsSubmitting(false);
    setErrorMessage(null);

    if (session.teacherUpiId) {
      setMentorUpi(session.teacherUpiId);
    } else {
      setMentorUpi('');
    }

    if (session.teacherId) {
      api.getMentorUpi(session.teacherId).then((res) => {
        if (res && res.isConfigured && res.upiId) {
          setMentorDetails(res);
          setMentorUpi(res.upiId);
        } else {
          setMentorDetails(res || null);
          setMentorUpi('');
        }
      }).catch(() => {
        setMentorDetails(null);
        setMentorUpi('');
      });
    } else {
      setMentorDetails(null);
      setMentorUpi('');
    }
  }, [isOpen, session, mentorName]);

  if (!isOpen || !session) return null;

  const sessionAmount = Number(session?.pricePerStudent ?? session?.amount ?? amount ?? 499).toFixed(2);
  const upiUrl = mentorUpi 
    ? `upi://pay?pa=${encodeURIComponent(mentorUpi)}&pn=${encodeURIComponent(mentorDetails?.accountHolderName || mentorName)}&am=${encodeURIComponent(sessionAmount)}&cu=INR&tn=${session?.id ? encodeURIComponent('Mindroot_' + session.id) : encodeURIComponent('Mindroot: ' + sessionTitle.slice(0, 20))}`
    : '';

  const handleCopyUpi = () => {
    if (!mentorUpi) return;
    navigator.clipboard.writeText(mentorUpi);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleConfirmPayment = async (isDemo: boolean = false) => {
    setErrorMessage(null);
    if (!isDemo) {
      if (!mentorUpi) {
        setErrorMessage('Cannot submit payment: Mentor has not configured a UPI ID (VPA).');
        return;
      }
      const cleanUtr = utrInput.trim();
      if (!/^\d{12}$/.test(cleanUtr)) {
        setErrorMessage('A valid 12-digit numeric UPI reference number (UTR) is required.');
        return;
      }
    }

    setIsSubmitting(true);
    const utr = isDemo ? `DEMO_${Date.now().toString().slice(-8)}` : utrInput.trim();
    try {
      const res = await api.confirmUpiPayment({
        sessionId: session?.id,
        teacherId: session?.teacherId,
        amount,
        title: sessionTitle,
        isDemo,
        utr
      });

      // Emit live payment notification to mentor's screen
      if (session?.teacherId) {
        globalSocket.emit('payment-handshake-submitted', {
          sessionId: session?.id,
          teacherId: session.teacherId,
          studentId: getAuthItem('mindroot_user_id') || 'student-current',
          studentName: getAuthItem('mindroot_user_name') || 'Peer Learner',
          amount,
          utrNumber: utr
        });
      }

      const details = {
        paymentId: res.paymentId || (isDemo ? `pay_demo_${Date.now()}` : `pay_upi_${Date.now()}`),
        utr: res.utr || utr,
        amount,
        isDemo
      };

      setSuccessDetails(details);
      if (onSuccess) {
        onSuccess(details);
      }
    } catch (err: any) {
      console.error('Payment confirmation error:', err);
      setErrorMessage(err?.message || 'Payment confirmation failed. Please verify your UTR and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Direct Peer UPI Payment"
      onKeyDown={(e) => { if (e.key === 'Escape' && !isSubmitting) onClose(); }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in"
    >
      <div className="bg-surface border border-border rounded-3xl w-full max-w-lg max-h-[min(90dvh,720px)] pb-[env(safe-area-inset-bottom)] flex flex-col shadow-lg overflow-hidden transition-all duration-200">
        
        {/* Success / Receipt Screen */}
        {successDetails ? (
          <div className="p-4 sm:p-6 md:p-8 text-center space-y-4 sm:space-y-5 overflow-y-auto flex-1">
            <div className="inline-flex items-center justify-center h-20 w-20 rounded-full bg-primary-tint text-primary-text border border-primary/20 ring-8 ring-primary/5 animate-bounce motion-reduce:animate-none">
              <span className="material-symbols-outlined text-4xl">verified</span>
            </div>

            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-tint text-primary-text border border-primary/20 text-xs font-bold uppercase tracking-wider mb-2">
                <span className="material-symbols-outlined text-sm">check_circle</span>
                {successDetails.isDemo ? 'Demo Payment Verified' : 'Real UPI Payment Submitted'}
              </div>
              <h2 className="text-2xl font-black text-text">Payment Submitted!</h2>
              <p className="text-xs text-muted font-medium mt-1">
                Your live interactive classroom and mentor session have been officially unlocked.
              </p>
            </div>

            {/* Provisional Access Assurance Banner */}
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-primary-tint border border-primary/25 text-primary-text text-xs font-semibold text-left">
              <span className="material-symbols-outlined text-lg shrink-0 mt-0.5">bolt</span>
              <div>
                <p className="font-bold">Instant Provisional Access Granted!</p>
                <p className="text-xs opacity-90 mt-0.5 font-normal">
                  Your classroom link is active now. The mentor has been alerted to acknowledge your UPI payment ({successDetails.utr}).
                </p>
              </div>
            </div>

            {/* Receipt Summary Card */}
            <div className="bg-surface-2 border border-border rounded-2xl p-4 text-left space-y-3">
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted font-semibold">Session Topic</span>
                <span className="text-text font-bold truncate max-w-[200px]">{sessionTitle}</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted font-semibold">Mentor / Teacher</span>
                <span className="text-text font-bold">{mentorName}</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted font-semibold">Amount Paid</span>
                <span className="text-primary-text font-black text-sm">₹{successDetails.amount}</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted font-semibold">Payment Method</span>
                <span className="text-text font-bold">{successDetails.isDemo ? 'Instant Demo Mode' : 'Direct UPI Transfer'}</span>
              </div>
              <div className="flex justify-between items-center text-xs border-t border-border pt-2">
                <span className="text-muted font-semibold">Ref / UTR</span>
                <span className="text-primary-text font-mono text-xs font-bold">{successDetails.utr}</span>
              </div>
            </div>

            {/* Platform Rewards Badge */}
            <div className="flex items-center justify-center gap-2 p-3 rounded-xl bg-accent-tint border border-accent/20 text-accent-text text-xs font-bold">
              <span className="material-symbols-outlined text-base">stars</span>
              <span>+50 Mindroot Reward Points earned for this on-platform session!</span>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-3.5 px-4 bg-primary hover:bg-primary-hover text-on-primary rounded-xl text-xs font-extrabold shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Continue to Classroom &amp; Schedule</span>
              <span className="material-symbols-outlined text-base">arrow_forward</span>
            </button>
          </div>
        ) : (
          <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
            {/* Header */}
            <div className="p-4 sm:p-6 border-b border-border flex items-start justify-between shrink-0">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-primary-tint text-primary-text border border-primary/20 text-xs font-bold mb-2">
                  <span className="material-symbols-outlined text-xs">lock</span>
                  <span>Mindroot Guaranteed Peer Settlement</span>
                </div>
                <h2 className="text-lg font-black text-text">Pay Mentor: {mentorName}</h2>
                <p className="text-xs text-muted truncate max-w-sm mt-0.5">
                  {sessionTitle}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close payment modal"
                onClick={onClose}
                className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center text-muted hover:text-text hover:bg-surface-2 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-lg">close</span>
              </button>
            </div>

            {/* Price Banner */}
            <div className="bg-surface-2 px-4 sm:px-6 py-3 sm:py-3.5 border-b border-border flex items-center justify-between shrink-0">
              <span className="text-xs font-bold text-muted">Total Amount Due</span>
              <div className="flex items-baseline gap-1">
                <span className="text-xs text-muted font-bold">INR</span>
                <span className="text-2xl font-black text-primary">₹{amount}</span>
              </div>
            </div>

            {/* Mode Switcher Tabs — Only rendered if server has demoMode enabled */}
            {demoModeEnabled && (
              <div className="grid grid-cols-2 p-3 gap-2 bg-surface-2 border-b border-border shrink-0">
                <button
                  onClick={() => setActiveTab('qr')}
                  className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                    activeTab === 'qr'
                      ? 'bg-primary text-on-primary shadow-sm'
                      : 'bg-surface hover:bg-surface-2 text-muted'
                  }`}
                >
                  <span className="material-symbols-outlined text-base">qr_code_2</span>
                  <span>Direct UPI QR</span>
                </button>
                <button
                  onClick={() => setActiveTab('demo')}
                  className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                    activeTab === 'demo'
                      ? 'bg-primary text-on-primary shadow-sm'
                      : 'bg-surface hover:bg-surface-2 text-muted'
                  }`}
                >
                  <span className="material-symbols-outlined text-base">bolt</span>
                  <span>Quick Demo Pay (1-Click)</span>
                </button>
              </div>
            )}

            {/* Content Body */}
            <div className="p-4 sm:p-6 overflow-y-auto flex-1 min-h-0">
              {activeTab === 'qr' ? (
                <div className="space-y-4">
                  {/* Error Alert if any */}
                  {errorMessage && (
                    <div className="p-3 bg-danger/10 border border-danger/30 rounded-2xl text-xs text-danger flex items-start gap-2 animate-fade-in">
                      <span className="material-symbols-outlined text-base shrink-0 mt-0.5">error</span>
                      <span>{errorMessage}</span>
                    </div>
                  )}

                  {!mentorUpi ? (
                    /* Mentor has not registered a VPA */
                    <div className="p-5 rounded-2xl bg-accent-tint border border-accent/30 text-accent-text space-y-3">
                      <div className="flex items-start gap-3">
                        <span className="material-symbols-outlined text-2xl shrink-0 mt-0.5 text-accent">warning</span>
                        <div>
                          <h4 className="font-extrabold text-sm text-text">Direct UPI Payout Not Configured</h4>
                          <p className="text-xs text-muted mt-1 leading-relaxed">
                            This mentor (<strong>{mentorName}</strong>) has not yet registered a valid UPI payout address (VPA). Direct peer UPI transfers cannot be processed for this session.
                          </p>
                          <div className="mt-3 p-3 bg-surface-2 rounded-xl border border-border text-xs text-text space-y-1">
                            <p className="font-bold">Alternative Options:</p>
                            <ul className="list-disc list-inside space-y-0.5 text-muted">
                              <li>Book using <strong>Skill Tokens</strong> (1 token per hour).</li>
                              <li>Propose a zero-fee reciprocal <strong>Skill Swap</strong>.</li>
                              <li>Message the mentor to set up their UPI ID in their Profile.</li>
                            </ul>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Official Teacher ID Verification Trust Badge */}
                      {mentorDetails?.isIdVerified && (
                        <div className="flex items-center justify-between p-3 bg-primary-tint border border-primary/30 rounded-2xl text-xs animate-fade-in">
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-xl bg-primary-tint text-primary-text border border-primary/20 flex items-center justify-center font-bold">
                              <span className="material-symbols-outlined text-lg">verified_user</span>
                            </div>
                            <div>
                              <p className="font-extrabold text-primary-text flex items-center gap-1">
                                <span>Official Verified Mentor</span>
                                <span className="text-xs px-1.5 py-0.5 rounded bg-primary text-on-primary uppercase">ID Checked</span>
                              </p>
                              <p className="text-xs text-muted font-medium">
                                {mentorDetails.officialIdType === 'college_id' ? 'University Student ID Confirmed' :
                                 mentorDetails.officialIdType === 'faculty_id' ? 'Faculty / Professor ID Confirmed' :
                                 mentorDetails.officialIdType === 'govt_id' ? 'Government Photo ID Confirmed' :
                                 'Official Academic / Identity Credentials Verified'}
                              </p>
                            </div>
                          </div>
                          <span className="material-symbols-outlined text-primary-text text-xl">shield</span>
                        </div>
                      )}

                      {/* Conditional Payment Display: Official Mentor QR (if uploaded) OR High-Visibility Direct UPI ID Card */}
                      {mentorDetails?.upiQrImage ? (
                        <>
                          {/* Teacher's Authentic Uploaded UPI QR Code */}
                          <div className="flex flex-col items-center justify-center p-4 bg-white rounded-2xl border border-border shadow-inner">
                            <div className="flex flex-col items-center space-y-2">
                              <div className="relative group">
                                <img
                                  src={mentorDetails.upiQrImage}
                                  alt="Teacher's Official UPI QR Code"
                                  className="w-48 h-48 object-contain rounded-xl border border-slate-200 shadow-sm"
                                />
                                <div className="absolute top-2 right-2 bg-primary text-on-primary text-xs font-black px-2 py-0.5 rounded-md shadow uppercase tracking-wide flex items-center gap-1">
                                  <span className="material-symbols-outlined text-xs">verified</span>
                                  Teacher's Own QR
                                </div>
                              </div>
                              <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                                Official Mentor QR Code
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 mt-2 text-xs font-bold text-slate-700">
                              <span className="material-symbols-outlined text-sm text-primary">security</span>
                              <span>Scan with GPay, PhonePe, Paytm, BHIM, or Any Banking App</span>
                            </div>
                          </div>

                          {/* Mobile-Only Action Buttons for phones below md */}
                          <div className="md:hidden flex flex-col sm:flex-row gap-2 pt-1">
                            <a
                              href={upiUrl || '#'}
                              onClick={(e) => {
                                if (!mentorUpi) e.preventDefault();
                              }}
                              className={`flex-1 py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 border transition-all min-h-[44px] ${
                                mentorUpi
                                  ? 'bg-primary text-on-primary hover:bg-primary-hover shadow-xs cursor-pointer'
                                  : 'opacity-50 pointer-events-none bg-surface-2 text-muted border-border'
                              }`}
                            >
                              <span className="material-symbols-outlined text-base">open_in_new</span>
                              <span>Open UPI app</span>
                            </a>
                            <button
                              type="button"
                              onClick={handleCopyUpi}
                              disabled={!mentorUpi}
                              className="flex-1 py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 border border-border bg-surface hover:bg-surface-2 text-text transition-all min-h-[44px] cursor-pointer disabled:opacity-50"
                            >
                              <span className="material-symbols-outlined text-base">{copied ? 'check' : 'content_copy'}</span>
                              <span>{copied ? 'Copied!' : 'Copy UPI ID'}</span>
                            </button>
                          </div>

                          {/* UPI ID Copy Field with Truthful Verification Label */}
                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <span className="text-xs font-bold text-muted flex items-center gap-1.5">
                                <span>Mentor's UPI ID (VPA)</span>
                                {mentorDetails?.vpaVerified ? (
                                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-primary-tint text-primary-text border border-primary/20 text-xs font-black uppercase tracking-wider">
                                    <span className="material-symbols-outlined text-xs">verified</span>
                                    Verified
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-surface-2 text-muted border border-border text-xs font-semibold">
                                    Unverified
                                  </span>
                                )}
                              </span>
                              <span className="text-xs font-bold text-primary-text flex items-center gap-0.5">
                                <span className="material-symbols-outlined text-xs">check_circle</span>
                                QR &amp; UPI Matched
                              </span>
                            </div>
                            <div className="flex items-center gap-2">
                              <div className="flex-1 px-3 py-2 bg-surface-2 rounded-xl text-xs font-mono text-text font-semibold border border-border truncate">
                                {mentorUpi}
                              </div>
                              <button
                                type="button"
                                onClick={handleCopyUpi}
                                className="px-3 py-2 bg-surface hover:bg-primary hover:text-on-primary text-text border border-border rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-sm">{copied ? 'check' : 'content_copy'}</span>
                                <span>{copied ? 'Copied!' : 'Copy'}</span>
                              </button>
                            </div>
                          </div>

                          {/* Recipient Account Name Cross-Check Safeguard */}
                          <div className="p-3 bg-surface-2 rounded-xl border border-border text-xs space-y-1">
                            <div className="flex justify-between items-center">
                              <span className="text-muted font-medium">Payee Name</span>
                              <span className="text-text font-bold">{mentorDetails?.accountHolderName || mentorName}</span>
                            </div>
                            <p className="text-xs text-muted font-normal">
                              ⚠️ Verify in your UPI app that the recipient name matches <strong>{mentorDetails?.accountHolderName || mentorName}</strong> before completing payment.
                            </p>
                          </div>
                        </>
                      ) : (
                        /* When no custom QR code is uploaded: Clean, High-Contrast Direct UPI ID Card */
                        <div className="p-4 bg-surface rounded-2xl border border-border shadow-xs space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-muted uppercase tracking-wider flex items-center gap-1.5">
                              <span className="material-symbols-outlined text-base text-primary-text">account_balance_wallet</span>
                              Pay via Mentor's UPI ID
                            </span>
                            {mentorDetails?.vpaVerified ? (
                              <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-primary-tint text-primary-text border border-primary/20 text-xs font-bold">
                                <span className="material-symbols-outlined text-xs">verified</span>
                                Verified VPA
                              </span>
                            ) : (
                              <span className="text-xs text-muted font-medium">Verified Account</span>
                            )}
                          </div>

                          {/* Large Prominent Monospace UPI ID Display */}
                          <div className="flex items-center gap-2">
                            <div className="flex-1 px-3.5 py-2.5 bg-surface-2 rounded-xl text-sm font-mono font-bold text-text border border-border truncate select-all tracking-wide">
                              {mentorUpi}
                            </div>
                            <button
                              type="button"
                              onClick={handleCopyUpi}
                              className="px-4 py-2.5 bg-primary hover:bg-primary-hover text-on-primary rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer shrink-0"
                              title="Copy UPI ID"
                            >
                              <span className="material-symbols-outlined text-base">{copied ? 'check' : 'content_copy'}</span>
                              <span>{copied ? 'Copied!' : 'Copy'}</span>
                            </button>
                          </div>

                          {/* Payee name cross-check */}
                          <div className="flex items-center justify-between px-1 text-xs">
                            <span className="text-muted font-medium">Recipient Name:</span>
                            <span className="font-bold text-text">{mentorDetails?.accountHolderName || mentorName}</span>
                          </div>

                          {/* Mobile-Only Action Buttons for phones below md */}
                          <div className="md:hidden flex flex-col sm:flex-row gap-2 pt-1">
                            <a
                              href={upiUrl || '#'}
                              onClick={(e) => {
                                if (!mentorUpi) e.preventDefault();
                              }}
                              className={`flex-1 py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 border transition-all min-h-[44px] ${
                                mentorUpi
                                  ? 'bg-primary text-on-primary hover:bg-primary-hover shadow-xs cursor-pointer'
                                  : 'opacity-50 pointer-events-none bg-surface-2 text-muted border-border'
                              }`}
                            >
                              <span className="material-symbols-outlined text-base">open_in_new</span>
                              <span>Open UPI app</span>
                            </a>
                            <button
                              type="button"
                              onClick={handleCopyUpi}
                              disabled={!mentorUpi}
                              className="flex-1 py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 border border-border bg-surface hover:bg-surface-2 text-text transition-all min-h-[44px] cursor-pointer disabled:opacity-50"
                            >
                              <span className="material-symbols-outlined text-base">{copied ? 'check' : 'content_copy'}</span>
                              <span>{copied ? 'Copied!' : 'Copy UPI ID'}</span>
                            </button>
                          </div>

                          <div className="text-xs text-muted leading-relaxed bg-surface-2/60 p-2.5 rounded-xl border border-border/60">
                            💡 <strong>How to pay:</strong> Copy the UPI ID above, open your preferred payment app (Google Pay, PhonePe, Paytm, or BHIM), transfer <strong>₹{sessionAmount}</strong>, and enter the 12-digit UPI reference number (UTR) below.
                          </div>
                        </div>
                      )}

                      

                      {/* Mandatory 12-Digit UTR Input */}
                      <div className="border-t border-border pt-3 space-y-1.5">
                        <div className="flex justify-between items-center">
                          <label htmlFor="upi-utr-input" className="text-xs font-bold text-muted">
                            12-Digit UPI Reference Number (UTR) <span className="text-danger">*</span>
                          </label>
                          <span className={`text-xs font-mono ${utrInput.length === 12 ? 'text-primary-text font-bold' : 'text-muted'}`}>
                            {utrInput.length} / 12 digits
                          </span>
                        </div>
                        <input
                          id="upi-utr-input"
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          maxLength={12}
                          placeholder="e.g. 489218201948"
                          value={utrInput}
                          onChange={(e) => {
                            const val = e.target.value.replace(/[^0-9]/g, '');
                            setUtrInput(val);
                          }}
                          className="w-full px-3 py-2.5 bg-surface-2 rounded-xl text-base md:text-xs font-mono text-text border border-border focus:outline-none focus:ring-2 focus:ring-primary/40 min-h-[44px]"
                        />
                        {utrInput.length > 0 && utrInput.length < 12 && (
                          <p className="text-xs text-accent-text font-medium">
                            UTR must be exactly 12 numeric digits from your bank SMS or payment receipt.
                          </p>
                        )}
                      </div>
                    </>
                  )}
                </div>
              ) : (
                /* Demo Mode Tab */
                <div className="space-y-4 py-2">
                  <div className="p-4 rounded-2xl bg-primary-tint border border-primary/20 text-left space-y-2">
                    <div className="flex items-center gap-2 text-primary-text font-black text-sm">
                      <span className="material-symbols-outlined text-lg">bolt</span>
                      <span>Instant Hackathon Demo Mode</span>
                    </div>
                    <p className="text-xs text-muted leading-relaxed">
                      Evaluate the complete Mindroot payment and session unlocking flow instantly. No real bank accounts or payment credentials are required!
                    </p>
                  </div>

                  <div className="bg-surface-2 border border-border rounded-2xl p-4 text-left space-y-2.5 text-xs">
                    <div className="flex items-center gap-2 text-text font-bold">
                      <span className="material-symbols-outlined text-base text-primary-text">check_circle</span>
                      <span>Instantly generates a verified receipt</span>
                    </div>
                    <div className="flex items-center gap-2 text-text font-bold">
                      <span className="material-symbols-outlined text-base text-primary-text">check_circle</span>
                      <span>Credits ₹{amount} directly to mentor's wallet</span>
                    </div>
                    <div className="flex items-center gap-2 text-text font-bold">
                      <span className="material-symbols-outlined text-base text-primary-text">check_circle</span>
                      <span>Sends real-time Socket.io handshake to mentor's screen</span>
                    </div>
                    <div className="flex items-center gap-2 text-text font-bold">
                      <span className="material-symbols-outlined text-base text-primary-text">check_circle</span>
                      <span>Unlocks Whiteboard, LiveKit Room & AI Notes</span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Sticky Modal Footer */}
            {activeTab === 'qr' && mentorUpi && (
              <div className="p-4 border-t border-border bg-surface shrink-0">
                <button
                  type="button"
                  onClick={() => handleConfirmPayment(false)}
                  disabled={isSubmitting || !mentorUpi || utrInput.length !== 12}
                  className="w-full py-3.5 px-4 bg-primary hover:bg-primary-hover disabled:opacity-50 text-on-primary rounded-xl text-xs font-extrabold shadow-sm transition-all flex items-center justify-center gap-2"
                >
                  {isSubmitting ? (
                    <>
                      <span className="material-symbols-outlined text-base animate-spin">progress_activity</span>
                      <span>Confirming via Live Handshake...</span>
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-base">send_to_mobile</span>
                      <span>I Have Transferred ₹{amount} (Confirm)</span>
                    </>
                  )}
                </button>
              </div>
            )}
            {activeTab === 'demo' && (
              <div className="p-4 border-t border-border bg-surface shrink-0">
                <button
                  type="button"
                  onClick={() => handleConfirmPayment(true)}
                  disabled={isSubmitting}
                  className="w-full py-4 px-4 bg-primary hover:bg-primary-hover disabled:opacity-60 text-on-primary rounded-xl text-xs font-extrabold shadow-md transition-all flex items-center justify-center gap-2"
                >
                  {isSubmitting ? (
                    <>
                      <span className="material-symbols-outlined text-base animate-spin">progress_activity</span>
                      <span>Unlocking Classroom...</span>
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-base">flash_on</span>
                      <span>Complete Demo Payment (1-Click Instant Success)</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
}
