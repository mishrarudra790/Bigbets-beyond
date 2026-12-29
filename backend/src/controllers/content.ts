import { Registration, VirtualRoom, Room, Session, Speaker, Ticket, Upload, getEvent, shiftSessions, EventSettings, ContactMessage } from '../models';
import { env } from '../config/env';
import { audit, readAdmin } from '../middleware';
import { sendMail } from '../services/email';
import { summitVisible } from '../services/eventMode';
import { assignRoom } from '../services/booking';
import { AppError, handler, notFound, ok, transaction } from '../utils';
import type { Request } from 'express';
import { createHash, randomBytes } from 'crypto';

/** Content is hidden from the public until the event is published. */
async function visibility(req: Request) {
  const admin = await readAdmin(req);
  const event = await getEvent();
  return { admin, event, visible: Boolean(admin) || event.published };
}

// ---------- Event ----------
export const getEventDetails = handler(async (req, res) => {
  const e = await getEvent();
  // With sponsorships hidden, only the organisers named in About are left. Administrators always get the whole list they edit.
  const partnersHidden = !(await summitVisible(req, 'sponsorships'));
  ok(res, {
    name: e.name, tagline: e.tagline, startTime: e.startTime, endTime: e.endTime, timeZone: e.timeZone, organizers: e.organizers,
    serverTime: new Date(), // countdowns follow this, not the visitor's own clock
    about: e.about, contactEmail: e.contactEmail, published: e.published,
    partners: partnersHidden ? e.partners.filter((p) => /organi[sz]er/i.test(p.category ?? '')) : e.partners, ...(partnersHidden ? { partnersHidden } : {}),
  });
});

export const updateEvent = handler(async (req, res) => {
  await getEvent();
  const before = await EventSettings.findOne({ key: 'main' });
  const { startTime, endTime } = req.body;
  const retimed = Boolean(before && startTime) && (before!.startTime.getTime() !== startTime.getTime() || before!.endTime.getTime() !== endTime.getTime());
  if (retimed && req.admin!.role !== 'superadmin') throw new AppError(403, 'Only the Super Admin can change the event date and time', 'FORBIDDEN');
  const reschedule = retimed && before!.startTime.getTime() !== startTime.getTime();
  const event = await EventSettings.findOneAndUpdate(
    { key: 'main' },
    { ...req.body, ...(reschedule ? { $unset: { reminderSentAt: 1 } } : {}) },
    { new: true },
  );
  await audit(req, 'event.update', 'main', { published: req.body.published });
  ok(res, event);
});

export const updateEventTime = handler(async (req, res) => {
  const before = await getEvent();
  const { startTime, endTime, timeZone, moveSessions } = req.body;
  const moved = startTime.getTime() - before.startTime.getTime();
  await EventSettings.updateOne({ key: 'main' }, { $set: { startTime, endTime, timeZone }, ...(moved ? { $unset: { reminderSentAt: 1 } } : {}) });
  if (moveSessions && moved) await shiftSessions(moved);
  await audit(req, 'event.retime', 'main', { startTime, endTime, timeZone, movedSessions: Boolean(moveSessions && moved) });
  ok(res, { startTime, endTime, timeZone });
});

export const updatePartners = handler(async (req, res) => {
  await getEvent();
  await EventSettings.updateOne({ key: 'main' }, { partners: req.body.partners });
  await audit(req, 'partners.update', 'main', { count: req.body.partners.length });
  ok(res, { partners: req.body.partners });
});

// ---------- Speakers ----------
const speakerFields = 'name designation organization country image biography linkedin sessionIds order isSample category industry networkPublished';
const privateFields = '+email +phone +whatsapp +selfRegistered +consentAt';

export const listSpeakers = handler(async (req, res) => {
  const v = await visibility(req);
  if (!v.visible) return ok(res, []);
  ok(res, await Speaker.find().select(v.admin ? `${speakerFields} ${privateFields}` : speakerFields).sort({ order: 1, name: 1 }).populate('sessionIds', 'title startTime endTime category'));
});

