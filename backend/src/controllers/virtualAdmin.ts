import { audit } from '../middleware';
import { Announcement, Registration, getBanner, RoomMessage, RoomParticipant, RoomRequest, Speaker, StageQuestion, StageSession, Stat, VirtualRoom } from '../models';
import { env } from '../config/env';
import { notifyGuestRoom } from '../services/email';
import { AppError, guestRoomUrl, handler, notFound, ok, randomToken } from '../utils';
import { activeInRooms, release, releaseAll, roomState, sweepStale, viewerCount } from './virtual';

const isOwner = (req: any) => req.admin?.role === 'superadmin';
const ownerOnly = (req: any) => {
  if (!isOwner(req)) throw new AppError(403, 'Only the Super Admin can do this', 'FORBIDDEN');
};

// ---- Main stage -----------------------------------------------------------------------------
export const listStage = handler(async (_req, res) => ok(res, await StageSession.find().populate('speakerId', 'name designation organization').sort({ startTime: 1 })));

export const createStage = handler(async (req, res) => {
  const s = await StageSession.create(req.body);
  await audit(req, 'stage.create', s.id, { title: s.title });
  ok(res, s, 201);
});
export const updateStage = handler(async (req, res) => {
  const s = await StageSession.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!s) throw notFound('Session');
  await audit(req, 'stage.update', s.id, { title: s.title });
  ok(res, s);
});
export const deleteStage = handler(async (req, res) => {
  const s = await StageSession.findById(req.params.id);
  if (!s) throw notFound('Session');
  if (s.status === 'live') throw new AppError(409, 'End the live session before deleting it', 'LIVE');
  await s.deleteOne();
  await audit(req, 'stage.delete', s.id, { title: s.title });
  ok(res, { deleted: true });
});
export const stageAction = handler(async (req, res) => {
  const s = await StageSession.findById(req.params.id);
  if (!s) throw notFound('Session');
  const { action } = req.body as { action: 'start' | 'end' };
  if (action === 'start') {
    if (await StageSession.exists({ status: 'live', _id: { $ne: s._id } })) throw new AppError(409, 'Another session is already live. End it first.', 'LIVE');
    s.status = 'live';
    s.startedAt = new Date();
  } else {
    s.status = 'completed';
    s.endedAt = new Date();
  }
  await s.save();
  await audit(req, `stage.${action}`, s.id, { title: s.title });
  ok(res, s);
});

export const listQuestions = handler(async (_req, res) => ok(res, await StageQuestion.find({ status: { $ne: 'hidden' } }).sort({ createdAt: -1 }).limit(200)));
export const setQuestion = handler(async (req, res) => {
  const q = await StageQuestion.findByIdAndUpdate(req.params.id, { status: req.body.status }, { new: true });
  if (!q) throw notFound('Question');
  ok(res, q);
});

export const createAnnouncement = handler(async (req, res) => {
  if (req.body.scope === 'room' && !req.body.roomId) throw new AppError(400, 'Choose the room for this announcement', 'VALIDATION');
  const a = await Announcement.create({ ...req.body, createdBy: req.admin?.email });
  await audit(req, 'announcement.create', a.id, { scope: a.scope });
  ok(res, a, 201);
});
export const listAnnouncements = handler(async (_req, res) => ok(res, await Announcement.find().sort({ createdAt: -1 }).limit(30)));
export const deleteAnnouncement = handler(async (req, res) => {
  if (!(await Announcement.findByIdAndDelete(req.params.id))) throw notFound('Announcement');
  ok(res, { deleted: true });
});

// ---- Guest invitations -----------------------------------------------------------------------
export type Invitation = { state: 'sent' | 'not_configured' | 'failed' | 'no_guest' | 'no_email'; to?: string; link?: string };

/** Emails the assigned guest their room details and personal join link. Never throws. */
async function inviteGuest(room: any): Promise<Invitation> {
  if (!room.guestId) return { state: 'no_guest' };
  const guest = await Speaker.findById(room.guestId._id ?? room.guestId).select('+email');
  if (!guest) return { state: 'no_guest' };
  const link = guestRoomUrl(String(room._id), String(guest._id));
  if (!guest.email) return { state: 'no_email', link };
  try {
    const state = await notifyGuestRoom({ name: guest.name, email: guest.email }, room, link);
    // "not_configured" means no SMTP server is set up: nothing was delivered.
    if (state === 'sent') await VirtualRoom.updateOne({ _id: room._id }, { guestInvitedAt: new Date(), guestInvitedTo: guest.email });
    return { state, to: guest.email, link };
  } catch {
    return { state: 'failed', to: guest.email, link };
  }
}

export const resendInvitation = handler(async (req, res) => {
  const room = await VirtualRoom.findById(req.params.id);
  if (!room) throw notFound('Room');
  const invitation = await inviteGuest(room);
  await audit(req, 'vroom.invite', room.id, { state: invitation.state });
  ok(res, { invitation, smtpConfigured: Boolean(env.SMTP_HOST) });
});

