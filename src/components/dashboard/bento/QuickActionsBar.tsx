import { useNavigate } from 'react-router-dom';

export function QuickActionsBar() {
  const navigate = useNavigate();

  const actions = [
    {
      title: 'Find Mentors',
      subtitle: 'Browse verified peer mentors',
      icon: 'person_search',
      path: '/marketplace',
      color: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/10 border-indigo-500/20'
    },
    {
      title: 'Calendar & Slots',
      subtitle: 'Manage upcoming lectures',
      icon: 'calendar_month',
      path: '/schedule',
      color: 'text-primary-text bg-primary/10 border-primary/20'
    },
    {
      title: 'Ask Community',
      subtitle: 'Post Q&A & earn bounties',
      icon: 'forum',
      path: '/discussions',
      color: 'text-accent-text bg-amber-500/10 border-amber-500/20'
    },
    {
      title: 'Study Notes',
      subtitle: 'Daily log & session summaries',
      icon: 'edit_note',
      path: '/notes',
      color: 'text-cyan-700 dark:text-cyan-400 bg-cyan-500/10 border-cyan-500/20'
    }
  ];

  return (
    <div className="bento-card p-5 flex flex-col justify-between col-span-1 md:col-span-2 min-h-[200px] relative overflow-hidden group">
      {/* Header */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary-text shadow-2xs">
            <span className="material-symbols-outlined text-lg" aria-hidden="true">bolt</span>
          </div>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted">Quick Launch</h2>
            <span className="text-xs text-text font-semibold">Immediate Learning Actions</span>
          </div>
        </div>
      </div>

      {/* Action Tiles Grid */}
      <div className="grid grid-cols-2 gap-2.5 my-auto py-1">
        {actions.map((act) => (
          <button
            key={act.path}
            type="button"
            onClick={() => navigate(act.path)}
            className="flex items-center gap-3 p-2.5 rounded-xl bg-surface-2/60 hover:bg-surface-2 border border-border/80 hover:border-primary/40 transition-all text-left cursor-pointer group/btn spring-press active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border shadow-2xs ${act.color} transition-transform group-hover/btn:scale-105`}>
              <span className="material-symbols-outlined text-lg" aria-hidden="true">{act.icon}</span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-text truncate group-hover/btn:text-primary-text transition-colors">
                {act.title}
              </p>
              <p className="text-xs text-muted truncate">
                {act.subtitle}
              </p>
            </div>
          </button>
        ))}
      </div>

      {/* Footer Info */}
      <div className="pt-2 border-t border-border/60 flex items-center justify-between text-xs text-muted">
        <span>Zero upfront booking fees</span>
        <span className="font-semibold text-primary-text">Post-lecture UPI settlement</span>
      </div>
    </div>
  );
}
