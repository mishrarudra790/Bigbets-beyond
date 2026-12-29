import bcrypt from 'bcrypt';
import crypto from 'crypto';
import type { ClientSession } from 'mongoose';
import type { Request } from 'express';
import { env } from '../config/env';
import { Account, TEMP_FIELDS, TempEvent, TempRegistration } from '../models';
import { findAccount, requireSamePassword } from '../services/account';
import { eventTicket } from '../services/ticketDesign';
import { BCRYPT_ROUNDS } from './auth';
import { audit } from '../middleware';
import { inZone, queueMail, sendMail } from '../services/email';
import { TempEventDoc, fullVisibility, publicEvent, registrationState, siteFor } from '../services/eventMode';
import { assertCurrentVersions, requestMeta } from '../services/legal';
import { AppError, clientUrls, handler, hmac, notFound, ok, safeEqual, transaction } from '../utils';

// Registration for the temporary event that is live. Nothing here reads or writes the summit's registrations, tickets or payments.
type Reg = InstanceType<typeof TempRegistration>;

/** The event in the address, if it is the one being shown. Any other answers as if it did not exist. */
async function liveEvent(req: Request) {
  const site = await siteFor(req);
  if (site.mode !== 'event' || site.event?.slug !== req.params.slug) throw new AppError(404, 'This event is not available at the moment.', 'EVENT_HIDDEN');
  return { event: site.event!, preview: site.preview };
}
export const getTempEventPublic = handler(async (req, res) => ok(res, publicEvent((await liveEvent(req)).event)));

export const countView = handler(async (req, res) => {
  const { event, preview } = await liveEvent(req);
  if (!preview) await TempEvent.updateOne({ _id: event._id }, { $inc: { 'stats.views': 1 } }, { timestamps: false });
  ok(res, { counted: !preview });
});

