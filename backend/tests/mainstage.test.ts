import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { connectDb } from '../src/config/db';
import { Admin, Speaker, Ticket, getEvent } from '../src/models';
import { flushMail } from '../src/services/email';

let db: MongoMemoryReplSet;
const app = createApp();
const pw = 'Admin-pass-12345';
type Call = (m: 'get' | 'post' | 'put' | 'patch', url: string, body?: object) => any;
let owner: Call;
let manager: Call;
let attendee: Record<string, string>;
let guestKey = '';
let editKey = '';
let selfId = '';

const signIn = async (email: string) => {
  const agent = request.agent(app);
  const csrf = (await agent.post('/api/auth/login').send({ email, password: pw }).expect(200)).body.data.csrfToken;
  return ((m, url, body) => { const r = (agent as any)[m](url).set('X-CSRF-Token', csrf); return body ? r.send(body) : r; }) as Call;
};
const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const stage = async () => (await request(app).get('/api/main-stage').expect(200)).body.data;
const enter = async (h: Record<string, string> = {}) => (await request(app).post('/api/main-stage/enter').set(h).expect(200)).body.data;
const settings = (over: object = {}) => ({
  enabled: true, eyebrow: 'BEYOND 2027 | MAIN STAGE', heading: 'Meet Our Elite Guests', background: '', screenTitle: 'BEYOND 2027',
  screenSubtitle: 'One Global Stage. Infinite Possibilities.', autoRotate: true, intervalSec: 3, direction: 'rtl', publishMode: 'auto',
  url: 'https://stream.example.com/secret-stage', open: true, buttonText: 'Enter Main Stage', ...over,
});
const selfRegister = async (name: string, whatsapp: string, photo = true) => {
  const r = request(app).post('/api/guest-profile').set('X-Guest-Key', guestKey);
  Object.entries({ name, organization: 'Acme', designation: 'CTO', country: 'India', biography: 'Builds responsible AI products.', phone: whatsapp, whatsapp, linkedin: '', confirm: 'true' }).forEach(([n, v]) => r.field(n, v));
  if (photo) r.attach('photo', png, 'me.png');
  return (await r.expect(201)).body.data;
};

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDb(db.getUri('test'));
  const passwordHash = await bcrypt.hash(pw, 4);
  await Admin.create([{ name: 'R', email: 'root@example.com', passwordHash, role: 'superadmin' }, { name: 'M', email: 'mgr@example.com', passwordHash, role: 'manager' }]);
  const ev = await getEvent(); ev.published = true; await ev.save();
  const ticket = await Ticket.create({ name: 'Free', capacity: 5, available: 5, benefits: [], bookingDeadline: new Date('2099-01-01') });
  const reg = (await request(app).post('/api/registrations').send({ fullName: 'Stage Person', email: 's@example.com', mobile: '+919876543210', country: 'India', organization: 'O', designation: 'E', linkedin: '', category: 'Student', ticketId: ticket.id, password: 'participant-pass', acceptTerms: true, acceptPrivacy: true, termsVersion: 1, privacyVersion: 1, communicationConsent: false, recordingConsent: false }).expect(201)).body.data;
  attendee = { 'X-Registration-Id': reg.registrationId, 'X-Access-Token': reg.accessToken };
  owner = await signIn('root@example.com');
  manager = await signIn('mgr@example.com');
  guestKey = ((await manager('get', '/api/admin/guest-link').expect(200)).body.data.link as string).split('#key=')[1];
});
afterAll(async () => {
  await flushMail();
  await mongoose.disconnect();
  await db?.stop();
});

