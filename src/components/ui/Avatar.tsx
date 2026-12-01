import { useEffect, useState } from 'react';
import clsx from 'clsx';

export interface AvatarProps {
  name?: string;
  src?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  showStatus?: boolean;
  isOnline?: boolean;
  alt?: string;
}

const GRADIENTS = [
  'from-emerald-500 to-teal-700 text-slate-950',
  'from-indigo-500 to-purple-700 text-white',
  'from-violet-500 to-fuchsia-700 text-white',
  'from-amber-400 to-orange-600 text-slate-950',
  'from-cyan-500 to-blue-700 text-white',
  'from-rose-500 to-pink-700 text-white',
  'from-teal-400 to-emerald-700 text-slate-950',
];

function getInitials(name?: string): string {
  if (!name || !name.trim()) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].substring(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getGradientByName(name?: string): string {
  if (!name) return GRADIENTS[0];
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % GRADIENTS.length;
  return GRADIENTS[index];
}

const SIZE_MAP = {
  xs: 'w-6 h-6 text-xs leading-none rounded-lg',
  sm: 'w-8 h-8 text-xs rounded-xl',
  md: 'w-10 h-10 text-xs font-bold rounded-xl',
  lg: 'w-12 h-12 text-sm font-bold rounded-2xl',
  xl: 'w-14 h-14 text-base font-bold rounded-2xl',
};

const DOT_SIZE_MAP = {
  xs: 'w-1.5 h-1.5 ring-1',
  sm: 'w-2 h-2 ring-1.5',
  md: 'w-2.5 h-2.5 ring-2',
  lg: 'w-3 h-3 ring-2',
  xl: 'w-3.5 h-3.5 ring-2.5',
};

export function Avatar({
  name = 'Peer',
  src,
  size = 'md',
  className,
  showStatus = false,
  isOnline = true,
  alt,
}: AvatarProps) {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [src]);
  const initials = getInitials(name);
  const gradient = getGradientByName(name);
  const sizeClass = SIZE_MAP[size] || SIZE_MAP.md;
  const dotSizeClass = DOT_SIZE_MAP[size] || DOT_SIZE_MAP.md;

  const hasValidImage = src && !imageFailed && !src.includes('pravatar.cc');

  return (
    <div className={clsx('relative shrink-0 select-none inline-flex items-center justify-center', className)}>
      {hasValidImage ? (
        <img
          src={src}
          alt={alt || `${name}'s avatar`}
          onError={() => setImageFailed(true)}
          className={clsx('object-cover border border-border/80 shadow-xs', sizeClass)}
        />
      ) : (
        <div
          className={clsx(
            'flex items-center justify-center font-bold tracking-tight bg-gradient-to-br shadow-xs border border-white/10 select-none',
            sizeClass,
            gradient
          )}
          aria-label={name}
        >
          {initials}
        </div>
      )}

      {showStatus && (
        <span
          className={clsx(
            'absolute -bottom-0.5 -right-0.5 rounded-full ring-surface transition-colors',
            dotSizeClass,
            isOnline ? 'bg-emerald-500' : 'bg-slate-400'
          )}
          title={isOnline ? 'Online' : 'Offline'}
        />
      )}
    </div>
  );
}
