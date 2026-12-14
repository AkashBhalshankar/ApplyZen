import type { MouseEvent } from 'react';
import { useMotionValue, useSpring } from 'motion/react';

/** Spring tilt toward the cursor. Returns props to spread on a motion element. */
export function useTilt(max = 5) {
  const rx = useMotionValue(0);
  const ry = useMotionValue(0);
  const sx = useSpring(rx, { stiffness: 300, damping: 22 });
  const sy = useSpring(ry, { stiffness: 300, damping: 22 });
  const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return {
    style: { rotateX: sx, rotateY: sy, transformPerspective: 700 },
    whileHover: calm ? undefined : { y: -2 },
    onMouseMove: (e: MouseEvent<HTMLElement>) => {
      if (calm) return;
      const r = e.currentTarget.getBoundingClientRect();
      ry.set(((e.clientX - r.left) / r.width - 0.5) * max * 2);
      rx.set(-((e.clientY - r.top) / r.height - 0.5) * max * 2);
    },
    onMouseLeave: () => { rx.set(0); ry.set(0); },
  };
}
