import clsx from 'clsx';
import { Button } from '../../ui/Button';

interface NextSessionBentoCardProps {
  session: any | null;
  onJoin: (sessionId: string) => void;
  onFindMentor: () => void;
  isSessionLiveNow: (session: any) => boolean;
  getCountdownLabel?: (dateStr: string) => string;
}

export function NextSessionBentoCard({
  session,
  onJoin,
  onFindMentor,
  isSessionLiveNow,
  getCountdownLabel
}: NextSessionBentoCardProps) {
  const isLive = session ? isSessionLiveNow(session) : false;
  const countdown = session?.scheduledAt && getCountdownLabel ? getCountdownLabel(session.scheduledAt) : null;

  return (
    <div 
      className={clsx(
        "bento-card bento-gradient-hero p-5 sm:p-6 flex flex-col justify-between col-span-1 md:col-span-2 lg:col-span-2 min-h-[220px] relative overflow-hidden group transition-all",
        isLive && "border-emerald-500/40 shadow-lg shadow-emerald-500/10"
      )}
    >
      {/* Ambient background decoration */}
      <div 
        className={clsx(
          "absolute -right-8 -top-8 w-36 h-36 rounded-full blur-2xl pointer-events-none group-hover:scale-125 transition-transform duration-500",
          isLive ? "bg-emerald-500/20" : "bg-primary/10"
        )} 
      />
      <div className="absolute -left-8 -bottom-8 w-32 h-32 rounded-full bg-indigo-500/10 blur-2xl pointer-events-none" />

      {/* Top Bar: Eyebrow + Live Indicator */}
      <div className="relative z-10 flex items-center justify-between gap-2 mb-3">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface/80 backdrop-blur-xs border border-border text-xs font-bold uppercase tracking-wider text-primary-text">
          <span className="material-symbols-outlined text-sm" aria-hidden="true">
            {session ? 'event_available' : 'explore'}
          </span>
          <span>{session ? 'Next Up' : 'Study Hub'}</span>
        </div>

        {session && isLive ? (
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 text-xs font-black shadow-xs">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="animate-pulse motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-emerald-500/50" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
            </span>
            LIVE CLASSROOM NOW
          </span>
        ) : session && countdown ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-bold text-muted bg-surface/80 backdrop-blur-xs px-2.5 py-1 rounded-lg border border-border/80 shadow-2xs">
            <span className="material-symbols-outlined text-xs text-primary-text animate-pulse motion-reduce:animate-none" aria-hidden="true">schedule</span>
            <span>{countdown}</span>
          </span>
        ) : null}
      </div>

      {/* Center Content */}
      <div className="relative z-10 space-y-2 my-auto py-2">
        {session ? (
          <>
            <h2 className="text-lg sm:text-xl font-black text-text tracking-tight leading-snug line-clamp-2">
              {session.title || '1-on-1 Interactive Mentoring Exchange'}
            </h2>
            <div className="flex items-center gap-2.5 pt-1 text-xs text-muted flex-wrap">
              <div className="flex items-center gap-1.5 font-medium text-text">
                <img
                  src={session.teacher?.avatar || session.student?.avatar || `https://i.pravatar.cc/150?img=12`}
                  alt="Peer"
                  className="w-6 h-6 rounded-full object-cover border border-border shrink-0"
                />
                <span>{session.teacher?.name || session.student?.name || 'Verified Peer Mentor'}</span>
              </div>
              <span className="text-border">•</span>
              <span className="flex items-center gap-1">
                <span className="material-symbols-outlined text-sm" aria-hidden="true">calendar_month</span>
                {session.scheduledAt ? new Date(session.scheduledAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Flexible schedule'}
              </span>
            </div>
          </>
        ) : (
          <>
            <h2 className="text-lg sm:text-xl font-black text-text tracking-tight leading-snug">
              Ready for your next learning breakthrough?
            </h2>
            <p className="text-xs sm:text-sm text-muted leading-relaxed max-w-lg">
              Connect 1-on-1 with verified peers in DSA, Fullstack React, AI, and System Design. Reserve seats with zero upfront fees.
            </p>
          </>
        )}
      </div>

      {/* Bottom CTA Row */}
      <div className="relative z-10 pt-3 flex items-center justify-between gap-3 border-t border-border/60 mt-2">
        {session ? (
          <>
            <div className="text-xs text-muted flex items-center gap-1">
              <span className="material-symbols-outlined text-xs text-primary-text" aria-hidden="true">verified_user</span>
              <span>Mindroot Guaranteed Lecture</span>
            </div>
            <button
              type="button"
              onClick={() => onJoin(session.id)}
              className={clsx(
                "px-5 py-2.5 rounded-xl text-xs font-extrabold transition-all shadow-md flex items-center gap-2 cursor-pointer min-h-[40px] spring-press active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                isLive
                  ? "bg-primary hover:bg-primary-hover text-on-primary shadow-emerald-500/30 ring-2 ring-emerald-500/40"
                  : "bg-primary hover:bg-primary-hover text-on-primary"
              )}
            >
              <span className="material-symbols-outlined text-base" aria-hidden="true">videocam</span>
              <span>{isLive ? 'Join Live Room Now' : 'Enter Classroom'}</span>
            </button>
          </>
        ) : (
          <>
            <div className="text-xs text-muted hidden sm:flex items-center gap-1">
              <span className="material-symbols-outlined text-xs text-primary-text" aria-hidden="true">shield</span>
              <span>Peer-to-Peer Knowledge Economy</span>
            </div>
            <Button
              variant="primary"
              onClick={onFindMentor}
              className="w-full sm:w-auto px-5 py-2 rounded-xl text-xs font-bold shadow-xs flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[40px]"
            >
              <span className="material-symbols-outlined text-base">person_search</span>
              <span>Find Peer Mentors</span>
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
