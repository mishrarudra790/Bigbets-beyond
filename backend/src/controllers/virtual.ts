import type { Request } from 'express';
import jwt from 'jsonwebtoken';
import { Types } from 'mongoose';
import { env } from '../config/env';
import { Announcement, ExperienceKey, getBanner, RoomMessage, RoomParticipant, RoomRequest, Speaker, StagePresence, StageQuestion, StageSession, Stat, VirtualRoom } from '../models';
import { findAttendee, assertAllowed, requireEntry, resolveAccess } from '../services/access';
import { AppError, escapeRegex, guestRoomToken, handler, notFound, ok, safeEqual } from '../utils';

// ---------------------------------------------------------------------------------------------
// Who is calling. Attendees prove themselves with the registration id + access token the booking
// flow already issues; the server re-checks the registration on every call.
// ---------------------------------------------------------------------------------------------
export { findAttendee };

const SECTION_OF = { qa: 'qa', expert: 'experts', startup: 'startups' } as const;

/** Who is taking part, for leaving: works even after a section has closed. */
async function whoIs(req: Request, key: ExperienceKey) {
  return (await findAttendee(req)) ?? (await resolveAccess(key, req)).identity;
}

/** The visitor must pass the access rule of the section this room belongs to. */
async function roomEntry(req: Request) {
  const room = await VirtualRoom.findOne({ _id: req.params.id, status: { $ne: 'draft' } });
  if (!room) throw notFound('Room');
  return requireEntry(SECTION_OF[room.category as keyof typeof SECTION_OF], req);
}

const STALE_MS = 2 * 60_000; // a participant who stops checking in releases their seat
const VIEWER_MS = 45_000;
const oid = (v: unknown) => new Types.ObjectId(String(v));

/** Frees the seats of people whose browser has gone quiet. Throttled; safe to run on every instance. */
let lastSweep = 0;
async function sweepStale() {
  if (env.NODE_ENV !== 'test' && Date.now() - lastSweep < 15_000) return;
  lastSweep = Date.now();
  const stale = await RoomParticipant.find({ status: 'active', lastSeen: { $lt: new Date(Date.now() - STALE_MS) } }).limit(200);
  for (const p of stale) await release(p._id, p.roomId, 'left');
}

/** Marks one membership as ended and gives the seat back, exactly once. */
async function release(participantId: unknown, roomId: unknown, status: 'left' | 'removed') {
  const done = await RoomParticipant.findOneAndUpdate({ _id: participantId, status: 'active' }, { status, leftAt: new Date(), handRaised: false });
  if (done) await VirtualRoom.updateOne({ _id: roomId, participantCount: { $gt: 0 } }, { $inc: { participantCount: -1 } });
  return Boolean(done);
}
async function releaseAll(roomId: unknown) {
  await RoomParticipant.updateMany({ roomId, status: 'active' }, { status: 'left', leftAt: new Date(), handRaised: false });
  await VirtualRoom.updateOne({ _id: roomId }, { participantCount: 0 });
}

type RoomDoc = InstanceType<typeof VirtualRoom>;
export const roomState = (r: Pick<RoomDoc, 'status' | 'participantCount' | 'capacity'>) =>
  r.status === 'upcoming' ? 'upcoming'
    : r.status === 'closed' || r.status === 'completed' ? r.status
    : r.participantCount >= r.capacity ? 'full' : r.status; // open | live
const joinable = (r: RoomDoc) => (r.status === 'open' || r.status === 'live') && !r.paused;

function guestOf(g: any) {
  return g ? { _id: g._id, name: g.name, designation: g.designation, organization: g.organization, country: g.country, image: g.image, biography: g.biography } : null;
}
function cardOf(r: any, mine: Record<string, string>) {
  return {
    _id: r._id, category: r.category, tableNumber: r.tableNumber, name: r.name, topic: r.topic, description: r.description,
    guest: guestOf(r.guestId), moderatorName: r.moderatorName, startTime: r.startTime, endTime: r.endTime,
    capacity: r.capacity, participantCount: r.participantCount, available: Math.max(0, r.capacity - r.participantCount),
    state: roomState(r), paused: r.paused, accessType: r.accessType, waitlistEnabled: r.waitlistEnabled, chatEnabled: r.chatEnabled,
    me: mine[String(r._id)] ?? 'none',
  };
}

