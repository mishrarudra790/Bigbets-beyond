import type { Request } from 'express';
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { PassInvite, Registration, Ticket, getEvent } from '../models';
import { audit } from '../middleware';
import { findAttendee } from '../services/access';
import { createRegistration, isConfirmed } from '../services/booking';
import { sendMail } from '../services/email';
import { assertConsent, requestMeta } from '../services/legal';
import { PASSES, TIERS, Tier, claimInvite, inviteUsed, liveInvite, passTickets, rank } from '../services/passes';
import { payuConfigured } from '../services/payu';
import { AppError, accessToken, clientUrls, handler, notFound, ok, randomToken, transaction } from '../utils';

const paymentsOpen = async () => payuConfigured() && (await getEvent()).paidRegistrationEnabled;
const inviteToken = (req: Request) => req.get('x-pass-invite') ?? '';
const tierOf = (value: string) => {
  if (!TIERS.includes(value as Tier)) throw notFound('Pass');
  return value as Tier;
};
const view = (t: any) => ({
  _id: t._id, tier: t.tier as Tier, name: t.name, price: t.price, benefits: t.benefits,
  open: t.onSale && t.available > 0 && t.bookingDeadline > new Date(),
  soldOut: t.available <= 0,
});

/** What "Book Your Seat" offers: the two public passes and nothing else. */
export const publicPasses = handler(async (_req, res) => {
  const event = await getEvent();
  const passes = event.published ? (await passTickets()).filter((t) => !PASSES[t.tier as Tier].private) : [];
  ok(res, { paymentsOpen: await paymentsOpen(), passes: passes.map(view) });
});

async function invitedPass(req: Request) {
  const invite = await liveInvite(inviteToken(req));
  const ticket = (await passTickets()).find((t) => t.tier === invite.tier)!;
  return { invite, ticket };
}

export const openInvite = handler(async (req, res) => {
  const { invite, ticket } = await invitedPass(req);
  res.set('Cache-Control', 'no-store');
  ok(res, { pass: view(ticket), email: invite.email, name: invite.name, used: await inviteUsed(invite), paymentsOpen: await paymentsOpen() });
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
      invite: { _id: invite._id, tier: invite.tier, registrationId: invite.registrationId },
    },
    requestMeta(req),
  );
  ok(res, { registrationId: reg.registrationId, accessToken: accessToken(reg.registrationId), paymentDue: reg.payment?.status === 'pending' }, 201);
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
  if (!view(target).open) throw new AppError(409, 'This pass is not on sale.', 'TICKET_UNAVAILABLE');
  if (!(await paymentsOpen())) throw new AppError(503, 'Payments are not available right now. Please try again later.', 'PAYMENTS_UNAVAILABLE');

  let inviteId: unknown;
  if (PASSES[target.tier as Tier].private) {
    const invite = await liveInvite(inviteToken(req));
    if (invite.tier !== target.tier) throw new AppError(403, 'This invitation is for a different pass.', 'INVALID_INVITE');
    assertEmail(invite, reg.email);
    if (String(invite.registrationId) !== reg.id) {
      if (await inviteUsed(invite)) throw new AppError(409, 'This invitation has already been used.', 'INVITE_USED');
      await transaction((session) => claimInvite(invite, reg._id, session));
    }
    inviteId = invite._id;
  }
  await Registration.updateOne({ _id: reg._id }, { upgrade: { ticketId: target._id, inviteId }, ...(req.body.companyWebsite ? { companyWebsite: req.body.companyWebsite } : {}) });
  ok(res, { registrationId: reg.registrationId, amount: target.price });
});

// ---------- Ticket Management ----------
export const adminPasses = handler(async (_req, res) => {
  const tickets = await passTickets();
  ok(res, {
    paymentsOpen: await paymentsOpen(),
    passes: tickets.map((t) => ({ ...view(t), private: PASSES[t.tier as Tier].private, capacity: t.capacity, available: t.available, bookingDeadline: t.bookingDeadline, onSale: t.onSale })),
  });
});

export const savePass = handler(async (req, res) => {
  const tier = tierOf(req.params.tier);
  await passTickets();
  const ticket = await transaction(async (session) => {
    const ticket = (await Ticket.findOne({ tier }).session(session))!;
    const available = ticket.available + (req.body.capacity - ticket.capacity);
    if (available < 0) throw new AppError(409, `Seats cannot be below the ${ticket.capacity - ticket.available} already taken`, 'CAPACITY');
    ticket.set({ ...req.body, available });
    return ticket.save({ session });
  });
  await audit(req, 'pass.update', tier, { price: ticket.price, onSale: ticket.onSale });
  ok(res, view(ticket));
});

const privateTier = (value: string) => {
  const tier = tierOf(value);
  if (!PASSES[tier].private) throw new AppError(400, 'Invitations are only for the private passes', 'NOT_PRIVATE');
  return tier;
};
const linkFor = (tier: string, token: string) => `${clientUrls[0]}/invite/${tier}#key=${token}`;
const inviteView = (i: any) => ({
  _id: i._id, email: i.email, name: i.name, phone: i.phone, active: i.active, expiresAt: i.expiresAt, createdAt: i.createdAt,
  link: linkFor(i.tier, i.token),
  registration: i.registrationId ? { registrationId: i.registrationId.registrationId, fullName: i.registrationId.fullName, status: i.registrationId.registrationStatus, payment: i.registrationId.payment?.status } : null,
});

async function emailInvite(invite: { tier: string; email: string; name: string; token: string }) {
  const [ticket, event] = await Promise.all([Ticket.findOne({ tier: invite.tier }), getEvent()]);
  return sendMail(invite.email, 'pass_invite', `Your invitation: ${ticket!.name} – ${event.name}`, {
    title: 'You are invited',
    paragraphs: [`Hello ${invite.name || 'there'},`, `You are invited to book the ${ticket!.name}. This link is for you alone, so please do not share it.`],
    rows: [['Pass', ticket!.name], ['Price', `INR ${ticket!.price.toLocaleString('en-IN')}`]],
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
  await audit(req, 'pass.invite', tier, { email: invite.email });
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
  await audit(req, 'pass.invite_update', invite.tier, { active: invite.active });
  ok(res, { updated: true });
});

export const sendInvite = handler(async (req, res) => {
  const invite = await findInvite(req);
  if (!invite.email) throw new AppError(422, 'This invitation has no email address', 'VALIDATION_ERROR');
  ok(res, { mail: await emailInvite(invite) });
});