export const getSpeaker = handler(async (req, res) => {
  const v = await visibility(req);
  const speaker = v.visible
    ? await Speaker.findById(req.params.id).select(v.admin ? `${speakerFields} ${privateFields}` : speakerFields).populate('sessionIds', 'title description startTime endTime category')
    : null;
  if (!speaker) throw notFound('Speaker');
  ok(res, speaker);
});

/** Session.speakerId is the source of truth; Speaker.sessionIds mirrors it. */
async function syncSpeakerSessions() {
  const speakers = await Speaker.find().select('_id');
  for (const s of speakers) {
    const ids = await Session.find({ speakerId: s._id }).sort({ startTime: 1 }).distinct('_id');
    await Speaker.updateOne({ _id: s._id }, { sessionIds: ids });
  }
}

async function applySessionAssignment(speakerId: unknown, sessionIds?: string[]) {
  if (!sessionIds) return;
  await Session.updateMany({ speakerId, _id: { $nin: sessionIds } }, { speakerId: null });
  await Session.updateMany({ _id: { $in: sessionIds } }, { speakerId });
  await syncSpeakerSessions();
}

export const createSpeaker = handler(async (req, res) => {
  const { sessionIds, ...data } = req.body;
  const speaker = await Speaker.create(data);
  await applySessionAssignment(speaker._id, sessionIds);
  await audit(req, 'speaker.create', speaker.id, { name: speaker.name });
  ok(res, await Speaker.findById(speaker._id), 201);
});

export const updateSpeaker = handler(async (req, res) => {
  const { sessionIds, ...data } = req.body;
  const speaker = await Speaker.findByIdAndUpdate(req.params.id, data, { new: true });
  if (!speaker) throw notFound('Speaker');
  await applySessionAssignment(speaker._id, sessionIds);
  await audit(req, 'speaker.update', speaker.id);
  ok(res, await Speaker.findById(speaker._id));
});

export const deleteSpeaker = handler(async (req, res) => {
  const assigned = await VirtualRoom.countDocuments({ guestId: req.params.id });
  if (assigned) throw new AppError(409, `This guest is assigned to ${assigned} virtual room(s). Reassign or delete those rooms first.`, 'IN_USE');
  const speaker = await Speaker.findByIdAndDelete(req.params.id);
  if (!speaker) throw notFound('Speaker');
  await Session.updateMany({ speakerId: speaker._id }, { speakerId: null });
  await Room.updateMany({ leaderId: speaker._id }, { leaderId: null });
  await audit(req, 'speaker.delete', speaker.id, { name: speaker.name });
  ok(res, { deleted: true });
});

/** Stores a JPG, PNG or WebP after checking the file's signature bytes, not the declared type. */
export async function storeImage(b: Buffer) {
  const type =
    b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'image/jpeg'
    : b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? 'image/png'
    : b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP' ? 'image/webp'
    : null;
  if (!type) throw new AppError(400, 'Only JPG, PNG or WebP images are allowed', 'INVALID_FILE');
  const upload = await Upload.create({ data: b, contentType: type });
  return { id: upload.id as string, url: `/api/uploads/${upload.id}` };
}

export const uploadImage = handler(async (req, res) => {
  if (!req.file) throw new AppError(400, 'Choose an image to upload', 'NO_FILE');
  const { id, url } = await storeImage(req.file.buffer);
  await audit(req, 'upload.create', id);
  ok(res, { url }, 201);
});