// ---------------------------------------------------------------------------------------------
// Video provider. Secrets stay on the server; the browser only receives a room URL.
// ---------------------------------------------------------------------------------------------
export const providerConfigured = () => Boolean(env.JITSI_DOMAIN);
function meetingFor(room: RoomDoc, reg: { fullName: string; registrationId: string }, host = false) {
  if (room.provider === 'external') return room.meetingUrl ? { provider: 'external' as const, url: room.meetingUrl, embed: false } : null;
  if (!env.JITSI_DOMAIN) return null;
  const domain = env.JITSI_DOMAIN.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const buttons = ['hangup', 'raisehand', 'tileview', 'fullscreen', 'chat', 'participants-pane', ...(host || room.micEnabled ? ['microphone'] : []), ...(host || room.cameraEnabled ? ['camera'] : [])];
  // Attendees join muted; the assigned guest is the host and can speak straight away.
  const flags = [
    `config.startWithAudioMuted=${!host}`, `config.startWithVideoMuted=${!host}`, 'config.prejoinConfig.enabled=false', 'config.disableDeepLinking=true',
    `config.toolbarButtons=${encodeURIComponent(JSON.stringify(buttons))}`, `userInfo.displayName=${encodeURIComponent(reg.fullName)}`,
  ];
  let query = '';
  if (env.JITSI_APP_ID && env.JITSI_APP_SECRET) {
    const token = jwt.sign(
      { aud: 'jitsi', iss: env.JITSI_APP_ID, sub: domain, room: room.jitsiRoom, context: { user: { name: reg.fullName, id: reg.registrationId, moderator: host } } },
      env.JITSI_APP_SECRET, { algorithm: 'HS256', expiresIn: '3h' },
    );
    query = `?jwt=${token}`;
  }
  return { provider: 'jitsi' as const, url: `https://${domain}/${room.jitsiRoom}${query}#${flags.join('&')}`, embed: true };
}

// ---------------------------------------------------------------------------------------------
// Main AI Stage
// ---------------------------------------------------------------------------------------------
async function viewerCount() {
  return StagePresence.countDocuments({ lastSeen: { $gte: new Date(Date.now() - VIEWER_MS) } });
}
const peak = (key: string, value: number) => Stat.updateOne({ key }, { $max: { value } }, { upsert: true });
async function activeInRooms() {
  return RoomParticipant.countDocuments({ status: 'active' });
}

const stageCard = (s: any) => ({
  _id: s._id, title: s.title, description: s.description, startTime: s.startTime, endTime: s.endTime, status: s.status,
  moderatorName: s.moderatorName, speaker: guestOf(s.speakerId), hasStream: Boolean(s.streamUrl),
});

export const stageOverview = handler(async (req, res) => {
  const access = await resolveAccess('stage', req);
  const [live, upcoming, completed, announcements, viewers] = await Promise.all([
    StageSession.findOne({ status: 'live' }).populate('speakerId').sort({ startedAt: -1 }),
    StageSession.find({ status: 'upcoming' }).populate('speakerId').sort({ startTime: 1 }).limit(20),
    StageSession.find({ status: 'completed' }).populate('speakerId').sort({ endedAt: -1 }).limit(10),
    Announcement.find({ scope: { $in: ['all', 'stage'] } }).sort({ createdAt: -1 }).limit(5),
    viewerCount(),
  ]);
  const b = await getBanner();
  const eligible = access.allowed;
  const show = b.published && b.bannerEnabled && Boolean(b.image);
  ok(res, {
    // The external link is only handed to confirmed attendees, and only once the Super Admin has switched it on.
    banner: show ? { image: b.image, status: b.status, playIcon: b.playIcon, newTab: b.newTab, buttonText: b.buttonText, linkable: b.linkEnabled && Boolean(b.linkUrl), link: eligible && b.linkEnabled ? b.linkUrl : '' } : null,
    live: live ? stageCard(live) : null,
    upcoming: upcoming.map(stageCard),
    completed: completed.map((s) => ({ ...stageCard(s), recordingUrl: s.recordingPublished && eligible ? s.recordingUrl : '', hasRecording: s.recordingPublished && Boolean(s.recordingUrl) })),
    announcements: announcements.map((a) => ({ _id: a._id, text: a.text, createdAt: a.createdAt })),
    viewers,
    signedIn: Boolean(eligible && access.identity),
  });
});

/** Audience-mode entry: the stream address is only given to confirmed attendees. Also the heartbeat. */
export const stageEnter = handler(async (req, res) => {
  const reg = await requireEntry('stage', req);
  // Joining the stage ends any small-room membership, so audio never plays from two places.
  const active = await RoomParticipant.findOne({ registrationId: reg._id, status: 'active' });
  if (active) await release(active._id, active.roomId, 'left');
  await StagePresence.updateOne({ registrationId: reg._id }, { lastSeen: new Date() }, { upsert: true });
  const viewers = await viewerCount();
  await peak('stagePeak', viewers);
  const live = await StageSession.findOne({ status: 'live' }).sort({ startedAt: -1 });
  ok(res, { viewers, streamUrl: live?.streamUrl ?? '', sessionId: live?._id ?? null });
});

