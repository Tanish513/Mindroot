import { useNavigate } from 'react-router-dom';
import { AnimatedCounter } from '../../ui/AnimatedCounter';

interface MetricsBentoCardProps {
  trustScore: number;
  hoursLearned: number;
  hoursTaught: number;
  totalSessions: number;
  totalEscrowAmount?: number;
  isTeacherRole?: boolean;
}

export function MetricsBentoCard({
  trustScore,
  hoursLearned,
  hoursTaught,
  totalSessions,
  totalEscrowAmount = 0,
  isTeacherRole = false
}: MetricsBentoCardProps) {
  const navigate = useNavigate();
  const totalHours = hoursLearned + hoursTaught;
  const learnedPercent = totalHours > 0 ? Math.round((hoursLearned / totalHours) * 100) : 50;

  return (
    <div className="bento-card p-5 flex flex-col justify-between col-span-1 md:col-span-2 min-h-[200px] relative overflow-hidden group">
      {/* Background ambient lighting */}
      <div className="absolute -left-6 -bottom-6 w-28 h-28 rounded-full bg-indigo-500/10 blur-xl pointer-events-none group-hover:scale-125 transition-transform duration-500" />

      {/* Top Header */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-500 shadow-2xs">
            <span className="material-symbols-outlined text-lg">insights</span>
          </div>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Activity &amp; Escrow</h2>
            <span className="text-xs text-text font-semibold">Weekly Knowledge Exchange</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => navigate('/wallet')}
          className="text-xs font-semibold text-primary-text hover:text-primary flex items-center gap-1 cursor-pointer transition-colors py-1 px-1.5 rounded-lg min-h-[44px] sm:min-h-[28px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span>View Ledger</span>
          <span className="material-symbols-outlined text-xs">arrow_forward</span>
        </button>
      </div>

      {/* Dual Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 my-auto py-2">
        {/* Revenue / Settlements in INR */}
        <button
          type="button"
          onClick={() => navigate('/wallet')}
          className="text-left bg-surface-2/60 hover:bg-surface-2 border border-border/70 rounded-xl p-2.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <div className="text-xs font-semibold text-muted flex items-center gap-1">
            <span className="material-symbols-outlined text-xs text-primary-text" aria-hidden="true">payments</span>
            <span>{isTeacherRole ? 'Revenue' : 'Settlements'}</span>
          </div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-lg font-black text-text tabular-nums">
              <AnimatedCounter value={totalEscrowAmount} prefix="₹" formatIndian={true} duration={1000} />
            </span>
            <span className="text-xs font-bold text-muted uppercase">{isTeacherRole ? 'earned' : 'paid'}</span>
          </div>
        </button>

        {/* Peer Trust Score */}
        <button
          type="button"
          onClick={() => navigate('/feedback')}
          className="text-left bg-surface-2/60 hover:bg-surface-2 border border-border/70 rounded-xl p-2.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <div className="text-xs font-semibold text-muted flex items-center gap-1">
            <span className="material-symbols-outlined text-xs text-primary-text" aria-hidden="true">verified</span>
            <span>Trust</span>
          </div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-lg font-black text-text tabular-nums">
              <AnimatedCounter value={trustScore} decimals={2} duration={850} />
            </span>
            <span className="text-xs font-semibold text-accent-text">★ {(trustScore || 0).toFixed(1)}</span>
          </div>
        </button>

        {/* Hours Learned */}
        <div className="bg-surface-2/60 border border-border/70 rounded-xl p-2.5">
          <div className="text-xs font-semibold text-muted flex items-center gap-1">
            <span className="material-symbols-outlined text-xs text-indigo-500 dark:text-indigo-400" aria-hidden="true">school</span>
            <span>Learned</span>
          </div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-lg font-black text-text tabular-nums">
              <AnimatedCounter value={hoursLearned} duration={800} />
            </span>
            <span className="text-xs font-bold text-muted">hrs</span>
          </div>
        </div>

        {/* Hours Taught */}
        <div className="bg-surface-2/60 border border-border/70 rounded-xl p-2.5">
          <div className="text-xs font-semibold text-muted flex items-center gap-1">
            <span className="material-symbols-outlined text-xs text-primary-text" aria-hidden="true">co_present</span>
            <span>Taught</span>
          </div>
          <div className="mt-1 flex items-baseline gap-1">
            <span className="text-lg font-black text-text tabular-nums">
              <AnimatedCounter value={hoursTaught} duration={800} />
            </span>
            <span className="text-xs font-bold text-muted">hrs</span>
          </div>
        </div>
      </div>

      {/* Progress Bar: Learn vs Teach Split */}
      <div className="pt-2 border-t border-border/60">
        <div className="flex items-center justify-between text-xs text-muted mb-1.5">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-indigo-500" />
            <span>Learning ({learnedPercent}%)</span>
          </span>
          <span className="font-bold text-text">{totalSessions} sessions logged</span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>Teaching ({100 - learnedPercent}%)</span>
          </span>
        </div>
        <div className="h-2 w-full rounded-full bg-surface-2 overflow-hidden flex">
          <div
            style={{ width: `${learnedPercent}%` }}
            className="h-full bg-indigo-500 transition-all duration-500"
            title={`Learning: ${hoursLearned} hrs`}
          />
          <div
            style={{ width: `${100 - learnedPercent}%` }}
            className="h-full bg-emerald-500 transition-all duration-500"
            title={`Teaching: ${hoursTaught} hrs`}
          />
        </div>
      </div>
    </div>
  );
}
