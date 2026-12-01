import { useNavigate } from 'react-router-dom';
import { AnimatedCounter } from '../../ui/AnimatedCounter';

interface TokenTrustBentoCardProps {
  tokenBalance: number;
  trustScore: number;
  role: string;
  isVerified?: boolean;
}

export function TokenTrustBentoCard({
  tokenBalance,
  trustScore,
  role,
  isVerified = false
}: TokenTrustBentoCardProps) {
  const navigate = useNavigate();

  return (
    <div className="bento-card p-5 flex flex-col justify-between col-span-1 min-h-[220px] relative overflow-hidden group">
      {/* Glow */}
      <div className="absolute -right-6 -top-6 w-24 h-24 rounded-full bg-emerald-500/10 blur-xl pointer-events-none group-hover:scale-125 transition-transform duration-500" />

      {/* Top Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary-text shadow-2xs">
            <span className="material-symbols-outlined text-lg" aria-hidden="true">account_balance_wallet</span>
          </div>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Wallet &amp; Trust</h2>
            <span className="text-xs font-bold text-primary-text capitalize">{role} Account</span>
          </div>
        </div>

        <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-primary-tint text-primary-text border border-primary/20">
          {isVerified ? 'ID Verified' : 'Peer Account'}
        </span>
      </div>

      {/* Main Metric: Token Balance */}
      <div className="my-auto py-1 space-y-2">
        <button
          type="button"
          onClick={() => navigate('/wallet')}
          className="w-full text-left bg-surface-2/60 hover:bg-surface-2 p-3 rounded-xl border border-border/80 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted font-medium">Available Tokens</span>
            <span className="material-symbols-outlined text-xs text-muted" aria-hidden="true">north_east</span>
          </div>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-2xl font-black text-text tracking-tight tabular-nums">
              <AnimatedCounter value={tokenBalance} duration={950} />
            </span>
            <span className="text-xs font-bold text-accent-text uppercase tracking-wide">
              tokens
            </span>
          </div>
        </button>

        {/* Sub-metric: Peer Trust Rating */}
        <button
          type="button"
          onClick={() => navigate('/feedback')}
          className="w-full min-h-[44px] text-left flex items-center justify-between px-3 py-2 rounded-xl bg-surface-2/40 border border-border/60 hover:bg-surface-2/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="text-xs text-muted font-medium">Peer Trust Score</span>
          <div className="flex items-center gap-1 font-black text-text text-sm">
            <AnimatedCounter value={trustScore} decimals={2} duration={850} />
            <span className="text-accent-text text-xs">★</span>
          </div>
        </button>
      </div>

      {/* Footer CTA */}
      <div className="pt-2 border-t border-border/60 flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigate('/wallet')}
          className="text-xs font-bold text-primary-text hover:text-primary flex items-center gap-1 cursor-pointer transition-colors py-1.5 px-1.5 -ml-1.5 rounded-lg min-h-[44px] sm:min-h-[28px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span>Manage Wallet</span>
          <span className="material-symbols-outlined text-xs">arrow_forward</span>
        </button>
        <span className="text-xs text-muted">Escrow Backed</span>
      </div>
    </div>
  );
}
