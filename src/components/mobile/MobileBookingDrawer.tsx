import { useState, useEffect, useMemo } from 'react';

interface MobileBookingDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  mentor: any;
  onConfirm: (mentor: any, paymentMode: 'token' | 'upi', selectedSlot?: string) => void;
}

export function MobileBookingDrawer({
  isOpen,
  onClose,
  mentor,
  onConfirm,
}: MobileBookingDrawerProps) {
  const [paymentMode, setPaymentMode] = useState<'token' | 'upi'>('token');

  const slotOptions = useMemo(() => {
    const now = new Date();
    const nextHour = new Date(now.getTime() + 60 * 60 * 1000);
    nextHour.setMinutes(0, 0, 0);
    const laterToday = new Date(nextHour.getTime() + 2 * 60 * 60 * 1000);
    const tomorrow = new Date(now);
    tomorrow.setDate(now.getDate() + 1);
    tomorrow.setHours(10, 0, 0, 0);

    return [
      `Today, ${nextHour.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} (60 min)`,
      `Today, ${laterToday.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} (60 min)`,
      `Tomorrow, 10:00 AM (60 min)`
    ];
  }, []);

  const [selectedSlot, setSelectedSlot] = useState<string>(() => slotOptions[0]);

  useEffect(() => {
    setSelectedSlot(slotOptions[0]);
  }, [mentor?.id, slotOptions]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !mentor) return null;

  const isFreeOrToken = !mentor.hourlyRate || mentor.hourlyRate === 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mobile-booking-drawer-title"
      className="fixed inset-0 z-50 flex items-end justify-center animate-in fade-in duration-200"
    >
      {/* Backdrop */}
      <div 
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity" 
        onClick={onClose}
      />

      {/* Drawer Card */}
      <div className="relative w-full max-w-lg bg-surface border-t border-border rounded-t-3xl p-5 shadow-2xl z-10 flex flex-col gap-4 animate-in slide-in-from-bottom-6 duration-200 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {/* Handle pill */}
        <div className="w-12 h-1.5 bg-border rounded-full mx-auto" />

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h2 id="mobile-booking-drawer-title" className="text-base font-black text-text tracking-tight">
              Book Mentorship Session
            </h2>
            <p className="text-xs text-muted">Reserve 1-on-1 class with verified peer</p>
          </div>
          <button 
            type="button"
            onClick={onClose}
            aria-label="Close booking drawer"
            className="min-w-[44px] min-h-[44px] rounded-full hover:bg-surface-2 flex items-center justify-center text-muted hover:text-text cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span className="material-symbols-outlined text-lg">close</span>
          </button>
        </div>

        {/* Mentor Preview Card */}
        <div className="bg-surface-2 border border-border rounded-2xl p-3.5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted">Selected Mentor</span>
            <div className="flex items-center gap-1.5">
              <img 
                src={mentor.avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=128&q=80'} 
                alt={mentor.name} 
                className="w-5 h-5 rounded-full object-cover border border-border"
              />
              <span className="text-xs font-bold text-text truncate max-w-[150px]">
                {mentor.name}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs text-muted">Rate Model</span>
            <span className="text-xs font-bold text-primary-text">
              {isFreeOrToken ? '1 Skill Token (Free Barter)' : `₹${mentor.hourlyRate}/hr or 1 Token`}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <label htmlFor="mobile-booking-slot" className="text-xs text-muted shrink-0">Preferred Slot</label>
            <select
              id="mobile-booking-slot"
              value={selectedSlot}
              onChange={(e) => setSelectedSlot(e.target.value)}
              className="text-xs font-semibold text-text bg-surface border border-border rounded-lg px-2 py-1 focus:outline-none focus:ring-2 focus:ring-primary"
            >
              {slotOptions.map((slot) => (
                <option key={slot} value={slot}>{slot}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Payment / Barter Mode Selector */}
        {!isFreeOrToken && (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-bold text-text">Payment Method</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMode('token')}
                className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  paymentMode === 'token'
                    ? 'border-primary bg-primary-tint/30 text-primary-text'
                    : 'border-border bg-surface hover:bg-surface-2 text-muted'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-base">toll</span>
                  <span>1 Skill Token</span>
                </div>
                <span className="text-xs text-muted font-normal block mt-0.5">Free peer barter</span>
              </button>

              <button
                type="button"
                onClick={() => setPaymentMode('upi')}
                className={`p-2.5 rounded-xl border text-left text-xs font-bold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  paymentMode === 'upi'
                    ? 'border-primary bg-primary-tint/30 text-primary-text'
                    : 'border-border bg-surface hover:bg-surface-2 text-muted'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-base">payments</span>
                  <span>Direct UPI</span>
                </div>
                <span className="text-xs text-muted font-normal block mt-0.5">₹{mentor.hourlyRate} instant pay</span>
              </button>
            </div>
          </div>
        )}

        {/* Peer Honor Code Guarantee */}
        <p className="text-xs text-muted leading-relaxed flex items-start gap-1.5">
          <span className="material-symbols-outlined text-sm text-primary-text shrink-0 mt-0.5" aria-hidden="true">shield</span>
          <span>Covered by the <strong className="text-text">Mindroot Peer Honor Code</strong>. Tokens/funds remain held safely until class completion.</span>
        </p>

        {/* Action Buttons */}
        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 min-h-[44px] rounded-xl border border-border bg-surface-2 text-text text-xs font-bold hover:bg-surface transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm(mentor, paymentMode, selectedSlot);
              onClose();
            }}
            className="flex-1 min-h-[44px] rounded-xl bg-primary hover:bg-primary-hover active:scale-98 text-on-primary text-xs font-bold shadow-xs transition-all flex items-center justify-center gap-1 cursor-pointer"
          >
            <span>Confirm Request</span>
            <span className="material-symbols-outlined text-sm">arrow_forward</span>
          </button>
        </div>
      </div>
    </div>
  );
}
