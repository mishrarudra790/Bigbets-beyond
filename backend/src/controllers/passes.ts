import type { Request } from 'express';
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { AuditLog, PassInvite, Registration, Ticket, getEvent } from '../models';
import { audit } from '../middleware';
import { findAttendee } from '../services/access';
import { createRegistration, isConfirmed } from '../services/booking';
import { sendMail } from '../services/email';
import { summitVisible } from '../services/eventMode';
import { assertConsent, requestMeta } from '../services/legal';
import { PASSES, TIERS, Tier, assertPrice, assertStatus, claimInvite, inviteUsed, liveInvite, offerRunning, passTickets, priceNow, rank, saleStatus } from '../services/passes';
import { payuConfigured } from '../services/payu';
import { AppError, clientUrls, handler, notFound, ok, randomToken, transaction } from '../utils';
import { sessionToken } from '../services/security';

const paymentsOpen = async () => payuConfigured() && (await getEvent()).paidEntry;
const inviteToken = (req: Request) => req.get('x-pass-invite') ?? '';
const tierOf = (value: string) => {
  if (!TIERS.includes(value as Tier)) throw notFound('Pass');
  return value as Tier;
};
/** What buyers see. `price` is what they pay now; `regularPrice` is shown struck through during an offer. */
function view(t: any, invite?: { price?: number | null }) {
  const status = saleStatus(t);
  const price = priceNow(t, invite);
  const offer = invite?.price == null && offerRunning(t) && price < t.price ? t.offer : null;
  return {
    _id: t._id, tier: t.tier as Tier, name: t.name, description: t.description ?? '', benefits: t.benefits,
    price, regularPrice: t.price,
    offerLabel: offer ? offer.label || 'Special offer' : '',
    offerEndsAt: offer?.endsAt ?? null,
    status, open: status === 'open', opensAt: t.opensAt ?? null,
  };
}

/** What "Book Your Seat" offers: the public passes. While paid entry is stopped, only those that cost nothing. */
export const publicPasses = handler(async (req, res) => {
  const event = await getEvent();
  const selling = event.paidEntry && (await summitVisible(req, 'ticketing')); // Event Mode can hide ticketing; free entry stays
  const passes = event.published ? (await passTickets()).filter((t) => !PASSES[t.tier as Tier].private && (selling || priceNow(t) === 0)) : [];
  res.set('Cache-Control', 'no-store');
  ok(res, { paymentsOpen: await paymentsOpen(), passes: passes.map((t) => view(t)) });
});

async function invitedPass(req: Request) {
  const invite = await liveInvite(inviteToken(req));
  const ticket = (await passTickets()).find((t) => t.tier === invite.tier)!;
  return { invite, ticket };
}

export const openInvite = handler(async (req, res) => {
  const { invite, ticket } = await invitedPass(req);
  res.set('Cache-Control', 'no-store');
  ok(res, { pass: view(ticket, invite), email: invite.email, name: invite.name, used: await inviteUsed(invite), paymentsOpen: await paymentsOpen() });
});

const assertEmail = (invite: { email?: string }, email: string) => {
  if (invite.email && invite.email !== email) throw new AppError(403, 'This invitation was issued for a different email address.', 'WRONG_EMAIL');
};

/** The invited person books and can pay at once: no admin approval in between. */
export const registerInvited = handler(async (req, res) => {
  const { invite, ticket } = await invitedPass(req);
  if (await inviteUsed(invite)) throw new AppError(409, 'This invitation has already been used.', 'INVITE_USED');
  assertEmail(invite, req.body.email);
  const reg = await createRegistration(
    {
      ...req.body,
      ticketId: ticket.id,
      // Not asked on the invitation form: the country comes from the phone number.
      country: new Intl.DisplayNames(['en'], { type: 'region' }).of(parsePhoneNumberFromString(req.body.mobile)?.country ?? 'IN')!,
      category: 'Founder / Entrepreneur',
      invite: { _id: invite._id, tier: invite.tier, price: invite.price, registrationId: invite.registrationId },
    },
    requestMeta(req),
  );
  ok(res, { registrationId: reg.registrationId, accessToken: sessionToken(reg), paymentDue: reg.payment?.status === 'pending' }, 201);
});

