import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { connectDb } from '../src/config/db';
import { Admin, Ticket, getEvent } from '../src/models';
import { flushMail } from '../src/services/email';

let db: MongoMemoryReplSet;
const app = createApp();
const pw = 'Admin-pass-12345';
let owner: (m: 'get' | 'post' | 'put' | 'delete', url: string, body?: object) => any;
let manager: typeof owner;
let attendee: Record<string, string>;

const signIn = async (email: string) => {
  const agent = request.agent(app);
  const csrf = (await agent.post('/api/auth/login').send({ email, password: pw }).expect(200)).body.data.csrfToken;
  return ((m, url, body) => { const r = (agent as any)[m](url).set('X-CSRF-Token', csrf); return body ? r.send(body) : r; }) as typeof owner;
};
const lobby = async (h: Record<string, string> = {}) => (await request(app).get('/api/lobby').set(h).expect(200)).body.data;
const section = (over: object = {}) => ({ title: 'Main Stage', description: '', image: '', url: 'https://stream.example.com/secret-live', buttonText: 'Watch', enabled: true, attendeesOnly: true, status: 'live', ...over });

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDb(db.getUri('test'));
  const passwordHash = await bcrypt.hash(pw, 4);
  await Admin.create([{ name: 'R', email: 'root@example.com', passwordHash, role: 'superadmin' }, { name: 'M', email: 'mgr@example.com', passwordHash, role: 'manager' }]);
  const ev = await getEvent(); ev.published = true; await ev.save();
  const ticket = await Ticket.create({ name: 'Free', capacity: 5, available: 5, benefits: [], bookingDeadline: new Date('2099-01-01') });
  const reg = (await request(app).post('/api/registrations').send({ fullName: 'Lobby Person', email: 'l@example.com', mobile: '+919876543210', country: 'India', organization: 'O', designation: 'E', linkedin: '', category: 'Student', ticketId: ticket.id, password: 'participant-pass', acceptTerms: true, acceptPrivacy: true, termsVersion: 1, privacyVersion: 1, communicationConsent: false, recordingConsent: false }).expect(201)).body.data;
  attendee = { 'X-Registration-Id': reg.registrationId, 'X-Access-Token': reg.accessToken };
  owner = await signIn('root@example.com');
  manager = await signIn('mgr@example.com');
});
afterAll(async () => {
  await flushMail();
  await mongoose.disconnect();
  await db?.stop();
});

describe('event lobby', () => {
  it('shows default sections before anything is published', async () => {
    const d = await lobby();
    expect([d.stage.title, d.rooms.title, d.startup.title, d.price.title]).toEqual(['Main Stage', 'Small Rooms', 'Startup Zone', 'Tickets & Pricing']);
    expect(d.news.items.length).toBeGreaterThan(0);
  });

  it('lets only the Super Admin manage it', async () => {
    await request(app).get('/api/admin/lobby/stage').expect(401);
    await request(app).put('/api/admin/lobby/stage').send(section()).expect(401);
    await manager('put', '/api/admin/lobby/stage', section()).expect(403);
    await manager('post', '/api/admin/lobby/rooms', { name: 'x', link: '' }).expect(403);
  });

  it('keeps a draft private until it is published', async () => {
    await owner('put', '/api/admin/lobby/stage', section({ title: 'Draft title' })).expect(200);
    expect((await lobby()).stage.title).toBe('Main Stage');
    expect((await owner('get', '/api/admin/lobby/stage')).body.data.draft.title).toBe('Draft title');
    await owner('put', '/api/admin/lobby/stage?publish=true', section({ title: 'Opening Stage' })).expect(200);
    expect((await lobby()).stage.title).toBe('Opening Stage');
  });

  it('withholds an attendees-only external link from visitors', async () => {
    const visitor = await lobby();
    expect(visitor.stage).toMatchObject({ url: '', locked: true });
    expect(JSON.stringify(visitor)).not.toContain('secret-live');
    expect((await lobby(attendee)).stage.url).toBe('https://stream.example.com/secret-live');
  });

  it('refuses unsafe links and hides disabled sections', async () => {
    for (const url of ['javascript:alert(1)', '//evil.example', 'http://plain.example', '/\\evil.example']) {
      await owner('put', '/api/admin/lobby/price?publish=true', section({ url })).expect(422);
    }
    await owner('put', '/api/admin/lobby/startup?publish=true', section({ enabled: false })).expect(200);
    expect((await lobby()).startup).toBeNull();
  });

  it('publishes announcements in order and respects their schedule', async () => {
    const items = [
      { text: 'Second first', url: '' },
      { text: 'Not yet', startAt: '2099-01-01T00:00:00Z' },
      { text: 'Already over', endAt: '2000-01-01T00:00:00Z' },
      { text: 'Linked', url: '/register' },
    ];
    await owner('put', '/api/admin/lobby/news?publish=true', { title: 'Live Updates', enabled: true, speed: 90, items }).expect(200);
    const n = (await lobby()).news;
    expect(n.speed).toBe(90);
    expect(n.items.map((i: any) => i.text)).toEqual(['Second first', 'Linked']);
    await owner('put', '/api/admin/lobby/news?publish=true', { title: 'Live Updates', enabled: false, speed: 90, items }).expect(200);
    expect((await lobby()).news).toBeNull();
  });

  it('manages small rooms and sends joining links to attendees only', async () => {
    const body = { name: 'AI Ethics', expert: 'Dr Rao', link: 'https://meet.example.com/secret-room', active: true };
    const id = (await owner('post', '/api/admin/lobby/rooms', body).expect(201)).body.data._id;
    const rooms = async (h: Record<string, string> = {}) => (await request(app).get('/api/lobby/rooms').set(h).expect(200)).body.data;
    const v = await rooms();
    expect(v.canJoin).toBe(false);
    expect(v.rooms[0]).toMatchObject({ name: 'AI Ethics', link: '', hasLink: true });
    expect((await rooms(attendee)).rooms[0].link).toBe(body.link);
    await owner('put', `/api/admin/lobby/rooms/${id}`, { ...body, active: false }).expect(200);
    expect((await rooms(attendee)).rooms).toHaveLength(0);
    await owner('delete', `/api/admin/lobby/rooms/${id}`).expect(200);
    expect((await owner('get', '/api/admin/lobby/rooms')).body.data).toHaveLength(0);
  });
});
