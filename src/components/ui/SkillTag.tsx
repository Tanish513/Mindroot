import { clsx } from 'clsx';

export interface SkillTagProps {
  label: string;
  type?: 'teaching' | 'learning' | 'neutral';
  onRemove?: () => void;
  onClick?: () => void;
  selected?: boolean;
  className?: string;
  size?: 'sm' | 'md';
}

export function SkillTag({
  label,
  type = 'neutral',
  onRemove,
  onClick,
  selected = false,
  className,
  size = 'md'
}: SkillTagProps) {
  const typeStyles = {
    teaching: selected
      ? 'bg-primary text-on-primary border-primary'
      : 'bg-primary-tint/70 hover:bg-primary-tint border-primary/25 text-primary-text',
    learning: selected
      ? 'bg-accent text-on-primary border-accent'
      : 'bg-accent-tint/70 hover:bg-accent-tint border-accent/25 text-accent-text',
    neutral: selected
      ? 'bg-surface-2 border-primary text-text'
      : 'bg-surface-2/80 hover:bg-surface-2 border-border text-text'
  };

  const defaultIcons = {
    teaching: 'school',
    learning: 'auto_stories',
    neutral: 'tag'
  };

  const sizeStyles = size === 'sm'
    ? 'text-xs px-2 py-0.5 gap-1'
    : 'text-xs px-2.5 py-1 gap-1.5';

  const baseClass = clsx(
    "inline-flex items-center rounded-lg border font-medium transition-all",
    onClick && "cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
    sizeStyles,
    typeStyles[type],
    className
  );

  const iconEl = (
    <span
      aria-hidden="true"
      className={clsx("material-symbols-outlined shrink-0", size === 'sm' ? "text-[12px]" : "text-[14px]")}
    >
      {defaultIcons[type]}
    </span>
  );

  if (onClick && !onRemove) {
    return (
      <button type="button" onClick={onClick} className={baseClass}>
        {iconEl}
        <span>{label}</span>
      </button>
    );
  }

  return (
    <span
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onClick();
        }
      } : undefined}
      className={baseClass}
    >
      {iconEl}
      <span>{label}</span>
      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label={`Remove ${label}`}
          className="ml-0.5 rounded p-0.5 min-w-[24px] min-h-[24px] hover:bg-black/10 dark:hover:bg-white/10 transition-colors inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">close</span>
        </button>
      )}
    </span>
  );
}
