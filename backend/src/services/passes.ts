import type { ClientSession } from 'mongoose';
import { ExperienceKey, PassInvite, Registration, Ticket, getEvent } from '../models';
import { AppError } from '../utils';

export const TIERS = ['free', 'main-stage', 'exhibitor', 'platinum', 'diamond'] as const;
export type Tier = (typeof TIERS)[number];

const BOOTH: ExperienceKey[] = ['stage', 'networking', 'startups', 'awards'];
const EVERYTHING: ExperienceKey[] = ['stage', 'qa', 'experts', 'startups', 'networking', 'awards'];

/** The five passes' starting values. After creation the Super Admin edits them in the database. */
export const PASSES: Record<Tier, { name: string; price: number; private: boolean; capacity: number; sections: ExperienceKey[]; benefits: string[] }> = {
  free: { name: 'Free Entry', price: 0, private: false, capacity: 10000, sections: ['startups', 'awards'], benefits: ['Startup Fair access', 'Awards & Prize Distribution Ceremony access'] },
  'main-stage': {
    name: 'Main Stage Pass', price: 2499, private: false, capacity: 5000, sections: BOOTH,
    benefits: ['Full Main Stage access', 'Live keynotes and panel discussions', 'AI and technology presentations', 'Startup Fair access', 'Awards & Prize Distribution Ceremony access', 'No exclusive guest or investor interactions'],
  },
  exhibitor: { name: 'Startup Exhibitor Pass', price: 9999, private: true, capacity: 100, sections: BOOTH, benefits: ['Dedicated startup stall', 'Company showcase', 'Main Stage access', 'Awards & Prize Distribution Ceremony access'] },
  platinum: { name: 'Get Your Visibility – Premium Platinum Pass', price: 24999, private: true, capacity: 50, sections: EVERYTHING, benefits: ['All Startup Exhibitor benefits', 'Exclusive guest and senior leader interactions', 'Investor interactions'] },
  diamond: { name: 'Sponsorship Pass – Diamond Partner', price: 49999, private: true, capacity: 20, sections: EVERYTHING, benefits: ['All summit benefits', 'Dedicated premium exhibition stall', 'Event-wide advertising and promotional opportunities'] },
};
export const rank = (tier: string) => TIERS.indexOf(tier as Tier);

export const STATUS_TEXT = { open: 'Open for Booking', 'coming-soon': 'Coming Soon', paused: 'Temporarily Closed', 'sold-out': 'Sold Out', closed: 'Booking Closed' } as const;
export type SaleStatus = keyof typeof STATUS_TEXT;

interface Priced {
  price?: number | null;
  offer?: { type?: string | null; value?: number | null; startsAt?: Date | null; endsAt?: Date | null; label?: string | null } | null;
}

export function offerRunning(t: Priced, now = new Date()) {
  const o = t.offer;
  return Boolean(o?.type && o.type !== 'none' && (!o.startsAt || o.startsAt <= now) && (!o.endsAt || o.endsAt > now));
}

/** What a buyer pays at this moment. An invitation's own price wins over everything. */
export function priceNow(t: Priced, invite?: { price?: number | null } | null) {
  if (invite?.price != null) return invite.price;
  const regular = t.price ?? 0;
  if (!offerRunning(t)) return regular;
  const { type, value = 0 } = t.offer!;
  const offered = type === 'percent' ? regular * (1 - value! / 100) : type === 'fixed' ? regular - value! : value!;
  return Math.max(0, Math.min(regular, Math.round(offered * 100) / 100));
}

type Sellable = { status?: string | null; opensAt?: Date | null; bookingDeadline: Date; available: number };

/** Closed by the admin or by the dates. Seats are not counted, so someone already holding one can still pay. */
export function blockedStatus(t: Sellable, now = new Date()): SaleStatus | null {
  if (t.status && t.status !== 'open') return t.status as SaleStatus;
  if (t.opensAt && t.opensAt > now) return 'coming-soon';
  return t.bookingDeadline <= now ? 'closed' : null;
}
export const saleStatus = (t: Sellable): SaleStatus => blockedStatus(t) ?? (t.available <= 0 ? 'sold-out' : 'open');

export function assertStatus(status: SaleStatus | null) {
  if (!status || status === 'open') return;
  const code = status === 'sold-out' ? 'SOLD_OUT' : status === 'closed' ? 'DEADLINE_PASSED' : 'TICKET_UNAVAILABLE';
  throw new AppError(409, `This pass cannot be booked: ${STATUS_TEXT[status]}.`, code);
}

/** The buyer must have seen the amount they are about to pay. */
export function assertPrice(expected: number | undefined, actual: number) {
  if (expected !== undefined && Math.round(expected * 100) !== Math.round(actual * 100)) {
    throw new AppError(409, `The price is now INR ${actual.toLocaleString('en-IN')}. Please confirm the new amount.`, 'PRICE_CHANGED', { price: actual });
  }
}

/** Creates any missing pass. Older tickets are left untouched, so the running site is not affected. */
export async function ensurePasses() {
  const have = new Set((await Ticket.find({ tier: { $in: TIERS } }).select('tier')).map((t) => t.tier));
  if (have.size === TIERS.length) return;
  const { endTime } = await getEvent();
  for (const [index, tier] of TIERS.entries()) {
    if (have.has(tier)) continue;
    const p = PASSES[tier];
    const name = (await Ticket.exists({ name: p.name })) ? `${p.name} (${tier})` : p.name;
    await Ticket.updateOne(
      { tier },
      { $setOnInsert: { tier, name, price: p.price, benefits: p.benefits, capacity: p.capacity, available: p.capacity, bookingDeadline: endTime, enabled: false, status: 'open', sections: p.sections, order: 100 + index } },
      { upsert: true },
    );
  }
}
export const passTickets = async () => {
  await ensurePasses();
  return Ticket.find({ tier: { $in: TIERS } }).sort({ order: 1 });
};

/** Does this registration's ticket include the section? Tickets sold before the passes keep full access. */
export async function passAllows(reg: { ticketId: unknown }, ...sections: ExperienceKey[]) {
  const ticket = await Ticket.findById(reg.ticketId).select('tier sections');
  const tier = ticket?.tier as Tier | undefined;
  if (!tier) return true;
  const included: string[] = ticket!.sections ?? PASSES[tier].sections;
  return sections.some((s) => included.includes(s));
}

/** An invitation that is switched on and in date. Says nothing about whether it has been used. */
export async function liveInvite(token: string) {
  const invite = token ? await PassInvite.findOne({ token }) : null;
  if (!invite || !invite.active || (invite.expiresAt && invite.expiresAt < new Date())) {
    throw new AppError(403, 'This invitation link is not valid or has expired. Please ask the organisers for a new one.', 'INVALID_INVITE');
  }
  return invite;
}

/** True once a booking that still counts has been made with the invitation. */
export async function inviteUsed(invite: { registrationId?: unknown }) {
  return Boolean(invite.registrationId && (await Registration.exists({ _id: invite.registrationId, registrationStatus: { $nin: ['rejected', 'cancelled'] } })));
}

/** Ties the invitation to one booking; two people opening the same link cannot both use it. */
export async function claimInvite(invite: { _id: unknown; registrationId?: unknown }, registrationId: unknown, session: ClientSession) {
  const claimed = await PassInvite.findOneAndUpdate(
    { _id: invite._id, active: true, registrationId: invite.registrationId ?? null },
    { registrationId, usedAt: new Date() },
    { session },
  );
  if (!claimed) throw new AppError(409, 'This invitation has already been used.', 'INVITE_USED');
}
