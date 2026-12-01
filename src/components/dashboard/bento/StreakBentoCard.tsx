import clsx from 'clsx';
import { motion, AnimatePresence } from 'framer-motion';
import { AnimatedCounter } from '../../ui/AnimatedCounter';
import type { StreakDay } from '../DashboardHeroHeader';

interface StreakBentoCardProps {
  streakCount: number;
  isTodayCompleted?: boolean;
  weeklyTrackerDays: StreakDay[];
  canClaimBonus?: boolean;
  isClaimingStreak?: boolean;
  streakClaimSuccess?: boolean;
  onClaimBonus?: () => void;
}

const BURST_PARTICLES = [
  { id: 1, x: -35, y: -45, r: -25, color: 'bg-amber-400', size: 6 },
  { id: 2, x: 30, y: -50, r: 35, color: 'bg-emerald-400', size: 8 },
  { id: 3, x: -55, y: -20, r: -45, color: 'bg-indigo-400', size: 5 },
  { id: 4, x: 50, y: -25, r: 50, color: 'bg-amber-300', size: 7 },
  { id: 5, x: -20, y: -65, r: 15, color: 'bg-emerald-300', size: 6 },
  { id: 6, x: 20, y: -60, r: -20, color: 'bg-amber-400', size: 8 },
  { id: 7, x: -45, y: -55, r: 60, color: 'bg-yellow-300', size: 5 },
  { id: 8, x: 40, y: -40, r: -70, color: 'bg-emerald-400', size: 6 },
  { id: 9, x: 0, y: -70, r: 40, color: 'bg-amber-500', size: 7 },
  { id: 10, x: -10, y: -35, r: -15, color: 'bg-indigo-300', size: 6 },
];