/** A PDF for visitors to read or save, checked by its first bytes. */
export const uploadPdf = handler(async (req, res) => {
  if (!req.file) throw new AppError(400, 'Choose a PDF to upload', 'NO_FILE');
  if (req.file.buffer.subarray(0, 5).toString() !== '%PDF-') throw new AppError(400, 'Only PDF files are allowed', 'INVALID_FILE');
  const name = req.file.originalname.replace(/\.pdf$/i, '').replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 80) || 'Agenda';
  const upload = await Upload.create({ data: req.file.buffer, contentType: 'application/pdf', name: `${name}.pdf` });
  await audit(req, 'upload.create', upload.id);
  ok(res, { url: `/api/uploads/${upload.id}` }, 201);
});

export const getUpload = handler(async (req, res) => {
  const upload = await Upload.findById(req.params.id);
  if (!upload?.data) throw notFound('File');
  res.set({ 'Content-Type': upload.contentType!, 'Cache-Control': 'public, max-age=31536000, immutable', 'Cross-Origin-Resource-Policy': 'cross-origin' });
  if (req.query.download && upload.name) res.attachment(upload.name);
  res.send(upload.data);
});

// ---------- Agenda ----------
export const listAgenda = handler(async (req, res) => {
  if (!(await visibility(req)).visible) return ok(res, []);
  ok(res, await Session.find().sort({ startTime: 1 }).populate('speakerId', 'name designation organization').populate('roomId', 'name'));
});

export const createSession = handler(async (req, res) => {
  const session = await Session.create(req.body);
  await syncSpeakerSessions();
  await audit(req, 'session.create', session.id, { title: session.title });
  ok(res, session, 201);
});

export const updateSession = handler(async (req, res) => {
  const session = await Session.findByIdAndUpdate(req.params.id, req.body, { new: true });
  if (!session) throw notFound('Session');
  await syncSpeakerSessions();
  await audit(req, 'session.update', session.id);
  ok(res, session);
});

export const deleteSession = handler(async (req, res) => {
  const session = await Session.findByIdAndDelete(req.params.id);
  if (!session) throw notFound('Session');
  await Room.updateMany({ sessionId: session._id }, { sessionId: null });
  await syncSpeakerSessions();
  await audit(req, 'session.delete', session.id, { title: session.title });
  ok(res, { deleted: true });
});

// ---------- Rooms ----------
async function roomViews(filter: object, isAdmin: boolean) {
  const rooms = await Room.find(filter)
    .sort({ name: 1 })
    .populate('leaderId', 'name designation organization image')
    .populate('sessionId', 'title startTime endTime');
  const schedule = await Session.find({ roomId: { $in: rooms.map((r) => r._id) } }).sort({ startTime: 1 }).select('title startTime endTime roomId');
  return rooms.map((r) => {
    const { assignedParticipants, meetingUrl, ...room } = r.toObject();
    return {
      ...room,
      occupancy: assignedParticipants.length,
      availableSeats: Math.max(0, room.capacity - assignedParticipants.length),
      schedule: schedule.filter((s) => s.roomId?.equals(r._id)),
      ...(isAdmin ? { assignedParticipants, meetingUrl } : {}),
    };
  });
}

export const listRooms = handler(async (req, res) => {
  const { admin, visible } = await visibility(req);
  ok(res, visible ? await roomViews({}, Boolean(admin)) : []);
});

export const getRoom = handler(async (req, res) => {
  const { admin, visible } = await visibility(req);
  const [room] = visible ? await roomViews({ _id: req.params.id }, Boolean(admin)) : [];
  if (!room) throw notFound('Room');
  const participants = admin
    ? await Registration.find({ _id: { $in: (room as any).assignedParticipants } }).select('registrationId fullName email country')
    : undefined;
  ok(res, { ...room, participants });
});

export const createRoom = handler(async (req, res) => {
  const room = await Room.create(req.body);
  await audit(req, 'room.create', room.id, { name: room.name });
  ok(res, room, 201);
});

