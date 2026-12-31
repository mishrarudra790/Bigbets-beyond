import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { connectDb } from '../src/config/db';
import { Admin, Startup, StartupLike, TempRegistration } from '../src/models';
import { flushMail } from '../src/services/email';

let db: MongoMemoryReplSet;
const app = createApp();
const pw = 'Admin-pass-12345';
type Call = (m: 'get' | 'post' | 'put' | 'patch', url: string, body?: object) => any;
let owner: Call;
let manager: Call;
const signIn = async (email: string) => {
  const agent = request.agent(app);
  const csrf = (await agent.post('/api/auth/login').send({ email, password: pw }).expect(200)).body.data.csrfToken;
  return ((m, url, body) => { const r = (agent as any)[m](url).set('X-CSRF-Token', csrf); return body ? r.send(body) : r; }) as Call;
};

const IMG = `/api/uploads/${'a'.repeat(24)}`;
const startup = (over: object = {}) => ({ name: 'Acme AI', founder: 'Asha Rao', banner: IMG, website: 'https://acme.example', videoUrl: 'https://youtu.be/dQw4w9WgXcQ', category: 'Agentic AI', description: 'Agents that file your paperwork.', status: 'published', ...over });
const slug = 'ai-leaders-roundtable';
const base = `/api/events/${slug}/startups`;
const list = async (query = '', token = '') => (await request(app).get(base + query).set('X-Access-Token', token).expect(200)).body.data;
const admin = async () => (await owner('get', '/api/admin/startups').expect(200)).body.data;

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await connectDb(db.getUri());
  await Promise.all([StartupLike.init(), Startup.init()]);
  for (const role of ['superadmin', 'manager'] as const) await Admin.create({ name: role, email: `${role}@x.test`, role, passwordHash: await bcrypt.hash(pw, 4) });
  owner = await signIn('superadmin@x.test');
  manager = await signIn('manager@x.test');
  const state = (await owner('get', '/api/admin/event-mode').expect(200)).body.data;
  const event = state.events.find((e: any) => e.slug === slug);
  if (event.status !== 'published') await owner('post', `/api/admin/temp-events/${event._id}/status`, { status: 'published' }).expect(200);
  const version = (await owner('get', '/api/admin/event-mode').expect(200)).body.data.version;
  await owner('post', '/api/admin/event-mode/switch', { mode: 'event', eventId: event._id, version, confirm: true }).expect(200);
}, 120_000);
afterAll(async () => { await flushMail(); await mongoose.disconnect(); await db.stop(); });

