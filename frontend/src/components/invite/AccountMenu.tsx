import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useParticipant } from '../../context/ParticipantContext';
import { initials } from '../../utils/format';
import Icon from './Icon';

/** Account access for a signed-in participant: their booking and logging out. */
export default function AccountMenu() {
  const { participant, logout } = useParticipant();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', key); };
  }, [open]);

  return (
    <div ref={box} className="relative hidden sm:block">
      <button
        type="button" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label="Account menu"
        className="flex h-10 w-10 items-center justify-center rounded-full border border-neon/40 bg-neon/10 text-xs font-bold text-ice transition hover:border-neon hover:bg-neon/15"
      >
        {initials(participant.name) || '·'}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-12 z-50 w-56 overflow-hidden rounded-xl border border-line/60 bg-slate2 shadow-2xl">
          <p className="truncate border-b border-line/60 px-4 py-3 text-sm font-semibold">{participant.name}</p>
          <Link role="menuitem" to={`/booking/${participant.id}`} onClick={() => setOpen(false)} className="flex items-center gap-3 px-4 py-3 text-sm text-soft transition hover:bg-ice/[0.04] hover:text-neon">
            <Icon name="ticket" className="h-4 w-4" /> My booking
          </Link>
          <button role="menuitem" type="button" onClick={() => { setOpen(false); logout(); navigate('/'); }} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-soft transition hover:bg-ice/[0.04] hover:text-neon">
            <Icon name="logout" className="h-4 w-4" /> Log out
          </button>
        </div>
      )}
    </div>
  );
}