describe('main stage', () => {
  it('shows the default auditorium and is managed by the Super Admin only', async () => {
    const d = await stage();
    expect(d).toMatchObject({ enabled: true, heading: 'Meet Our Elite Guests', screenTitle: 'BEYOND 2027', intervalSec: 3, direction: 'rtl', guests: [] });
    expect(d.url).toBeUndefined();
    await request(app).get('/api/admin/main-stage').expect(401);
    await manager('put', '/api/admin/main-stage', settings()).expect(403);
    await manager('get', '/api/admin/main-stage/guests').expect(403);
  });

  it('adds an Elite Guest to the gallery as soon as they register with a photo and consent', async () => {
    const saved = await selfRegister('Priya Shah', '+919876543211');
    editKey = saved.editLink.split('#edit=')[1];
    await selfRegister('No Photo', '+919876543212', false);
    const guests = (await stage()).guests;
    expect(guests.map((g: any) => g.name)).toEqual(['Priya Shah']);
    expect(guests[0]).toMatchObject({ designation: 'CTO', organization: 'Acme', featured: false });
    expect(JSON.stringify(guests)).not.toMatch(/9876543211|consent|selfRegistered|approved/);
    selfId = guests[0]._id;
  });

  it('keeps a draft private until it is published, and never hands out the link in public', async () => {
    await owner('put', '/api/admin/main-stage', settings({ heading: 'Draft heading' })).expect(200);
    expect((await stage()).heading).toBe('Meet Our Elite Guests');
    await owner('put', '/api/admin/main-stage?publish=true', settings({ heading: 'Our Elite Guests' })).expect(200);
    const d = await stage();
    expect(d.heading).toBe('Our Elite Guests');
    expect(JSON.stringify(d)).not.toContain('secret-stage');
    await owner('put', '/api/admin/main-stage', settings({ url: 'javascript:alert(1)' })).expect(422);
    await owner('put', '/api/admin/main-stage', settings({ intervalSec: 0.2 })).expect(422);
  });

  it('holds new guests for approval in manual mode, and hides, features and orders them', async () => {
    const added = (await owner('post', '/api/admin/main-stage/guests', { name: 'Admin Added', designation: 'CEO', organization: 'Beta', country: 'UK', image: '/api/uploads/0123456789abcdef01234567' }).expect(201)).body.data;
    await owner('put', '/api/admin/main-stage?publish=true', settings({ publishMode: 'manual' })).expect(200);
    // The organisers' own guest is approved; the self-registered one waits.
    expect((await stage()).guests.map((g: any) => g.name)).toEqual(['Admin Added']);
    const list = (await owner('get', '/api/admin/main-stage/guests').expect(200)).body.data;
    expect(list.find((g: any) => g._id === selfId).block).toBe('awaiting-approval');
    await owner('patch', `/api/admin/main-stage/guests/${selfId}`, { approved: true }).expect(200);
    await owner('put', '/api/admin/main-stage/guests/order', { ids: [added._id, selfId] }).expect(200);
    expect((await stage()).guests.map((g: any) => g.name)).toEqual(['Admin Added', 'Priya Shah']);
    await owner('patch', `/api/admin/main-stage/guests/${selfId}`, { featured: true, designation: 'Chief AI Officer' }).expect(200);
    expect((await stage()).guests[0]).toMatchObject({ name: 'Priya Shah', featured: true, designation: 'Chief AI Officer' });
    await owner('patch', `/api/admin/main-stage/guests/${added._id}`, { hidden: true }).expect(200);
    expect((await stage()).guests.map((g: any) => g.name)).toEqual(['Priya Shah']);
    expect((await Speaker.findById(added._id))!.stage!.hidden).toBe(true);
  });

  it('checks who may enter', async () => {
    await owner('put', '/api/admin/main-stage?publish=true', settings({ open: false })).expect(200);
    expect(await enter(attendee)).toMatchObject({ allowed: false, reason: 'upcoming', url: '' });
    await owner('put', '/api/admin/main-stage?publish=true', settings()).expect(200);
    expect(await enter()).toMatchObject({ allowed: false, reason: 'sign-in', url: '' });
    expect(await enter({ 'X-Guest-Edit-Key': 'not-a-real-key-at-all' })).toMatchObject({ allowed: false });
    expect(await enter(attendee)).toMatchObject({ allowed: true, url: 'https://stream.example.com/secret-stage' });
    expect(await enter({ 'X-Guest-Edit-Key': editKey })).toMatchObject({ allowed: true, url: 'https://stream.example.com/secret-stage' });
  });
});
