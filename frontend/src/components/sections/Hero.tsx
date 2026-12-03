import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useEvent } from '../../context/EventContext';
import { day } from '../../utils/format';
import Globe from '../Globe';

function Countdown({ to, end }: { to: string; end: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = new Date(to).getTime() - now;
  if (left <= 0) return <p className="text-center font-display text-xl text-neon">{now < new Date(end).getTime() ? 'The summit is live now' : 'The summit has concluded'}</p>;
  const parts = [
    ['Days', Math.floor(left / 86400000)],
    ['Hours', Math.floor(left / 3600000) % 24],
    ['Minutes', Math.floor(left / 60000) % 60],
    ['Seconds', Math.floor(left / 1000) % 60],
  ] as const;
  return (
    <div role="timer" aria-label="Time until the summit" className="mx-auto grid max-w-3xl grid-cols-4 gap-2 sm:gap-4">
      {parts.map(([name, value]) => (
        <div key={name} className="glass px-1 py-4 text-center sm:py-6">
          <div className="font-display text-3xl font-bold tabular-nums sm:text-5xl">{String(value).padStart(2, '0')}</div>
          <div className="mt-1 text-[9px] uppercase tracking-wider text-soft sm:text-xs sm:tracking-[0.2em]">{name}</div>
        </div>
      ))}
    </div>
  );
}

const icon = (d: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6" aria-hidden>
    <path d={d} />
  </svg>
);

const FEATURES = [
  ['Leader-led rooms', '20–25 participants per room', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 20a8 8 0 0 1 16 0'],
  ['Global & virtual', 'Join from anywhere in the world', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18'],
  ['Instant confirmation', 'Register and your seat is yours', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8 12.5l2.7 2.7L16 9.5'],
  ['For every stage', 'Leaders, founders, experts and students', 'M4 20v-5M10 20v-9M16 20V8M3 8l6-4 4 3 8-5'],
];

// Fixed positions: [left %, top %, delay s]
const PARTICLES = [[6, 18, 0], [18, 70, 2.5], [31, 8, 4], [44, 88, 1], [62, 12, 3], [78, 80, 5], [90, 30, 1.5], [95, 62, 3.5], [12, 44, 6], [70, 48, 0.5]];

/** Rotating globe with orbit rings and the lotus emblem. */
function Visual() {
  return (
    <div aria-hidden className="relative mx-auto aspect-square w-full max-w-[19rem] sm:max-w-[26rem] lg:max-w-[32rem]">
      <div className="absolute inset-[8%] rounded-full bg-[radial-gradient(circle,rgba(123,44,255,0.35),rgba(8,123,255,0.14)_50%,transparent_70%)]" />
      <Globe className="absolute inset-0 h-full w-full opacity-80" />
      <div className="orbit absolute inset-[2%] rounded-full border border-purple2/30">
        <span className="absolute left-1/2 top-0 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-neon shadow-[0_0_14px_#00D9FF]" />
      </div>
      <div className="orbit absolute inset-[15%] rounded-full border border-dashed border-electric/30 [animation-direction:reverse] [animation-duration:40s]">
        <span className="absolute bottom-0 left-1/2 h-2 w-2 -translate-x-1/2 translate-y-1/2 rounded-full bg-purple2 shadow-[0_0_12px_#7B2CFF]" />
      </div>
      <div className="absolute inset-[22%] rounded-full bg-[radial-gradient(circle,rgba(8,13,28,0.85),transparent_70%)]" />
      <img src="/logo-mark.png" alt="" width={320} height={206} className="absolute left-1/2 top-1/2 w-[58%] -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_0_28px_rgba(123,44,255,0.65)]" />
      {PARTICLES.map(([left, top, delay]) => (
        <span key={`${left}-${top}`} className="particle absolute h-1 w-1 rounded-full bg-neon" style={{ left: `${left}%`, top: `${top}%`, animationDelay: `${delay}s` }} />
      ))}
    </div>
  );
}

export default function Hero() {
  const { event } = useEvent();
  const start = event?.startTime ?? '2027-01-23T10:00:00+05:30';
  const end = event?.endTime ?? '2027-01-23T18:00:00+05:30';
  const name = event?.name ?? 'Virtual AI Event Summit 2027';
  return (
    <section id="home" className="aurora relative overflow-hidden">
      <div className="container-x relative py-12 sm:py-16 lg:py-20">
        <div className="grid items-center gap-10 lg:grid-cols-[1.15fr_1fr]">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="text-center lg:text-left">
            <p className="eyebrow">{event?.organizers ? `Organized by ${event.organizers}` : 'Organized by ABTalksOnAI × ABTech'}</p>
            <h1 className="break-words text-[2.35rem] font-bold uppercase leading-[1.05] tracking-tight sm:text-6xl lg:text-[3.5rem] min-[1440px]:text-7xl">
              {name.split(' ').map((word, i) => (
                <span key={i} className={/^(ai|summit)$/i.test(word) ? 'text-gradient' : ''}>{word} </span>
              ))}
            </h1>
            <p className="mx-auto mt-5 max-w-xl text-lg text-soft sm:text-xl lg:mx-0">{event?.tagline ?? 'Where AI Leaders, Innovators and the Future Connect.'}</p>
            <p className="mt-6 inline-block rounded-full border border-neon/30 bg-neon/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-neon sm:text-sm">{day(start)} | Global Virtual Event</p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center lg:justify-start">
              <Link to="/register" className="btn-primary sm:px-8">Register Now</Link>
              <Link to="/#speakers" className="btn-ghost sm:px-8">Explore Speakers</Link>
            </div>
          </motion.div>
          <Visual />
        </div>
        <div className="mt-12 lg:mt-16"><Countdown to={start} end={end} /></div>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(([title, text, d]) => (
            <li key={title} className="glass card-hover p-5">
              <span className="mb-4 inline-flex rounded-xl bg-gradient-to-br from-purple2/30 to-electric/20 p-2.5 text-neon">{icon(d)}</span>
              <p className="font-display text-lg font-semibold">{title}</p>
              <p className="mt-1 text-sm text-soft">{text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
