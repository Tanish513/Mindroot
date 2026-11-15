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
  compact = false
}: EmptyStateProps) {
  if (compact) {
    return (
      <div
        className={clsx(
          "flex items-center justify-center gap-2.5 py-5 px-4 rounded-xl border border-border bg-surface text-center min-h-[88px]",
          className
        )}
      >
        <span className="material-symbols-outlined text-muted text-xl shrink-0" aria-hidden="true">
          {icon}
        </span>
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
        "flex flex-col items-center justify-center text-center p-6 sm:p-8 rounded-2xl border border-border bg-surface",
        className
      )}
    >
      <div className="w-12 h-12 rounded-xl bg-primary-tint text-primary flex items-center justify-center mb-3 shadow-xs">
        <span className="material-symbols-outlined text-2xl" aria-hidden="true">
          {icon}
        </span>
      </div>
      <h3 className="text-base font-semibold text-text mb-1">
        {title}
      </h3>
      {description && (
        <p className="text-xs text-muted max-w-sm mb-4 leading-relaxed">
          {description}
        </p>
      )}
      {actionLabel && onAction && (
        <Button onClick={onAction} variant="primary" size="sm" className="min-h-[40px]">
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
