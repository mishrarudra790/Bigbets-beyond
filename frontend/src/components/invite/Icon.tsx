import { ICON } from './share';

export default function Icon({ name, className = 'h-5 w-5' }: { name: keyof typeof ICON; className?: string }) {
  const shape = ICON[name];
  return shape.fill ? (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden><path d={shape.d} /></svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={shape.d} />
      {shape.extra && <path d={shape.extra} fill="currentColor" stroke="none" />}
    </svg>
  );
}
