import { useMemo } from 'react';
import { QUOTE, QUOTE_ACCENT } from './ticketFiles';

/** A fixed, gentle network of nodes and a few wave lines, drawn once. */
function Pattern() {
  const art = useMemo(() => {
    let seed = 2027;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    const pts = Array.from({ length: 46 }, () => [Math.round(rnd() * 840), Math.round(rnd() * 480)] as const);
    const lines: [number, number, number, number, number][] = [];
    pts.forEach(([x, y], i) => pts.slice(i + 1).forEach(([x2, y2]) => {
      const d = Math.hypot(x - x2, y - y2);
      if (d < 110) lines.push([x, y, x2, y2, +(0.22 * (1 - d / 110)).toFixed(3)]);
    }));
    const waves = [0, 1, 2].map((k) => {
      let path = '';
      for (let x = 0; x <= 840; x += 20) path += `${x === 0 ? 'M' : 'L'}${x} ${(405 + k * 11 + Math.sin(x / 95 + k) * 14).toFixed(1)} `;
      return path;
    });
    return { pts, lines, waves };
  }, []);
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 840 480" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="ticket-wave" x1="0" x2="1"><stop offset="0" stopColor="#7928FF" stopOpacity="0" /><stop offset=".5" stopColor="#00D9FF" stopOpacity=".5" /><stop offset="1" stopColor="#0066FF" stopOpacity="0" /></linearGradient>
      </defs>
      {art.lines.map(([x, y, x2, y2, o], i) => <line key={i} x1={x} y1={y} x2={x2} y2={y2} stroke="#5AA0FF" strokeOpacity={o} strokeWidth=".7" />)}
      {art.pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.6" fill="#00D9FF" fillOpacity=".35" />)}
      {art.waves.map((d, i) => <path key={i} d={d} fill="none" stroke="url(#ticket-wave)" strokeOpacity={0.5 - i * 0.14} strokeWidth="1.2" />)}
    </svg>
  );
}

/** "Virtual AI Event Summit 2027" becomes "Virtual AI Event" and "Summit 2027". */
export function splitTitle(name: string): string[] {
  const words = name.trim().split(/\s+/);
  return words.length >= 4 ? [words.slice(0, -2).join(' '), words.slice(-2).join(' ')] : [name];
}

export default function TicketBranding({ eventName, tagline, dateLabel }: { eventName: string; tagline: string; dateLabel: string }) {
  const lines = splitTitle(eventName);
  return (
    <div className="ticket-main overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute -right-10 top-4 h-72 w-72 rounded-full bg-[#7928FF]/30 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-16 left-10 h-56 w-72 rounded-full bg-[#0066FF]/25 blur-3xl" />
      <Pattern />

      <div className="relative grid gap-6 px-6 pb-4 pt-7 sm:px-9 lg:grid-cols-[1.5fr_1fr] lg:gap-3 lg:px-10 lg:pt-9">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <img src="/logo-mark.png" alt="" width={320} height={206} className="h-11 w-auto" />
            <div>
              <p className="font-display text-xl font-bold leading-none tracking-[0.22em] text-ice">BEYOND</p>
              <p className="mt-1.5 text-[10px] font-semibold leading-none tracking-[0.3em] text-soft">VIRTUAL AI SUMMIT</p>
            </div>
          </div>
          <p className="mt-5 inline-block rounded-full border border-neon/45 px-4 py-1.5 text-[11px] font-semibold tracking-[0.22em] text-neon">GLOBAL VIRTUAL EVENT</p>
          <h2 className="mt-5 break-words font-display text-[1.9rem] font-bold leading-[1.08] text-ice sm:text-5xl lg:text-[2.35rem] xl:text-[2.45rem]">
            {lines.map((line, i) => (
              <span key={line} className="block">
                {line.split(' ').map((word, j) => {
                  const accent = (i === 0 && word === 'AI') || (lines.length > 1 && i === 1 && j === 0);
                  return <span key={j} className={accent ? 'text-gradient' : ''}>{j ? ' ' : ''}{word}</span>;
                })}
              </span>
            ))}
          </h2>
          <p className="mt-4 max-w-md text-sm text-soft sm:text-base">{tagline}</p>
          <p className="mt-5 font-display text-lg font-bold tracking-[0.2em] text-neon sm:text-xl">{dateLabel.toUpperCase()}</p>
        </div>

        <div className="flex flex-col items-center justify-center text-center">
          <img src="/logo-mark.png" alt="BEYOND lotus logo" width={320} height={206} className="w-[min(72%,17rem)] drop-shadow-[0_0_32px_rgba(121,40,255,0.85)] lg:w-full lg:max-w-[15rem]" />
          <p className="mt-4 max-w-[19rem] text-sm font-medium text-ice sm:text-[15px]">
            {QUOTE[0]} {QUOTE[1]}<span className="font-bold text-gradient">{QUOTE_ACCENT}</span>
          </p>
        </div>
      </div>

      <div className="relative px-6 pb-5 pt-2 text-center sm:px-9">
        <div className="flex items-center justify-center gap-3">
          <span aria-hidden className="h-px flex-1 bg-gradient-to-l from-neon/90 to-transparent shadow-[0_0_8px_#00D9FF]" />
          <p className="font-display text-sm font-semibold tracking-[0.6em] text-ice sm:text-base">BEYOND</p>
          <span aria-hidden className="h-px flex-1 bg-gradient-to-r from-neon/90 to-transparent shadow-[0_0_8px_#00D9FF]" />
        </div>
        <p className="mt-2 text-[10px] font-medium tracking-[0.2em] text-soft/80">ORGANIZED BY BIGBETS.AI</p>
      </div>
    </div>
  );
}
