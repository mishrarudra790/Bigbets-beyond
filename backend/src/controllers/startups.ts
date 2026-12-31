import type { Request } from 'express';
import { Registration, ShowcaseSettings, Startup, StartupLike, StartupStat, TempEvent } from '../models';
import { audit } from '../middleware';
import { siteFor } from '../services/eventMode';
import { PUBLIC_STARTUP as PUBLIC, showcaseSettings as settings, shownOn } from '../services/startups';
import { normalizeEmail, verifyParticipant } from '../services/security';
import { AppError, handler, notFound, ok } from '../utils';
import { passEmail } from './tempEvents';

// AI Startup Showcase. It has collections of its own and reads, but never writes, registrations and events.

const ORDER = { priority: 1, createdAt: 1 } as const;

/** The showcase of the event on screen, if it is switched on there. Anything else answers as if it did not exist. */
async function liveShowcase(req: Request) {
  const site = await siteFor(req);
  if (site.mode !== 'event' || site.event?.slug !== req.params.slug) throw new AppError(404, 'This event is not available at the moment.', 'EVENT_HIDDEN');
  const s = await settings();
  return { event: site.event!, preview: site.preview, s, on: shownOn(s, site.event!._id) };
}

/** Who is signed in: the holder of this event's personal link, or of a summit booking. One email is one person, on every device. */
async function liker(req: Request, eventId: unknown, proof: { code?: unknown; registrationId?: unknown }) {
  const token = req.get('x-access-token') ?? '';
  if (!token) return '';
  if (typeof proof.code === 'string' && proof.code) {
    const email = await passEmail(eventId, proof.code, token);
    if (email) return normalizeEmail(email);
  }
  if (typeof proof.registrationId === 'string' && proof.registrationId && (await verifyParticipant(proof.registrationId, token))) {
    const reg = await Registration.findOne({ registrationId: proof.registrationId }).select('email registrationStatus').lean();
    if (reg && !['rejected', 'cancelled'].includes(reg.registrationStatus)) return normalizeEmail(reg.email);
  }
  return '';
}

async function likeCounts() {
  const rows = await StartupLike.aggregate<{ _id: unknown; n: number }>([{ $group: { _id: '$startupId', n: { $sum: 1 } } }]);
  return new Map(rows.map((r) => [String(r._id), r.n]));
}

export const listPublic = handler(async (req, res) => {
  const { event, s, on } = await liveShowcase(req);
  if (!on) return ok(res, { enabled: false, startups: [] });
  const me = await liker(req, event._id, req.query);
  const [items, counts, mine] = await Promise.all([Startup.find(PUBLIC).sort(ORDER).lean(), likeCounts(), me ? StartupLike.find({ userKey: me }).lean() : []]);
  const liked = new Set(mine.map((l) => String(l.startupId)));
  res.set('Cache-Control', 'no-store');
  ok(res, {
    enabled: true, heading: s.heading, description: s.description, showLikes: s.showLikes, likesEnabled: s.likesEnabled, signedIn: Boolean(me),
    startups: items.map((x) => ({
      id: String(x._id), name: x.name, founder: x.founder, logo: x.logo, banner: x.banner, website: x.website, videoUrl: x.videoUrl, category: x.category, description: x.description, duration: x.duration,
      ...(s.showLikes ? { likes: counts.get(String(x._id)) ?? 0 } : {}), liked: liked.has(String(x._id)),
    })),
  });
});

async function publicStartup(id: string) {
  const startup = await Startup.findOne({ _id: id, ...PUBLIC }).lean();
  if (!startup) throw notFound('Startup');
  return startup;
}

/** Sets the like rather than flipping it, so a repeated or simultaneous request changes nothing. */
export const like = handler(async (req, res) => {
  const { event, preview, s, on } = await liveShowcase(req);
  if (!on || !s.likesEnabled) throw new AppError(409, 'Likes are switched off at the moment.', 'LIKES_OFF');
  if (preview) throw new AppError(409, 'This is a preview, so likes are not saved.', 'PREVIEW');
  const me = await liker(req, event._id, req.body);
  if (!me) throw new AppError(401, 'Please log in or register to like a startup.', 'UNAUTHENTICATED');
  const startup = await publicStartup(req.params.id);
  const key = { startupId: startup._id, userKey: me };
  if (req.body.liked) {
    try { await StartupLike.updateOne(key, { $setOnInsert: key }, { upsert: true }); } catch (err: any) { if (err?.code !== 11000) throw err; }
  } else await StartupLike.deleteOne(key);
  ok(res, { liked: req.body.liked, ...(s.showLikes ? { likes: await StartupLike.countDocuments({ startupId: startup._id }) } : {}) });
});

/** A click towards the pitch video or the company website. A click is not a completed view. */
export const click = handler(async (req, res) => {
  const { preview, on } = await liveShowcase(req);
  if (!on || preview) return ok(res, { counted: false });
  const startup = await publicStartup(req.params.id);
  await StartupStat.updateOne({ startupId: startup._id }, { $inc: { [req.body.kind === 'video' ? 'videoClicks' : 'websiteClicks']: 1 } }, { upsert: true });
  ok(res, { counted: true });
});

// ---------- Super Admin ----------
export const adminList = handler(async (_req, res) => {
  const [items, counts, stats, s, events] = await Promise.all([Startup.find().sort(ORDER).lean(), likeCounts(), StartupStat.find().lean(), settings(), TempEvent.find({ status: { $ne: 'archived' } }).select('name').lean()]);
  const stat = new Map(stats.map((x) => [String(x.startupId), x]));
  ok(res, {
    settings: { enabled: s.enabled, heading: s.heading, description: s.description, showLikes: s.showLikes, likesEnabled: s.likesEnabled, hiddenEvents: s.hiddenEvents.map(String) },
    events: events.map((e) => ({ id: String(e._id), name: e.name })),
    startups: items.map((x) => ({ ...x, id: String(x._id), likes: counts.get(String(x._id)) ?? 0, videoClicks: stat.get(String(x._id))?.videoClicks ?? 0, websiteClicks: stat.get(String(x._id))?.websiteClicks ?? 0 })),
  });
});

export const create = handler(async (req, res) => {
  const startup = await Startup.create(req.body);
  await audit(req, 'startup.create', startup.id, { name: startup.name, status: startup.status });
  ok(res, { id: startup.id }, 201);
});

export const update = handler(async (req, res) => {
  const startup = await Startup.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!startup) throw notFound('Startup');
  await audit(req, 'startup.update', startup.id, { name: startup.name, changed: Object.keys(req.body) });
  ok(res, { id: startup.id });
});

export const reorder = handler(async (req, res) => {
  await Startup.bulkWrite((req.body.ids as string[]).map((id, i) => ({ updateOne: { filter: { _id: id }, update: { $set: { priority: i + 1 } } } })));
  await audit(req, 'startup.reorder');
  ok(res, { saved: true });
});

export const saveSettings = handler(async (req, res) => {
  await ShowcaseSettings.updateOne({ key: 'main' }, { $set: req.body }, { upsert: true });
  await audit(req, 'startup.settings', '', req.body);
  ok(res, { saved: true });
});
