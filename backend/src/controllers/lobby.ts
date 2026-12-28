import type { Request } from 'express';
import { EventPart, LOBBY_KEYS, LobbyKey, LobbyRoom, LobbySection } from '../models';
import { audit } from '../middleware';
import { isConfirmed } from '../services/booking';
import { siteFor } from '../services/eventMode';
import { needsAcceptance } from '../services/legal';
import { passAllows } from '../services/passes';
import { AppError, handler, notFound, ok } from '../utils';
import { lobbyNewsSchema, lobbySectionSchema } from '../validators';
import { findAttendee } from './virtual';

const card = { image: '', enabled: true, status: 'none' as const };

/** What the lobby shows until the Super Admin publishes something else. */
const DEFAULTS: Record<LobbyKey, any> = {
  stage: { ...card, title: 'Main Stage', description: 'Keynotes, panels and AI presentations, live from the central virtual stage.', url: '/virtual-rooms?tab=main', buttonText: 'Enter Main Stage', attendeesOnly: true },
  rooms: { ...card, title: 'Small Rooms', description: 'Focused discussions, deep insights and exclusive expert roundtables.', url: '/lobby/rooms', buttonText: 'Browse rooms', attendeesOnly: false },
  startup: { ...card, title: 'Startup Zone', description: 'Discover high-potential startups and explore the innovations shaping tomorrow.', url: '/virtual-rooms?tab=startups', buttonText: 'Visit Startup Zone', attendeesOnly: false },
  price: { ...card, title: 'Tickets & Pricing', description: 'See the ticket options and book your seat.', url: '/register', buttonText: 'Book your seat', attendeesOnly: false },
  news: {
    title: 'Live Updates', enabled: true, speed: 60,
    items: [
      { text: 'Welcome to BEYOND – Virtual Global AI Summit 2027.', url: '', startAt: '', endAt: '' },
      { text: 'Join exclusive investor and startup networking sessions.', url: '/virtual-rooms?tab=startups', startAt: '', endAt: '' },
    ],
  },
};

async function confirmedAttendee(req: Request) {
  const reg = await findAttendee(req);
  return reg && isConfirmed(reg) && !(await needsAcceptance(reg)) ? reg : null;
}

const isExternal = (u: string) => /^https:/i.test(u);

/** The published lobby. External links marked "attendees only" are withheld from everyone else. */
export const getLobby = handler(async (req, res) => {
  const site = await siteFor(req);
  const shows = (part: EventPart) => site.mode === 'summit' && site.visibility[part];
  const [docs, attendee] = await Promise.all([LobbySection.find(), confirmedAttendee(req)]);
  const published = Object.fromEntries(docs.filter((d) => d.published).map((d) => [d.key, d.published]));
  const [stagePass, startupPass] = attendee ? await Promise.all([passAllows(attendee, 'stage'), passAllows(attendee, 'startups')]) : [false, false];
  const view = (key: LobbyKey) => {
    const s = published[key] ?? DEFAULTS[key];
    if (!s.enabled) return null;
    const { attendeesOnly, ...rest } = s;
    const holds = key === 'stage' ? stagePass : key === 'startup' ? startupPass : Boolean(attendee);
    const locked = attendeesOnly && isExternal(s.url) && !holds;
    return { ...rest, url: locked ? '' : s.url, locked };
  };
  const news = published.news ?? DEFAULTS.news;
  const now = Date.now();
  const items = news.items
    .filter((i: any) => (!i.startAt || Date.parse(i.startAt) <= now) && (!i.endAt || Date.parse(i.endAt) > now))
    .map((i: any) => ({ text: i.text, url: i.url }));
  ok(res, {
    stage: shows('stage') ? view('stage') : null, rooms: shows('networking') ? view('rooms') : null, startup: shows('startups') ? view('startup') : null, price: shows('ticketing') ? view('price') : null,
    news: shows('ticker') && news.enabled && items.length ? { title: news.title, speed: news.speed, items } : null,
  });
});

const keyOf = (req: Request) => {
  const key = req.params.key as LobbyKey;
  if (!LOBBY_KEYS.includes(key)) throw notFound('Section');
  return key;
};

async function sectionView(key: LobbyKey) {
  const doc = await LobbySection.findOne({ key });
  const published = doc?.published ?? DEFAULTS[key];
  return { draft: doc?.draft ?? published, published, publishedAt: doc?.publishedAt ?? null };
}

export const getSection = handler(async (req, res) => ok(res, await sectionView(keyOf(req))));

/** Saves the draft; with ?publish=true the same content also goes live. */
export const saveSection = handler(async (req, res) => {
  const key = keyOf(req);
  const parsed = (key === 'news' ? lobbyNewsSchema : lobbySectionSchema).safeParse(req.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new AppError(422, `${issue.path.join('.')}: ${issue.message}`, 'VALIDATION_ERROR');
  }
  const publish = req.query.publish === 'true';
  await LobbySection.updateOne({ key }, { draft: parsed.data, ...(publish ? { published: parsed.data, publishedAt: new Date() } : {}) }, { upsert: true });
  await audit(req, publish ? 'lobby.publish' : 'lobby.draft', key);
  ok(res, await sectionView(key));
});

// ---------- Small rooms ----------
const sort = { order: 1, name: 1 } as const;

export const listRooms = handler(async (req, res) => {
  const section = (await LobbySection.findOne({ key: 'rooms' }))?.published ?? DEFAULTS.rooms;
  if (!section.enabled) return ok(res, { enabled: false, title: section.title, description: '', rooms: [], canJoin: false });
  const [rooms, attendee] = await Promise.all([LobbyRoom.find({ active: true }).sort(sort), confirmedAttendee(req)]);
  const canJoin = Boolean(attendee && (await passAllows(attendee, 'qa', 'experts')));
  ok(res, {
    enabled: true, title: section.title, description: section.description, canJoin,
    // Joining links are sent to confirmed attendees only.
    rooms: rooms.map((r) => ({ _id: r._id, name: r.name, description: r.description, expert: r.expert, image: r.image, hasLink: Boolean(r.link), link: canJoin ? r.link : '' })),
  });
});

export const adminRooms = handler(async (_req, res) => ok(res, await LobbyRoom.find().sort(sort)));

export const createRoom = handler(async (req, res) => {
  const room = await LobbyRoom.create(req.body);
  await audit(req, 'lobby.room.create', room.id, { name: room.name });
  ok(res, room, 201);
});

export const updateRoom = handler(async (req, res) => {
  const room = await LobbyRoom.findByIdAndUpdate(req.params.id, req.body, { new: true });
  if (!room) throw notFound('Room');
  await audit(req, 'lobby.room.update', room.id);
  ok(res, room);
});

export const deleteRoom = handler(async (req, res) => {
  const room = await LobbyRoom.findByIdAndDelete(req.params.id);
  if (!room) throw notFound('Room');
  await audit(req, 'lobby.room.delete', room.id);
  ok(res, { deleted: true });
});
