import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Spinner } from '../components/ui';
import { useEvent } from '../context/EventContext';
import { get } from '../services/api';
import { day } from '../utils/format';

/** Where a scanned ticket QR code lands: its owner's invitation, with the way to book a seat of one's own. */
export default function ScanInvite() {
  const [params] = useSearchParams();
  const token = params.get('t') ?? '';
  const { event } = useEvent();
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    get<{ name: string }>('/tickets/invite', { params: { t: token } }).then((d) => setName(d.name), () => setName(''));
  }, [token]);

  return (
    <div className="aurora">
      <div className="container-x max-w-md py-10 sm:py-16">
        <div className="rounded-3xl border border-line/70 bg-slate2 p-6 text-center shadow-[var(--shadow-lift)] sm:p-8">
          <img src="/logo-mark.webp" alt="" width={320} height={206} className="mx-auto mb-5 h-24 w-auto" />
          {name === null ? <Spinner /> : (
            <>
              <p className="eyebrow">You are invited</p>
              <h1 className="font-display text-2xl font-bold leading-snug text-ice sm:text-3xl">
                {name ? <><span className="break-words text-neon">{name}</span> is inviting you to BEYOND 2027</> : 'Join us at BEYOND 2027'}
              </h1>
              <p className="mt-3 text-soft">Virtual Global AI Summit{event?.startTime ? ` · ${day(event.startTime)}` : ''}</p>
              <Link to="/register" className="btn-primary mt-6 w-full text-base">Book your seat now</Link>
              <Link to="/" className="btn-ghost mt-3 w-full">Explore the summit</Link>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
