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
  return (
    <section id="about" className="border-t border-white/5 py-20">
      <div className="container-x">
        <SectionHead eyebrow="About the summit" title="Preparing people for an AI-shaped world" text={event?.about} />
        <ul className="mb-12 flex flex-wrap gap-2">
          {THEMES.map((t) => (
            <li key={t} className="rounded-full border border-gold/30 px-4 py-1.5 text-sm text-soft">{t}</li>
          ))}
        </ul>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {BENEFITS.map(([title, text], i) => (
            <Reveal key={title} delay={i * 0.06} className="glass p-6">
              <p className="mb-3 font-display text-gold">0{i + 1}</p>
              <h3 className="mb-2 font-semibold">{title}</h3>
              <p className="text-sm text-white/60">{text}</p>
            </Reveal>
          ))}
        </div>
        <Reveal className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="glass bg-gradient-to-br from-gold/10 to-transparent p-6">
            <h3 className="mb-2 text-lg font-semibold">ABTalksOnAI</h3>
            <p className="text-sm text-soft">Co-organizer of the summit, hosting conversations on artificial intelligence and its impact.</p>
          </div>
          <div className="glass bg-gradient-to-br from-gold/10 to-transparent p-6">
            <h3 className="mb-2 text-lg font-semibold">ABTech</h3>
            <p className="text-sm text-soft">Co-organizer of the summit, supporting the technology and delivery of the event.</p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