const tokenOf = (r: { eventId: unknown; code: string }) => hmac(env.LINK_SECRET, `temp-event:${r.eventId}:${r.code}`);
const passUrl = (e: TempEventDoc, r: Reg) => `${clientUrls[0]}/events/${e.slug}/pass/${r.code}#token=${tokenOf(r)}`;
/** For the login page: this person's registration for the event that is live, if any. */
export async function livePass(req: Request, email: string) {
  const site = await siteFor(req);
  if (site.mode !== 'event' || !site.event) return null;
  const reg = await TempRegistration.findOne({ eventId: site.event._id, email, status: { $ne: 'cancelled' } });
  return reg ? { slug: site.event.slug, code: reg.code, token: tokenOf(reg) } : null;
}
const newCode = () => `EVT-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

function mail(e: TempEventDoc, r: Reg) {
  const waiting = r.status === 'pending';
  queueMail(() => sendMail(r.email, 'temp_event', `${waiting ? 'Registration received' : 'You are registered'} – ${e.name}`, {
    brand: e.name, organizer: e.organizer || undefined,
    title: waiting ? 'We have your registration' : 'You are registered',
    paragraphs: [`Hello ${r.fullName},`, waiting ? 'The organisers will review your registration. We will email you when it is approved.' : 'Your place is confirmed. Open the button below when the event starts. The link is personal, so please do not share it.'],
    rows: [['Event', e.name], ['Date and time', inZone(e.startTime, e.timeZone)], ['Registration', r.code]],
    button: { label: 'Open my registration', url: passUrl(e, r) },
  }));
}

/** Takes one place, unless the event is full. The check and the change are a single step, so simultaneous sign-ups cannot overbook. */
async function takeSeat(eventId: unknown, session: ClientSession) {
  const taken = await TempEvent.findOneAndUpdate({ _id: eventId, $or: [{ capacity: 0 }, { $expr: { $lt: ['$seats', '$capacity'] } }] }, { $inc: { seats: 1 } }, { session, timestamps: false });
  if (!taken) throw new AppError(409, 'This event is full.', 'FULL');
}

const CLOSED = { soon: 'Registration has not opened yet.', closed: 'Registration is closed.', full: 'This event is full.' } as const;
export const registerForEvent = handler(async (req, res) => {
  const { event, preview } = await liveEvent(req);
  if (!fullVisibility(event.visibility).registration) throw new AppError(404, 'Registration is not available at the moment.', 'EVENT_HIDDEN');
  if (preview) throw new AppError(409, 'This is a preview, so nobody can register here.', 'PREVIEW');
  const state = registrationState(event);
  if (state !== 'open') throw new AppError(409, CLOSED[state], state === 'full' ? 'FULL' : 'REGISTRATION_CLOSED');
  const body = req.body;
  await assertCurrentVersions(body.termsVersion, body.privacyVersion);

  // The event's own form decides what is asked for; anything else that was sent is left out.
  const problems: { field: string; message: string }[] = [];
  const fields = (event.fields ?? {}) as Record<string, string>;
  const values: Record<string, string> = {};
  for (const key of TEMP_FIELDS) {
    const rule = fields[key] ?? 'hidden';
    if (rule === 'hidden') continue;
    values[key] = body[key] ?? '';
    if (!values[key] && rule === 'required') problems.push({ field: key, message: 'Required' });
  }
  if (values.category && !event.categories.includes(values.category)) problems.push({ field: 'category', message: 'Choose one from the list' });
  const answers = event.questions.map((q) => ({ q, value: String(body.answers[q.id ?? ''] ?? '') }));
  for (const { q, value } of answers) {
    if (!value && q.required) problems.push({ field: q.label ?? '', message: 'Required' });
    if (value && q.type === 'choice' && !q.options.includes(value)) problems.push({ field: q.label ?? '', message: 'Choose one from the list' });
  }
  if (problems.length) throw new AppError(422, 'Please check the highlighted fields', 'VALIDATION', problems);

  const again = async () => {
    const mine = await TempRegistration.findOne({ eventId: event._id, email: body.email });
    // Only the inbox's owner gets the link: this answer goes to whoever typed the address.
    if (mine && mine.status !== 'cancelled') mail(event, mine);
    return new AppError(409, 'This email address is already registered for this event. We have sent the personal link to it again.', 'ALREADY_REGISTERED');
  };
  if (await TempRegistration.exists({ eventId: event._id, email: body.email })) throw await again();
  const found = await findAccount(body.email);
  const known = Boolean(found.reg?.passwordHash || found.account);
  if (known) await requireSamePassword(req, body.email, body.password);
  let reg: Reg;
  try {
    reg = await transaction(async (session) => {
      await takeSeat(event._id, session);
      const [created] = await TempRegistration.create([{
        eventId: event._id, code: newCode(), fullName: body.fullName, email: body.email, ...values,
        answers: answers.filter((a) => a.value).map((a) => ({ label: a.q.label, value: a.value })),
        status: event.meetingAccess === 'approved' ? 'pending' : 'confirmed',
        consent: { termsVersion: body.termsVersion, privacyVersion: body.privacyVersion, communication: body.communicationConsent, acceptedAt: new Date(), ...requestMeta(req) },
      }], { session });
      return created;
    });
  } catch (err: any) {
    if (err?.code === 11000) throw await again();
    throw err;
  }
  if (!known) await Account.updateOne({ email: body.email }, { $set: { passwordHash: await bcrypt.hash(body.password, BCRYPT_ROUNDS) } }, { upsert: true });
  mail(event, reg);
  ok(res, { code: reg.code, token: tokenOf(reg), status: reg.status }, 201);
});

/** The registration in the address, for the holder of its personal link only. */
async function mine(req: Request, event: TempEventDoc) {
  const reg = await TempRegistration.findOne({ code: String(req.params.code), eventId: event._id });
  if (!reg || !safeEqual(req.get('x-access-token') ?? '', tokenOf(reg))) throw notFound('Registration');
  return reg;
}
type Door = 'open' | 'soon' | 'ended' | 'approval' | 'cancelled' | 'not-set' | 'private';
function door(e: TempEventDoc, r: Reg, hasLink: boolean, now = Date.now()): Door {
  if (r.status === 'cancelled') return 'cancelled';
  if (e.status !== 'published' || now >= e.endTime.getTime()) return 'ended';
  if (e.meetingAccess === 'private') return 'private';
  if (r.status !== 'confirmed') return 'approval';
  if (now < e.startTime.getTime() - e.joinOpensMinutes * 60_000) return 'soon';
  return hasLink ? 'open' : 'not-set';
}
const withLink = async (e: TempEventDoc) => (await TempEvent.findById(e._id).select('+meetingUrl'))?.meetingUrl ?? '';

export const myRegistration = handler(async (req, res) => {
  const { event } = await liveEvent(req);
  const reg = await mine(req, event);
  const ticket = fullVisibility(event.visibility).ticketing && reg.status === 'confirmed';
  ok(res, {
    code: reg.code, fullName: reg.fullName, email: reg.email, status: reg.status, ticket, drawing: ticket ? await eventTicket(event, reg) : null,
    door: door(event, reg, Boolean(await withLink(event))), opensAt: new Date(event.startTime.getTime() - event.joinOpensMinutes * 60_000),
    event: publicEvent(event), serverTime: new Date(),
  });
});

const REFUSED: Record<Exclude<Door, 'open'>, string> = {
  soon: 'The meeting has not opened yet.', ended: 'This event has ended.', approval: 'Your registration is waiting for approval.', cancelled: 'This registration was cancelled.',
  'not-set': 'The meeting link will be available here shortly.', private: 'The organisers share the meeting link directly.',
};
/** The only place the meeting link is ever handed out. */
export const joinMeeting = handler(async (req, res) => {
  const { event, preview } = await liveEvent(req);
  const reg = await mine(req, event);
  const url = await withLink(event);
  const state = door(event, reg, Boolean(url));
  if (state !== 'open') throw new AppError(403, REFUSED[state], 'NOT_ELIGIBLE');
  if (!preview && !reg.joinedAt) {
    await TempRegistration.updateOne({ _id: reg._id }, { joinedAt: new Date() });
    await TempEvent.updateOne({ _id: event._id }, { $inc: { 'stats.joins': 1 } }, { timestamps: false });
  }
  ok(res, { url });
});

// ---------- Super Admin ----------
export const setTempRegistration = handler(async (req, res) => {
  const { status } = req.body as { status: 'confirmed' | 'cancelled' };
  const { reg, before } = await transaction(async (session) => {
    const found = await TempRegistration.findOne({ _id: req.params.id }).session(session);
    if (!found) throw notFound('Registration');
    const was = found.status;
    if (was !== status) {
      if (was === 'cancelled') await takeSeat(found.eventId, session);
      if (status === 'cancelled') await TempEvent.updateOne({ _id: found.eventId, seats: { $gt: 0 } }, { $inc: { seats: -1 } }, { session, timestamps: false });
      found.status = status;
      await found.save({ session });
    }
    return { reg: found, before: was };
  });
  if (before !== status) {
    await audit(req, 'tempevent.registration', reg.code, { from: before, to: status });
    const event = await TempEvent.findById(reg.eventId);
    if (event && status === 'confirmed') mail(event, reg);
  }
  ok(res, reg);
});