export const stageLeave = handler(async (req, res) => {
  const reg = await whoIs(req, 'stage');
  if (reg) await StagePresence.deleteOne({ registrationId: reg._id });
  ok(res, { left: true });
});

export const askQuestion = handler(async (req, res) => {
  const reg = await requireEntry('stage', req);
  const live = await StageSession.findOne({ status: 'live' });
  const q = await StageQuestion.create({ sessionId: live?._id ?? null, registrationId: reg._id, name: reg.fullName, text: req.body.text });
  ok(res, { _id: q._id, text: q.text, status: q.status, createdAt: q.createdAt }, 201);
});

export const myQuestions = handler(async (req, res) => {
  const reg = await requireEntry('stage', req);
  const items = await StageQuestion.find({ registrationId: reg._id }).sort({ createdAt: -1 }).limit(20);
  ok(res, items.map((q) => ({ _id: q._id, text: q.text, status: q.status, createdAt: q.createdAt })));
});

// ---------------------------------------------------------------------------------------------
// Rooms (Live Expert Q&A and Expert & Investor)
// ---------------------------------------------------------------------------------------------
async function myStates(reg: any, roomIds: unknown[]) {
  const mine: Record<string, string> = {};
  if (!reg) return mine;
  const [members, requests] = await Promise.all([
    RoomParticipant.find({ registrationId: reg._id, roomId: { $in: roomIds } }),
    RoomRequest.find({ registrationId: reg._id, roomId: { $in: roomIds } }),
  ]);
  for (const r of requests.filter((x) => x.kind === 'approval')) mine[String(r.roomId)] = r.status === 'pending' ? 'pending' : r.status;
  for (const r of requests.filter((x) => x.kind === 'waitlist')) mine[String(r.roomId)] = 'waitlisted';
  for (const m of members) if (m.status === 'active') mine[String(m.roomId)] = 'joined';
  return mine;
}

export const listRooms = handler(async (req, res) => {
  await sweepStale();
  const category = req.query.category === 'expert' ? 'expert' : req.query.category === 'startup' ? 'startup' : 'qa';
  const access = await resolveAccess(SECTION_OF[category], req);
  const reg = access.identity;
  const rooms = await VirtualRoom.find({ category, status: { $ne: 'draft' } }).populate('guestId').sort({ startTime: 1, tableNumber: 1 });
  const mine = await myStates(reg, rooms.map((r) => r._id));
  ok(res, { rooms: rooms.map((r) => cardOf(r, mine)), signedIn: Boolean(reg), providerConfigured: providerConfigured() });
});

async function activeMembership(regId: unknown) {
  return RoomParticipant.findOne({ registrationId: regId, status: 'active' });
}

