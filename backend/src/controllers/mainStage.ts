import type { Request } from 'express';
import { MainStage, Speaker, getEvent } from '../models';
import { summitVisible } from '../services/eventMode';
import { audit } from '../middleware';
import { resolveAccess } from '../services/access';
import { AppError, handler, notFound, ok } from '../utils';
import { mainStageSchema } from '../validators';

/** What the Main Stage shows until the Super Admin publishes something else. */
export const STAGE_DEFAULTS = {
  enabled: true,
  eyebrow: 'BEYOND 2027 | MAIN STAGE',
  heading: 'Meet Our Elite Guests',
  background: '',
  screenTitle: 'BEYOND 2027',
  screenSubtitle: 'One Global Stage. Infinite Possibilities.',
  autoRotate: true,
  intervalSec: 3,
  direction: 'rtl' as 'rtl' | 'ltr',
  publishMode: 'auto' as 'auto' | 'manual',
  url: '/virtual-rooms?tab=main',
  open: false, // "Coming Soon" until the Super Admin opens it
  buttonText: 'Enter Main Stage',
};
export type StageSettings = typeof STAGE_DEFAULTS;

const withDefaults = (s: unknown): StageSettings => ({ ...STAGE_DEFAULTS, ...((s as Partial<StageSettings>) ?? {}) });

async function stageDoc() {
  const doc = await MainStage.findOne({ key: 'main' });
  const published = withDefaults(doc?.published);
  return { draft: doc?.draft ? withDefaults(doc.draft) : published, published, publishedAt: doc?.publishedAt ?? null };
}
export const publishedStage = async () => (await stageDoc()).published;

// ---------- Which guests appear ----------
const GUEST_FIELDS = 'name designation organization image stage createdAt +selfRegistered +consentAt';
const ORDER = { 'stage.featured': -1, 'stage.order': 1, createdAt: 1 } as const;

type GuestDoc = { image?: string; selfRegistered?: boolean; consentAt?: Date | null; stage?: { approved?: boolean; hidden?: boolean } | null };

/**
 * Why a guest is not in the gallery, or '' when they are.
 * A guest who filled in the invitation-only form appears only after confirming their details and agreeing to publication;
 * guests the organisers added themselves count as verified.
 */
export function galleryBlock(g: GuestDoc, mode: StageSettings['publishMode']): '' | 'no-photo' | 'no-consent' | 'hidden' | 'awaiting-approval' {
  if (!g.image) return 'no-photo';
  if (g.selfRegistered && !g.consentAt) return 'no-consent';
  if (g.stage?.hidden) return 'hidden';
  if (mode === 'manual' && !g.stage?.approved) return 'awaiting-approval';
  return '';
}

const publicGuest = (g: any) => ({ _id: g._id, name: g.name, designation: g.designation, organization: g.organization, image: g.image, featured: Boolean(g.stage?.featured) });

/** The public Main Stage: settings and the guest gallery. The destination link is never part of this answer. */
export const getMainStage = handler(async (req, res) => {
  const [settings, event] = await Promise.all([publishedStage(), getEvent()]);
  if (!settings.enabled) return ok(res, { enabled: false });
  const { url: _url, publishMode, ...shown } = settings;
  // Like the guest list elsewhere on the site, nobody is shown before the event is published.
  const guests = event.published && (await summitVisible(req, 'speakers')) ? await Speaker.find().select(GUEST_FIELDS).sort(ORDER).lean() : [];
  res.set('Cache-Control', 'no-store');
  ok(res, { ...shown, guests: guests.filter((g) => !galleryBlock(g, publishMode)).map(publicGuest) });
});

/** An Elite Guest proves who they are with the secret from their personal edit link. */
async function eliteGuest(req: Request) {
  const key = req.get('x-guest-edit-key') ?? '';
  return /^[\w-]{16,128}$/.test(key) ? Speaker.findOne({ editKey: key }).select('name') : null;
}

