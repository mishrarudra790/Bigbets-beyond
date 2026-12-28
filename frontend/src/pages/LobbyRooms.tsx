import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SmartLink } from '../components/lobby/SectionCard';
import { Alert, Fancy, Spinner } from '../components/ui';
import { useAttendee, useJoinGate, usePoll } from '../components/virtual/shared';
import { assetUrl, errorMessage, get } from '../services/api';

interface Room { _id: string; name: string; description: string; expert: string; image: string; hasLink: boolean; link: string }
interface Data { enabled: boolean; title: string; description: string; canJoin: boolean; rooms: Room[] }

/** The small meeting rooms behind the lobby's "Small Rooms" area. Everyone can look; attendees can join. */
export default function LobbyRooms() {
  const attendee = useAttendee();
  const gate = useJoinGate();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  usePoll(() => get<Data>('/lobby/rooms', attendee ? { headers: attendee.headers } : {}).then((d) => { setData(d); setError(''); }, (e) => setError(errorMessage(e))), 20_000, [attendee?.id]);

  return (
    <div className="container-x py-12 sm:py-20">
      <p className="eyebrow">Event lobby</p>
      <h1 className="h-display"><Fancy text={data?.title ?? 'Small Rooms'} /></h1>
      {data?.description && <p className="mt-3 max-w-2xl text-soft">{data.description}</p>}
      <Link to="/#lobby" className="mt-3 inline-block py-1 text-sm text-neon underline">← Back to the lobby</Link>

      <div className="mt-8">
        {error && !data ? <Alert>{error}</Alert>
          : !data ? <Spinner />
          : !data.enabled ? <Alert tone="info">Small rooms are not open right now.</Alert>
          : data.rooms.length === 0 ? <Alert tone="info">No rooms have been added yet. Please check back soon.</Alert>
          : (
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {data.rooms.map((r) => (
                <li key={r._id} className="glass card-hover flex flex-col overflow-hidden">
                  <div className="aspect-[16/9] bg-gradient-to-br from-purple2/40 to-electric/20">
                    {r.image && <img src={assetUrl(r.image)} alt="" loading="lazy" className="h-full w-full object-cover" />}
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <h2 className="break-words font-display text-lg font-semibold">{r.name}</h2>
                    {r.expert && <p className="mt-1 text-sm text-neon">Hosted by {r.expert}</p>}
                    {r.description && <p className="mt-2 text-sm text-soft">{r.description}</p>}
                    <div className="mt-auto pt-4">
                      {!data.canJoin ? <Link to={gate.to} className="btn-primary w-full">{gate.label}</Link>
                        : r.link ? <SmartLink to={r.link} className="btn-primary w-full" aria-label={`Join ${r.name}`}>Join room</SmartLink>
                        : <p className="text-center text-sm text-soft">The joining link will be added soon.</p>}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
      </div>
    </div>
  );
}