export const joinRoom = handler(async (req, res) => {
  const reg = await roomEntry(req);
  await sweepStale();
  const room = await VirtualRoom.findOne({ _id: req.params.id, status: { $ne: 'draft' } });
  if (!room) throw notFound('Room');

  const current = await activeMembership(reg._id);
  if (current && String(current.roomId) === String(room._id)) return ok(res, { state: 'joined' }); // already in
  if (current) {
    const other = await VirtualRoom.findById(current.roomId);
    throw new AppError(409, `You are already in "${other?.name ?? 'another room'}". Leave it before joining another room.`, 'ALREADY_IN_ROOM');
  }
  if (await RoomParticipant.exists({ roomId: room._id, registrationId: reg._id, status: 'removed' })) {
    throw new AppError(403, 'You were removed from this room by the organisers.', 'REMOVED');
  }
  if (!joinable(room)) {
    const why = room.paused ? 'New admissions to this room are paused.' : room.status === 'upcoming' ? 'This room has not opened yet.' : 'This room is closed.';
    throw new AppError(409, why, 'NOT_OPEN');
  }

  // Approval rooms: a request must be approved first.
  if (room.accessType === 'approval') {
    const request = await RoomRequest.findOne({ roomId: room._id, registrationId: reg._id, kind: 'approval' });
    if (!request) {
      await RoomRequest.create({ roomId: room._id, registrationId: reg._id, name: reg.fullName, kind: 'approval' });
      return ok(res, { state: 'pending' }, 202);
    }
    if (request.status === 'pending') return ok(res, { state: 'pending' }, 202);
    if (request.status === 'rejected') throw new AppError(403, 'Your request to join this room was not approved.', 'REJECTED');
  }

  // The capacity test and the increment are one atomic operation, so simultaneous joins cannot overbook.
  const taken = await VirtualRoom.findOneAndUpdate(
    { _id: room._id, status: { $in: ['open', 'live'] }, paused: false, $expr: { $lt: ['$participantCount', '$capacity'] } },
    { $inc: { participantCount: 1 } },
    { new: true },
  );
  if (!taken) {
    if (room.waitlistEnabled) {
      await RoomRequest.updateOne({ roomId: room._id, registrationId: reg._id, kind: 'waitlist' }, { $setOnInsert: { name: reg.fullName, status: 'pending' } }, { upsert: true });
      return ok(res, { state: 'waitlisted' }, 202);
    }
    throw new AppError(409, 'This room is full.', 'FULL');
  }
  try {
    await RoomParticipant.create({ roomId: room._id, registrationId: reg._id, name: reg.fullName });
  } catch (err: any) {
    await VirtualRoom.updateOne({ _id: room._id }, { $inc: { participantCount: -1 } }); // give the seat back
    if (err?.code === 11000) throw new AppError(409, 'You are already in a room. Leave it before joining another.', 'ALREADY_IN_ROOM');
    throw err;
  }
  await StagePresence.deleteOne({ registrationId: reg._id }); // stop watching the main stage
  await peak('roomsPeak', await activeInRooms());
  await RoomRequest.deleteOne({ roomId: room._id, registrationId: reg._id, kind: 'waitlist' });
  ok(res, { state: 'joined' });
});

export const leaveRoom = handler(async (req, res) => {
  const room = await VirtualRoom.findById(req.params.id);
  const reg = room ? await whoIs(req, SECTION_OF[room.category as keyof typeof SECTION_OF]) : null;
  if (reg) {
    const m = await RoomParticipant.findOne({ roomId: req.params.id, registrationId: reg._id, status: 'active' });
    if (m) await release(m._id, m.roomId, 'left');
  }
  ok(res, { left: true });
});

/** What the in-room screen polls: it doubles as the check-in that keeps the seat. */
export const roomSession = handler(async (req, res) => {
  const reg = await roomEntry(req);
  const room = await VirtualRoom.findOne({ _id: req.params.id, status: { $ne: 'draft' } }).populate('guestId');
  if (!room) throw notFound('Room');
  const member = await RoomParticipant.findOneAndUpdate({ roomId: room._id, registrationId: reg._id, status: 'active' }, { lastSeen: new Date() }, { new: true });
  if (!member) {
    const removed = await RoomParticipant.exists({ roomId: room._id, registrationId: reg._id, status: 'removed' });
    return ok(res, { joined: false, reason: removed ? 'removed' : room.status === 'closed' || room.status === 'completed' ? 'closed' : 'not-joined' });
  }
  if (room.status === 'closed' || room.status === 'completed') {
    await release(member._id, room._id, 'left');
    return ok(res, { joined: false, reason: 'closed' });
  }
  const since = typeof req.query.since === 'string' && !Number.isNaN(Date.parse(req.query.since)) ? new Date(req.query.since) : null;
  const [people, messages, announcements] = await Promise.all([
    RoomParticipant.find({ roomId: room._id, status: 'active' }).sort({ joinedAt: 1 }).limit(300),
    room.chatEnabled ? RoomMessage.find({ roomId: room._id, ...(since ? { createdAt: { $gt: since } } : {}) }).sort({ createdAt: since ? 1 : -1 }).limit(since ? 100 : 60) : [],
    Announcement.find({ $or: [{ scope: 'all' }, { scope: 'room', roomId: room._id }] }).sort({ createdAt: -1 }).limit(3),
  ]);
  const meeting = meetingFor(room, reg);
  ok(res, {
    joined: true,
    room: { ...cardOf(room, { [String(room._id)]: 'joined' }), micEnabled: room.micEnabled, cameraEnabled: room.cameraEnabled },
    me: { handRaised: member.handRaised },
    participants: people.map((p) => ({ _id: p._id, name: p.name, handRaised: p.handRaised, you: String(p.registrationId) === String(reg._id) })),
    messages: (since ? messages : [...messages].reverse()).map((m: any) => ({ _id: m._id, name: m.name, text: m.text, createdAt: m.createdAt, you: String(m.registrationId) === String(reg._id) })),
    announcements: announcements.map((a) => ({ _id: a._id, text: a.text, createdAt: a.createdAt })),
    meeting,
    providerConfigured: providerConfigured(),
    serverTime: new Date().toISOString(),
  });
});

