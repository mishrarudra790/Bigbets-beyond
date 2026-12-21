import crypto from 'crypto';
import { vi } from 'vitest';

vi.hoisted(() => {
  process.env.PAYU_KEY = 'testkey';
  process.env.PAYU_SALT = 'testsalt';
});

import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { connectDb } from '../src/config/db';
import { env } from '../src/config/env';
import { Admin, EventSession, Registration, SecurityEvent, Ticket, getEvent } from '../src/models';
import { flushMail } from '../src/services/email';
import { SECURITY_DEFAULTS, getSecurity, sessionToken, tokenValid } from '../src/services/security';
import { accessToken, hmac, sha256 } from '../src/utils';

let db: MongoMemoryReplSet;
const app = createApp();
const pw = 'Admin-pass-12345';
type Call = (m: 'get' | 'post' | 'put', url: string, body?: object) => any;
let owner: Call;
let manager: Call;
let viewer: Call;
let freeTier = '';
let mainTier = '';

const signIn = async (email: string) => {
  const agent = request.agent(app);
  const csrf = (await agent.post('/api/auth/login').send({ email, password: pw }).expect(200)).body.data.csrfToken;
  return ((m, url, body) => { const r = (agent as any)[m](url).set('X-CSRF-Token', csrf); return body ? r.send(body) : r; }) as Call;
};
const signup = (email: string, ticketId: string, over: object = {}) => ({
  fullName: 'Test Person', email, password: 'participant-pass', ticketId, acceptTerms: true, acceptPrivacy: true, termsVersion: 1, privacyVersion: 1, communicationConsent: false, recordingConsent: false, ...over,
});
// A paid pass needs a mobile number, because the payment provider takes the buyer's phone.
const register = async (email: string, ticketId = freeTier) => (await request(app).post('/api/registrations').send(signup(email, ticketId, ticketId === mainTier ? { mobile: '+91 9876543210' } : {})).expect(201)).body.data;
const headers = (r: { registrationId: string; accessToken: string }, key = '') => ({ 'X-Registration-Id': r.registrationId, 'X-Access-Token': r.accessToken, ...(key ? { 'X-Event-Session': key } : {}) });
const open = (r: any, device: string, key = '', section = 'startups') => request(app).post(`/api/experience/${section}/open`).set(headers(r, key)).set('User-Agent', device);
const sha512 = (s: string) => crypto.createHash('sha512').update(s).digest('hex');
const payuResult = (start: any, status: string, over: Record<string, string> = {}) => {
  const f = start.fields;
  const b: Record<string, string> = { key: 'testkey', txnid: f.txnid, amount: f.amount, productinfo: f.productinfo, firstname: f.firstname, email: f.email, udf1: f.udf1, udf2: '', udf3: '', udf4: '', udf5: '', status, mihpayid: '1', mode: 'UPI', ...over };
  b.hash = sha512(['testsalt', b.status, '', '', '', '', '', b.udf5, b.udf4, b.udf3, b.udf2, b.udf1, b.email, b.firstname, b.productinfo, b.amount, b.txnid, b.key].join('|'));
  return b;
};
const events = (type: string) => SecurityEvent.countDocuments({ type });
const view = async (r: any) => (await request(app).get(`/api/registrations/${r.registrationId}`).set({ 'X-Access-Token': r.accessToken }).expect(200)).body.data;

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDb(db.getUri('test'));
  const passwordHash = await bcrypt.hash(pw, 4);
  await Admin.create([{ name: 'R', email: 'root@example.com', passwordHash, role: 'superadmin' }, { name: 'M', email: 'mgr@example.com', passwordHash, role: 'manager' }, { name: 'V', email: 'view@example.com', passwordHash, role: 'viewer' }]);
  const ev = await getEvent(); ev.published = true; ev.paidRegistrationEnabled = true; await ev.save();
  owner = await signIn('root@example.com');
  manager = await signIn('mgr@example.com');
  viewer = await signIn('view@example.com');
  await request(app).get('/api/passes'); // creates the five pass tiers
  freeTier = (await Ticket.findOne({ tier: 'free' }))!.id;
  mainTier = (await Ticket.findOne({ tier: 'main-stage' }))!.id;
});
afterAll(async () => {
  await flushMail();
  await mongoose.disconnect();
  await db?.stop();
});

