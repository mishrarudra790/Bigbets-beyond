import { AuditLog, EVENT_PARTS, TempEvent, TempRegistration, getEvent } from '../models';
import { audit } from '../middleware';
import { Target, TempEventDoc, currentState, describe as nameOf, blocked, fullVisibility, NORMAL_PAGE, registrationState, runSchedules, readState, saveState, siteView, switchTo, targetOf } from '../services/eventMode';
import { AppError, handler, notFound, ok, randomToken } from '../utils';

export const getEventMode = handler(async (req, res) => ok(res, await siteView(req)));

// ---------- Super Admin: which event is public ----------
/** The first temporary event, written once so that it can be edited like any other. Deleting nothing, it is never written again. */
const ROUNDTABLE = {
  slug: 'ai-leaders-roundtable', status: 'draft',
  name: 'AI Leaders’ Roundtable Discussion', title: 'AI Leaders’ Roundtable Discussion', subtitle: 'Expert discussions, then your questions',
  description: 'A two-hour online roundtable on artificial intelligence. Experts share their views first, followed by questions from the audience.',
  organizer: 'ABTalksOnAI', audience: 'Students, IT professionals, technology leaders, founders, startups and investors',
  startTime: new Date('2027-01-30T19:30:00+05:30'), endTime: new Date('2027-01-30T21:30:00+05:30'), timeZone: 'Asia/Kolkata',
  format: 'virtual', platform: 'Zoom', formatNote: 'Expert discussions followed by audience questions through the Zoom chat box.',
  features: { qa: { title: 'Ask the experts', text: 'After the discussion, send your questions through the Zoom chat box.', buttonText: '', url: '' } },
  fields: { mobile: 'optional', country: 'optional', organization: 'optional', designation: 'optional', category: 'required' },
  categories: ['Student', 'IT professional', 'Technology leader', 'Founder', 'Startup', 'Investor'],
  ctaText: 'Register now',
  visibility: { ...Object.fromEntries(EVENT_PARTS.map((p) => [p, true])), stage: false, experts: false, startups: false, networking: false, sponsorships: false, ads: false },
};
async function ensureFirstEvent() {
  const state = await readState();
  if (state.seeded) return;
  await TempEvent.updateOne({ slug: ROUNDTABLE.slug }, { $setOnInsert: ROUNDTABLE }, { upsert: true });
  // If somebody switches the mode at this very moment, the flag is set the next time.
  await saveState(state, { seeded: true }).catch((err) => { if (err?.code !== 'MODE_CHANGED') throw err; });
}

const listFields = 'slug name status startTime endTime timeZone capacity seats stats visibility registrationOpensAt registrationClosesAt updatedAt';
async function overview() {
  await ensureFirstEvent();
  const state = await currentState();
  const [events, history, summit] = await Promise.all([
    TempEvent.find().select(listFields).sort({ startTime: 1 }),
    AuditLog.find({ action: /^(eventmode|tempevent)\./ }).sort({ createdAt: -1 }).limit(60).lean(),
    getEvent(),
  ]);
  const previous = state.previous ? targetOf(state.previous) : null;
  return {
    version: state.version, ...targetOf(state), name: await nameOf(targetOf(state)), changedAt: state.changedAt, changedBy: state.changedBy,
    previous: previous && { ...previous, name: await nameOf(previous), blocked: await blocked(previous) },
    visibility: fullVisibility(state.visibility), normalPage: { ...NORMAL_PAGE, ...(state.normalPage as object) },
    schedules: state.schedules.slice().sort((a, b) => b.at.getTime() - a.at.getTime()),
    events: events.map((e) => ({ ...e.toObject(), registration: registrationState(e) })),
    summit: { name: summit.name, startTime: summit.startTime, published: summit.published },
    history: history.map((h) => ({ id: h._id, action: h.action, target: h.target, detail: h.detail, by: h.adminEmail, at: (h as { createdAt?: Date }).createdAt })),
    serverTime: new Date(),
  };
}
export const adminOverview = handler(async (_req, res) => ok(res, await overview()));

/** Reads the state for a change, refusing when the administrator was looking at an older one. */
async function stateFor(version: number) {
  const state = await currentState();
  if ((state.version ?? 0) !== version) throw new AppError(409, 'Event Mode has changed since you opened this page. Check the current mode and try again.', 'MODE_CHANGED');
  return state;
}