/** A participant who already has an account moves to a higher pass, paying its price. */
export const upgrade = handler(async (req, res) => {
  const reg = await findAttendee(req);
  if (!reg || !isConfirmed(reg)) throw new AppError(401, 'Please log in with your confirmed booking to upgrade', 'UNAUTHENTICATED');
  await assertConsent(reg);
  const tickets = await passTickets();
  const current = tickets.find((t) => t.id === String(reg.ticketId));
  const target = tickets.find((t) => t.tier === req.body.tier)!;
  if (!current || rank(target.tier!) <= rank(current.tier!)) throw new AppError(409, 'Your current pass already includes this.', 'NOT_AN_UPGRADE');
  assertStatus(saleStatus(target));
  if (!(await paymentsOpen())) throw new AppError(503, 'Payments are not available right now. Please try again later.', 'PAYMENTS_UNAVAILABLE');

  let inviteId: unknown;
  let amount = priceNow(target);
  if (PASSES[target.tier as Tier].private) {
    const invite = await liveInvite(inviteToken(req));
    if (invite.tier !== target.tier) throw new AppError(403, 'This invitation is for a different pass.', 'INVALID_INVITE');
    assertEmail(invite, reg.email);
    amount = priceNow(target, invite);
    assertPrice(req.body.expectedPrice, amount);
    if (String(invite.registrationId) !== reg.id) {
      if (await inviteUsed(invite)) throw new AppError(409, 'This invitation has already been used.', 'INVITE_USED');
      await transaction((session) => claimInvite(invite, reg._id, session));
    }
    inviteId = invite._id;
  }
  assertPrice(req.body.expectedPrice, amount);
  await Registration.updateOne({ _id: reg._id }, { upgrade: { ticketId: target._id, inviteId }, ...(req.body.companyWebsite ? { companyWebsite: req.body.companyWebsite } : {}) });
  ok(res, { registrationId: reg.registrationId, amount });
});

// ---------- Ticket Management ----------
export const adminPasses = handler(async (_req, res) => {
  const tickets = await passTickets();
  ok(res, {
    paymentsOpen: await paymentsOpen(),
    passes: tickets.map((t) => ({ ...view(t), private: PASSES[t.tier as Tier].private, ...settings(t), liveStatus: saleStatus(t), available: t.available })),
  });
});

/** Everything the Super Admin can change about a pass. */
function settings(t: any) {
  return {
    name: t.name as string,
    description: t.description ?? '',
    price: t.price as number,
    benefits: [...t.benefits] as string[],
    sections: [...(t.sections ?? PASSES[t.tier as Tier].sections)] as string[],
    status: (t.status ?? 'open') as string,
    opensAt: t.opensAt ?? null,
    bookingDeadline: t.bookingDeadline as Date,
    capacity: t.capacity as number,
    offer: { type: t.offer?.type ?? 'none', value: t.offer?.value ?? 0, label: t.offer?.label ?? '', startsAt: t.offer?.startsAt ?? null, endsAt: t.offer?.endsAt ?? null },
    // The price a buyer pays now, after any running offer.
    currentPrice: priceNow(t),
  };
}

export const savePass = handler(async (req, res) => {
  const tier = tierOf(req.params.tier);
  await passTickets();
  if (await Ticket.exists({ name: req.body.name, tier: { $ne: tier } })) throw new AppError(409, 'Another ticket already uses this name', 'DUPLICATE_NAME');
  let before: Record<string, unknown> = {};
  const ticket = await transaction(async (session) => {
    const ticket = (await Ticket.findOne({ tier }).session(session))!;
    before = settings(ticket);
    const available = ticket.available + (req.body.capacity - ticket.capacity);
    if (available < 0) throw new AppError(409, `Seats cannot be below the ${ticket.capacity - ticket.available} already taken`, 'CAPACITY');
    ticket.set({ ...req.body, available });
    return ticket.save({ session });
  });
  // History records only what actually changed, old value and new.
  const after: Record<string, unknown> = settings(ticket);
  const changes = Object.fromEntries(
    Object.keys(after).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k])).map((k) => [k, { from: before[k], to: after[k] }]),
  );
  if (Object.keys(changes).length) await audit(req, 'pass.update', tier, changes);
  ok(res, view(ticket));
});