describe('ticket IDs and QR codes', () => {
  it('issues a unique, well-formed ID per category, and none before a paid ticket is verified', async () => {
    const a = await register('a@example.com');
    expect(a.ticketPass.id).toMatch(/^BYD27-FREE-[A-Z2-9]{8}$/);
    expect(a.ticketPass).toMatchObject({ category: 'free', status: 'active' });
    expect(a.ticketPass.qr).toMatch(/^BYD27\.BYD27-FREE-[A-Z2-9]{8}\.0\./);
    // The QR carries no personal details.
    expect(a.ticketPass.qr + a.ticketPass.id).not.toMatch(/Test|example|@/i);
    const b = await register('b@example.com');
    expect(b.ticketPass.id).not.toBe(a.ticketPass.id);
    // A paid ticket has no ID until the payment is verified.
    const paid = await register('paid@example.com', mainTier);
    expect(paid.confirmed).toBe(false);
    expect(paid.ticketPass).toBeNull();
    const start = (await request(app).post(`/api/payments/payu/start/${paid.registrationId}`).set({ 'X-Access-Token': paid.accessToken }).send({ expectedPrice: 2499 }).expect(200)).body.data;
    // A forged confirmation changes nothing and is recorded.
    await request(app).post('/api/payments/payu/return').type('form').send({ ...payuResult(start, 'success'), hash: 'f'.repeat(128) }).expect(400);
    expect(await events('payment_invalid')).toBeGreaterThan(0);
    expect((await view(paid)).ticketPass).toBeNull();
    // An honest confirmation for the wrong amount is not accepted either.
    await request(app).post('/api/payments/payu/return').type('form').send(payuResult(start, 'success', { amount: '1.00' })).expect(303);
    expect((await view(paid)).confirmed).toBe(false);
  });

  it('issues the paid ticket once, on a verified payment, and ignores repeated notifications', async () => {
    const r = await register('paid2@example.com', mainTier);
    const start = (await request(app).post(`/api/payments/payu/start/${r.registrationId}`).set({ 'X-Access-Token': r.accessToken }).send({ expectedPrice: 2499 }).expect(200)).body.data;
    const seatsBefore = (await Ticket.findById(mainTier))!.available;
    for (let i = 0; i < 3; i += 1) await request(app).post('/api/payments/payu/return').type('form').send(payuResult(start, 'success')).expect(303);
    const v = await view(r);
    expect(v.confirmed).toBe(true);
    expect(v.ticketPass.id).toMatch(/^BYD27-MAIN-/);
    expect(await Registration.countDocuments({ ticketCode: v.ticketPass.id })).toBe(1);
    expect((await Ticket.findById(mainTier))!.available).toBe(seatsBefore);
  });

  it('enforces uniqueness in the database and backfills older confirmed bookings', async () => {
    const [x, y] = await Registration.find({ ticketCode: { $exists: true } }).limit(2);
    await expect(Registration.updateOne({ _id: y._id }, { $set: { ticketCode: x.ticketCode } })).rejects.toMatchObject({ code: 11000 });
    const old = await register('old@example.com');
    await Registration.updateOne({ registrationId: old.registrationId }, { $unset: { ticketCode: 1 } });
    expect((await view(old)).ticketPass.id).toMatch(/^BYD27-FREE-/);
  });

  it('refuses forged and outdated QR codes, and shows no personal data to the public', async () => {
    const r = await register('qr@example.com');
    const ok = (await request(app).get('/api/tickets/verify').query({ t: r.ticketPass.qr }).expect(200)).body.data;
    expect(ok).toEqual({ valid: true, category: 'free', status: 'active' });
    const forged = r.ticketPass.qr.slice(0, -2) + 'xx';
    expect((await request(app).get('/api/tickets/verify').query({ t: forged })).body.data.valid).toBe(false);
    expect((await request(app).get('/api/tickets/verify').query({ t: 'BYD27-FREE-AAAAAAAA' })).body.data.valid).toBe(false);
    expect(await events('invalid_qr')).toBeGreaterThan(0);
    // An administrator regenerating the QR makes the old screenshot worthless.
    const id = (await Registration.findOne({ registrationId: r.registrationId }))!.id;
    await manager('post', `/api/admin/security/attendees/${id}/action`, { action: 'regenerate-qr' }).expect(200);
    expect((await request(app).get('/api/tickets/verify').query({ t: r.ticketPass.qr })).body.data.valid).toBe(false);
    const fresh = (await view(r)).ticketPass.qr;
    expect((await request(app).get('/api/tickets/verify').query({ t: fresh })).body.data.valid).toBe(true);
  });
});

