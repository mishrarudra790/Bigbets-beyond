import { ReactNode, useEffect, useState } from 'react';

const STEP_MS = 2000;
const SLIDE_MS = 600;

/** How many cards fit side by side at the current width. */
function usePerView() {
  const read = () => (window.matchMedia('(min-width: 1024px)').matches ? 4 : window.matchMedia('(min-width: 640px)').matches ? 2 : 1);
  const [n, setN] = useState(read);
  useEffect(() => {
    const on = () => setN(read());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return n;
}

/**
 * Moves one card from right to left every two seconds, looping without a jump.
 * It only moves when there are more cards than fit, and stops on hover, focus, Pause, or reduced motion.
 */
export default function GuestCarousel({ items, hold = false }: { items: { key: string; node: ReactNode }[]; hold?: boolean }) {
  const perView = usePerView();
  const [index, setIndex] = useState(0);
  const [animate, setAnimate] = useState(true);
  const [hover, setHover] = useState(false);
  const [paused, setPaused] = useState(false);
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const slides = items.length > perView && !still;
  const running = slides && !paused && !hover && !hold;

  useEffect(() => { setAnimate(false); setIndex(0); }, [items.length, perView]);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      setAnimate(true);
      setIndex((i) => Math.min(i + 1, items.length));
    }, STEP_MS);
    return () => window.clearInterval(id);
  }, [running, items.length]);
  // After sliding onto the copies, jump back to the identical start without animating.
  useEffect(() => {
    if (index < items.length) return;
    const id = window.setTimeout(() => { setAnimate(false); setIndex(0); }, SLIDE_MS + 50);
    return () => window.clearTimeout(id);
  }, [index, items.length]);

  // Too few to slide (or motion reduced): a plain grid shows everyone.
  if (!slides) return <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{items.map((item) => <li key={item.key} className="flex">{item.node}</li>)}</ul>;

  const shown = [...items, ...items.slice(0, perView).map((item) => ({ key: `copy-${item.key}`, node: item.node }))];
  return (
    <div>
      <div className="-mx-2.5 overflow-hidden py-2" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onFocus={() => setHover(true)} onBlur={() => setHover(false)}>
        <ul className="flex" style={{ transform: `translateX(-${(index * 100) / perView}%)`, transition: animate ? `transform ${SLIDE_MS}ms ease` : 'none' }}>
          {shown.map((item, i) => (
            // Cards out of view are taken out of the tab order and hidden from screen readers.
            <li key={item.key} ref={(el) => { if (el) el.inert = i < index || i >= index + perView; }} className="flex shrink-0 px-2.5" style={{ width: `${100 / perView}%` }}>
              {item.node}
            </li>
          ))}
        </ul>
      </div>
      <div className="mt-4 text-center">
        <button type="button" className="btn-sm" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>{paused ? 'Play slideshow' : 'Pause slideshow'}</button>
      </div>
    </div>
  );
}
