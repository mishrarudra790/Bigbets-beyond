import { useEvent } from '../../context/EventContext';
import { Fancy, Reveal } from '../ui';

const THEMES = ['Artificial Intelligence', 'Future of Work', 'AI Innovation', 'Entrepreneurship', 'Business Transformation', 'Leadership', 'Global Collaboration'];
const BENEFITS = [
  ['Learn from practitioners', 'Sessions on what is working in AI today and what is coming next.'],
  ['Small-room access', 'Discuss real questions with a room leader and no more than 25 participants.'],
  ['Global network', 'Meet senior professionals, founders, AI experts and students across borders.'],
  ['Actionable direction', 'Leave with ideas for your career, your team or your venture.'],
];

export default function About() {
  const { event } = useEvent();
  // The same list the admin edits under Partners & Sponsors.
  const organizers = (event?.partners ?? []).filter((p) => /organi[sz]er/i.test(p.category));
  return (
    <section id="about" className="section">
      <div className="container-x">
        <div className="grid items-center gap-10 lg:grid-cols-[1.15fr_1fr]">
          <Reveal>
            <p className="eyebrow">About the summit</p>
            <h2 className="h-display"><Fancy text="Preparing people for an AI-shaped world" /></h2>
            {event?.about && <p className="mt-6 max-w-xl whitespace-pre-line break-words leading-relaxed text-soft">{event.about}</p>}
            <ul className="mt-8 flex flex-wrap gap-2">
              {THEMES.map((t) => (
                <li key={t} className="rounded-full border border-[#b8d6ff40] px-4 py-1.5 text-sm text-soft">{t}</li>
              ))}
            </ul>
          </Reveal>
          <div aria-hidden className="relative mx-auto w-full max-w-[34rem]">
            <img src="/venue/globe.webp" alt="" width={960} height={960} loading="lazy" decoding="async" className="w-full" />
            <svg viewBox="0 0 960 960" className="orbit-slow absolute inset-0 h-full w-full" fill="none" stroke="#9cc6ff" strokeWidth="1.6">
              <ellipse cx="480" cy="480" rx="462" ry="190" opacity=".5" transform="rotate(-18 480 480)" /><ellipse cx="480" cy="480" rx="450" ry="150" opacity=".34" transform="rotate(34 480 480)" />
              <circle cx="919" cy="337" r="7" fill="#e6f3ff" stroke="none" /><circle cx="107" cy="228" r="6" fill="#bcdcff" stroke="none" />
            </svg>
          </div>
        </div>
        <ol className="rows mt-14 sm:mt-20">
          {BENEFITS.map(([title, text], i) => (
            <li key={title} className="row">
              <span className="row-no">0{i + 1}</span>
              <div><h3 className="row-title">{title}</h3><p className="mt-1.5 max-w-2xl text-soft">{text}</p></div>
            </li>
          ))}
        </ol>
        {organizers.length > 0 && (
          <Reveal className="mt-12 grid gap-5 md:grid-cols-2">
            {organizers.map((p, i) => (
              <div key={`${p.name}-${i}`} className="glass p-7 sm:p-9">
                <h3 className="mb-2 row-title">{p.name}</h3>
                <p className="text-sm text-soft">{p.description}</p>
              </div>
            ))}
          </Reveal>
        )}
      </div>
    </section>
  );
}
