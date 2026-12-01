import { type ReactNode } from 'react';
import { clsx } from 'clsx';
import { Button } from './Button';

export interface EmptyStateProps {
  icon?: string;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  actionIcon?: string;
  children?: ReactNode;
  className?: string;
  compact?: boolean;
  suggestions?: string[];
  onSelectSuggestion?: (suggestion: string) => void;
}

export function EmptyState({
  icon = 'auto_stories',
  title,
  description,
  actionLabel,
  onAction,
  actionIcon,
  children,
  className,
  compact = false,
  suggestions,
  onSelectSuggestion
}: EmptyStateProps) {
  if (compact) {
    return (
      <div
        className={clsx(
          "flex items-center justify-center gap-2.5 py-5 px-4 rounded-xl border border-border bg-surface text-center min-h-[88px]",
          className
        )}
      >
        <div className="w-8 h-8 rounded-lg bg-primary-tint/60 text-primary flex items-center justify-center shrink-0">
          <span className="material-symbols-outlined text-lg" aria-hidden="true">
            {icon}
          </span>
        </div>
        <div className="text-left">
          <p className="text-xs font-semibold text-text">{title}</p>
          {description && <p className="text-xs text-muted font-normal mt-0.5">{description}</p>}
        </div>
        {actionLabel && onAction && (
          <Button onClick={onAction} variant="outline" size="sm" className="ml-2 shrink-0">
            {actionIcon && (
              <span className="material-symbols-outlined text-[16px] mr-1" aria-hidden="true">
                {actionIcon}
              </span>
            )}
            {actionLabel}
          </Button>
        )}
        {children}
      </div>
    );
  }

  return (
    <div
      className={clsx(
        "flex flex-col items-center justify-center text-center p-6 sm:p-10 rounded-2xl border border-border bg-surface shadow-xs",
        className
      )}
    >
      <div className="w-14 h-14 rounded-2xl bg-primary-tint border border-primary/20 text-primary flex items-center justify-center mb-3.5 shadow-sm transition-transform hover:scale-105 duration-200">
        <span className="material-symbols-outlined text-3xl" aria-hidden="true">
          {icon}
        </span>
      </div>
      <h3 className="text-base sm:text-lg font-bold text-text mb-1 tracking-tight">
        {title}
      </h3>
      {description && (
        <p className="text-xs sm:text-sm text-muted max-w-md mb-4 leading-relaxed">
          {description}
        </p>
      )}

      {/* Suggestion Chips */}
      {Array.isArray(suggestions) && suggestions.length > 0 && (
        <div className="mb-5 flex flex-col items-center gap-2">
          <span className="text-xs font-bold text-muted uppercase tracking-wider">
            Try searching for:
          </span>
          <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-lg">
            {suggestions.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => onSelectSuggestion?.(item)}
                className="min-h-[44px] sm:min-h-0 px-3 py-1.5 sm:px-2.5 sm:py-1 rounded-lg text-xs font-medium bg-surface-2 hover:bg-primary-tint hover:text-primary-text border border-border/80 hover:border-primary/30 transition-all cursor-pointer active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      )}

      {actionLabel && onAction && (
        <Button onClick={onAction} variant="primary" size="sm" className="min-h-[44px] sm:min-h-[40px] px-4 rounded-xl shadow-xs">
          {actionIcon && (
            <span className="material-symbols-outlined text-[16px] mr-1" aria-hidden="true">
              {actionIcon}
            </span>
          )}
          {actionLabel}
        </Button>
      )}
      {children}
    </div>
  );
}
