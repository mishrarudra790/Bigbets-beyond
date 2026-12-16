import { useEvent } from '../../context/EventContext';
import { Reveal, SectionHead } from '../ui';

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
        <SectionHead eyebrow="About the summit" title="Preparing people for an AI-shaped world" text={event?.about} />
        <ul className="mb-12 flex flex-wrap gap-2">
          {THEMES.map((t) => (
            <li key={t} className="rounded-full border border-neon/30 px-4 py-1.5 text-sm text-soft">{t}</li>
          ))}
        </ul>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {BENEFITS.map(([title, text], i) => (
            <Reveal key={title} delay={i * 0.06} className="glass card-hover p-6">
              <p className="mb-3 font-display text-neon">0{i + 1}</p>
              <h3 className="mb-2 font-semibold">{title}</h3>
              <p className="text-sm text-white/60">{text}</p>
            </Reveal>
          ))}
        </div>
        {organizers.length > 0 && (
          <Reveal className="mt-4 grid gap-4 md:grid-cols-2">
            {organizers.map((p, i) => (
              <div key={`${p.name}-${i}`} className="glass bg-gradient-to-br from-neon/10 to-transparent p-6">
                <h3 className="mb-2 text-lg font-semibold">{p.name}</h3>
                <p className="text-sm text-soft">{p.description}</p>
              </div>
            ))}
          </Reveal>
        )}
      </div>
    </section>
  );
}