export const updateRoom = handler(async (req, res) => {
  const room = await transaction(async (session) => {
    const room = await Room.findById(req.params.id).session(session);
    if (!room) throw notFound('Room');
    if (req.body.capacity < room.assignedParticipants.length) {
      throw new AppError(409, `Capacity cannot be below the ${room.assignedParticipants.length} participants already assigned`, 'CAPACITY');
    }
    room.set(req.body);
    return room.save({ session });
  });
  await audit(req, 'room.update', room.id);
  ok(res, room);
});

export const assignToRoom = handler(async (req, res) => {
  const reg = await assignRoom(req.params.id, req.body.registrationId, req.body.remove);
  await audit(req, req.body.remove ? 'room.unassign' : 'room.assign', req.params.id, { registration: reg.registrationId });
  ok(res, reg);
});

// ---------- Tickets ----------
export const listTickets = handler(async (req, res) => {
  const { admin, visible } = await visibility(req);
  if (!visible) return ok(res, []);
  ok(res, await Ticket.find(admin ? {} : { enabled: true }).sort({ order: 1, name: 1 }));
});

export const createTicket = handler(async (req, res) => {
  const ticket = await Ticket.create({ ...req.body, available: req.body.capacity });
  await audit(req, 'ticket.create', ticket.id, { name: ticket.name });
  ok(res, ticket, 201);
});

export const updateTicket = handler(async (req, res) => {
  const ticket = await transaction(async (session) => {
    const ticket = await Ticket.findById(req.params.id).session(session);
    if (!ticket) throw notFound('Ticket');
    if (ticket.tier) throw new AppError(409, 'Manage this pass under Ticket Management', 'IS_PASS');
    const available = ticket.available + (req.body.capacity - ticket.capacity);
    if (available < 0) throw new AppError(409, `Capacity cannot be below the ${ticket.capacity - ticket.available} seats already taken`, 'CAPACITY');
    ticket.set({ ...req.body, available });
    return ticket.save({ session });
  });
  await audit(req, 'ticket.update', ticket.id, { enabled: ticket.enabled });
  ok(res, ticket);
});

export const deleteTicket = handler(async (req, res) => {
  if (await Registration.exists({ ticketId: req.params.id })) {
    throw new AppError(409, 'This ticket has registrations. Disable it instead.', 'IN_USE');
  }
  if (await Ticket.exists({ _id: req.params.id, tier: { $ne: null } })) throw new AppError(409, 'Passes cannot be deleted. Stop their sale instead.', 'IS_PASS');
  const ticket = await Ticket.findByIdAndDelete(req.params.id);
  if (!ticket) throw notFound('Ticket');
  await audit(req, 'ticket.delete', ticket.id, { name: ticket.name });
  ok(res, { deleted: true });
});

// ---------- Contact ----------
const hashKey = (key: string) => createHash('sha256').update(key).digest('hex');

/** The asker's own questions with any replies. An id is answered only together with its secret key. */
export const contactReplies = handler(async (req, res) => {
  const items: { id: string; key: string }[] = req.body.items;
  const found = await ContactMessage.find({ _id: { $in: items.map((i) => i.id) } }).select('+replyKey').sort({ createdAt: -1 });
  const mine = found.filter((m) => items.some((i) => i.id === m.id && hashKey(i.key) === m.replyKey));
  ok(res, mine.map((m) => ({ id: m.id, subject: m.subject, message: m.message, createdAt: m.get('createdAt'), reply: m.reply, repliedAt: m.repliedAt })));
});
export const contact = handler(async (req, res) => {
  const key = randomBytes(32).toString('hex');
  const msg = await ContactMessage.create({ ...req.body, replyKey: hashKey(key) });
  const event = await getEvent();
  const to = event.contactEmail || env.CONTACT_EMAIL;
  if (to) {
    await sendMail(to, 'contact', `Website enquiry: ${req.body.subject}`, {
      title: 'New website enquiry',
      paragraphs: [req.body.message],
      rows: [['Name', req.body.name], ['Email', req.body.email]],
      replyTo: req.body.email,
    });
  }
  ok(res, { id: msg.id, key }, 201);
});
