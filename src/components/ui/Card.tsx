import { forwardRef, type HTMLAttributes, type KeyboardEvent, type MouseEvent } from 'react';
import { clsx } from 'clsx';
import { motion, type HTMLMotionProps } from 'framer-motion';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'interactive' | 'outlined' | 'subtle';
  hoverable?: boolean;
}

export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ children, className, variant = 'default', hoverable = false, onClick, onKeyDown, role, tabIndex, ...props }, ref) => {
    const isInteractive = hoverable || variant === 'interactive' || Boolean(onClick);

    const baseStyles = "rounded-2xl transition-all duration-200 border dark:shadow-[0_4px_20px_-2px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.04)]";
    
    const variantStyles = {
      default: "bg-surface border-border shadow-elevation-1",
      interactive: "bg-surface border-border shadow-elevation-1 hover:border-primary/50 hover:shadow-elevation-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 dark:hover:shadow-[0_8px_25px_-4px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.07)]",
      outlined: "bg-surface border-border",
      subtle: "bg-surface-2/60 border-border/60"
    };

    if (isInteractive) {
      return (
        <motion.div
          ref={ref}
          role={role ?? (onClick ? 'button' : undefined)}
          tabIndex={tabIndex ?? (onClick ? 0 : undefined)}
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.99 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          onClick={onClick}
          onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
            onKeyDown?.(e);
            if (!e.defaultPrevented && onClick && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              onClick(e as unknown as MouseEvent<HTMLDivElement>);
            }
          }}
          className={clsx(
            baseStyles,
            variantStyles[variant === 'default' ? 'interactive' : variant],
            "p-6",
            className
          )}
          {...(props as HTMLMotionProps<'div'>)}
        >
          {children}
        </motion.div>
      );
    }

    return (
      <div
        ref={ref}
        onClick={onClick}
        className={clsx(
          baseStyles,
          variantStyles[variant],
          "p-6",
          className
        )}
        {...props}
      >
        {children}
      </div>
    );
  }
);

Card.displayName = 'Card';

// Deprecation alias for backward compatibility
export const CerebralCard = Card;
