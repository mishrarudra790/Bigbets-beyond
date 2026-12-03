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
  if (left <= 0) return <p className="font-display text-lg text-gold">{now < new Date(end).getTime() ? 'The summit is live now' : 'The summit has concluded'}</p>;
  const parts = [
    ['Days', Math.floor(left / 86400000)],
    ['Hours', Math.floor(left / 3600000) % 24],
    ['Minutes', Math.floor(left / 60000) % 60],
    ['Seconds', Math.floor(left / 1000) % 60],
  ] as const;
  return (
    <div role="timer" aria-label="Time until the summit" className="grid max-w-md grid-cols-4 gap-2 sm:gap-3">
      {parts.map(([name, value]) => (
        <div key={name} className="glass px-1 py-3 text-center">
          <div className="font-display text-2xl font-semibold tabular-nums sm:text-3xl">{String(value).padStart(2, '0')}</div>
          <div className="text-[10px] uppercase tracking-widest text-white/50">{name}</div>
        </div>
      ))}
    </div>
  );
}

export default function Hero() {
  const { event } = useEvent();
  const start = event?.startTime ?? '2027-01-23T10:00:00+05:30';
  const end = event?.endTime ?? '2027-01-23T18:00:00+05:30';
  return (
    <section id="home" className="relative overflow-hidden bg-[radial-gradient(ellipse_at_top_right,rgba(193,141,45,0.18),transparent_55%),radial-gradient(ellipse_at_bottom_left,rgba(60,80,130,0.22),transparent_60%)]">
      <Globe className="pointer-events-none absolute -right-24 top-6 w-[22rem] opacity-30 sm:w-[30rem] lg:right-[max(1rem,calc(50%-38rem))] lg:top-1/2 lg:w-[34rem] lg:-translate-y-[60%] lg:opacity-90" />
      <div className="container-x relative py-16 sm:py-24 lg:py-28">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} className="max-w-2xl">
          <p className="eyebrow">{event?.organizers ? `Organized by ${event.organizers}` : 'Organized by ABTalksOnAI × ABTech'}</p>
          <h1 className="text-4xl font-bold uppercase leading-[1.1] tracking-tight sm:text-5xl lg:text-6xl">{event?.name ?? 'Virtual AI Event Summit 2027'}</h1>
          <p className="mt-5 text-lg text-soft sm:text-xl">{event?.tagline ?? 'Where AI Leaders, Innovators and the Future Connect.'}</p>
          <p className="mt-5 text-sm font-semibold uppercase tracking-[0.18em] text-gold">{day(start)} | Global Virtual Event</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link to="/register" className="btn-gold">Register Now</Link>
            <Link to="/#speakers" className="btn-ghost">Explore Speakers</Link>
          </div>
          <div className="mt-10"><Countdown to={start} end={end} /></div>
        </motion.div>
        <ul className="mt-14 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['Leader-led rooms', '20–25 participants per room'],
            ['Global & virtual', 'Join from anywhere in the world'],
            ['Instant confirmation', 'Register and your seat is yours'],
            ['For every stage', 'Leaders, founders, experts and students'],
          ].map(([title, text]) => (
            <li key={title} className="glass p-4">
              <p className="font-display font-semibold">{title}</p>
              <p className="mt-1 text-sm text-white/60">{text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