describe('AI Startup Showcase', () => {
  let id = '';
  let pass: { code: string; token: string };

  it('only the Super Admin manages it, and addresses are checked', async () => {
    await request(app).get('/api/admin/startups').expect(401);
    await manager('get', '/api/admin/startups').expect(403);
    await manager('post', '/api/admin/startups', startup()).expect(403);
    await owner('post', '/api/admin/startups', startup({ videoUrl: 'https://evil.example/v' })).expect(422);
    await owner('post', '/api/admin/startups', startup({ website: 'javascript:alert(1)' })).expect(422);
    await owner('post', '/api/admin/startups', startup({ banner: '' })).expect(422);
  });

  it('shows published, active startups only, and says so to the website', async () => {
    const site = async () => (await request(app).get('/api/event-mode').expect(200)).body.data.event.showcase;
    expect(await site()).toBe(false);
    id = (await owner('post', '/api/admin/startups', startup()).expect(201)).body.data.id;
    for (const over of [{ name: 'Draft Co', status: 'draft' }, { name: 'Off Co', active: false }, { name: 'Old Co', archived: true }]) await owner('post', '/api/admin/startups', startup(over)).expect(201);
    expect((await list()).startups.map((s: any) => s.name)).toEqual(['Acme AI']);
    expect(await site()).toBe(true);
  });

  it('needs a signed-in person to like, and counts each person once', async () => {
    await request(app).put(`${base}/${id}/like`).send({ liked: true }).expect(401);
    await request(app).put(`${base}/${id}/like`).set('X-Access-Token', 'forged').send({ liked: true, code: 'EVT-0000000000' }).expect(401);
    pass = (await request(app).post(`/api/events/${slug}/registrations`).send({ fullName: 'Ravi Kumar', email: 'ravi@example.com', password: 'Summit-pass-1', category: 'Student', acceptTerms: true, acceptPrivacy: true, termsVersion: 1, privacyVersion: 1 }).expect(201)).body.data;
    const put = (liked: boolean) => request(app).put(`${base}/${id}/like`).set('X-Access-Token', pass.token).send({ liked, code: pass.code });
    const together = await Promise.all([put(true), put(true), put(true), put(true)]);
    expect(together.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(await StartupLike.countDocuments()).toBe(1);
    expect((await list()).startups[0]).toMatchObject({ likes: 1, liked: false });
    // Another device: logging in gives the same person, so the like is there.
    const again = (await request(app).post('/api/registrations/login').send({ email: 'ravi@example.com', password: 'Summit-pass-1' }).expect(200)).body.data.eventPass;
    expect((await list(`?code=${again.code}`, again.token)).startups[0]).toMatchObject({ liked: true, likes: 1 });
    expect((await put(false).expect(200)).body.data).toEqual({ liked: false, likes: 0 });
    await put(true).expect(200);
    await request(app).put(`${base}/${(await Startup.findOne({ name: 'Draft Co' }))!.id}/like`).set('X-Access-Token', pass.token).send({ liked: true, code: pass.code }).expect(404);
  });

  it('counts clicks, and the settings switch likes and the section off without deleting anything', async () => {
    await request(app).post(`${base}/${id}/click`).send({ kind: 'video' }).expect(200);
    await request(app).post(`${base}/${id}/click`).send({ kind: 'website' }).expect(200);
    const before = await admin();
    expect(before.startups.find((s: any) => s.id === id)).toMatchObject({ likes: 1, videoClicks: 1, websiteClicks: 1 });
    const settings = (over: object) => owner('put', '/api/admin/startups/settings', { ...before.settings, ...over }).expect(200);
    await settings({ showLikes: false, likesEnabled: false, heading: 'Startups to watch' });
    const shown = await list();
    expect(shown).toMatchObject({ heading: 'Startups to watch', likesEnabled: false });
    expect(shown.startups[0].likes).toBeUndefined();
    await request(app).put(`${base}/${id}/like`).set('X-Access-Token', pass.token).send({ liked: false, code: pass.code }).expect(409);
    await settings({ hiddenEvents: [before.events.find((e: any) => /roundtable/i.test(e.name)).id] });
    expect(await list()).toEqual({ enabled: false, startups: [] });
    await settings({ enabled: false });
    expect((await request(app).get('/api/event-mode').expect(200)).body.data.event.showcase).toBe(false);
    expect([await Startup.countDocuments(), await StartupLike.countDocuments(), await TempRegistration.countDocuments()]).toEqual([4, 1, 1]);
  });

  it('reorders, edits and archives', async () => {
    await owner('put', '/api/admin/startups/settings', { ...(await admin()).settings, enabled: true, hiddenEvents: [] }).expect(200);
    const second = (await owner('post', '/api/admin/startups', startup({ name: 'Beta AI' })).expect(201)).body.data.id;
    await owner('put', '/api/admin/startups/order', { ids: [second, id] }).expect(200);
    expect((await list()).startups.map((s: any) => s.name)).toEqual(['Beta AI', 'Acme AI']);
    await owner('patch', `/api/admin/startups/${second}`, { archived: true }).expect(200);
    await owner('patch', `/api/admin/startups/${id}`, { name: 'Acme Labs' }).expect(200);
    expect((await list()).startups.map((s: any) => s.name)).toEqual(['Acme Labs']);
    expect(await Startup.findById(id).lean()).toMatchObject({ status: 'published', active: true, archived: false, founder: 'Asha Rao' });
  });
});