describe('personal tickets', () => {
  const texts = (t: any) => t.ops.filter((o: any) => o.t === 'text').map((o: any) => o.text);
  const ticket = async (r: any) => (await request(app).get(`/api/registrations/${r.registrationId}/ticket`).set({ 'X-Access-Token': r.accessToken }).expect(200)).body.data;

  it('draws the owner\'s ticket with a fixed ID, in the 1800 x 600 layout', async () => {
    const r = await register('design@example.com');
    const a = await ticket(r);
    expect(a).toMatchObject({ width: 1800, height: 600, ticketId: r.ticketPass.id, category: 'FREE ENTRY PASS', status: 'active' });
    expect(texts(a)).toEqual(expect.arrayContaining(['BigBets.AI', 'BEYOND 2027', 'VIRTUAL GLOBAL AI SUMMIT', 'TEST PERSON', 'SCAN TO VERIFY', 'UNIQUE TICKET ID', r.ticketPass.id, 'beyond.bigbets.ai']));
    expect(a.ops.filter((o: any) => o.t === 'qr')).toHaveLength(1);
    expect((await ticket(r)).ticketId).toBe(a.ticketId);
  });

  it('keeps the whole of a long name and shows nothing of another person\'s ticket', async () => {
    const long = 'Venkata Satyanarayana Subrahmanyam Lakshminarasimha Chandrasekhar Rao';
    const r = (await request(app).post('/api/registrations').send(signup('long@example.com', freeTier, { fullName: long })).expect(201)).body.data;
    const drawn = texts(await ticket(r)).join(' ');
    expect(drawn).toContain(long.toUpperCase().split(' ')[0]);
    expect(drawn.replace(/\s+/g, ' ')).toContain('CHANDRASEKHAR RAO');
    const other = await register('other-ticket@example.com');
    await request(app).get(`/api/registrations/${r.registrationId}/ticket`).set({ 'X-Access-Token': other.accessToken }).expect(401);
    await Registration.updateOne({ registrationId: r.registrationId }, { $set: { ticketStatus: 'suspended' } });
    expect(await ticket(r)).toMatchObject({ status: 'suspended', ops: null });
  });

  it('lets only the Super Admin change the design, and validates it', async () => {
    const d = (await owner('get', '/api/admin/ticket-design').expect(200)).body.data;
    expect(d.previews.map((p: any) => p.tier)).toEqual(['free', 'main-stage', 'exhibitor', 'platinum', 'diamond']);
    await manager('put', '/api/admin/ticket-design', d.settings).expect(403);
    await owner('put', '/api/admin/ticket-design', { ...d.settings, logo: 'https://evil.example.com/x.png' }).expect(422);
    const settings = { ...d.settings, supportPhone: '+91 90000 00000', tiers: { ...d.settings.tiers, free: { ...d.settings.tiers.free, label: 'VISITOR PASS' } } };
    await owner('put', '/api/admin/ticket-design', settings).expect(200);
    const r = await register('relabelled@example.com');
    expect(texts(await ticket(r))).toEqual(expect.arrayContaining(['VISITOR PASS', 'SUPPORT +91 90000 00000']));
    await owner('put', '/api/admin/ticket-design', d.settings).expect(200);
  });

  it('emails the ticket as a PDF, and an administrator can send it again', async () => {
    const r = await register('mailed@example.com');
    await flushMail();
    const reg = (await Registration.findOne({ registrationId: r.registrationId }))!;
    const { ticketFor } = await import('../src/services/ticketDesign');
    const { ticketPdfFile } = await import('../src/services/ticketPdf');
    const pdf = await ticketPdfFile((await ticketFor(reg))!.ops);
    expect(pdf.subarray(0, 8).toString()).toBe('%PDF-1.4');
    expect(pdf.toString('latin1')).toContain('(TEST PERSON) Tj');
    await manager('post', `/api/admin/tickets/${reg.id}/resend`).expect(200);
    await viewer('post', `/api/admin/tickets/${reg.id}/resend`).expect(403);
    expect((await manager('get', `/api/admin/tickets/${reg.id}/design`).expect(200)).body.data.ticketId).toBe(r.ticketPass.id);
  });
});