/** "Enter Main Stage": checks the visitor and, only when they may enter, hands over the destination. */
export const enterMainStage = handler(async (req, res) => {
  const settings = await publishedStage();
  res.set('Cache-Control', 'no-store');
  const answer = (allowed: boolean, reason: string, access = 'ticket', sessionKey = '') =>
    ok(res, { allowed, reason, title: 'Main Stage', access, opensAt: null, url: allowed ? settings.url : '', identity: null, session: sessionKey ? { key: sessionKey } : null });
  if (!settings.enabled) return answer(false, 'hidden');
  if (!settings.open) return answer(false, 'upcoming');
  if (await eliteGuest(req)) return answer(true, 'ok');
  // Ticket holders: the same check as every other summit experience (booking confirmed, pass includes the stage, consent current).
  const access = await resolveAccess('stage', req, { admit: true });
  if (access.sessionKey) res.set('X-Event-Session', access.sessionKey);
  return answer(access.allowed, access.reason, access.section.access, access.sessionKey);
});

// ---------- Super Admin ----------
export const adminGetStage = handler(async (_req, res) => ok(res, await stageDoc()));

/** Saves the draft; with ?publish=true it also goes live. */
export const adminSaveStage = handler(async (req, res) => {
  const parsed = mainStageSchema.safeParse(req.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new AppError(422, `${issue.path.join('.')}: ${issue.message}`, 'VALIDATION_ERROR');
  }
  const publish = req.query.publish === 'true';
  await MainStage.updateOne({ key: 'main' }, { draft: parsed.data, ...(publish ? { published: parsed.data, publishedAt: new Date() } : {}) }, { upsert: true });
  await audit(req, publish ? 'mainstage.publish' : 'mainstage.draft', 'main', { open: parsed.data.open, publishMode: parsed.data.publishMode });
  ok(res, await stageDoc());
});

/** Every guest with their gallery status under the published and the draft settings. */
export const adminGuests = handler(async (_req, res) => {
  const { draft, published } = await stageDoc();
  const guests = await Speaker.find().select(GUEST_FIELDS).sort(ORDER).lean();
  ok(res, guests.map((g) => ({
    ...publicGuest(g),
    approved: Boolean(g.stage?.approved), hidden: Boolean(g.stage?.hidden),
    selfRegistered: Boolean(g.selfRegistered), consent: Boolean(g.consentAt),
    block: galleryBlock(g, published.publishMode),
    draftBlock: galleryBlock(g, draft.publishMode),
  })));
});

export const adminAddGuest = handler(async (req, res) => {
  const last = await Speaker.findOne().sort({ order: -1 }).select('order');
  const guest = await Speaker.create({ ...req.body, order: (last?.order ?? 0) + 1, stage: { approved: true } });
  await audit(req, 'mainstage.guest.add', guest.id, { name: guest.name });
  ok(res, publicGuest(guest), 201);
});

export const adminUpdateGuest = handler(async (req, res) => {
  const { approved, hidden, featured, ...details } = req.body as Record<string, unknown>;
  const set: Record<string, unknown> = { ...details };
  if (approved !== undefined) set['stage.approved'] = approved;
  if (hidden !== undefined) set['stage.hidden'] = hidden;
  if (featured !== undefined) set['stage.featured'] = featured;
  const guest = await Speaker.findByIdAndUpdate(req.params.id, { $set: set }, { new: true });
  if (!guest) throw notFound('Guest');
  await audit(req, 'mainstage.guest.update', guest.id, Object.keys(set));
  ok(res, publicGuest(guest));
});

/** Saves the gallery order: the ids in the order they should appear. */
export const adminOrderGuests = handler(async (req, res) => {
  const ids: string[] = req.body.ids;
  await Speaker.bulkWrite(ids.map((id, i) => ({ updateOne: { filter: { _id: id }, update: { $set: { 'stage.order': i } } } })));
  await audit(req, 'mainstage.guest.order', 'main', { count: ids.length });
  ok(res, { ordered: ids.length });
});
