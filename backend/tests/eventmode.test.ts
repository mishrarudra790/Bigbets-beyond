import bcrypt from 'bcrypt';
import crypto from 'crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { connectDb } from '../src/config/db';
import { Account, Admin, AuditLog, EmailLog, EventMode, EventSettings, Registration, Session, Speaker, TempEvent, TempRegistration, Ticket, VirtualRoom } from '../src/models';
import { currentState } from '../src/services/eventMode';
import { flushMail } from '../src/services/email';

let db: MongoMemoryReplSet;
const app = createApp();
const pw = 'Admin-pass-12345';
type Call = (m: 'get' | 'post' | 'put' | 'delete' | 'patch', url: string, body?: object, headers?: Record<string, string>) => any;
let owner: Call;
let manager: Call;
const anon = (url: string) => request(app).get(url);

const signIn = async (email: string) => {
  const agent = request.agent(app);
  const csrf = (await agent.post('/api/auth/login').send({ email, password: pw }).expect(200)).body.data.csrfToken;
  return ((m, url, body, headers = {}) => { const r = (agent as any)[m](url).set({ 'X-CSRF-Token': csrf, ...headers }); return body ? r.send(body) : r; }) as Call;
};
const state = async () => (await owner('get', '/api/admin/event-mode').expect(200)).body.data;
const go = async (mode: string, eventId: string | null = null) => owner('post', '/api/admin/event-mode/switch', { mode, eventId, version: (await state()).version, confirm: true });
const site = async () => (await anon('/api/event-mode').expect(200)).body.data;
const roundtable = async () => (await state()).events.find((e: any) => e.slug === 'ai-leaders-roundtable');
const load = async (id: string) => (await owner('get', `/api/admin/temp-events/${id}`).expect(200)).body.data;
const KEYS = ['name', 'title', 'subtitle', 'description', 'organizer', 'audience', 'startTime', 'endTime', 'timeZone', 'format', 'platform', 'venue', 'formatNote', 'banner', 'thumbnail', 'speakers', 'agenda', 'sponsors', 'ticker', 'features', 'fields', 'categories', 'questions', 'registrationOpensAt', 'registrationClosesAt', 'capacity', 'meetingUrl', 'meetingAccess', 'joinOpensMinutes', 'ctaText', 'ctaUrl', 'visibility'];
const blank = { title: '', text: '', buttonText: '', url: '' };
const body = (e: any, over: object = {}) => {
  const b = Object.fromEntries(KEYS.map((k) => [k, e[k]]));
  b.features = { stage: blank, qa: blank, experts: blank, startups: blank, networking: blank, ...(b.features as object) };
  return { ...b, ...over };
};
const edit = async (id: string, over: object) => owner('put', `/api/admin/temp-events/${id}`, body(await load(id), over));
const status = (id: string, s: string) => owner('post', `/api/admin/temp-events/${id}/status`, { status: s });
const HOUR = 3_600_000;
const soon = (h: number) => new Date(Date.now() + h * HOUR).toISOString();
const person = (email: string, over: object = {}) => ({ fullName: 'Asha Rao', email, password: 'Summit-pass-1', category: 'Student', acceptTerms: true, acceptPrivacy: true, termsVersion: 1, privacyVersion: 1, ...over });
const SUMMIT = [Registration, Ticket, Speaker, Session, VirtualRoom, EventSettings] as any[];
const snapshot = async () => JSON.stringify(await Promise.all(SUMMIT.map((m) => m.find().sort({ _id: 1 }).lean())), (k, v) => (['updatedAt', 'lastLoginAt', 'lastLoginIp'].includes(k) ? undefined : v)); // signing in and reading the settings touch only these

