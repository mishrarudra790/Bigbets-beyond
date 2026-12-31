import type { Request, RequestHandler } from 'express';
import { readAdmin } from '../middleware';
import { AuditLog, EVENT_PARTS, EventMode, EventPart, SiteMode, TEMP_FEATURES, TempEvent, Ticket, VirtualRoom, Visibility } from '../models';
import { AppError, handler } from '../utils';
import { showcaseOn } from './startups';

/**
 * Event Mode: which event the public website shows. An extra layer on top of the summit, which stays exactly as it is.
 * Until the Super Admin switches for the first time there is no record at all, and the site behaves as it always has.
 */
export interface Target { mode: SiteMode; eventId: string | null }
export type TempEventDoc = InstanceType<typeof TempEvent>;
export type ModeState = InstanceType<typeof EventMode>;

export const NORMAL_PAGE = { title: 'BEYOND', text: 'Hosting conversations on artificial intelligence and its impact.' };
export const fullVisibility = (saved: unknown): Visibility =>
  Object.fromEntries(EVENT_PARTS.map((p) => [p, (saved as Partial<Visibility> | undefined)?.[p] !== false])) as Visibility;

export const readState = async (): Promise<ModeState> => (await EventMode.findOne({ key: 'main' })) ?? new EventMode({ key: 'main' });

const CHANGED = () => new AppError(409, 'Event Mode was just changed by someone else. Check the current mode and try again.', 'MODE_CHANGED');

/** Every write goes through here: it succeeds only if nothing has changed since `state` was read. */
export async function saveState(state: ModeState, set: Record<string, unknown>) {
  const version = state.version ?? 0;
  try {
    const saved = await EventMode.findOneAndUpdate({ key: 'main', version }, { $set: { ...set, version: version + 1 } }, { new: true, upsert: version === 0, setDefaultsOnInsert: true });
    if (!saved) throw CHANGED();
    return saved;
  } catch (err: any) {
    if (err?.code === 11000) throw CHANGED(); // the first record was created by another request at the same moment
    throw err;
  }
}

export const same = (a: Target, b: Target) => a.mode === b.mode && String(a.eventId ?? '') === String(b.eventId ?? '');
export const targetOf = (s: { mode?: unknown; eventId?: unknown }): Target => ({ mode: s.mode as SiteMode, eventId: s.mode === 'event' && s.eventId ? String(s.eventId) : null });

/** Why this cannot go live, or null when it can. Only an event the Super Admin has set up and published ever does. */
export async function blocked(t: Target): Promise<string | null> {
  if (t.mode !== 'event') return null;
  const event = t.eventId ? await TempEvent.findById(t.eventId).select('status name') : null;
  if (!event) return 'The temporary event no longer exists.';
  return event.status === 'published' ? null : `"${event.name}" is ${event.status}. Publish it first.`;
}

export async function describe(t: Target) {
  if (t.mode === 'normal') return 'Normal Website';
  if (t.mode === 'summit') return 'BEYOND – Global AI Summit';
  const event = t.eventId ? await TempEvent.findById(t.eventId).select('name') : null;
  return event?.name ?? 'Temporary event';
}

/** Makes `to` the public mode, remembering what it replaced. */
export async function switchTo(state: ModeState, to: Target, by: string) {
  const from = targetOf(state);
  if (same(from, to)) throw new AppError(409, `${await describe(to)} is already active.`, 'ALREADY_ACTIVE');
  const reason = await blocked(to);
  if (reason) throw new AppError(409, reason, 'NOT_READY');
  return saveState(state, { mode: to.mode, eventId: to.eventId, previous: from, changedAt: new Date(), changedBy: by });
}

/**
 * Applies every scheduled change whose time has come. Times are stored in the database as absolute moments, and this runs whenever
 * the mode is read, so a schedule holds without any process having to stay awake (and the daily cron catches a site nobody visits).
 */