export const guestLink = handler(async (req, res) => {
  const room = await VirtualRoom.findById(req.params.id);
  if (!room) throw notFound('Room');
  if (!room.guestId) throw new AppError(409, 'Assign a guest to this room first.', 'NO_GUEST');
  ok(res, { link: guestRoomUrl(String(room._id), String(room.guestId)) });
});

// ---- Rooms ----------------------------------------------------------------------------------
const view = (r: any, pending = 0) => ({ ...r.toObject(), state: roomState(r), pendingRequests: pending });

export const listAdminRooms = handler(async (_req, res) => {
  await sweepStale();
  const rooms = await VirtualRoom.find().populate('guestId', 'name designation organization image').sort({ category: 1, startTime: 1 });
  const pending = await RoomRequest.aggregate([{ $match: { status: 'pending', kind: 'approval' } }, { $group: { _id: '$roomId', n: { $sum: 1 } } }]);
  const waiting = await RoomRequest.aggregate([{ $match: { status: 'pending', kind: 'waitlist' } }, { $group: { _id: '$roomId', n: { $sum: 1 } } }]);
  const by = (rows: any[]) => Object.fromEntries(rows.map((p) => [String(p._id), p.n]));
  const [p, w] = [by(pending), by(waiting)];
  ok(res, rooms.map((r) => ({ ...view(r, p[String(r._id)] ?? 0), waiting: w[String(r._id)] ?? 0 })));
});

async function nextTable(category: string) {
  return `${category === 'qa' ? 'Q' : category === 'startup' ? 'S' : 'E'}-${(await VirtualRoom.countDocuments({ category })) + 1}`;
}

export const createRoom = handler(async (req, res) => {
  ownerOnly(req);
  const body = { ...req.body };
  body.tableNumber ||= await nextTable(body.category);
  const room = await VirtualRoom.create({ ...body, jitsiRoom: `beyond27-${randomToken(10)}` });
  await audit(req, 'vroom.create', room.id, { name: room.name });
  const invitation = room.guestId ? await inviteGuest(room) : undefined;
  ok(res, { ...view(room), invitation }, 201);
});

export const updateRoom = handler(async (req, res) => {
  ownerOnly(req);
  const room = await VirtualRoom.findById(req.params.id);
  if (!room) throw notFound('Room');
  const { status: _ignored, ...rest } = req.body; // status changes go through the actions
  const previousGuest = room.guestId ? String(room.guestId) : '';
  if (rest.capacity < room.participantCount) throw new AppError(409, `${room.participantCount} people are inside; capacity cannot be lower.`, 'CAPACITY');
  room.set(rest);
  await room.save();
  await audit(req, 'vroom.update', room.id, { name: room.name });
  // A newly assigned guest is told straight away. Other edits do not send mail; use "Email guest" to resend.
  const invitation = room.guestId && String(room.guestId) !== previousGuest ? await inviteGuest(room) : undefined;
  ok(res, { ...view(room), invitation });
});

export const duplicateRoom = handler(async (req, res) => {
  ownerOnly(req);
  const src = await VirtualRoom.findById(req.params.id);
  if (!src) throw notFound('Room');
  const copy = await VirtualRoom.create({
    ...src.toObject({ depopulate: true }), _id: undefined, createdAt: undefined, updatedAt: undefined,
    guestInvitedAt: undefined, guestInvitedTo: '', name: `${src.name} (copy)`, tableNumber: await nextTable(src.category), status: 'draft', participantCount: 0, paused: false, jitsiRoom: `beyond27-${randomToken(10)}`,
  } as any);
  await audit(req, 'vroom.duplicate', copy.id, { from: src.id });
  ok(res, view(copy), 201);
});

export const deleteRoom = handler(async (req, res) => {
  ownerOnly(req);
  const room = await VirtualRoom.findById(req.params.id);
  if (!room) throw notFound('Room');
  if (room.participantCount > 0 || room.status === 'live' || room.status === 'open') throw new AppError(409, 'Close the room and let everyone leave before deleting it.', 'IN_USE');
  await Promise.all([room.deleteOne(), RoomParticipant.deleteMany({ roomId: room._id }), RoomRequest.deleteMany({ roomId: room._id }), RoomMessage.deleteMany({ roomId: room._id })]);
  await audit(req, 'vroom.delete', room.id, { name: room.name });
  ok(res, { deleted: true });
});

export const setCapacity = handler(async (req, res) => {
  ownerOnly(req);
  // Never drop below the number of people inside; the check and write are one atomic operation.
  const room = await VirtualRoom.findOneAndUpdate({ _id: req.params.id, participantCount: { $lte: req.body.capacity } }, { capacity: req.body.capacity }, { new: true });
  if (!room) throw new AppError(409, 'More people are inside than that capacity allows.', 'CAPACITY');
  await audit(req, 'vroom.capacity', room.id, { capacity: room.capacity });
  ok(res, view(room));
});

