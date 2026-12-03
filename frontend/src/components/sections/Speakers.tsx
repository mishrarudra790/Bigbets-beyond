import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFetch } from '../../hooks/useFetch';
import type { Speaker } from '../../types';
import { shortDay, time } from '../../utils/format';
import { Async, Avatar, Modal, Reveal, SectionHead } from '../ui';

export function SpeakerDetail({ speaker }: { speaker: Speaker }) {
  return (
    <div>
      <div className="flex items-center gap-4">
        <Avatar name={speaker.name} image={speaker.image} className="h-24 w-24 shrink-0 rounded-xl" />
        <div>
          <p className="text-soft">{speaker.designation}</p>
          <p className="text-gold">{speaker.organization}</p>
          <p className="text-sm text-white/50">{speaker.country}</p>
        </div>
      </div>
      <p className="mt-5 whitespace-pre-line text-sm leading-relaxed text-soft">{speaker.biography}</p>
      {speaker.sessionIds.length > 0 && (
        <div className="mt-5">
          <h4 className="mb-2 text-sm font-semibold uppercase tracking-widest text-white/50">Sessions</h4>
          <ul className="space-y-2">
            {speaker.sessionIds.map((s) => (
              <li key={s._id} className="rounded-lg border border-white/10 p-3 text-sm">
                <p className="font-medium">{s.title}</p>
                <p className="text-white/50">{shortDay(s.startTime)} · {time(s.startTime)}–{time(s.endTime)} IST</p>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-5 flex flex-wrap gap-3">
        {speaker.linkedin && <a className="btn-ghost" href={speaker.linkedin} target="_blank" rel="noopener noreferrer">LinkedIn profile ↗</a>}
      </div>
    </div>
  );
}

export default function Speakers() {
  const { data, loading, error, reload } = useFetch<Speaker[]>('/speakers');
  const [selected, setSelected] = useState<Speaker | null>(null);

  return (
    <section id="speakers" className="border-t border-white/5 bg-gradient-to-b from-charcoal/30 to-transparent py-20">
      <div className="container-x">
        <SectionHead eyebrow="Speakers & guests" title="Voices shaping the conversation" />
        <Async loading={loading} error={error} retry={reload} empty={!data?.length} emptyText="Speakers will be announced soon.">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {data?.map((s, i) => (
              <Reveal key={s._id} delay={(i % 4) * 0.05} className="glass group flex flex-col overflow-hidden transition hover:border-gold/50">
                <button onClick={() => setSelected(s)} className="flex flex-1 flex-col text-left" aria-label={`View profile of ${s.name}`}>
                  <Avatar name={s.name} image={s.image} className="aspect-[4/3] w-full" />
                  <span className="flex flex-1 flex-col p-5">
                    <span className="font-display text-lg font-semibold group-hover:text-gold">{s.name}</span>
                    <span className="text-sm text-soft">{s.designation}</span>
                    <span className="text-sm text-gold">{s.organization}</span>
                    <span className="text-xs text-white/45">{s.country}</span>
                    <span className="mt-3 line-clamp-3 text-sm text-white/60">{s.biography}</span>
                    {s.sessionIds[0] && <span className="mt-3 border-t border-white/10 pt-3 text-sm font-medium">{s.sessionIds[0].title}</span>}
                  </span>
                </button>
                <div className="flex justify-between px-5 pb-4 text-sm">
                  <Link to={`/speakers/${s._id}`} className="py-1 text-white/60 hover:text-gold">Full profile</Link>
                  {s.linkedin && <a href={s.linkedin} target="_blank" rel="noopener noreferrer" className="py-1 text-white/60 hover:text-gold">LinkedIn ↗</a>}
                </div>
              </Reveal>
            ))}
          </div>
        </Async>
      </div>
      {selected && (
        <Modal title={selected.name} onClose={() => setSelected(null)}>
          <SpeakerDetail speaker={selected} />
        </Modal>
      )}
    </section>
  );
}
