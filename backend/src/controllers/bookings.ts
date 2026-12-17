import bcrypt from 'bcrypt';
import type { Request } from 'express';
import { Registration, Room, Session, getEvent } from '../models';
import { audit, readAdmin } from '../middleware';
import { createRegistration, isConfirmed, setRegistrationStatus } from '../services/booking';
import { BCRYPT_ROUNDS } from './auth';
import { sendMail } from '../services/email';
import { assertConsent, needsAcceptance, requestMeta } from '../services/legal';
import { AppError, accessToken, bookingUrl, escapeRegex, handler, notFound, ok, safeEqual } from '../utils';

/** Participants prove ownership with the private token from their link; admins use their session. */
async function authorise(req: Request, registrationId: string) {
  const token = req.get('x-access-token') ?? '';
  if (token && safeEqual(token, accessToken(registrationId))) return 'participant';
  if (await readAdmin(req)) return 'admin';
  throw new AppError(401, 'This link is not valid. Request a new booking link by email.', 'UNAUTHENTICATED');
}

async function publicView(registrationId: string) {
  const reg = await Registration.findOne({ registrationId }).populate<{ ticketId: any }>('ticketId', 'name tier').populate<{ roomId: any }>('roomId', 'name');
  if (!reg) throw notFound('Registration');
  const event = await getEvent();
  return {
    registrationId: reg.registrationId,
    fullName: reg.fullName,
    email: reg.email,
    ticket: reg.ticketId?.name ?? '',
    passTier: reg.ticketId?.tier ?? '',
    registrationStatus: reg.registrationStatus,
    confirmed: isConfirmed(reg),
    consent: {
      needsAcceptance: await needsAcceptance(reg),
      communication: Boolean(reg.consent?.communication),
      recording: Boolean(reg.consent?.recording),
    },
    payment: reg.payment && reg.payment.status !== 'not_required' ? { status: reg.payment.status, amount: reg.payment.amount } : null,
    room: reg.roomId ? { id: reg.roomId._id, name: reg.roomId.name } : null,
    eventName: event.name,
    eventDate: event.startTime,
  };
}

export const register = handler(async (req, res) => {
  const reg = await createRegistration(req.body, requestMeta(req));
  ok(res, { ...(await publicView(reg.registrationId)), accessToken: accessToken(reg.registrationId) }, 201);
});

export const getRegistration = handler(async (req, res) => {
  const id = req.params.id;
  // Admins may use either the database id or the public registration id.
  if (/^[a-f0-9]{24}$/i.test(id)) {
    if (!(await readAdmin(req))) throw new AppError(401, 'Please sign in', 'UNAUTHENTICATED');
    const reg = await Registration.findById(id).populate('ticketId', 'name').populate('roomId', 'name');
    if (!reg) throw notFound('Registration');
    return ok(res, reg.toObject());
  }
  await authorise(req, id);
  ok(res, await publicView(id));
});

// Compared against when there is no account, so timing does not reveal which emails are registered.
const NO_ACCOUNT_HASH = bcrypt.hashSync('no-such-participant', BCRYPT_ROUNDS);

export const participantLogin = handler(async (req, res) => {
  const reg = await Registration.findOne({ email: req.body.email }).sort({ active: -1, createdAt: -1 }).select('+passwordHash');
  const valid = await bcrypt.compare(req.body.password, reg?.passwordHash ?? NO_ACCOUNT_HASH);
  if (!reg || !valid) throw new AppError(401, 'Incorrect email or password', 'INVALID_CREDENTIALS');
  ok(res, { registrationId: reg.registrationId, accessToken: accessToken(reg.registrationId) });
});

export function registrationFilter(q: { search?: string; country?: string; ticketId?: string; status?: string; unassigned?: string }) {
  const filter: Record<string, unknown> = {};
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ fullName: rx }, { email: rx }, { registrationId: rx }];
  }
  if (q.country) filter.country = q.country;
  if (q.ticketId) filter.ticketId = q.ticketId;
  if (q.status) filter.registrationStatus = q.status;
  if (q.unassigned) filter.roomId = null;
  return filter;
}

export const listRegistrations = handler(async (req, res) => {
  const q = req.query as any;
  const filter = registrationFilter(q);
  const [items, total, countries] = await Promise.all([
    Registration.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).populate('ticketId', 'name').populate('roomId', 'name'),
    Registration.countDocuments(filter),
    Registration.distinct('country'),
  ]);
  ok(res, items, 200, { total, page: q.page, pages: Math.max(1, Math.ceil(total / q.limit)), countries: countries.sort() });
});

export const updateStatus = handler(async (req, res) => {
  const reg = await setRegistrationStatus(req.params.id, req.body.status);
  await audit(req, `registration.${req.body.status}`, reg.registrationId);
  ok(res, reg);
});

export const accessLink = handler(async (req, res) => {
  const reg = await Registration.findOne({ email: req.body.email }).sort({ active: -1, createdAt: -1 });
  if (reg) {
    await sendMail(reg.email, 'access_link', 'Your private booking link', {
      title: 'Your booking link',
      paragraphs: [`Hello ${reg.fullName},`, 'Open your booking with the button below. Do not share this link.'],
      rows: [['Registration ID', reg.registrationId]],
      button: { label: 'Open my booking', url: bookingUrl(reg.registrationId) },
    });
  }
  ok(res, { message: 'If a registration exists for that email, we have sent the link.' });
});

export const joinRoom = handler(async (req, res) => {
  const id = req.params.id;
  if ((await authorise(req, id)) !== 'participant') throw new AppError(403, 'Only the participant can join', 'FORBIDDEN');
  const reg = await Registration.findOne({ registrationId: id });
  if (!reg) throw notFound('Registration');
  if (!isConfirmed(reg)) throw new AppError(403, 'Your booking is not confirmed yet', 'NOT_ELIGIBLE');
  await assertConsent(reg);
  const room = await Room.findOne({ _id: reg.roomId, assignedParticipants: reg._id }).populate('leaderId', 'name');
  if (!room) throw new AppError(403, 'You have not been assigned to a room yet', 'NO_ROOM');
  if (!room.meetingUrl) throw new AppError(409, 'The joining link has not been published yet. Please check back closer to the event.', 'NO_LINK');
  const schedule = await Session.find({ roomId: room._id }).sort({ startTime: 1 }).select('title startTime endTime');
  ok(res, { room: room.name, meetingUrl: room.meetingUrl, qaInfo: room.qaInfo, schedule });
});
