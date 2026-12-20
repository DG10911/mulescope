import { useEffect, useRef, useState } from 'react';

const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Animates a number toward its new value (ease-out), so changes read as changes. */
export function useCountUp(target: number, ms = 900): number {
  const [v, setV] = useState(reduce ? target : 0);
  const from = useRef(v);
  useEffect(() => {
    if (reduce) {
      setV(target);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      const val = Math.round(a + (target - a) * e);
      from.current = val;
      setV(val);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}