export const adminSwitch = handler(async (req, res) => {
  const state = await stateFor(req.body.version);
  const to: Target = targetOf(req.body);
  const from = await nameOf(targetOf(state));
  await switchTo(state, to, req.admin!.email);
  await audit(req, 'eventmode.switch', await nameOf(to), { from });
  ok(res, await overview());
});

export const adminRestore = handler(async (req, res) => {
  const state = await stateFor(req.body.version);
  if (!state.previous) throw new AppError(409, 'There is no previous mode to restore yet.', 'NO_PREVIOUS');
  const to = targetOf(state.previous);
  const from = await nameOf(targetOf(state));
  await switchTo(state, to, req.admin!.email);
  await audit(req, 'eventmode.restore', await nameOf(to), { from });
  ok(res, await overview());
});

export const adminVisibility = handler(async (req, res) => {
  const state = await stateFor(req.body.version);
  const before = fullVisibility(state.visibility);
  await saveState(state, { visibility: req.body.visibility });
  await audit(req, 'eventmode.visibility', 'BEYOND – Global AI Summit', { changed: EVENT_PARTS.filter((p) => before[p] !== req.body.visibility[p]).map((p) => `${p}: ${req.body.visibility[p] ? 'shown' : 'hidden'}`) });
  ok(res, await overview());
});

export const adminNormalPage = handler(async (req, res) => {
  const { version, ...page } = req.body;
  await saveState(await stateFor(version), { normalPage: page });
  await audit(req, 'eventmode.normalpage', 'Normal Website');
  ok(res, await overview());
});

export const adminSchedule = handler(async (req, res) => {
  const { version, confirm: _c, ...entry } = req.body;
  const state = await stateFor(version);
  const to = targetOf(entry);
  // It may still be a draft now, but it has to exist; it is checked again, and must be published, when the time comes.
  if (to.mode === 'event' && !(await TempEvent.exists({ _id: to.eventId, status: { $ne: 'archived' } }))) throw notFound('Temporary event');
  if (entry.restore?.mode === 'event' && !(await TempEvent.exists({ _id: entry.restore.eventId, status: { $ne: 'archived' } }))) throw notFound('Temporary event');
  const pending = state.schedules.filter((s) => s.status === 'pending');
  if (pending.length >= 20) throw new AppError(409, 'There are already 20 scheduled changes. Cancel one first.', 'TOO_MANY');
  if (pending.some((s) => s.at.getTime() === entry.at.getTime())) throw new AppError(409, 'Another change is already scheduled for that moment.', 'SAME_TIME');
  const finished = state.schedules.filter((s) => s.status !== 'pending').slice(-30); // older ones stay in the audit log
  await saveState(state, { schedules: [...finished, ...pending, { ...entry, restore: entry.action === 'deactivate' ? entry.restore : null, createdBy: req.admin!.email }] });
  await audit(req, 'eventmode.schedule', await nameOf(to), { action: entry.action, at: entry.at, timeZone: entry.timeZone, ...(entry.action === 'deactivate' ? { then: entry.restore.mode === 'previous' ? 'previous mode' : await nameOf(targetOf(entry.restore)) } : {}) });
  ok(res, await overview(), 201);
});

export const adminCancelSchedule = handler(async (req, res) => {
  const state = await runSchedules(await readState());
  const entry = state.schedules.find((s) => String(s._id) === req.params.id);
  if (!entry) throw notFound('Scheduled change');
  if (entry.status !== 'pending') throw new AppError(409, 'This change has already run or was cancelled.', 'NOT_PENDING');
  await saveState(state, { schedules: state.schedules.map((s) => (s === entry ? { ...s.toObject(), status: 'cancelled', doneAt: new Date() } : s.toObject())) });
  await audit(req, 'eventmode.schedule.cancel', await nameOf(targetOf(entry)), { at: entry.at });
  ok(res, await overview());
});

// ---------- Super Admin: temporary events ----------
const full = (id: string) => TempEvent.findById(id).select('+meetingUrl');
const isLive = async (id: string) => { const s = await currentState(); return s.mode === 'event' && String(s.eventId) === id; };
const view = async (e: TempEventDoc) => ({ ...e.toObject(), visibility: fullVisibility(e.visibility), live: await isLive(e.id) });

