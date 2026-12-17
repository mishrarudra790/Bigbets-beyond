import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFetch } from '../../hooks/useFetch';
import { savedBookings } from '../../services/api';
import type { Room } from '../../types';
import { timeRange, useZone } from '../../utils/format';
import AccessLinkForm from '../AccessLinkForm';
import Tables from '../Tables';
import { Async, Modal, Reveal, SectionHead } from '../ui';

export default function Rooms() {
  useZone();
  const { data, loading, error, reload } = useFetch<Room[]>('/rooms');
  const [joining, setJoining] = useState<Room | null>(null);
  const bookings = Object.keys(savedBookings());

  return (
    <section id="rooms" className="section section-alt">
      <div className="container-x">
        <SectionHead eyebrow="Virtual rooms" title="Leader-led, small by design" text="Log in, pick a table and join the conversation with its host." />
        <Tables />
        {Boolean(data?.length || error) && (
        <div className="mt-12">
        <h3 className="mb-5 text-2xl font-semibold">Assigned rooms</h3>
        <Async loading={loading} error={error} retry={reload} empty={!data?.length} emptyText="Virtual rooms will be announced soon.">
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {data?.map((room) => (
              <Reveal key={room._id} className="glass card-hover flex flex-col p-6">
                <h3 className="text-lg font-semibold">{room.name}</h3>
                {room.leaderId && <p className="text-sm text-neon">Led by {room.leaderId.name}</p>}
                <p className="mt-3 text-sm text-white/60">{room.description}</p>
                <div className="mt-4">
                  <div className="mb-1.5 flex justify-between text-sm">
                    <span>{room.availableSeats ? `${room.availableSeats} seats available` : 'Room full'}</span>
                    <span className="text-white/50">Max {room.capacity}</span>
                  </div>
                  <div className="h-1.5 rounded bg-white/10"><div className="h-full rounded bg-spectrum" style={{ width: `${(room.occupancy / room.capacity) * 100}%` }} /></div>
                </div>
                {room.qaInfo && <p className="mt-4 text-sm text-soft"><span className="text-white/45">Q&A: </span>{room.qaInfo}</p>}
                <ul className="mt-3 space-y-1 text-sm text-soft">
                  {room.schedule.length ? room.schedule.map((s) => (
                    <li key={s._id}><span className="text-white/45">{timeRange(s.startTime, s.endTime)} </span>{s.title}</li>
                  )) : <li className="text-white/45">Schedule to be announced</li>}
                </ul>
                <div className="mt-auto pt-5">
                  <button className="btn-ghost w-full" onClick={() => setJoining(room)}>Join room</button>
                </div>
              </Reveal>
            ))}
          </div>
        </Async>
        </div>
        )}
      </div>
      {joining && (
        <Modal title={`Join ${joining.name}`} onClose={() => setJoining(null)}>
          <p className="mb-5 text-sm text-soft">Only participants assigned to a room can join, after logging in.</p>
          {bookings.length > 0 && (
            <div className="mb-6 space-y-2">
              {bookings.map((id) => (
                <Link key={id} to={`/booking/${id}`} className="btn-primary w-full">Open booking {id}</Link>
              ))}
            </div>
          )}
          <AccessLinkForm />
          <p className="mt-4 text-center text-sm text-white/50">Not registered yet? <Link to="/register" className="text-neon underline">Apply for a seat</Link></p>
        </Modal>
      )}
    </section>
  );
}
