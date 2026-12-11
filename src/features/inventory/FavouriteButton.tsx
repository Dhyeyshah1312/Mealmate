import { Heart } from 'lucide-react';
import { m } from 'motion/react';
import { cn } from '@/lib/cn';
import { SPRING } from '@/lib/motion/spring';

/** Heart toggle with a springy pop. Accessible name and pressed state describe the action. */
export function FavouriteButton({
  dishName,
  favourite,
  onChange,
  className,
  size = 'md',
}: {
  dishName: string;
  favourite: boolean;
  onChange: (on: boolean) => void;
  className?: string;
  size?: 'md' | 'lg';
}) {
  return (
    <button
      type="button"
      aria-pressed={favourite}
      aria-label={`${favourite ? 'Remove' : 'Add'} ${dishName} ${favourite ? 'from' : 'to'} favourites`}
      onClick={() => onChange(!favourite)}
      className={cn(
        'grid place-items-center rounded-full transition-colors duration-200 active:scale-90',
        size === 'lg' ? 'size-12' : 'size-11',
        favourite ? 'bg-white text-brand-600 shadow-[var(--shadow-card)]' : 'glass text-white',
        className,
      )}
    >
      <m.span
        key={favourite ? 'on' : 'off'}
        initial={{ scale: 0.55 }}
        animate={{ scale: 1 }}
        transition={SPRING.bouncy}
        className="grid place-items-center"
      >
        <Heart
          className={cn(size === 'lg' ? 'size-6' : 'size-5', favourite && 'fill-brand-500')}
          aria-hidden
        />
      </m.span>
    </button>
  );
}