const PUBLIC_GETS = ['/api/speakers', '/api/agenda', '/api/registration-form', '/api/passes', '/api/main-stage', '/api/virtual/stage', '/api/virtual/rooms?category=qa', '/api/virtual/guests', '/api/lobby/rooms', '/api/rooms', '/api/tables', '/api/tickets'];
let baseline: Record<string, any>;
let summitReg: any;
let summitRooms: any;
let before = '';

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDb(db.getUri('test'));
  const passwordHash = await bcrypt.hash(pw, 4);
  await Admin.create([{ name: 'R', email: 'root@example.com', passwordHash, role: 'superadmin' }, { name: 'M', email: 'mgr@example.com', passwordHash, role: 'manager' }]);
  owner = await signIn('root@example.com');
  manager = await signIn('mgr@example.com');
  await EventSettings.create({ key: 'main', published: true, partners: [{ name: 'Org', category: 'Co-organizer' }, { name: 'Spon', category: 'Title Sponsor' }] });
  const speaker = await Speaker.create({ name: 'Dr Guest', designation: 'CEO', organization: 'Acme', country: 'India', biography: 'Bio', image: '/api/images/guest.jpg', networkPublished: true, stage: { approved: true } } as any);
  await Session.create({ title: 'Keynote', startTime: new Date(), endTime: new Date(Date.now() + HOUR), speakerId: speaker._id } as any);
  summitRooms = await VirtualRoom.create([{ name: 'Q room', category: 'qa', tableNumber: 1, status: 'open', capacity: 5, startTime: new Date(), endTime: new Date(Date.now() + HOUR) }, { name: 'S room', category: 'startup', tableNumber: 1, status: 'open', capacity: 5, startTime: new Date(), endTime: new Date(Date.now() + HOUR) }] as any);
  const pass = (await anon('/api/passes').expect(200)).body.data.passes.find((p: any) => p.price === 0);
  const r = await request(app).post('/api/registrations').send({ fullName: 'Summit Person', email: 'asha@example.com', password: 'Summit-pass-1', ticketId: pass._id, acceptTerms: true, acceptPrivacy: true, termsVersion: 1, privacyVersion: 1, mobile: '+919876543210', country: 'India', organization: 'Acme', designation: 'CEO', category: 'Student' });
  expect(r.status).toBe(201);
  summitReg = r.body.data;
  baseline = Object.fromEntries(await Promise.all(PUBLIC_GETS.map(async (u) => [u, (await anon(u)).status])));
  await flushMail();
  before = await snapshot();
});
beforeEach(async () => { if ((await site()).mode !== 'summit') await go('summit').then((r: any) => expect(r.status).toBe(200)); });
afterAll(async () => {
  await flushMail();
  await mongoose.disconnect();
  await db?.stop();
});

describe('before anyone uses it', () => {
  it('leaves the website as the BEYOND summit, with everything shown and nothing stored', async () => {
    await EventMode.deleteMany({});
    const s = await site();
    expect(s).toMatchObject({ mode: 'summit', preview: false, event: null });
    expect(Object.values(s.visibility).every(Boolean)).toBe(true);
    expect(await EventMode.countDocuments()).toBe(0);
    for (const [url, code] of Object.entries(baseline)) expect([url, code]).toEqual([url, url === '/api/tables' ? 401 : 200]); // tables always needed a login
    expect((await anon('/api/homepage')).body.data).toMatchObject({ venue3d: true, site: { mode: 'summit' } });
  });
  it('offers an editable Roundtable draft with the details asked for, created once', async () => {
    const e = await load((await roundtable())._id);
    expect(e).toMatchObject({ status: 'draft', organizer: 'ABTalksOnAI', platform: 'Zoom', format: 'virtual', timeZone: 'Asia/Kolkata', startTime: '2027-01-30T14:00:00.000Z', endTime: '2027-01-30T16:00:00.000Z', live: false });
    await Promise.all([state(), state(), state()]);
    expect(await TempEvent.countDocuments()).toBe(1);
  });
});

