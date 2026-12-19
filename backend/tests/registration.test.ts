import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { connectDb } from '../src/config/db';
import { Admin, Registration, Ticket, getEvent } from '../src/models';
import { flushMail } from '../src/services/email';

let db: MongoMemoryReplSet;
const app = createApp();
const pw = 'Admin-pass-12345';
type Call = (m: 'get' | 'post' | 'put', url: string, body?: object) => any;
let owner: Call;
let manager: Call;
let ticketId = '';

const signIn = async (email: string) => {
  const agent = request.agent(app);
  const csrf = (await agent.post('/api/auth/login').send({ email, password: pw }).expect(200)).body.data.csrfToken;
  return ((m, url, body) => { const r = (agent as any)[m](url).set('X-CSRF-Token', csrf); return body ? r.send(body) : r; }) as Call;
};
const signup = (over: object = {}) => ({
  fullName: 'Asha Rao', email: 'asha@example.com', password: 'a-long-password', ticketId,
  acceptTerms: true, acceptPrivacy: true, termsVersion: 1, privacyVersion: 1, communicationConsent: false, recordingConsent: false, ...over,
});
const form = (over: object = {}) => ({
  title: 'Register for the summit', description: 'Quick.', freeButton: 'Register for Free', paidButton: 'Proceed to Payment', profileTitle: 'Complete your profile', profileDescription: '',
  fields: [
    { key: 'mobile', mode: 'optional', profile: true }, { key: 'country', mode: 'hidden', profile: true }, { key: 'organization', mode: 'hidden', profile: true },
    { key: 'designation', mode: 'hidden', profile: true }, { key: 'linkedin', mode: 'hidden', profile: true }, { key: 'category', mode: 'hidden', profile: true },
  ], ...over,
});
const withMode = (key: string, mode: string, profile = true) => form().fields.map((f) => (f.key === key ? { ...f, mode, profile } : f));

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDb(db.getUri('test'));
  const passwordHash = await bcrypt.hash(pw, 4);
  await Admin.create([{ name: 'R', email: 'root@example.com', passwordHash, role: 'superadmin' }, { name: 'M', email: 'mgr@example.com', passwordHash, role: 'manager' }]);
  const ev = await getEvent(); ev.published = true; await ev.save();
  ticketId = (await Ticket.create({ name: 'Free', capacity: 50, available: 50, benefits: [], bookingDeadline: new Date('2099-01-01') })).id;
  owner = await signIn('root@example.com');
  manager = await signIn('mgr@example.com');
});
afterAll(async () => {
  await flushMail();
  await mongoose.disconnect();
  await db?.stop();
});