export const passHistory = handler(async (req, res) => {
  const entries = await AuditLog.find({ target: tierOf(req.params.tier), action: /^pass\./ }).sort({ createdAt: -1 }).limit(50);
  ok(res, entries.map((e) => ({ _id: e._id, at: (e as any).createdAt, by: e.adminEmail, action: e.action, detail: e.detail })));
});

const privateTier = (value: string) => {
  const tier = tierOf(value);
  if (!PASSES[tier].private) throw new AppError(400, 'Invitations are only for the private passes', 'NOT_PRIVATE');
  return tier;
};
const linkFor = (tier: string, token: string) => `${clientUrls[0]}/invite/${tier}#key=${token}`;
const inviteView = (i: any) => ({
  _id: i._id, email: i.email, name: i.name, phone: i.phone, price: i.price ?? null, active: i.active, expiresAt: i.expiresAt, createdAt: i.createdAt,
  link: linkFor(i.tier, i.token),
  registration: i.registrationId ? { registrationId: i.registrationId.registrationId, fullName: i.registrationId.fullName, status: i.registrationId.registrationStatus, payment: i.registrationId.payment?.status } : null,
});

async function emailInvite(invite: { tier: string; email: string; name: string; token: string; price?: number | null }) {
  const [ticket, event] = await Promise.all([Ticket.findOne({ tier: invite.tier }), getEvent()]);
  return sendMail(invite.email, 'pass_invite', `Your invitation: ${ticket!.name} – ${event.name}`, {
    title: 'You are invited',
    paragraphs: [`Hello ${invite.name || 'there'},`, `You are invited to book the ${ticket!.name}. This link is for you alone, so please do not share it.`],
    rows: [['Pass', ticket!.name], ['Price', `INR ${priceNow(ticket!, invite).toLocaleString('en-IN')}`]],
    button: { label: 'Open my invitation', url: linkFor(invite.tier, invite.token) },
  });
}

export const listInvites = handler(async (req, res) => {
  const invites = await PassInvite.find({ tier: privateTier(req.params.tier) })
    .select('+token').sort({ createdAt: -1 }).populate('registrationId', 'registrationId fullName registrationStatus payment');
  ok(res, invites.map(inviteView));
});

export const createInvite = handler(async (req, res) => {
  const tier = privateTier(req.params.tier);
  await passTickets();
  const { sendEmail, ...details } = req.body;
  if (sendEmail && !details.email) throw new AppError(422, 'Enter an email address to send the invitation', 'VALIDATION_ERROR');
  const invite = await PassInvite.create({ ...details, tier, token: randomToken(24) });
  const mail = sendEmail ? await emailInvite(invite) : null;
  await audit(req, 'pass.invite', tier, { email: invite.email, price: invite.price });
  ok(res, { ...inviteView(invite), mail }, 201);
});

async function findInvite(req: Request) {
  const invite = await PassInvite.findOne({ _id: req.params.id, tier: privateTier(req.params.tier) }).select('+token');
  if (!invite) throw notFound('Invitation');
  return invite;
}

export const updateInvite = handler(async (req, res) => {
  const invite = await findInvite(req);
  invite.set(req.body);
  await invite.save();
  await audit(req, 'pass.invite_update', invite.tier, { email: invite.email, ...req.body });
  ok(res, { updated: true });
});

export const sendInvite = handler(async (req, res) => {
  const invite = await findInvite(req);
  if (!invite.email) throw new AppError(422, 'This invitation has no email address', 'VALIDATION_ERROR');
  ok(res, { mail: await emailInvite(invite) });
});