export const roomAction = handler(async (req, res) => {
  const room = await VirtualRoom.findById(req.params.id);
  if (!room) throw notFound('Room');
  const { action } = req.body as { action: string };
  if (action === 'publish' || action === 'unpublish') ownerOnly(req);
  switch (action) {
    case 'publish':
      if (room.status === 'draft') room.status = 'upcoming';
      break;
    case 'unpublish':
      if (room.participantCount) throw new AppError(409, 'People are inside. Close the room first.', 'IN_USE');
      room.status = 'draft';
      break;
    case 'open':
      if (room.status === 'draft') throw new AppError(409, 'Publish the room first', 'DRAFT');
      room.status = 'open';
      room.paused = false;
      break;
    case 'start':
      if (room.status === 'draft') throw new AppError(409, 'Publish the room first', 'DRAFT');
      room.status = 'live';
      room.paused = false;
      break;
    case 'pause': room.paused = true; break;
    case 'resume': room.paused = false; break;
    case 'close':
    case 'complete':
      room.status = action === 'close' ? 'closed' : 'completed';
      await releaseAll(room._id);
      room.participantCount = 0;
      break;
  }
  await room.save();
  await audit(req, `vroom.${action}`, room.id, { name: room.name });
  ok(res, view(room));
});

export const roomPeople = handler(async (req, res) => {
  const [participants, requests] = await Promise.all([
    RoomParticipant.find({ roomId: req.params.id, status: 'active' }).sort({ joinedAt: 1 }),
    RoomRequest.find({ roomId: req.params.id, status: 'pending' }).sort({ createdAt: 1 }),
  ]);
  ok(res, {
    participants: participants.map((p) => ({ _id: p._id, name: p.name, handRaised: p.handRaised, joinedAt: p.joinedAt })),
    requests: requests.map((r) => ({ _id: r._id, name: r.name, kind: r.kind, createdAt: r.createdAt })),
  });
});

export const removeParticipant = handler(async (req, res) => {
  const p = await RoomParticipant.findOne({ _id: req.params.pid, roomId: req.params.id, status: 'active' });
  if (!p) throw notFound('Participant');
  await release(p._id, p.roomId, 'removed');
  await audit(req, 'vroom.remove', req.params.id, { name: p.name });
  ok(res, { removed: true });
});

export const decideRequest = handler(async (req, res) => {
  const r = await RoomRequest.findOne({ _id: req.params.rid, roomId: req.params.id, kind: 'approval', status: 'pending' });
  if (!r) throw notFound('Request');
  r.status = req.body.decision;
  await r.save();
  await audit(req, `vroom.request.${r.status}`, req.params.id, { name: r.name });
  ok(res, r);
});

// ---- Analytics ------------------------------------------------------------------------------
export const analytics = handler(async (_req, res) => {
  await sweepStale();
  const [registered, rooms, stats, viewers, inRooms, pending, guests] = await Promise.all([
    Registration.countDocuments({ registrationStatus: 'approved', active: true }),
    VirtualRoom.find({ status: { $ne: 'draft' } }).sort({ category: 1, startTime: 1 }),
    Stat.find(),
    viewerCount(),
    activeInRooms(),
    RoomRequest.countDocuments({ status: 'pending', kind: 'approval' }),
    Speaker.find({ networkPublished: true }).select('name profileViews linkedinClicks').sort({ profileViews: -1 }),
  ]);
  const stat = (k: string) => stats.find((s) => s.key === k)?.value ?? 0;
  ok(res, {
    registered,
    stageViewers: viewers,
    activeRooms: rooms.filter((r) => r.status === 'open' || r.status === 'live').length,
    completedRooms: rooms.filter((r) => r.status === 'completed' || r.status === 'closed').length,
    peakConcurrent: Math.max(stat('stagePeak') + 0, stat('roomsPeak'), viewers + inRooms),
    stagePeak: stat('stagePeak'),
    participantsInRooms: inRooms,
    pendingRequests: pending,
    profileViews: guests.reduce((n, g) => n + g.profileViews, 0),
    linkedinClicks: guests.reduce((n, g) => n + g.linkedinClicks, 0),
    topGuests: guests.slice(0, 5).map((g) => ({ name: g.name, views: g.profileViews, clicks: g.linkedinClicks })),
    rooms: rooms.map((r) => ({ _id: r._id, name: r.name, category: r.category, state: roomState(r), participants: r.participantCount, capacity: r.capacity, available: Math.max(0, r.capacity - r.participantCount) })),
  });
});

// ---- Main Stage banner ----------------------------------------------------------------------
export const getStageBanner = handler(async (_req, res) => ok(res, await getBanner()));

export const saveStageBanner = handler(async (req, res) => {
  const b = await getBanner();
  // Putting the banner in front of attendees, or taking it down, is a Super Admin decision.
  if (req.body.published !== b.published) ownerOnly(req);
  b.set(req.body);
  await b.save();
  await audit(req, 'stage.banner', b.id, { published: b.published, status: b.status, linkEnabled: b.linkEnabled });
  ok(res, b);
});