describe('scanning a ticket QR', () => {
  it('gives only the owner\'s name, for a genuine QR of a ticket in good standing', async () => {
    const r = await register('invite@example.com');
    const link = `https://beyond.example.com/scan?t=${encodeURIComponent(r.ticketPass.qr)}`;
    const scan = async (t: string) => (await request(app).get('/api/tickets/invite').query({ t }).expect(200)).body.data;
    expect(await scan(r.ticketPass.qr)).toEqual({ name: 'Test Person', ticket: 'FREE ENTRY PASS' });
    expect(await scan(r.ticketPass.qr.slice(0, -2) + 'xx')).toEqual({ name: '' });
    expect(await scan(r.ticketPass.id)).toEqual({ name: '' }); // a typed ticket ID does not reveal a name
    // The administrator's check and the owner check both understand the scanned link.
    await manager('post', '/api/admin/tickets/verify', { code: link }).expect(200);
    await request(app).post('/api/tickets/check').set(headers(r)).send({ code: link }).expect(200);
    await Registration.updateOne({ registrationId: r.registrationId }, { $set: { ticketStatus: 'revoked' } });
    expect(await scan(r.ticketPass.qr)).toEqual({ name: '' });
  });
});

describe('one email, one ticket', () => {
  it('refuses a second registration, with the required message, however the email is written', async () => {
    const first = await register('one@gmail.com');
    for (const email of ['ONE@gmail.com', 'o.n.e@gmail.com', 'one+extra@gmail.com']) {
      const res = await request(app).post('/api/registrations').send(signup(email, freeTier, { password: 'someone-else-1' })).expect(409);
      expect(res.body.error).toMatchObject({ code: 'ALREADY_REGISTERED', message: 'This email is already registered for BEYOND 2027. Please log in to access your existing ticket.' });
    }
    expect(await Registration.countDocuments({ emailKey: 'one@gmail.com' })).toBe(1);
    expect(await events('duplicate_registration')).toBeGreaterThanOrEqual(3);
    // The owner repeating the same request gets the same ticket, and no extra seat is used.
    const before = (await Ticket.findById(freeTier))!.available;
    const again = (await request(app).post('/api/registrations').send(signup('one@gmail.com', freeTier)).expect(200)).body.data;
    expect(again.ticketPass.id).toBe(first.ticketPass.id);
    expect((await Ticket.findById(freeTier))!.available).toBe(before);
  });

  it('gives only one ticket when the same request arrives many times at once', async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => request(app).post('/api/registrations').send(signup('race@example.com', freeTier))));
    expect(results.every((r) => [200, 201, 409].includes(r.status))).toBe(true);
    expect(await Registration.countDocuments({ email: 'race@example.com' })).toBe(1);
    expect(new Set(results.filter((r) => r.status < 300).map((r) => r.body.data.ticketPass?.id)).size).toBe(1);
  });
});

describe('copied tickets', () => {
  it('refuses another account presenting someone else\'s ticket ID or QR, and records it', async () => {
    const a = await register('owner@example.com');
    const b = await register('thief@example.com');
    const asB = (code: string) => request(app).post('/api/tickets/check').set(headers(b)).send({ code });
    for (const code of [a.ticketPass.id, a.ticketPass.qr]) {
      const res = await asB(code).expect(403);
      expect(res.body.error).toMatchObject({ code: 'TICKET_NOT_YOURS', message: 'Access denied. This ticket is linked to another registered account.' });
    }
    expect(await events('copied_ticket')).toBeGreaterThanOrEqual(2);
    await asB(b.ticketPass.id).expect(200);
    await asB('BYD27-FREE-ZZZZZZZZ').expect(404);
    // Nothing works without signing in: knowing the code is not enough.
    await request(app).post('/api/tickets/check').send({ code: a.ticketPass.id }).expect(401);
    await request(app).get(`/api/registrations/${a.registrationId}`).set({ 'X-Access-Token': b.accessToken }).expect(401);
    await request(app).get(`/api/registrations/${a.registrationId}`).set({ 'X-Access-Token': a.ticketPass.id }).expect(401);
  });
});