async function memberOrThrow(req: Request) {
  const reg = await roomEntry(req);
  const room = await VirtualRoom.findById(req.params.id);
  if (!room) throw notFound('Room');
  const member = await RoomParticipant.findOne({ roomId: room._id, registrationId: reg._id, status: 'active' });
  if (!member) throw new AppError(403, 'Join the room first.', 'NOT_IN_ROOM');
  return { reg, room, member };
}

export const raiseHand = handler(async (req, res) => {
  const { member } = await memberOrThrow(req);
  member.handRaised = !member.handRaised;
  await member.save();
  ok(res, { handRaised: member.handRaised });
});

export const postMessage = handler(async (req, res) => {
  const { reg, room } = await memberOrThrow(req);
  if (!room.chatEnabled) throw new AppError(403, 'Chat is turned off in this room.', 'CHAT_OFF');
  const m = await RoomMessage.create({ roomId: room._id, registrationId: reg._id, name: reg.fullName, text: req.body.text });
  ok(res, { _id: m._id }, 201);
});

// ---------------------------------------------------------------------------------------------
// Global Networking (published guests). Public information only: no emails or phone numbers.
// ---------------------------------------------------------------------------------------------
const profile = (s: any) => ({
  _id: s._id, name: s.name, designation: s.designation, organization: s.organization, country: s.country, image: s.image,
  biography: s.biography, linkedin: s.linkedin, category: s.category, industry: s.industry,
});

export const listGuests = handler(async (req, res) => {
  assertAllowed(await resolveAccess('networking', req));
  const { q, category, country, industry } = req.query as Record<string, string | undefined>;
  const filter: Record<string, unknown> = { networkPublished: true };
  if (category) filter.category = category;
  if (country) filter.country = new RegExp(`^${escapeRegex(country)}$`, 'i');
  if (industry) filter.industry = new RegExp(`^${escapeRegex(industry)}$`, 'i');
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: rx }, { organization: rx }, { designation: rx }, { industry: rx }];
  }
  const [people, all] = await Promise.all([Speaker.find(filter).sort({ order: 1, name: 1 }).limit(300), Speaker.find({ networkPublished: true }).select('country industry')]);
  const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b));
  ok(res, { guests: people.map(profile), countries: uniq(all.map((a) => a.country)), industries: uniq(all.map((a) => a.industry)) });
});

export const guestViewed = handler(async (req, res) => {
  await Speaker.updateOne({ _id: req.params.id, networkPublished: true }, { $inc: { profileViews: 1 } });
  ok(res, { counted: true });
});
export const guestLinkedinClicked = handler(async (req, res) => {
  await Speaker.updateOne({ _id: req.params.id, networkPublished: true, linkedin: { $ne: '' } }, { $inc: { linkedinClicks: 1 } });
  ok(res, { counted: true });
});

// ---------------------------------------------------------------------------------------------
// The assigned guest: enters their own room as host with the personal link from the invitation email.
// A guest is not a registered attendee and does not use a seat.
// ---------------------------------------------------------------------------------------------
export const guestRoom = handler(async (req, res) => {
  const token = req.get('x-guest-token') ?? '';
  const room = await VirtualRoom.findById(req.params.id).populate('guestId');
  const guest = room?.guestId as any;
  // The same answer for "no such room" and "wrong key", so links cannot be probed.
  if (!room || !guest || !safeEqual(token, guestRoomToken(String(room._id), String(guest._id)))) {
    throw new AppError(403, 'This guest link is not valid. Ask the organisers to send it again.', 'INVALID_GUEST_LINK');
  }
  const open = room.status === 'open' || room.status === 'live';
  const meeting = open ? meetingFor(room, { fullName: guest.name, registrationId: `guest-${guest._id}` }, true) : null;
  ok(res, {
    guest: { name: guest.name, designation: guest.designation, organization: guest.organization },
    room: {
      name: room.name, tableNumber: room.tableNumber, category: room.category, topic: room.topic, description: room.description,
      startTime: room.startTime, endTime: room.endTime, capacity: room.capacity, participantCount: room.participantCount,
      state: room.status === 'draft' ? 'draft' : roomState(room), accessType: room.accessType, moderatorName: room.moderatorName,
    },
    open, meeting, providerConfigured: providerConfigured(),
  });
});

// Shared with the admin controller.
export { release, releaseAll, viewerCount, activeInRooms, cardOf, sweepStale };