export async function runSchedules(state: ModeState, now = new Date()): Promise<ModeState> {
  const due = state.schedules.filter((s) => s.status === 'pending' && s.at <= now).sort((a, b) => a.at.getTime() - b.at.getTime());
  if (!due.length) return state;
  let current = targetOf(state);
  let previous = state.previous ? targetOf(state.previous) : null;
  let changed: { at: Date; by: string } | null = null;
  const log: { action: string; target: string; detail: object }[] = [];
  const results = new Map<string, { status: 'done' | 'skipped'; note: string }>();
  for (const s of due) {
    const subject = targetOf(s);
    let to = subject;
    let note = '';
    let skip = '';
    if (s.action === 'activate') {
      skip = (await blocked(to)) ?? (same(current, to) ? 'It was already active.' : '');
    } else if (!same(current, subject)) {
      skip = 'It was not active at that time, so nothing was changed.';
    } else {
      to = s.restore?.mode === 'previous' ? previous ?? { mode: 'normal', eventId: null } : targetOf(s.restore ?? { mode: 'normal' });
      // Never leaves a finished event up, and never puts an unfinished one in its place.
      if (same(to, current) || (await blocked(to))) {
        note = 'The chosen mode was not available, so the Normal Website was shown.';
        to = { mode: 'normal', eventId: null };
      }
    }
    results.set(String(s._id), { status: skip ? 'skipped' : 'done', note: skip || note });
    const by = `Schedule set by ${s.createdBy}`;
    if (!skip) {
      previous = current;
      current = to;
      changed = { at: s.at, by };
    }
    log.push({ action: skip ? 'eventmode.schedule.skipped' : 'eventmode.schedule.applied', target: await describe(skip ? subject : to), detail: { from: await describe(skip ? current : previous!), scheduledFor: s.at, by, note: skip || note } });
  }
  const schedules = state.schedules.map((s) => {
    const r = results.get(String(s._id));
    return r ? { ...s.toObject(), ...r, doneAt: now } : s.toObject();
  });
  let saved: ModeState;
  try {
    saved = await saveState(state, { schedules, ...(changed ? { ...current, previous, changedAt: changed.at, changedBy: changed.by } : {}) });
  } catch (err: any) {
    // Another request, or another server, applied it a moment ago.
    if (err?.code === 'MODE_CHANGED') return runSchedules(await readState(), now);
    throw err;
  }
  await AuditLog.create(log.map((l) => ({ ...l, adminEmail: String((l.detail as { by: string }).by) })));
  return saved;
}
export const currentState = async (now = new Date()) => runSchedules(await readState(), now);

// ---------- What this request may see ----------
export interface Site {
  mode: SiteMode;
  event: TempEventDoc | null;
  /** The summit's parts, whatever the mode. */
  visibility: Visibility;
  normalPage: typeof NORMAL_PAGE;
  /** The Super Admin looking at something that is not live. */
  preview: boolean;
}
const seen = new WeakMap<Request, Promise<Site>>();

async function resolveSite(req: Request): Promise<Site> {
  const state = await currentState();
  const common = { visibility: fullVisibility(state.visibility), normalPage: { ...NORMAL_PAGE, ...(state.normalPage as object) } };
  const wanted = /^(normal|summit|event:[a-f0-9]{24})$/.exec(req.get('x-event-preview') ?? '')?.[1];
  if (wanted && (await readAdmin(req))?.role === 'superadmin') {
    const event = wanted.startsWith('event:') ? await TempEvent.findById(wanted.slice(6)) : null;
    if (event || !wanted.startsWith('event:')) return { ...common, mode: event ? 'event' : (wanted as SiteMode), event, preview: true };
  }
  if (state.mode !== 'event') return { ...common, mode: state.mode as SiteMode, event: null, preview: false };
  const event = await TempEvent.findById(state.eventId);
  // An event that was taken back to draft or archived is never shown.
  const usable = event && (event.status === 'published' || event.status === 'completed');
  return { ...common, mode: usable ? 'event' : 'normal', event: usable ? event : null, preview: false };
}
export function siteFor(req: Request) {
  let site = seen.get(req);
  if (!site) seen.set(req, (site = resolveSite(req)));
  return site;
}

export async function summitShows(req: Request, ...parts: EventPart[]) {
  const site = await siteFor(req);
  return site.mode === 'summit' && parts.every((p) => site.visibility[p]);
}
/** Administrators keep managing the summit while visitors cannot see it; in a preview they see what visitors would. */
const managing = async (req: Request) => !(await siteFor(req)).preview && Boolean(await readAdmin(req));
export const summitVisible = async (req: Request, ...parts: EventPart[]) => (await summitShows(req, ...parts)) || (await managing(req));

