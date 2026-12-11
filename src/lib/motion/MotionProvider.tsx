import type { ReactNode } from 'react';
import { LazyMotion, MotionConfig } from 'motion/react';

/**
 * The animation engine is not needed to show anything, so it is fetched only once the browser is
 * idle after first paint (it would otherwise compete with the page's own code on slow networks).
 */
const whenIdle = () =>
  new Promise<void>((resolve) => {
    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      window.requestIdleCallback(() => resolve(), { timeout: 2500 });
    } else {
      setTimeout(resolve, 1200);
    }
  });

const loadFeatures = () =>
  whenIdle()
    .then(() => import('./features'))
    .then((mod) => mod.default);

/**
 * Motion for the whole app. `reducedMotion="user"` honours the OS "reduce motion" setting
 * (transforms are skipped, opacity still fades). `strict` forbids the heavy `motion.*` components:
 * use `m.*` so features stay lazy.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={loadFeatures} strict>
        {children}
      </LazyMotion>
    </MotionConfig>
  );
}