describe('one active session per ticket', () => {
  it('admits one device, refuses the second, and lets the owner end the first after re-entering the password', async () => {
    const r = await register('session@example.com');
    const laptop = (await open(r, 'Laptop').expect(200)).body.data;
    expect(laptop.allowed).toBe(true);
    const key = laptop.session.key as string;
    // The same device carries on.
    expect((await open(r, 'Laptop', key).expect(200)).body.data.allowed).toBe(true);
    // A phone without the key is refused, with the required message.
    expect((await open(r, 'Phone').expect(200)).body.data).toMatchObject({ allowed: false, reason: 'session' });
    const blocked = await request(app).get('/api/virtual/guests').set(headers(r)).set('User-Agent', 'Phone');
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.message).toBe('Your ticket is currently active on another device. Please end your previous session to continue.');
    expect(await events('duplicate_admission')).toBeGreaterThan(0);
    // Ending the other session needs the password again.
    await request(app).post('/api/event/session/takeover').set(headers(r)).send({ password: 'wrong-password' }).expect(401);
    const took = (await request(app).post('/api/event/session/takeover').set(headers(r)).set('User-Agent', 'Phone').send({ password: 'participant-pass' }).expect(200)).body.data;
    expect(took.key).toBeTruthy();
    // The laptop is out, the phone is in.
    await request(app).post('/api/event/session/heartbeat').set(headers(r)).send({ key }).expect(409);
    expect((await open(r, 'Laptop', key).expect(200)).body.data.reason).toBe('session');
    expect((await open(r, 'Phone', took.key).expect(200)).body.data.allowed).toBe(true);
    expect(await EventSession.countDocuments({ registrationId: (await Registration.findOne({ registrationId: r.registrationId }))!._id, status: 'active' })).toBe(1);
  });

  it('admits exactly one of many simultaneous requests', async () => {
    const r = await register('concurrent@example.com');
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => open(r, `Device ${i}`)));
    expect(results.filter((x) => x.body.data.allowed)).toHaveLength(1);
    expect(results.filter((x) => x.body.data.reason === 'session')).toHaveLength(11);
    expect(await EventSession.countDocuments({ registrationId: (await Registration.findOne({ registrationId: r.registrationId }))!._id, status: 'active' })).toBe(1);
  });

  it('keeps the session with heartbeats, survives a dropped connection, and frees the ticket after a timeout', async () => {
    const r = await register('reconnect@example.com');
    const dbId = (await Registration.findOne({ registrationId: r.registrationId }))!._id;
    const key = (await open(r, 'Laptop').expect(200)).body.data.session.key as string;
    await request(app).post('/api/event/session/heartbeat').set(headers(r)).send({ key }).expect(200);
    // The connection drops past the timeout. Nobody else has taken the place, so the same device is let straight back in.
    await EventSession.updateMany({ registrationId: dbId }, { $set: { lastSeen: new Date(Date.now() - 10 * 60_000) } });
    await request(app).post('/api/event/session/heartbeat').set(headers(r)).send({ key }).expect(409);
    const back = (await request(app).post('/api/event/session').set(headers(r)).send({ sessionKey: key }).expect(200)).body.data;
    expect(back).toMatchObject({ key, resumed: true });
    // This time it stays away long enough for a different device to take over; the ticket was not damaged by the timeout.
    await EventSession.updateMany({ registrationId: dbId }, { $set: { lastSeen: new Date(Date.now() - 10 * 60_000) } });
    const other = (await open(r, 'Phone').expect(200)).body.data;
    expect(other.allowed).toBe(true);
    expect((await open(r, 'Laptop', key).expect(200)).body.data.reason).toBe('session');
    // Logging out releases the place at once.
    await request(app).post('/api/event/session/leave').set(headers(r)).send({ key: other.session.key }).expect(200);
    expect((await open(r, 'Laptop').expect(200)).body.data.allowed).toBe(true);
  });

  it('is switched on or off per category by the Super Admin only, and public pages are never restricted', async () => {
    const r = await register('setting@example.com');
    await open(r, 'Laptop').expect(200);
    expect((await open(r, 'Phone').expect(200)).body.data.allowed).toBe(false);
    const off = { ...SECURITY_DEFAULTS, singleSession: { ...SECURITY_DEFAULTS.singleSession, free: false } };
    await manager('put', '/api/admin/security/settings', off).expect(403);
    await owner('put', '/api/admin/security/settings', off).expect(200);
    expect((await open(r, 'Phone').expect(200)).body.data.allowed).toBe(true);
    // A visitor without an account in a public section is not affected at all.
    expect((await request(app).post('/api/experience/startups/open').expect(200)).body.data.allowed).toBe(true);
    await request(app).get('/api/speakers').expect(200);
    await owner('put', '/api/admin/security/settings', SECURITY_DEFAULTS).expect(200);
    expect(await getSecurity()).toMatchObject({ singleSession: { free: true } });
  });
});

