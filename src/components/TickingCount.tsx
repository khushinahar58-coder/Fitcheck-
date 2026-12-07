import { useEffect, useRef, useState } from 'react';

// The last number each counter showed, kept for as long as the page is open. It lets a counter
// notice that its number changed while the person was on another screen.
const lastShown = new Map<string, number>();

interface Props {
  value: number;
  memoryKey: string;
  className?: string;
}

// A number that counts its way to a new value the first time it is seen after changing, for
// example the rarely-worn count dropping after a look is marked as worn.
//
// The element's real text is always the true value, so screen readers and tests never read a
// number in between. The steps are drawn over it (see .count-tick in index.css).
export default function TickingCount({ value, memoryKey, className }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  const [before] = useState(() => lastShown.get(memoryKey));
  const [shown, setShown] = useState<number | null>(null);
  const [settling, setSettling] = useState(false);

  useEffect(() => {
    lastShown.set(memoryKey, value);
  }, [memoryKey, value]);

  useEffect(() => {
    const el = ref.current;
    if (before === undefined || before === value || !el) return;
    if (typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    let timer = 0;
    const run = () => {
      const steps = Math.min(6, Math.abs(value - before));
      let step = 0;
      setShown(before);
      const next = () => {
        step += 1;
        if (step >= steps) {
          setShown(null);
          setSettling(true);
          return;
        }
        setShown(Math.round(before + ((value - before) * step) / steps));
        timer = window.setTimeout(next, 170);
      };
      timer = window.setTimeout(next, 420); // hold the old number for a beat, so the change is seen
    };
    // Wait until the number is actually on screen (and clear of the bottom bar).
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        watcher.disconnect();
        run();
      },
      { threshold: 1, rootMargin: '0px 0px -96px 0px' }
    );
    watcher.observe(el);
    return () => {
      watcher.disconnect();
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once, for the value this screen opened with
  }, []);

  return (
    <span
      ref={ref}
      data-show={shown ?? undefined}
      className={`count-tick ${shown !== null ? 'is-ticking' : ''} ${settling ? 'is-settling' : ''} ${className ?? ''}`}
    >
      {value}
    </span>
  );
}
