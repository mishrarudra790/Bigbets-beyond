import { useEffect, useState } from 'react';
import { useParticipant } from '../context/ParticipantContext';
import { get, savedBookings, tokenHeader } from '../services/api';
import { rupees } from '../services/payments';
import type { Booking } from '../types';

export type Tier = 'free' | 'main-stage' | 'exhibitor' | 'platinum' | 'diamond';
export interface Pass { _id: string; tier: Tier; name: string; price: number; benefits: string[]; open: boolean; soldOut: boolean }
export const RANK: Tier[] = ['free', 'main-stage', 'exhibitor', 'platinum', 'diamond'];

/** One look per pass: blue, metallic gold, premium purple, metallic silver and diamond blue. */
export const STYLE: Record<Tier, { label: string; band: string; border: string }> = {
  free: { label: 'Free Entry', band: 'bg-gradient-to-br from-[#1d4ed8] to-[#38bdf8] text-white', border: 'border-blue-400/50' },
  'main-stage': { label: 'Main Stage', band: 'bg-[linear-gradient(115deg,#8a6a1f,#f6e27a_35%,#c99a2e_55%,#fff1ad_75%,#9a7420)] text-[#2b1d00]', border: 'border-yellow-400/60' },
  exhibitor: { label: 'Startup Exhibitor', band: 'bg-gradient-to-br from-[#4c1d95] to-[#a855f7] text-white', border: 'border-purple-400/60' },
  platinum: { label: 'Premium Platinum', band: 'bg-[linear-gradient(115deg,#6b7280,#f3f4f6_35%,#9ca3af_55%,#ffffff_75%,#7c828d)] text-[#111827]', border: 'border-slate-300/60' },
  diamond: { label: 'Diamond Partner', band: 'bg-[linear-gradient(115deg,#0e7490,#a5f3fc_35%,#38bdf8_55%,#e0f2fe_75%,#1d4ed8)] text-[#06283d]', border: 'border-cyan-300/70' },
};

export const price = (n: number) => (n ? rupees(n) : '₹0');

export function PassBand({ tier, name }: { tier: Tier; name: string }) {
  return (
    <div className={`rounded-xl px-5 py-4 ${STYLE[tier].band}`}>
      <p className="text-xs font-bold uppercase tracking-[0.2em] opacity-80">{STYLE[tier].label}</p>
      <p className="font-display text-xl font-bold">{name}</p>
    </div>
  );
}

export function PassCard({ pass, action, disabled, onSelect }: { pass: Pass; action?: string; disabled?: boolean; onSelect?: () => void }) {
  return (
    <article className={`flex flex-col overflow-hidden rounded-2xl border bg-white/[0.03] ${STYLE[pass.tier].border}`}>
      <div className={`p-5 ${STYLE[pass.tier].band}`}>
        <p className="font-display text-lg font-bold leading-snug">{pass.name}</p>
        <p className="mt-1 font-display text-3xl font-extrabold">{price(pass.price)}</p>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <ul className="space-y-2 text-sm text-soft">
          {pass.benefits.map((b) => <li key={b} className="flex gap-2"><span aria-hidden className="text-neon">✓</span><span>{b}</span></li>)}
        </ul>
        {action && <button type="button" className="btn-primary mt-auto w-full !mt-6" disabled={disabled} onClick={onSelect}>{action}</button>}
      </div>
    </article>
  );
}

/** The signed-in participant's booking, to offer an upgrade instead of a second registration. */
export function useMyBooking() {
  const { participant } = useParticipant();
  const [booking, setBooking] = useState<(Booking & { token: string }) | null>(null);
  useEffect(() => {
    const token = participant.status === 'approved' ? savedBookings()[participant.id] : '';
    if (!token) return setBooking(null);
    get<Booking>(`/registrations/${participant.id}`, tokenHeader(token)).then((b) => setBooking({ ...b, token }), () => setBooking(null));
  }, [participant.status, participant.id]);
  return booking;
}