const slugFor = async (name: string) => {
  const base = name.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').slice(0, 50).replace(/^-|-$/g, '') || 'event';
  return (await TempEvent.exists({ slug: base })) ? `${base}-${randomToken(2)}` : base;
};
export const createTempEvent = handler(async (req, res) => {
  const { updatedAt: _u, ...data } = req.body;
  const event = await TempEvent.create({ ...data, slug: await slugFor(data.name) });
  await audit(req, 'tempevent.create', event.name, { id: event.id });
  ok(res, await view((await full(event.id))!), 201);
});
export const getTempEvent = handler(async (req, res) => {
  const event = await full(req.params.id);
  if (!event) throw notFound('Temporary event');
  ok(res, await view(event));
});
export const updateTempEvent = handler(async (req, res) => {
  const { updatedAt, ...data } = req.body;
  const event = await TempEvent.findById(req.params.id).select('updatedAt');
  if (!event) throw notFound('Temporary event');
  const saved = await TempEvent.findOneAndUpdate({ _id: event._id, ...(updatedAt ? { 'updatedAt': updatedAt } : {}) }, { $set: data }, { new: true }).select('+meetingUrl');
  if (!saved) throw new AppError(409, 'This event was changed after you opened it. Reload it so that nothing is overwritten.', 'EVENT_CHANGED');
  await audit(req, 'tempevent.update', saved.name, { id: saved.id });
  ok(res, await view(saved));
});

/** Guest Management: replaces the event's guests and leaves its speakers and everything else as they are. */
export const updateTempGuests = handler(async (req, res) => {
  const { updatedAt, guests, guestsHeading, guestsLimit } = req.body;
  const event = await TempEvent.findById(req.params.id);
  if (!event) throw notFound('Temporary event');
  const speakers = event.toObject().speakers.filter((s) => s.kind !== 'guest');
  const saved = await TempEvent.findOneAndUpdate(
    { _id: event._id, updatedAt: new Date(updatedAt) },
    { $set: { speakers: [...speakers, ...guests.map((g: object) => ({ ...g, kind: 'guest' }))], guestsHeading, guestsLimit } },
    { new: true },
  ).select('+meetingUrl');
  if (!saved) throw new AppError(409, 'The guests were changed after you opened this page. Refresh and try again.', 'EVENT_CHANGED');
  await audit(req, 'tempevent.guests', saved.name, { id: saved.id, guests: guests.length });
  ok(res, await view(saved));
});

/** Draft, Published, Completed, Archived. The event that visitors are seeing cannot be pulled away by accident. */
export const setTempStatus = handler(async (req, res) => {
  const status = req.body.status as TempEventDoc['status'];
  const event = await full(req.params.id);
  if (!event) throw notFound('Temporary event');
  if ((status === 'draft' || status === 'archived') && (await isLive(event.id))) throw new AppError(409, 'This event is live. Deactivate it first, then change its status.', 'LIVE_EVENT');
  const before = event.status;
  event.status = status;
  await event.save();
  await audit(req, status === 'archived' ? 'tempevent.archive' : 'tempevent.status', event.name, { id: event.id, from: before, to: status });
  ok(res, await view(event));
});

const COLUMNS = ['Registration', 'Name', 'Email', 'Mobile', 'Country', 'Organization', 'Designation', 'Category', 'Status', 'Registered', 'Joined'];
// A cell that starts like a formula is written as text, so a spreadsheet never runs what a visitor typed.
const safeCell = (v: unknown) => (/^[=+\-@\t\r]/.test(String(v ?? '')) ? `'${v}` : String(v ?? ''));
export const listTempRegistrations = handler(async (req, res) => {
  const event = await TempEvent.findById(req.params.id);
  if (!event) throw notFound('Temporary event');
  const rows = await TempRegistration.find({ eventId: event._id }).sort({ createdAt: -1 }).limit(20_000).lean();
  if (req.query.format !== 'csv') return ok(res, { total: rows.length, seats: event.seats, capacity: event.capacity, stats: event.stats, rows: rows.slice(0, 500) });
  await audit(req, 'tempevent.export', event.name, { id: event.id, count: rows.length });
  const questions = [...new Set(rows.flatMap((r) => r.answers.map((a) => a.label ?? '')))];
  const table = [[...COLUMNS, ...questions], ...rows.map((r) => [r.code, r.fullName, r.email, r.mobile, r.country, r.organization, r.designation, r.category, r.status, r.createdAt?.toISOString(), r.joinedAt?.toISOString() ?? '', ...questions.map((q) => r.answers.find((a) => a.label === q)?.value ?? '')])];
  res.attachment(`${event.slug}-registrations.csv`).type('text/csv; charset=utf-8').send('\ufeff' + table.map((row) => row.map((c) => `"${safeCell(c).replace(/"/g, '""')}"`).join(',')).join('\r\n'));
});