describe('simplified public registration', () => {
  it('needs only a name, email, password and consent', async () => {
    const r = (await request(app).post('/api/registrations').send(signup()).expect(201)).body.data;
    expect(r).toMatchObject({ fullName: 'Asha Rao', confirmed: true, profile: { mobile: '', country: '', organization: '', designation: '', linkedin: '', category: '' } });
    expect(JSON.stringify(r)).not.toMatch(/passwordHash|a-long-password/);
    const saved = await Registration.findOne({ email: 'asha@example.com' }).select('+passwordHash');
    expect(saved!.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(saved!.passwordHash).not.toContain('a-long-password');
    await request(app).post('/api/registrations/login').send({ email: 'asha@example.com', password: 'a-long-password' }).expect(200);
  });

  it('keeps the password and consent rules', async () => {
    await request(app).post('/api/registrations').send(signup({ email: 'a2@example.com', password: 'short' })).expect(422);
    await request(app).post('/api/registrations').send(signup({ email: 'a2@example.com', acceptTerms: false })).expect(422);
    await request(app).post('/api/registrations').send(signup({ email: 'a2@example.com', acceptPrivacy: false })).expect(422);
    await request(app).post('/api/registrations').send(signup({ email: 'a2@example.com', fullName: 'A' })).expect(422);
    await request(app).post('/api/registrations').send(signup({ email: 'a2@example.com', mobile: '12345' })).expect(422);
  });

  it('accepts an optional mobile number in international format and records consent', async () => {
    const r = (await request(app).post('/api/registrations').send(signup({ email: 'm@example.com', mobile: '+91 98765 43210', communicationConsent: true })).expect(201)).body.data;
    expect(r.profile.mobile).toBe('+919876543210');
    expect(r.consent).toMatchObject({ communication: true, recording: false });
  });

  it('ignores details that the form no longer asks for', async () => {
    const r = (await request(app).post('/api/registrations').send(signup({ email: 'ignore@example.com', country: 'India', organization: 'Acme', category: 'Student' })).expect(201)).body.data;
    expect(r.profile).toMatchObject({ country: '', organization: '', category: '' });
  });

  it('is configured by the Super Admin only, with drafts kept private', async () => {
    const pub = (await request(app).get('/api/registration-form').expect(200)).body.data;
    expect(pub.fields.find((f: any) => f.key === 'mobile')).toMatchObject({ mode: 'optional', label: 'Mobile number' });
    expect(pub.fields.find((f: any) => f.key === 'country').mode).toBe('hidden');
    await request(app).get('/api/admin/registration-form').expect(401);
    await manager('put', '/api/admin/registration-form', form()).expect(403);
    await owner('put', '/api/admin/registration-form', form({ title: 'Draft title' })).expect(200);
    expect((await request(app).get('/api/registration-form')).body.data.title).toBe('Register for the summit');
    await owner('put', '/api/admin/registration-form', form({ fields: form().fields.slice(1) })).expect(422);
  });

  it('enforces Required, Optional and Hidden on the server', async () => {
    await owner('put', '/api/admin/registration-form?publish=true', form({ fields: withMode('organization', 'required') })).expect(200);
    await request(app).post('/api/registrations').send(signup({ email: 'req@example.com' })).expect(422);
    const ok = (await request(app).post('/api/registrations').send(signup({ email: 'req@example.com', organization: 'Acme' })).expect(201)).body.data;
    expect(ok.profile.organization).toBe('Acme');
    await owner('put', '/api/admin/registration-form?publish=true', form({ fields: withMode('country', 'optional') })).expect(200);
    const c = (await request(app).post('/api/registrations').send(signup({ email: 'opt@example.com', country: 'India' })).expect(201)).body.data;
    expect(c.profile.country).toBe('India');
    await request(app).post('/api/registrations').send(signup({ email: 'bad@example.com', country: 'X' })).expect(422);
    await owner('put', '/api/admin/registration-form?publish=true', form({ title: 'Join BEYOND' })).expect(200);
    expect((await request(app).get('/api/registration-form')).body.data.title).toBe('Join BEYOND');
  });
});

describe('Complete your profile', () => {
  let id = '';
  let token = '';
  beforeAll(async () => {
    const r = (await request(app).post('/api/registrations').send(signup({ email: 'profile@example.com' })).expect(201)).body.data;
    id = r.registrationId;
    token = r.accessToken;
  });
  const put = (body: object, t = token) => request(app).put(`/api/registrations/${id}/profile`).set('X-Access-Token', t).send(body);

  it('lets only the participant add their own details', async () => {
    await put({ country: 'India' }, 'wrong-token').expect(401);
    await request(app).put(`/api/registrations/${id}/profile`).send({ country: 'India' }).expect(401);
    const r = (await put({ country: 'India', organization: 'Acme Ltd', designation: 'CTO', category: 'Founder / Entrepreneur', linkedin: 'https://www.linkedin.com/in/asha', mobile: '+91 98765 43211' }).expect(200)).body.data;
    expect(r.profile).toMatchObject({ country: 'India', organization: 'Acme Ltd', designation: 'CTO', category: 'Founder / Entrepreneur', linkedin: 'https://www.linkedin.com/in/asha', mobile: '+919876543211' });
    expect((await request(app).get(`/api/registrations/${id}`).set('X-Access-Token', token).expect(200)).body.data.profile.organization).toBe('Acme Ltd');
  });

  it('validates details, allows clearing them and never exposes the password', async () => {
    await put({ linkedin: 'https://evil.example.com/me' }).expect(422);
    await put({ category: 'Astronaut' }).expect(422);
    await put({ mobile: '12345' }).expect(422);
    expect((await put({ designation: '' }).expect(200)).body.data.profile.designation).toBe('');
    const r = (await put({ organization: 'Acme Ltd' }).expect(200)).body.data;
    expect(JSON.stringify(r)).not.toMatch(/passwordHash|password/i);
    const list = (await owner('get', '/api/registrations?search=profile%40example').expect(200)).body.data;
    expect(JSON.stringify(list)).not.toMatch(/passwordHash|\$2[aby]\$/);
  });

  it('skips fields the Super Admin has turned off for the profile', async () => {
    await owner('put', '/api/admin/registration-form?publish=true', form({ fields: withMode('linkedin', 'hidden', false) })).expect(200);
    const r = (await put({ linkedin: 'https://www.linkedin.com/in/changed', organization: 'Changed Org' }).expect(200)).body.data;
    expect(r.profile.linkedin).toBe('https://www.linkedin.com/in/asha');
    expect(r.profile.organization).toBe('Changed Org');
  });
});