describe('ticket-based access', () => {
  it('keeps the Main Stage for paid passes and checks it on every request', async () => {
    const stage = { enabled: true, eyebrow: 'E', heading: 'H', background: '', screenTitle: 'T', screenSubtitle: '', autoRotate: true, intervalSec: 3, direction: 'rtl', publishMode: 'auto', url: 'https://stream.example.com/main', open: true, buttonText: 'Enter' };
    await owner('put', '/api/admin/main-stage?publish=true', stage).expect(200);
    const free = await register('freepass@example.com', freeTier);
    expect((await request(app).post('/api/main-stage/enter').set(headers(free)).expect(200)).body.data).toMatchObject({ allowed: false, url: '' });
    expect((await open(free, 'Laptop', '', 'stage').expect(200)).body.data).toMatchObject({ allowed: false, url: '' });
    expect((await request(app).post('/api/main-stage/enter').expect(200)).body.data.allowed).toBe(false);
    // The same kind of person with a Main Stage pass is let in.
    const paid = await Registration.create({ ...signup('mainpass@example.com', mainTier), fullName: 'Main Pass', registrationId: 'VAIS27-MAINPASS', passwordHash: await bcrypt.hash('participant-pass', 4), registrationStatus: 'approved', payment: { status: 'paid', amount: 2499 }, seatAllocated: true, consent: { termsVersion: 1, privacyVersion: 1 } });
    const token = sessionToken(paid);
    const res = (await request(app).post('/api/main-stage/enter').set({ 'X-Registration-Id': paid.registrationId, 'X-Access-Token': token }).expect(200)).body.data;
    expect(res).toMatchObject({ allowed: true, url: 'https://stream.example.com/main' });
    expect((await request(app).get(`/api/registrations/${paid.registrationId}`).set({ 'X-Access-Token': token })).body.data.ticketPass.id).toMatch(/^BYD27-MAIN-/);
  });
});

