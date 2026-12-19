import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFetch } from '../../hooks/useFetch';
import type { Speaker } from '../../types';
import { shortDay, timeRange, useZone } from '../../utils/format';
import GuestCarousel from '../GuestCarousel';
import { Async, Avatar, Modal, SectionHead } from '../ui';

export function SpeakerDetail({ speaker }: { speaker: Speaker }) {
  useZone();
  return (
    <div>
      <div className="flex items-center gap-4">
        <Avatar name={speaker.name} image={speaker.image} className="h-24 w-24 shrink-0 rounded-xl" />
        <div>
          <p className="text-soft">{speaker.designation}</p>
          <p className="text-neon">{speaker.organization}</p>
          <p className="text-sm text-soft">{speaker.country}</p>
        </div>
      </div>
      <p className="mt-5 whitespace-pre-line text-sm leading-relaxed text-soft">{speaker.biography}</p>
      {speaker.sessionIds.length > 0 && (
        <div className="mt-5">
          <h4 className="mb-2 text-sm font-semibold uppercase tracking-widest text-soft">Sessions</h4>
          <ul className="space-y-2">
            {speaker.sessionIds.map((s) => (
              <li key={s._id} className="rounded-lg border border-line/60 p-3 text-sm">
                <p className="font-medium">{s.title}</p>
                <p className="text-soft">{shortDay(s.startTime)} · {timeRange(s.startTime, s.endTime)}</p>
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
    <section id="speakers" className="section section-alt">
      <div className="container-x">
        <SectionHead eyebrow="Guests" title="Meet our guests" />
        <Async loading={loading} error={error} retry={reload} empty={!data?.length} emptyText="Guests will be announced soon.">
          <GuestCarousel hold={Boolean(selected)} items={(data ?? []).map((s) => ({
            key: s._id,
            node: (
              <article className="glass group flex w-full flex-col overflow-hidden card-hover">
                <button onClick={() => setSelected(s)} className="flex flex-1 flex-col text-left" aria-label={`View profile of ${s.name}`}>
                  <Avatar name={s.name} image={s.image} className="aspect-[4/3] w-full" />
                  <span className="flex flex-1 flex-col p-5">
                    <span className="font-display text-lg font-semibold group-hover:text-neon">{s.name}</span>
                    <span className="text-sm text-soft">{s.designation}</span>
                    <span className="text-sm text-neon">{s.organization}</span>
                    <span className="text-xs text-soft">{s.country}</span>
                    <span className="mt-3 line-clamp-3 text-sm text-soft">{s.biography}</span>
                    {s.sessionIds[0] && <span className="mt-3 border-t border-line/60 pt-3 text-sm font-medium">{s.sessionIds[0].title}</span>}
                  </span>
                </button>
                <div className="flex justify-between px-5 pb-4 text-sm">
                  <Link to={`/speakers/${s._id}`} className="inline-flex min-h-[44px] items-center text-soft hover:text-neon">Full profile</Link>
                  {s.linkedin && <a href={s.linkedin} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center text-soft hover:text-neon">LinkedIn ↗</a>}
                </div>
              </article>
            ),
          }))} />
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