export function StreakBentoCard({
  streakCount,
  isTodayCompleted,
  weeklyTrackerDays,
  canClaimBonus,
  isClaimingStreak,
  streakClaimSuccess,
  onClaimBonus
}: StreakBentoCardProps) {
  return (
    <div 
      className="bento-card p-5 flex flex-col justify-between col-span-1 min-h-[220px] relative overflow-hidden group"
      data-testid="streak-tracker-container"
    >
      {/* Warm Ambient Glow */}
      <div className="absolute -right-6 -bottom-6 w-24 h-24 rounded-full bg-amber-500/10 blur-xl pointer-events-none group-hover:scale-125 transition-transform duration-500" />

      {/* Floating Confetti Particle Explosion on Claim Success */}
      <AnimatePresence>
        {streakClaimSuccess && (
          <div className="absolute inset-0 pointer-events-none overflow-hidden z-30 flex items-center justify-center">
            {BURST_PARTICLES.map((p) => (
              <motion.div
                key={p.id}
                initial={{ opacity: 1, x: 0, y: 0, scale: 0.2 }}
                animate={{
                  opacity: [1, 1, 0],
                  x: p.x * 2.2,
                  y: p.y * 2.2,
                  rotate: p.r * 3,
                  scale: [0.5, 1.4, 0.8],
                }}
                transition={{ duration: 1.2, ease: [0.2, 0.8, 0.2, 1] }}
                className={`absolute rounded-full shadow-xs ${p.color}`}
                style={{ width: p.size, height: p.size }}
              />
            ))}
            {/* Floating +20 Reward Pill */}
            <motion.div
              initial={{ opacity: 0, y: 15, scale: 0.8 }}
              animate={{ opacity: [0, 1, 1, 0], y: [-5, -30, -45], scale: [0.8, 1.15, 1] }}
              transition={{ duration: 2.2, times: [0, 0.2, 0.8, 1] }}
              className="px-3 py-1 rounded-full bg-accent text-slate-950 font-black text-xs shadow-lg shadow-amber-500/25 flex items-center gap-1 border border-white/20"
            >
              <span className="material-symbols-outlined text-sm">stars</span>
              <span>+20 Reward Points!</span>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Header */}
      <div className="flex items-center justify-between mb-3 relative z-10">
        <div className="flex items-center gap-2">
          <motion.div 
            animate={streakClaimSuccess ? { scale: [1, 1.35, 0.9, 1.15, 1], rotate: [0, -12, 12, -6, 0] } : {}}
            transition={{ duration: 0.7, ease: "easeOut" }}
            className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-accent-text shadow-2xs"
          >
            <span className="material-symbols-outlined text-lg" aria-hidden="true">
              local_fire_department
            </span>
          </motion.div>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Daily Streak</h2>
            <div className="flex items-baseline gap-1">
              <span className="text-xl font-black text-text tracking-tight tabular-nums">
                <AnimatedCounter value={streakCount} duration={800} />
              </span>
              <span className="text-xs font-semibold text-accent-text">
                {streakCount === 1 ? 'day' : 'days'}
              </span>
            </div>
          </div>
        </div>

        {isTodayCompleted ? (
          <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-500/15 text-primary-text border border-emerald-500/30 flex items-center gap-1">
            <span className="material-symbols-outlined text-xs">done</span> Active
          </span>
        ) : (
          <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-surface-2 text-muted border border-border">
            Visit today
          </span>
        )}
      </div>

      {/* 7-Day Visual Progress Track */}
      <div className="py-2.5 my-auto relative z-10">
        <p className="text-xs font-semibold text-muted mb-2 flex items-center justify-between">
          <span>Weekly Learning Habit</span>
          <span className="text-text font-bold">
            {weeklyTrackerDays.filter(d => d.isVisited).length}/7 days
          </span>
        </p>
        <div className="grid grid-cols-7 gap-1.5 items-center justify-between">
          {weeklyTrackerDays.map((item) => {
            const isToday = item.isToday;
            const isVisited = item.isVisited;
            const isMissed = item.isMissed;

            return (
              <div
                key={item.num}
                className="flex flex-col items-center gap-1"
                data-testid={`streak-day-container-${item.num}`}
                title={`${item.full} (${item.dateStr})`}
              >
                <div
                  className={clsx(
                    "w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black transition-all",
                    isToday && isVisited
                      ? "bg-accent text-slate-950 shadow-xs shadow-amber-500/30 scale-105 ring-2 ring-amber-500/30"
                      : isToday && !isVisited
                        ? "bg-surface text-accent-text border-2 border-dashed border-amber-500 animate-pulse motion-reduce:animate-none"
                        : isVisited
                          ? "bg-primary/20 text-primary-text border border-primary/30"
                          : isMissed
                            ? "bg-surface-2 text-muted border border-border"
                            : "bg-surface-2/60 text-muted border border-border/50"
                  )}
                >
                  {isVisited ? (
                    <span className="material-symbols-outlined text-xs">check</span>
                  ) : (
                    <span>{item.day[0]}</span>
                  )}
                </div>
                <span className="text-xs font-semibold text-muted tracking-tight">
                  {item.day}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Claim / Bonus Button */}
      <div className="pt-2 border-t border-border/60 relative z-10">
        {canClaimBonus ? (
          <motion.button
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            type="button"
            onClick={onClaimBonus}
            disabled={isClaimingStreak}
            className="w-full py-2 px-3 min-h-[36px] rounded-xl bg-accent hover:opacity-90 text-slate-950 font-bold text-xs shadow-md shadow-amber-500/25 flex items-center justify-center gap-1.5 cursor-pointer transition-all spring-press active:scale-95 relative overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/25 to-transparent -translate-x-full animate-shimmer motion-reduce:animate-none" />
            <span className="material-symbols-outlined text-sm animate-spin-slow motion-reduce:animate-none">stars</span>
            <span>{isClaimingStreak ? 'Claiming Reward...' : 'Claim 7-Day Bonus (+20 Pts)'}</span>
          </motion.button>
        ) : streakClaimSuccess ? (
          <motion.div 
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="text-center py-1.5 px-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs font-bold text-primary-text flex items-center justify-center gap-1.5"
          >
            <span className="material-symbols-outlined text-sm">celebration</span>
            <span>Milestone Unlocked! Points Added</span>
          </motion.div>
        ) : (
          <div className="flex items-center justify-between text-xs text-muted">
            <span>Next streak milestone:</span>
            <span className="font-bold text-text">7 Days (+25 Tokens)</span>
          </div>
        )}
      </div>
    </div>
  );
}
