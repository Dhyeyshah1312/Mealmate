import { useState, type CSSProperties } from 'react';
import { cn } from '@/lib/cn';
import type { MediaKey } from '@/lib/media/manifest';
import { mediaEntry, mediaSrc } from '@/lib/media/resolve';

const MONOGRAM_TONES = [
  'from-brand-400 to-brand-700',
  'from-lime-300 to-lime-600',
  'from-peach-300 to-peach-700',
  'from-ink-600 to-ink-950',
  'from-saffron-200 to-saffron-700',
];

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/**
 * Responsive, lazily-loaded food photo with a dominant-colour placeholder and a soft fade-in.
 * Decorative by default (`alt=""`), because the dish/item name is always printed next to it;
 * pass `alt` when the photo itself carries meaning. Without a photo it renders a designed
 * monogram tile (never a broken image).
 */
export function FoodImage({
  mediaKey,
  label,
  sizes = '(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw',
  className,
  imgClassName,
  priority = false,
  alt = '',
  zoom = false,
  kenBurns = false,
  style,
}: {
  mediaKey: MediaKey | null;
  /** Used for the monogram fallback. */
  label?: string;
  sizes?: string;
  className?: string;
  imgClassName?: string;
  priority?: boolean;
  alt?: string;
  /** Subtle zoom when an ancestor `.group` is hovered/focused. */
  zoom?: boolean;
  /** Very slow drift for hero photography (disabled by reduced-motion). */
  kenBurns?: boolean;
  style?: CSSProperties;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  // `cn` doesn't resolve Tailwind conflicts, so only add `relative` when the caller hasn't
  // positioned the frame itself (e.g. `absolute inset-0` for full-bleed photos).
  const position = /(^|\s)(absolute|fixed|sticky)(\s|$)/.test(className ?? '') ? '' : 'relative';

  if (!mediaKey || failed) {
    const text = (label ?? '').trim();
    const initials = text
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('');
    return (
      <div
        aria-hidden
        className={cn(
          position,
          'grid place-items-center overflow-hidden bg-gradient-to-br',
          MONOGRAM_TONES[hash(text) % MONOGRAM_TONES.length],
          className,
        )}
        style={style}
      >
        <span className="font-serif text-[2.6em] leading-none text-white/90 italic mix-blend-overlay">
          {initials || '·'}
        </span>
      </div>
    );
  }

  const entry = mediaEntry(mediaKey);
  const { src, srcSet } = mediaSrc(mediaKey);
  return (
    <div
      className={cn(position, 'overflow-hidden', className)}
      style={{ backgroundColor: entry.color, ...style }}
    >
      <img
        src={src}
        srcSet={srcSet}
        sizes={sizes}
        alt={alt}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        // React 19 forwards fetchPriority to the DOM attribute.
        fetchPriority={priority ? 'high' : 'auto'}
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={cn(
          'absolute inset-0 size-full object-cover transition-opacity duration-700',
          loaded ? 'opacity-100' : 'opacity-0',
          zoom && 'zoom-media',
          kenBurns && 'animate-kenburns',
          imgClassName,
        )}
      />
    </div>
  );
}