describe('who may use it', () => {
  it('is for the Super Admin only, on every management route', async () => {
    const id = (await roundtable())._id;
    const routes: [any, string, object?][] = [
      ['get', '/api/admin/event-mode'], ['post', '/api/admin/event-mode/switch', { mode: 'normal', version: 0, confirm: true }], ['post', '/api/admin/event-mode/restore', { version: 0, confirm: true }],
      ['put', '/api/admin/event-mode/visibility', {}], ['put', '/api/admin/event-mode/normal-page', {}], ['post', '/api/admin/event-mode/schedules', {}], ['delete', `/api/admin/event-mode/schedules/${id}`], ['post', '/api/admin/event-mode/image'],
      ['post', '/api/admin/temp-events', {}], ['get', `/api/admin/temp-events/${id}`], ['put', `/api/admin/temp-events/${id}`, {}], ['post', `/api/admin/temp-events/${id}/status`, { status: 'published' }],
      ['get', `/api/admin/temp-events/${id}/registrations`], ['patch', `/api/admin/temp-registrations/${id}`, { status: 'cancelled' }],
    ];
    for (const [m, url, b] of routes) {
      expect([url, (await (request(app) as any)[m](url).send(b ?? {})).status]).toEqual([url, 401]);
      expect([url, (await manager(m, url, b)).status]).toEqual([url, 403]);
    }
    // A signed-in Super Admin without the security token (a forged request from another site) is refused too.
    const agent = request.agent(app);
    await agent.post('/api/auth/login').send({ email: 'root@example.com', password: pw }).expect(200);
    await agent.post('/api/admin/event-mode/switch').send({ mode: 'normal', version: 0, confirm: true }).expect(403);
    expect((await site()).mode).toBe('summit');
  });
  it('needs a confirmation, and refuses a change based on an out-of-date page', async () => {
    const { version } = await state();
    await owner('post', '/api/admin/event-mode/switch', { mode: 'normal', version }).expect(422);
    const [a, b] = await Promise.all([owner('post', '/api/admin/event-mode/switch', { mode: 'normal', version, confirm: true }), owner('post', '/api/admin/event-mode/switch', { mode: 'normal', version, confirm: true })]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
  });
});

describe('the three modes', () => {
  it('Normal Website closes every summit API on the server and keeps the regular ones', async () => {
    expect((await go('normal')).status).toBe(200);
    for (const url of PUBLIC_GETS) expect([url, (await anon(url)).status]).toEqual([url, 404]);
    await anon(`/api/speakers/${(await Speaker.findOne())!.id}`).expect(404);
    const pass = (await Ticket.findOne({ tier: 'free' }))!;
    await request(app).post('/api/registrations').send({ fullName: 'New Person', email: 'new@example.com', password: 'Summit-pass-1', ticketId: pass.id, acceptTerms: true, acceptPrivacy: true, termsVersion: 1, privacyVersion: 1, mobile: '+919876543211', country: 'India', organization: 'A', designation: 'B', category: 'Student' }).expect(404);
    const ticket = { 'X-Registration-Id': summitReg.registrationId, 'X-Access-Token': summitReg.accessToken };
    // A valid summit ticket does not open a hidden summit either.
    expect((await request(app).post('/api/experience/startups/open').set(ticket).expect(200)).body.data).toMatchObject({ allowed: false, reason: 'hidden', url: '' });
    await request(app).post(`/api/virtual/rooms/${summitRooms[1].id}/join`).set(ticket).expect(404);
    expect((await anon('/api/experience')).body.data).toEqual([]);
    expect((await anon('/api/ads')).body.data).toEqual({ placements: {}, blank: [] });
    expect((await anon('/api/lobby')).body.data).toEqual({ stage: null, rooms: null, startup: null, price: null, news: null });
    expect((await anon('/api/homepage')).body.data).toMatchObject({ venue3d: false, site: { mode: 'normal', event: null, visibility: null } });
    // Accounts, bookings, legal pages and the contact form carry on.
    await anon(`/api/registrations/${summitReg.registrationId}`).set('X-Access-Token', summitReg.accessToken).expect(200);
    await request(app).post('/api/registrations/login').send({ email: 'asha@example.com', password: 'Summit-pass-1' }).expect(200);
    await anon('/api/legal').expect(200);
    await request(app).post('/api/contact').send({ name: 'Visitor', email: 'v@example.com', subject: 'Hi', message: 'A regular message' }).expect((r) => expect(r.status).toBeLessThan(300));
  });
  it('lets administrators keep managing the hidden summit, with the full partner list', async () => {
    await go('normal');
    expect((await owner('get', '/api/speakers').expect(200)).body.data).toHaveLength(1);
    await manager('get', '/api/agenda').expect(200);
    expect((await manager('get', '/api/event')).body.data.partners).toHaveLength(2);
    const seen = (await anon('/api/event')).body.data;
    expect(seen.partners.map((p: any) => p.name)).toEqual(['Org']);
    expect(seen.partnersHidden).toBe(true);
  });
  it('brings BEYOND back exactly as it was, and can go back to the previous mode', async () => {
    const first = (await anon('/api/homepage')).body.data;
    await go('normal');
    const { version, previous } = await state();
    expect(previous).toMatchObject({ mode: 'summit', name: 'BEYOND – Global AI Summit' });
    await owner('post', '/api/admin/event-mode/restore', { version, confirm: true }).expect(200);
    expect((await anon('/api/homepage')).body.data).toEqual(first);
    for (const url of PUBLIC_GETS) expect([url, (await anon(url)).status]).toEqual([url, baseline[url]]);
    expect((await state()).previous.mode).toBe('normal');
  });
  it('shows a temporary event only after it was published, and never an archived one', async () => {
    const id = (await roundtable())._id;
    expect((await go('event', id)).body.error.code).toBe('NOT_READY');
    await owner('post', '/api/admin/event-mode/switch', { mode: 'event', version: (await state()).version, confirm: true }).expect(422);
    await status(id, 'published').expect(200);
    expect((await go('event', id)).status).toBe(200);
    const s = await site();
    expect(s).toMatchObject({ mode: 'event', visibility: null, event: { slug: 'ai-leaders-roundtable', registration: { state: 'open' } } });
    for (const url of PUBLIC_GETS) expect([url, (await anon(url)).status]).toEqual([url, 404]);
    expect((await status(id, 'archived')).body.error.code).toBe('LIVE_EVENT');
    expect((await status(id, 'draft')).body.error.code).toBe('LIVE_EVENT');
    await go('summit');
    await anon('/api/events/ai-leaders-roundtable').expect(404);
    await status(id, 'archived').expect(200);
    expect((await go('event', id)).status).toBe(409);
    await status(id, 'published').expect(200);
  });
});

describe('parts of an event', () => {
  const set = async (over: object) => { const s = await state(); return owner('put', '/api/admin/event-mode/visibility', { version: s.version, visibility: { ...s.visibility, ...over } }); };
  it('hides one part of the summit on the server and leaves the others', async () => {
    await set({ speakers: false, qa: false, ticker: false, ticketing: false }).then((r: any) => expect(r.status).toBe(200));
    await anon('/api/speakers').expect(404);
    expect((await anon('/api/main-stage').expect(200)).body.data.guests).toEqual([]);
    await anon('/api/virtual/rooms?category=qa').expect(404);
    await anon('/api/virtual/rooms?category=startup').expect(200);
    await request(app).post(`/api/virtual/rooms/${summitRooms[0].id}/join`).expect(404);
    await anon('/api/agenda').expect(200);
    await anon('/api/tickets').expect(404);
    expect((await request(app).post('/api/experience/qa/open')).body.data.reason).toBe('hidden');
    expect((await anon('/api/experience')).body.data.map((c: any) => c.key)).not.toContain('qa');
    expect((await anon('/api/lobby')).body.data.news).toBeNull();
    // Free registration still works without ticketing; a paid pass cannot be booked by sending its id directly.
    expect((await anon('/api/passes').expect(200)).body.data.passes.every((p: any) => p.price === 0)).toBe(true);
    const paid = (await Ticket.findOne({ price: { $gt: 0 } }))!;
    await request(app).post('/api/registrations').send({ fullName: 'Buyer', email: 'buyer@example.com', password: 'Summit-pass-1', ticketId: paid.id, acceptTerms: true, acceptPrivacy: true, termsVersion: 1, privacyVersion: 1, mobile: '+919876543212', country: 'India', organization: 'A', designation: 'B', category: 'Student' }).expect(404);
    await set({ speakers: true, qa: true, ticker: true, ticketing: true, hero: false });
    expect((await anon('/api/homepage')).body.data.venue3d).toBe(false);
    await set({ hero: true });
    await anon('/api/speakers').expect(200);
    expect((await anon('/api/main-stage')).body.data.guests).toHaveLength(1);
    expect((await anon('/api/homepage')).body.data.venue3d).toBe(true);
  });
  it('leaves hidden parts of a temporary event out of the answer', async () => {
    const id = (await roundtable())._id;
    const e = await load(id);
    await edit(id, { speakers: [{ name: 'Expert One' }], sponsors: [{ name: 'Backer' }], visibility: { ...e.visibility, speakers: false, sponsorships: false, registration: false } }).then((r: any) => expect(r.status).toBe(200));
    await go('event', id);
    const shown = (await site()).event;
    expect(shown.speakers).toEqual([]);
    expect(shown.sponsors).toEqual([]);
    expect(shown.registration).toBeNull();
    await request(app).post('/api/events/ai-leaders-roundtable/registrations').send(person('x@example.com')).expect(404);
    await edit(id, { visibility: e.visibility });
    expect((await site()).event.speakers[0].name).toBe('Expert One');
  });
});

describe('temporary event registrations', () => {
  const LINK = 'https://zoom.example.com/j/123456?pwd=secret';
  const join = (code: string, token: string) => request(app).post(`/api/events/ai-leaders-roundtable/registrations/${code}/join`).set('X-Access-Token', token);
  const sign = (p: object) => request(app).post('/api/events/ai-leaders-roundtable/registrations').send(p);

  it('keeps them apart from the summit, protects the meeting link and stops at the capacity', async () => {
    const id = (await roundtable())._id;
    await edit(id, { meetingUrl: LINK, capacity: 3, questions: [{ id: 'q001', label: 'What will you ask?', type: 'text', options: [], required: false }, { id: 'q002', label: 'Level', type: 'choice', options: ['New', 'Expert'], required: true }] }).then((r: any) => expect(r.status).toBe(200));
    await go('event', id);
    expect(JSON.stringify(await site())).not.toContain('zoom.example');
    await sign(person('one@example.com')).expect(422); // the required question
    await sign(person('one@example.com', { answers: { q002: 'Other' } })).expect(422);
    await sign(person('one@example.com', { category: 'King', answers: { q002: 'New' } })).expect(422);
    await sign(person('one@example.com', { acceptTerms: false })).expect(422);
    const ok = (over = {}) => ({ answers: { q001: 'Hello', q002: 'New' }, organization: 'Sent though optional', ...over });
    // The same address already holds a summit ticket: the two do not mix.
    const mine = (await sign(person('asha@example.com', ok())).expect(201)).body.data;
    expect(mine).toMatchObject({ status: 'confirmed' });
    expect(JSON.stringify(mine)).not.toContain('zoom');
    const again = await sign(person('ASHA@example.com', ok())).expect(409);
    expect(JSON.stringify(again.body)).not.toContain(mine.token);
    // Five people, two places left.
    const rush = await Promise.all([1, 2, 3, 4, 5].map((n) => sign(person(`r${n}@example.com`, ok()))));
    expect(rush.map((r) => r.status).sort()).toEqual([201, 201, 409, 409, 409]);
    expect((await site()).event.registration.state).toBe('full');
    expect(await TempRegistration.countDocuments({ eventId: id })).toBe(3);

    // The link: only the registered person, only when the doors open.
    expect((await join(mine.code, mine.token)).body.error.message).toMatch(/not opened/);
    await edit(id, { startTime: soon(0.2), endTime: soon(2) });
    await join(mine.code, 'a'.repeat(64)).expect(404);
    await join(mine.code, '').expect(404);
    expect((await join(mine.code, mine.token).expect(200)).body.data.url).toBe(LINK);
    const pass = (await anon(`/api/events/ai-leaders-roundtable/registrations/${mine.code}`).set('X-Access-Token', mine.token).expect(200)).body;
    expect(pass.data).toMatchObject({ door: 'open', fullName: 'Asha Rao', ticket: true });
    expect(JSON.stringify(pass)).not.toContain('zoom');

    await edit(id, { meetingAccess: 'private' });
    await join(mine.code, mine.token).expect(403);
    await edit(id, { meetingAccess: 'registered' });
    const list = (await owner('get', `/api/admin/temp-events/${id}/registrations`).expect(200)).body.data;
    expect(list).toMatchObject({ total: 3, seats: 3, stats: { joins: 1 } });
    const row = list.rows.find((r: any) => r.email === 'asha@example.com');
    await owner('patch', `/api/admin/temp-registrations/${row._id}`, { status: 'cancelled' }).expect(200);
    await owner('patch', `/api/admin/temp-registrations/${row._id}`, { status: 'cancelled' }).expect(200);
    await join(mine.code, mine.token).expect(403);
    expect((await load(id)).seats).toBe(2);
    const csv = await owner('get', `/api/admin/temp-events/${id}/registrations?format=csv`).expect(200);
    expect(csv.text).toContain('What will you ask?');
    await go('summit');
    await join(mine.code, mine.token).expect(404);
    await sign(person('late@example.com', ok())).expect(404);
    await flushMail();
    expect(JSON.stringify(await EmailLog.find().lean())).not.toContain('zoom.example');
  });
  it('waits for approval when the admin asks for it, and follows the registration dates', async () => {
    const id = (await roundtable())._id;
    await edit(id, { meetingAccess: 'approved', capacity: 0, questions: [], registrationOpensAt: soon(1) });
    await go('event', id);
    expect((await sign(person('w@example.com'))).body.error.code).toBe('REGISTRATION_CLOSED');
    await edit(id, { registrationOpensAt: soon(-2), registrationClosesAt: soon(-1) });
    expect((await sign(person('w@example.com'))).body.error.code).toBe('REGISTRATION_CLOSED');
    await edit(id, { registrationOpensAt: null, registrationClosesAt: null });
    const r = (await sign(person('w@example.com')).expect(201)).body.data;
    expect(r.status).toBe('pending');
    await join(r.code, r.token).expect(403);
    const row = await TempRegistration.findOne({ code: r.code });
    await owner('patch', `/api/admin/temp-registrations/${row!.id}`, { status: 'confirmed' }).expect(200);
    await join(r.code, r.token).expect(200);
    await status(id, 'completed').expect(200);
    await sign(person('z@example.com')).expect(409);
    await join(r.code, r.token).expect(403);
    await status(id, 'published').expect(200);
  });
  it('refuses to publish the private link as a public one, and does not overwrite a newer edit', async () => {
    const id = (await roundtable())._id;
    await edit(id, { ctaUrl: LINK }).then((r: any) => expect(r.status).toBe(422));
    const old = (await load(id)).updatedAt;
    await edit(id, { subtitle: 'Newer' });
    expect((await edit(id, { subtitle: 'Older', updatedAt: old })).body.error.code).toBe('EVENT_CHANGED');
    expect((await load(id)).subtitle).toBe('Newer');
  });
  it('keeps several events, each with its own registrations', async () => {
    const first = await load((await roundtable())._id);
    const second = (await owner('post', '/api/admin/temp-events', body(first, { name: 'AI Leaders’ Roundtable', meetingUrl: '', meetingAccess: 'registered' })).expect(201)).body.data;
    expect(second).toMatchObject({ status: 'draft', seats: 0 });
    expect(second.slug).not.toBe(first.slug);
    await status(second._id, 'published').expect(200);
    await go('event', second._id);
    await request(app).post(`/api/events/${second.slug}/registrations`).send(person('w@example.com')).expect(201); // also registered for the first
    await anon(`/api/events/${first.slug}`).expect(404);
    expect(await TempRegistration.countDocuments({ eventId: second._id })).toBe(1);
  });
});

describe('preview', () => {
  it('shows the Super Admin what is not live, and nobody else', async () => {
    const id = (await roundtable())._id;
    const look = { 'X-Event-Preview': `event:${id}` };
    expect((await anon('/api/event-mode').set(look)).body.data.mode).toBe('summit');
    expect((await manager('get', '/api/event-mode', undefined, look)).body.data.mode).toBe('summit');
    expect((await owner('get', '/api/event-mode', undefined, look)).body.data).toMatchObject({ mode: 'event', preview: true, event: { slug: 'ai-leaders-roundtable' } });
    await owner('get', '/api/speakers', undefined, { 'X-Event-Preview': 'normal' }).expect(404);
    await owner('post', '/api/events/ai-leaders-roundtable/registrations', person('p@example.com'), look).expect(409);
    expect((await site()).mode).toBe('summit');
  });
});

describe('schedules', () => {
  const plan = async (b: object) => owner('post', '/api/admin/event-mode/schedules', { timeZone: 'Asia/Kolkata', confirm: true, version: (await state()).version, ...b });
  const later = (h: number) => currentState(new Date(Date.now() + h * HOUR));
  it('activates, deactivates and brings the chosen mode back by itself, once, with a record of each', async () => {
    const id = (await roundtable())._id;
    await plan({ action: 'activate', mode: 'event', eventId: id, at: soon(-1) }).then((r: any) => expect(r.status).toBe(422));
    await plan({ action: 'activate', mode: 'event', eventId: id, at: soon(10) }).then((r: any) => expect(r.status).toBe(201));
    await plan({ action: 'deactivate', mode: 'event', eventId: id, restore: { mode: 'normal' }, at: soon(20) }).then((r: any) => expect(r.status).toBe(201));
    await plan({ action: 'activate', mode: 'summit', at: soon(30) }).then((r: any) => expect(r.status).toBe(201));
    expect((await site()).mode).toBe('summit');
    // Several requests, as on several servers, at the moment it is due.
    await Promise.all([later(11), later(11), later(11)]);
    expect((await site()).mode).toBe('event');
    expect(await AuditLog.countDocuments({ action: 'eventmode.schedule.applied' })).toBe(1);
    await later(21);
    expect((await site()).mode).toBe('normal');
    await later(31);
    expect(await site()).toMatchObject({ mode: 'summit' });
    expect((await state()).schedules.map((s: any) => s.status)).toEqual(['done', 'done', 'done']);
  });
  it('catches up in order after a quiet period, and never publishes an event that is not ready', async () => {
    const id = (await roundtable())._id;
    await status(id, 'draft').expect(200);
    await plan({ action: 'activate', mode: 'event', eventId: id, at: soon(1) });
    await later(2);
    expect((await site()).mode).toBe('summit');
    expect((await state()).schedules.find((s: any) => s.status === 'skipped').note).toMatch(/Publish it first/);
    await status(id, 'published').expect(200);
    await plan({ action: 'activate', mode: 'event', eventId: id, at: soon(3) });
    await plan({ action: 'deactivate', mode: 'event', eventId: id, restore: { mode: 'previous' }, at: soon(4) });
    await later(5);
    expect((await site()).mode).toBe('summit');
    // Deactivating something that is not showing changes nothing, and a cancelled entry never runs.
    await plan({ action: 'deactivate', mode: 'event', eventId: id, restore: { mode: 'normal' }, at: soon(6) });
    const c = (await plan({ action: 'activate', mode: 'normal', at: soon(7) })).body.data.schedules.find((s: any) => s.status === 'pending' && s.mode === 'normal');
    await owner('delete', `/api/admin/event-mode/schedules/${c._id}`).expect(200);
    await later(8);
    expect((await site()).mode).toBe('summit');
  });
});

describe('afterwards', () => {
  it('has not changed one summit record, and has logged who did what', async () => {
    await flushMail();
    expect(await snapshot()).toBe(before);
    const log = await AuditLog.find({ action: 'eventmode.switch' });
    expect(log.length).toBeGreaterThan(3);
    expect(log.every((l) => l.adminEmail === 'root@example.com' && l.target && (l as any).createdAt)).toBe(true);
    expect(JSON.stringify(await site())).not.toMatch(/schedules|changedBy|root@example|capacity|seats/);
  });
});

describe('one login for the summit and temporary events', () => {
  const sign = (p: object) => request(app).post('/api/events/ai-leaders-roundtable/registrations').send(p);
  const login = (email: string, password: string) => request(app).post('/api/registrations/login').send({ email, password });
  const book = async (email: string, password: string) => request(app).post('/api/registrations').send({ fullName: 'Later Buyer', email, password, ticketId: (await Ticket.findOne({ price: 0 }))!.id, acceptTerms: true, acceptPrivacy: true, termsVersion: 1, privacyVersion: 1, mobile: '+919876543299', country: 'India', organization: 'A', designation: 'B', category: 'Student' });
  const open = async () => {
    const id = (await roundtable())._id;
    await edit(id, { capacity: 0, questions: [], startTime: soon(48), endTime: soon(50) }).then((r: any) => expect(r.status).toBe(200));
    await go('event', id);
    return id;
  };

  it('uses the summit password for an event, and leads to the registration', async () => {
    await TempRegistration.deleteMany({ email: 'asha@example.com' });
    await open();
    const refused = await sign(person('asha@example.com', { password: 'Different-pass-1' })).expect(409);
    expect(refused.body.error.code).toBe('ACCOUNT_EXISTS');
    expect(await TempRegistration.exists({ email: 'asha@example.com' })).toBeNull();
    const mine = (await sign(person('asha@example.com')).expect(201)).body.data;
    expect(await Account.exists({ email: 'asha@example.com' })).toBeNull(); // no second password
    const both = (await login('asha@example.com', 'Summit-pass-1').expect(200)).body.data;
    expect(both.registrationId).toBeTruthy();
    expect(both.eventPass).toEqual({ slug: 'ai-leaders-roundtable', code: mine.code, token: mine.token });
    await go('summit');
    const summit = (await login('asha@example.com', 'Summit-pass-1').expect(200)).body.data;
    expect(summit.registrationId).toBeTruthy();
    expect(summit.eventPass).toBeUndefined();
  });

  it('gives an event-only person a login that the summit booking then shares', async () => {
    await open();
    const email = 'only.event@example.com';
    await sign(person(email, { password: 'short' })).expect(422);
    await sign(person(email, { password: 'Event-pass-123' })).expect(201);
    await login(email, 'Wrong-pass-123').expect(401);
    const data = (await login(email, 'Event-pass-123').expect(200)).body.data;
    expect(data.eventPass.slug).toBe('ai-leaders-roundtable');
    expect(data.registrationId).toBeUndefined();
    expect(JSON.stringify(await Account.findOne({ email }).lean())).not.toContain('passwordHash');
    await go('summit');
    expect((await login(email, 'Event-pass-123').expect(200)).body.data).toEqual({});
    expect((await book(email, 'Another-pass-123')).body.error.code).toBe('ACCOUNT_EXISTS');
    expect((await book(email, 'Event-pass-123')).status).toBe(201);
    expect((await login(email, 'Event-pass-123').expect(200)).body.data.registrationId).toBeTruthy();
  });

  it('resets the password of an event-only account, and locks after repeated guesses', async () => {
    await open();
    const email = 'reset.event@example.com';
    await sign(person(email, { password: 'Event-pass-123' })).expect(201);
    await request(app).post('/api/registrations/forgot-password').send({ email }).expect(200);
    expect((await Account.findOne({ email }).select('+resetHash'))!.resetHash).toBeTruthy();
    const token = 'b'.repeat(64);
    await Account.updateOne({ email }, { resetHash: crypto.createHash('sha256').update(token).digest('hex') });
    await request(app).post('/api/registrations/reset-password').send({ token, password: 'Brand-new-pass-1' }).expect(200);
    await request(app).post('/api/registrations/reset-password').send({ token, password: 'Brand-new-pass-2' }).expect(400);
    await login(email, 'Event-pass-123').expect(401);
    await login(email, 'Brand-new-pass-1').expect(200);
    for (let i = 0; i < 5; i++) await login(email, 'guess-guess-1').expect(401);
    await login(email, 'Brand-new-pass-1').expect(429);
  });

  it('keeps administrator accounts separate', async () => {
    await login('root@example.com', 'guess-guess-1').expect(401);
  });
});

describe('Guest Management', () => {
  const guest = (name: string, over: object = {}) => ({ name, role: 'VP', organization: 'Acme', biography: '', image: '', linkedin: '', location: '', website: '', category: 'Investor', published: true, featured: false, ...over });
  const save = async (call: Call, id: string, guests: object[], over: object = {}) => call('put', `/api/admin/temp-events/${id}/guests`, { guests, guestsHeading: 'Our guests', guestsLimit: 3, updatedAt: (await load(id)).updatedAt, ...over });

  it('saves guests for one event, shows only the published ones and keeps the speakers', async () => {
    const id = (await roundtable())._id;
    await status(id, 'published').expect(200);
    await go('event', id).then((r: any) => expect(r.status).toBe(200));
    const speakers = (await load(id)).speakers.filter((s: any) => s.kind !== 'guest');
    expect((await save(manager, id, [guest('A')])).status).toBe(403);
    expect((await save(owner, id, [guest('A', { linkedin: 'asha-rao' }), guest('Hidden One', { published: false })])).status).toBe(200);
    const shown = (await site()).event;
    const guests = shown.speakers.filter((s: any) => s.kind === 'guest');
    expect(guests.map((g: any) => g.name)).toEqual(['A']);
    expect(guests[0].linkedin).toBe('https://www.linkedin.com/in/asha-rao/');
    expect([shown.guestsHeading, shown.guestsLimit]).toEqual(['Our guests', 3]);
    expect((await load(id)).speakers.filter((s: any) => s.kind !== 'guest')).toEqual(speakers);
  });

  it('refuses unsafe links and a stale page', async () => {
    const id = (await roundtable())._id;
    expect((await save(owner, id, [guest('A', { linkedin: 'https://example.com/in/a' })])).status).toBe(422);
    expect((await save(owner, id, [guest('A', { website: 'javascript:alert(1)' })])).status).toBe(422);
    expect((await save(owner, id, [], { updatedAt: '2000-01-01T00:00:00.000Z' })).status).toBe(409);
  });
});

describe('Stage screen', () => {
  it('saves the screen picture and never puts the meeting link on the public page', async () => {
    const id = (await roundtable())._id;
    await status(id, 'published').expect(200);
    await go('event', id).then((r: any) => expect(r.status).toBe(200));
    const picture = `/api/uploads/${'a'.repeat(24)}`;
    expect((await edit(id, { screenImage: picture, meetingUrl: 'https://zoom.us/j/123456789' })).status).toBe(200);
    expect((await site()).event.screenImage).toBe(picture);
    expect(JSON.stringify(await site())).not.toContain('zoom.us/j/123456789');
    expect((await edit(id, { screenImage: 'https://example.com/x.png' })).status).toBe(422);
  });
});

describe('policies and reset email under the event’s name', () => {
  it('shows the event’s name in the policies while it is on, and the summit’s otherwise', async () => {
    const id = (await roundtable())._id;
    await status(id, 'published').expect(200);
    const text = async () => JSON.stringify((await anon('/api/legal').expect(200)).body.data.policies);
    const summit = await text();
    expect(summit).toContain('Summit');
    await go('event', id).then((r: any) => expect(r.status).toBe(200));
    const shown = await text();
    expect(shown).toContain((await roundtable()).name);
    expect(shown).not.toMatch(/summit/i);
    await go('summit');
    expect(await text()).toBe(summit);
  });
});

describe('a summit booking while another event is on', () => {
  it('gets that event’s ticket once, only for its own holder, and leaves the booking alone', async () => {
    const id = (await roundtable())._id;
    await status(id, 'published').expect(200);
    await go('event', id).then((r: any) => expect(r.status).toBe(200));
    const { slug } = await roundtable();
    const url = `/api/events/${slug}/from-booking`;
    const legal = (await anon('/api/legal').expect(200)).body.data.policies;
    const accept = { acceptTerms: true, acceptPrivacy: true, termsVersion: legal.terms.version, privacyVersion: legal.privacy.version };
    const booking = await Registration.findOne({ email: 'asha@example.com' }).lean();
    const ask = (token: string, body: object = {}) => request(app).post(url).set('X-Access-Token', token).send({ registrationId: booking!.registrationId, ...body });
    expect((await ask('wrong', accept)).status).toBe(401);
    const login = (await request(app).post('/api/registrations/login').send({ email: 'asha@example.com', password: 'Summit-pass-1' }).expect(200)).body.data;
    const had = await TempRegistration.countDocuments({ eventId: id, email: 'asha@example.com' });
    if (!had) expect((await ask(login.accessToken)).body.data.code).toBe(''); // looking does not register
    const first = (await ask(login.accessToken, accept)).body.data;
    expect(first.code).toMatch(/^EVT-/);
    expect((await ask(login.accessToken, accept)).body.data.code).toBe(first.code);
    expect(await TempRegistration.countDocuments({ eventId: id, email: 'asha@example.com' })).toBe(1);
    expect(await Registration.findOne({ email: 'asha@example.com' }).lean()).toMatchObject({ registrationStatus: booking!.registrationStatus, registrationId: booking!.registrationId });
    await flushMail();
  });
});

describe('the ticket email', () => {
  it('is sent on registering, under a ticket subject, with a code picture that loads', async () => {
    const id = (await roundtable())._id;
    await status(id, 'published');
    await go('event', id);
    const { slug } = await roundtable();
    await edit(id, { meetingAccess: 'approved' }).then((r: any) => expect(r.status).toBe(200));
    await request(app).post(`/api/events/${slug}/registrations`).send(person('ticket.wait@example.com')).expect(201);
    await flushMail();
    expect((await EmailLog.findOne({ to: 'ticket.wait@example.com' }).lean())?.subject).toMatch(/^Registration received/);
    await edit(id, { meetingAccess: 'registered' }).then((r: any) => expect(r.status).toBe(200));
    await request(app).post(`/api/events/${slug}/registrations`).send(person('ticket.mail@example.com')).expect(201);
    await flushMail();
    const mail = await EmailLog.findOne({ to: 'ticket.mail@example.com' }).lean();
    expect(mail?.subject).toMatch(/^Your ticket – /);
    const qr = await request(app).get(`/api/events/${slug}/ticket-qr.png`).expect(200);
    expect(qr.headers['content-type']).toBe('image/png');
    await request(app).get('/api/events/nothing-here/ticket-qr.png').expect(404);
  });
});