describe('accounts and sessions', () => {
  it('locks an account after repeated wrong passwords, and records it', async () => {
    await register('lock@example.com');
    const login = (password: string) => request(app).post('/api/registrations/login').send({ email: 'lock@example.com', password });
    for (let i = 0; i < 5; i += 1) await login(`wrong-password-${i}`).expect(401);
    const res = await login('participant-pass').expect(429);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(await events('login_locked')).toBeGreaterThan(0);
    expect(await events('login_failed')).toBeGreaterThanOrEqual(5);
  });

  it('resets a password with a link that works once, expires, and signs every device out', async () => {
    const r = await register('reset@example.com');
    const unknown = (await request(app).post('/api/registrations/forgot-password').send({ email: 'nobody@example.com' }).expect(200)).body.data;
    const known = (await request(app).post('/api/registrations/forgot-password').send({ email: 'reset@example.com' }).expect(200)).body.data;
    expect(known).toEqual(unknown); // the answer never says whether the account exists
    const doc = (await Registration.findOne({ email: 'reset@example.com' }).select('+resetHash +resetExpires'))!;
    expect(doc.resetHash).toMatch(/^[a-f0-9]{64}$/);
    const token = 'a'.repeat(64);
    await Registration.updateOne({ _id: doc._id }, { $set: { resetHash: sha256(token), resetExpires: new Date(Date.now() + 60_000) } });
    await request(app).post('/api/registrations/reset-password').send({ token, password: 'short' }).expect(422);
    await request(app).post('/api/registrations/reset-password').send({ token, password: 'brand-new-password' }).expect(200);
    await request(app).post('/api/registrations/reset-password').send({ token, password: 'another-password-1' }).expect(400); // single use
    await request(app).post('/api/registrations/login').send({ email: 'reset@example.com', password: 'participant-pass' }).expect(401);
    const fresh = (await request(app).post('/api/registrations/login').send({ email: 'reset@example.com', password: 'brand-new-password' }).expect(200)).body.data;
    // Earlier logins and the private link in old emails stop working.
    await request(app).get(`/api/registrations/${r.registrationId}`).set({ 'X-Access-Token': r.accessToken }).expect(401);
    await request(app).get(`/api/registrations/${r.registrationId}`).set({ 'X-Access-Token': accessToken(r.registrationId) }).expect(401);
    await request(app).get(`/api/registrations/${r.registrationId}`).set({ 'X-Access-Token': fresh.accessToken }).expect(200);
    // An expired link is refused.
    const t2 = 'b'.repeat(64);
    await Registration.updateOne({ _id: doc._id }, { $set: { resetHash: sha256(t2), resetExpires: new Date(Date.now() - 1000) } });
    await request(app).post('/api/registrations/reset-password').send({ token: t2, password: 'brand-new-password-2' }).expect(400);
  });

  it('expires login tokens, keeps existing booking links working, and never stores or shows passwords', async () => {
    const r = await register('tokens@example.com');
    expect(tokenValid(r.registrationId, r.accessToken, 0)).toBe(true);
    const payload = Buffer.from(JSON.stringify({ r: r.registrationId, e: 0, x: Math.floor(Date.now() / 1000) - 10 })).toString('base64url');
    expect(tokenValid(r.registrationId, `s1.${payload}.${hmac(env.LINK_SECRET, `session:${payload}`)}`, 0)).toBe(false);
    expect(tokenValid(r.registrationId, `s1.${payload}.${'0'.repeat(64)}`, 0)).toBe(false);
    await request(app).get(`/api/registrations/${r.registrationId}`).set({ 'X-Access-Token': accessToken(r.registrationId) }).expect(200);
    const stored = await Registration.findOne({ registrationId: r.registrationId }).select('+passwordHash');
    expect(stored!.passwordHash).toMatch(/^\$2[aby]\$/);
    const list = JSON.stringify((await manager('get', '/api/admin/security/attendees?search=tokens').expect(200)).body);
    expect(list).not.toMatch(/passwordHash|participant-pass|\$2[aby]\$/);
  });

  it('can require a verified email, with single-use verification links', async () => {
    const r = await register('verify@example.com');
    const off = { ...SECURITY_DEFAULTS, singleSession: { ...SECURITY_DEFAULTS.singleSession, free: false } };
    await owner('put', '/api/admin/security/settings', { ...off, requireEmailVerification: true }).expect(200);
    expect((await open(r, 'Laptop').expect(200)).body.data).toMatchObject({ allowed: false, reason: 'verify-email' });
    const token = 'c'.repeat(64);
    await Registration.updateOne({ registrationId: r.registrationId }, { $set: { emailVerifyHash: sha256(token), emailVerifyExpires: new Date(Date.now() + 60_000) } });
    await request(app).post('/api/registrations/verify-email').send({ token }).expect(200);
    await request(app).post('/api/registrations/verify-email').send({ token }).expect(400);
    expect((await open(r, 'Laptop').expect(200)).body.data.allowed).toBe(true);
    await owner('put', '/api/admin/security/settings', SECURITY_DEFAULTS).expect(200);
  });
});

