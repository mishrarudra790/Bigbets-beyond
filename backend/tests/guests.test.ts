import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { connectDb } from '../src/config/db';
import { Admin, getEvent } from '../src/models';

let db: MongoMemoryReplSet;
const app = createApp();
const pw = 'Admin-pass-12345';
let admin: ReturnType<typeof request.agent>;
let csrf = '';
let key = '';

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDb(db.getUri('test'));
  await Admin.create({ name: 'M', email: 'm@example.com', passwordHash: await bcrypt.hash(pw, 4), role: 'manager' });
  const ev = await getEvent(); ev.published = true; await ev.save();
  admin = request.agent(app);
  csrf = (await admin.post('/api/auth/login').send({ email: 'm@example.com', password: pw }).expect(200)).body.data.csrfToken;
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});

const profile = { name: 'Priya Shah', organization: 'Acme', designation: 'CTO', country: 'India', biography: 'Builds responsible AI products for schools.', phone: '+91 98765 43210', whatsapp: '+919876543211', linkedin: 'https://www.linkedin.com/in/priya', confirm: 'true' };
const send = (body: Record<string, string>, k = key) => {
  const r = request(app).post('/api/guest-profile').set('X-Guest-Key', k);
  Object.entries(body).forEach(([n, v]) => r.field(n, v));
  return r;
};

describe('guest self-registration', () => {
  it('needs the secret link, which only admins can get', async () => {
    await request(app).get('/api/admin/guest-link').expect(401);
    await send(profile, 'guess').expect(403);
    const link = (await admin.get('/api/admin/guest-link').expect(200)).body.data.link as string;
    key = link.split('#key=')[1];
    expect(key.length).toBeGreaterThan(20);
    await request(app).get('/api/guest-profile').set('X-Guest-Key', key).expect(200);
    expect(JSON.stringify((await request(app).get('/api/event')).body)).not.toContain(key);
  });

  it('requires the confirmation tick and valid numbers', async () => {
    await send({ ...profile, confirm: 'false' }).expect(422);
    await send({ ...profile, phone: '12345' }).expect(422);
    await request(app).post('/api/guest-profile').set('X-Guest-Key', key).field('name', 'x').attach('photo', Buffer.from('not an image'), 'a.png').expect(422);
  });

  it('goes live at once, keeping contact details private', async () => {
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const r = send(profile).attach('photo', png, 'me.png');
    await r.expect(201);
    const pub = (await request(app).get('/api/speakers').expect(200)).body.data;
    expect(pub[0]).toMatchObject({ name: 'Priya Shah', organization: 'Acme' });
    expect(pub[0].image).toMatch(/^\/api\/uploads\//);
    expect(JSON.stringify(pub)).not.toMatch(/9876543210|9876543211|consentAt|selfRegistered/);
    const one = (await request(app).get(`/api/speakers/${pub[0]._id}`).expect(200)).body.data;
    expect(one.phone).toBeUndefined();
    const full = (await admin.get('/api/speakers').expect(200)).body.data[0];
    expect(full).toMatchObject({ phone: '+919876543210', whatsapp: '+919876543211', selfRegistered: true });
    expect(full.consentAt).toBeTruthy();
  });

  it('lets a guest edit only their own profile with their personal link', async () => {
    const id = (await admin.get('/api/speakers')).body.data[0]._id;
    await request(app).post(`/api/admin/guests/${id}/edit-link`).expect(401);
    const linkOf = async (replace = false) => ((await admin.post(`/api/admin/guests/${id}/edit-link`).set('X-CSRF-Token', csrf).send({ replace }).expect(200)).body.data.link as string).split('#edit=')[1];
    const edit = await linkOf();
    expect(await linkOf()).toBe(edit);
    await request(app).get('/api/guest-profile/mine').expect(403);
    await request(app).get('/api/guest-profile/mine').set('X-Edit-Key', key).expect(403);
    const mine = (await request(app).get('/api/guest-profile/mine').set('X-Edit-Key', edit).expect(200)).body.data;
    expect(mine).toMatchObject({ name: 'Priya Shah', whatsapp: '+919876543211' });
    const put = (body: Record<string, string>, k: string) => {
      const r = request(app).put('/api/guest-profile/mine').set('X-Edit-Key', k);
      Object.entries(body).forEach(([n, v]) => r.field(n, v));
      return r;
    };
    await put({ ...profile, confirm: 'false' }, edit).expect(422);
    await put({ ...profile, designation: 'CEO' }, edit).expect(200);
    const pub = (await request(app).get('/api/speakers')).body.data;
    expect(pub).toHaveLength(1);
    expect(pub[0].designation).toBe('CEO');
    expect(pub[0].image).toBe(mine.image); // photo kept
    expect(JSON.stringify(pub) + JSON.stringify((await admin.get('/api/speakers')).body)).not.toContain(edit);
    expect(await linkOf(true)).not.toBe(edit);
    await put(profile, edit).expect(403);
  });

  it('refuses duplicates and dead links, and lets an admin remove the guest', async () => {
    await send(profile).expect(409);
    await admin.post('/api/admin/guest-link/reset').set('X-CSRF-Token', csrf).expect(200);
    await send({ ...profile, whatsapp: '+919876500000', linkedin: '' }).expect(403);
    const id = (await admin.get('/api/speakers')).body.data[0]._id;
    await admin.delete(`/api/speakers/${id}`).set('X-CSRF-Token', csrf).expect(200);
    expect((await request(app).get('/api/speakers')).body.data).toHaveLength(0);
  });
});