const HIDDEN = () => new AppError(404, 'This part of the event is not available at the moment.', 'EVENT_HIDDEN');

/** For routes: refuses the request while the summit, or one of these parts of it, is hidden. */
export const summitPart = (...parts: EventPart[]): RequestHandler =>
  handler(async (req, _res, next) => {
    if (!(await summitVisible(req, ...parts))) throw HIDDEN();
    next();
  });

const ROOM_PART: Record<string, EventPart> = { qa: 'qa', expert: 'experts', startup: 'startups' };
/** The same for the small rooms, each of which belongs to one part. */
export const roomPart: RequestHandler = handler(async (req, _res, next) => {
  const category = req.params.id ? (await VirtualRoom.findById(req.params.id).select('category'))?.category : String(req.query.category ?? 'qa');
  if (!(await summitVisible(req, ROOM_PART[category ?? 'qa'] ?? 'qa'))) throw HIDDEN();
  next();
});

/** With ticketing hidden, free registration still works, but nothing can be sold. */
export const freeOnlyWhenHidden: RequestHandler = handler(async (req, _res, next) => {
  if (!(await summitVisible(req, 'ticketing')) && (await Ticket.exists({ _id: req.body.ticketId, price: { $gt: 0 } }))) throw HIDDEN();
  next();
});

// ---------- What the public is told ----------
export type RegistrationState = 'open' | 'soon' | 'closed' | 'full';
export function registrationState(e: TempEventDoc, now = Date.now()): RegistrationState {
  if (e.status !== 'published' || now >= Math.min(e.endTime.getTime(), e.registrationClosesAt?.getTime() ?? Infinity)) return 'closed';
  if (e.registrationOpensAt && now < e.registrationOpensAt.getTime()) return 'soon';
  return e.capacity && e.seats >= e.capacity ? 'full' : 'open';
}

/** Hidden parts are left out here, not just in the page. The meeting link, seat numbers and settings are never included. */
export function publicEvent(e: TempEventDoc) {
  const show = fullVisibility(e.visibility);
  const features = (e.features ?? {}) as Record<string, { title?: string; text?: string; buttonText?: string; url?: string }>;
  return {
    slug: e.slug, name: e.name, title: e.title, subtitle: e.subtitle, description: e.description, organizer: e.organizer, audience: e.audience,
    startTime: e.startTime, endTime: e.endTime, timeZone: e.timeZone, format: e.format, platform: e.platform, venue: e.venue, formatNote: e.formatNote,
    banner: show.hero ? e.banner : '', thumbnail: e.thumbnail, screenImage: e.screenImage, completed: e.status === 'completed',
    speakers: show.speakers ? e.speakers.filter((s) => s.published !== false) : [], guestsHeading: e.guestsHeading, guestsLimit: e.guestsLimit, agenda: show.agenda ? e.agenda : [], agendaPdf: show.agenda ? e.agendaPdf : '', sponsors: show.sponsorships ? e.sponsors : [], ticker: show.ticker ? e.ticker : [],
    features: TEMP_FEATURES.filter((k) => show[k] && (features[k]?.title || features[k]?.text)).map((k) => ({ key: k, title: '', text: '', buttonText: '', url: '', ...features[k] })),
    registration: show.registration ? { state: registrationState(e), opensAt: e.registrationOpensAt, closesAt: e.registrationClosesAt, fields: e.fields, categories: e.categories, questions: e.questions, approval: e.meetingAccess === 'approved' } : null,
    ctaText: e.ctaText, ctaUrl: e.ctaUrl, visibility: show,
  };
}

export async function siteView(req: Request) {
  const site = await siteFor(req);
  return {
    mode: site.mode,
    preview: site.preview,
    visibility: site.mode === 'summit' ? site.visibility : null,
    normalPage: site.normalPage,
    event: site.event ? { ...publicEvent(site.event), showcase: await showcaseOn(site.event._id) } : null,
  };
}