describe('the administrator dashboard', () => {
  it('is closed to everyone who is not signed in with the right role', async () => {
    const urls: [string, string][] = [['get', '/api/admin/security/overview'], ['get', '/api/admin/security/attendees'], ['get', '/api/admin/security/sessions'], ['get', '/api/admin/security/events'], ['get', '/api/admin/security/settings'], ['get', '/api/admin/security/report'], ['post', '/api/admin/tickets/verify']];
    for (const [m, u] of urls) await (request(app) as any)[m](u).send({ code: 'BYD27-FREE-AAAAAAAA' }).expect(401);
    for (const [m, u] of urls) await viewer(m as any, u, { code: 'BYD27-FREE-AAAAAAAA' }).expect(403);
    const some = (await Registration.findOne())!.id;
    await request(app).post(`/api/admin/security/attendees/${some}/action`).send({ action: 'revoke' }).expect(401);
    await viewer('post', `/api/admin/security/attendees/${some}/action`, { action: 'revoke' }).expect(403);
    await manager('put', '/api/admin/security/settings', SECURITY_DEFAULTS).expect(403);
  });

  it('verifies, suspends, restores and terminates, and keeps a record', async () => {
    const r = await register('admin-target@example.com');
    const dbId = (await Registration.findOne({ registrationId: r.registrationId }))!.id;
    const verify = (await manager('post', '/api/admin/tickets/verify', { code: r.ticketPass.qr }).expect(200)).body.data;
    expect(verify).toMatchObject({ ticketCode: r.ticketPass.id, name: 'Test Person', email: 'admin-target@example.com', valid: true, activeNow: false });
    await manager('post', '/api/admin/tickets/verify', { code: 'BYD27-FREE-AAAAAAAA' }).expect(404);
    const key = (await open(r, 'Laptop').expect(200)).body.data.session.key as string;
    expect((await manager('post', '/api/admin/tickets/verify', { code: r.ticketPass.id })).body.data.activeNow).toBe(true);
    const live = (await manager('get', '/api/admin/security/sessions').expect(200)).body.data.find((s: any) => s.ticketCode === r.ticketPass.id);
    expect(live).toMatchObject({ status: 'active', email: 'admin-target@example.com' });
    await manager('post', `/api/admin/security/sessions/${live._id}/terminate`).expect(200);
    await request(app).post('/api/event/session/heartbeat').set(headers(r)).send({ key }).expect(409);
    // Suspending ends access everywhere and shows on the booking.
    await manager('post', `/api/admin/security/attendees/${dbId}/action`, { action: 'suspend', note: 'checking' }).expect(200);
    expect((await open(r, 'Laptop').expect(200)).body.data).toMatchObject({ allowed: false, reason: 'suspended' });
    expect(await view(r)).toMatchObject({ confirmed: false, ticketStatus: 'suspended' });
    expect((await request(app).get('/api/tickets/verify').query({ t: r.ticketPass.qr })).body.data.valid).toBe(false);
    await manager('post', `/api/admin/security/attendees/${dbId}/action`, { action: 'revoke' }).expect(200);
    await manager('post', `/api/admin/security/attendees/${dbId}/action`, { action: 'restore' }).expect(200);
    expect((await open(r, 'Laptop').expect(200)).body.data.allowed).toBe(true);
    const log = (await manager('get', '/api/admin/security/events').expect(200)).body.data.map((e: any) => e.type);
    expect(log).toEqual(expect.arrayContaining(['ticket_suspended', 'ticket_revoked', 'ticket_restored', 'session_terminated']));
  });

  it('searches attendees by name, email or ticket ID, shows live figures and exports attendance', async () => {
    const r = await register('findme@example.com');
    for (const q of ['findme', r.ticketPass.id, r.ticketPass.id.slice(0, 12)]) {
      const rows = (await manager('get', `/api/admin/security/attendees?search=${encodeURIComponent(q)}`).expect(200)).body.data;
      expect(rows.some((x: any) => x.email === 'findme@example.com' && x.ticketCode === r.ticketPass.id)).toBe(true);
    }
    await open(r, 'Laptop').expect(200);
    await open(r, 'Phone').expect(200);
    const o = (await manager('get', '/api/admin/security/overview').expect(200)).body.data;
    expect(o.totalRegistered).toBeGreaterThan(10);
    expect(o.freeEntry).toBeGreaterThan(5);
    expect(o.paid).toBeGreaterThanOrEqual(1);
    expect(o.activeNow).toBeGreaterThanOrEqual(1);
    expect(o.uniqueJoined).toBeGreaterThanOrEqual(1);
    expect(o.blockedDuplicateSessions).toBeGreaterThan(0);
    expect(o.suspiciousAttempts).toBeGreaterThan(0);
    expect(o).toHaveProperty('revoked');
    expect(o).toHaveProperty('verified');
    const csv = (await manager('get', '/api/admin/security/report?format=csv').expect(200)).text;
    expect(csv).toContain('Ticket ID');
    expect(csv).toContain(r.ticketPass.id);
    const xlsx = await manager('get', '/api/admin/security/report?format=xlsx').buffer(true).parse((res: any, cb: any) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); }).expect(200);
    expect(xlsx.body.subarray(0, 2).toString()).toBe('PK');
  });
});
