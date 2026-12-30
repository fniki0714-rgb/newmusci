import {useState} from 'react';
import {Music2} from 'lucide-react';

interface CoverArtProps {
  src?: string;
  alt: string;
  className?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
}

export function CoverArt({src, alt, className = '', size = 'md'}: CoverArtProps) {
  const [failed, setFailed] = useState(false);

  const iconSize =
    size === 'xs'
      ? 'w-4 h-4'
      : size === 'sm'
        ? 'w-5 h-5'
        : size === 'md'
          ? 'w-6 h-6'
          : size === 'lg'
            ? 'w-8 h-8'
            : 'w-12 h-12';

  if (!src || failed) {
    return (
      <div
        className={`flex items-center justify-center bg-gradient-to-br from-[var(--surface-elevated)] via-[var(--surface-hover)] to-[var(--border)] text-[var(--ink-subtle)] shrink-0 ${className}`}
        aria-label={alt}
      >
        <Music2 className={iconSize} strokeWidth={1.6} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover bg-[var(--surface-elevated)] shrink-0 ${className}`}
      loading="lazy"
    />
  );
}
