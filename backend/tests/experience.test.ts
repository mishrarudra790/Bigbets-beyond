import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { connectDb } from '../src/config/db';
import { Admin, Registration, VirtualRoom, getEvent } from '../src/models';
import { accessToken } from '../src/utils';
import { SECURITY_DEFAULTS, saveSecurity } from '../src/services/security';

let db: MongoMemoryReplSet;
const app = createApp();
const pw = 'Admin-pass-12345';
const agents: Record<string, { agent: ReturnType<typeof request.agent>; csrf: string }> = {};
const rooms: Record<string, string> = {};

async function person(email: string, registrationStatus: string) {
  const registrationId = `VAIS27-${email.split('@')[0].toUpperCase()}`;
  await Registration.create({ registrationId, fullName: email, email, mobile: '+919876543210', country: 'India', organization: 'O', designation: 'D', category: 'Student', ticketId: new mongoose.Types.ObjectId(), registrationStatus, consent: { termsVersion: 99, privacyVersion: 99 } });
  return { 'X-Registration-Id': registrationId, 'X-Access-Token': accessToken(registrationId) };
}
let holder: Record<string, string>;
let pending: Record<string, string>;

// These tests are about room and section rules, so the one-device rule (tested in security.test.ts) is switched off here.
beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDb(db.getUri('test'));
  await saveSecurity({ ...SECURITY_DEFAULTS, singleSession: { free: false, 'main-stage': false, exhibitor: false, platinum: false, diamond: false } });
  const ev = await getEvent(); ev.published = true; await ev.save();
  for (const role of ['superadmin', 'manager'] as const) {
    await Admin.create({ name: role, email: `${role}@example.com`, passwordHash: await bcrypt.hash(pw, 4), role });
    const agent = request.agent(app);
    const csrf = (await agent.post('/api/auth/login').send({ email: `${role}@example.com`, password: pw }).expect(200)).body.data.csrfToken;
    agents[role] = { agent, csrf };
  }
  for (const category of ['qa', 'startup']) {
    rooms[category] = (await VirtualRoom.create({ category, tableNumber: category, name: `${category} room`, topic: 't', capacity: 5, provider: 'external', meetingUrl: `https://meet.example.com/secret-${category}`, accessType: 'open', status: 'open', jitsiRoom: `r-${category}`, startTime: new Date(), endTime: new Date(Date.now() + 3600_000) })).id;
  }
  holder = await person('holder@example.com', 'approved');
  pending = await person('pending@example.com', 'pending');
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});

const open = async (key: string, headers: Record<string, string> = {}) => (await request(app).post(`/api/experience/${key}/open`).set(headers).expect(200)).body.data;
const card = async (key: string) => (await request(app).get('/api/experience').expect(200)).body.data.find((s: any) => s.key === key);
const save = async (key: string, patch: Record<string, unknown>) => {
  const { agent, csrf } = agents.superadmin;
  const current = (await agent.get('/api/admin/experience').expect(200)).body.data.find((s: any) => s.key === key);
  const { key: _k, state: _s, ...body } = current;
  return agent.put(`/api/admin/experience/${key}`).set('X-CSRF-Token', csrf).send({ ...body, ...patch });
};

describe('summit experience access', () => {
  it('lists six cards with the default access and no destination links', async () => {
    const cards = (await request(app).get('/api/experience').expect(200)).body.data;
    expect(cards.map((c: any) => [c.key, c.access])).toEqual([['stage', 'ticket'], ['qa', 'ticket'], ['experts', 'ticket'], ['startups', 'public'], ['networking', 'public'], ['awards', 'public']]);
    expect(JSON.stringify(cards)).not.toContain('virtual-rooms');
  });

  it('gives the destination only to those who qualify', async () => {
    expect(await open('stage')).toMatchObject({ allowed: false, reason: 'sign-in', url: '' });
    expect(await open('stage', pending)).toMatchObject({ allowed: false, reason: 'ticket', url: '' });
    expect(await open('stage', holder)).toMatchObject({ allowed: true, url: '/virtual-rooms?tab=main' });
    expect(await open('stage', { ...holder, 'X-Access-Token': 'forged' })).toMatchObject({ allowed: false });
    expect(await open('startups')).toMatchObject({ allowed: true });
    expect(await open('awards')).toMatchObject({ allowed: false, reason: 'upcoming' });
  });

  it('lets only the super admin change a section, and applies it at once', async () => {
    const { agent, csrf } = agents.manager;
    await agent.get('/api/admin/experience').expect(403);
    await agent.put('/api/admin/experience/stage').set('X-CSRF-Token', csrf).send({}).expect(403);
    await (await save('stage', { url: 'javascript:alert(1)' })).body;
    expect((await save('stage', { url: '//evil.example.com' })).status).toBe(422);
    expect((await save('stage', { access: 'registered', url: 'https://stream.example.com/live' })).status).toBe(200);
    expect((await card('stage')).access).toBe('registered');
    expect(await open('stage', pending)).toMatchObject({ allowed: true, url: 'https://stream.example.com/live' });
    expect((await open('stage')).url).toBe('');
  });

  it('follows status, dates and visibility', async () => {
    const soon = new Date(Date.now() + 3600_000).toISOString();
    await save('startups', { opensAt: soon });
    expect(await open('startups')).toMatchObject({ reason: 'upcoming', opensAt: soon });
    await save('startups', { opensAt: null, closesAt: new Date(Date.now() - 1000).toISOString() });
    expect((await open('startups')).reason).toBe('closed');
    expect((await card('startups')).state).toBe('closed');
    await save('startups', { closesAt: null, status: 'disabled' });
    expect((await open('startups', holder)).reason).toBe('disabled');
    await request(app).post(`/api/virtual/rooms/${rooms.startup}/join`).set(holder).expect(409);
    await save('startups', { status: 'auto', visible: false });
    expect(await card('startups')).toBeUndefined();
    expect((await open('startups')).reason).toBe('hidden');
    await save('startups', { visible: true });
  });

  it('enforces the rule on the room APIs, including free entry for visitors', async () => {
    await request(app).post(`/api/virtual/rooms/${rooms.qa}/join`).expect(401);
    await request(app).post(`/api/virtual/rooms/${rooms.qa}/join`).set(pending).expect(403);
    await request(app).post(`/api/virtual/rooms/${rooms.startup}/join`).expect(401); // a name is needed first
    const pass = (await request(app).post('/api/experience/visitor').send({ name: 'Walk In' }).expect(201)).body.data;
    const me = { 'X-Visitor-Token': pass.token };
    await request(app).post(`/api/virtual/rooms/${rooms.startup}/join`).set(me).expect(200);
    const session = (await request(app).get(`/api/virtual/rooms/${rooms.startup}/session`).set(me).expect(200)).body.data;
    expect(session.meeting.url).toContain('secret-startup');
    // A visitor pass is no use for a ticket-only room.
    await request(app).post(`/api/virtual/rooms/${rooms.qa}/join`).set(me).expect(401);
    await save('networking', { access: 'ticket' });
    await request(app).get('/api/virtual/guests').expect(401);
    await request(app).get('/api/virtual/guests').set(holder).expect(200);
    await save('networking', { access: 'public' });
  });

  it('honours individual invitations and their removal', async () => {
    await save('experts', { access: 'invite' });
    expect((await open('experts', holder)).reason).toBe('invite');
    const { agent, csrf } = agents.superadmin;
    const invite = async (email: string) => (await agent.post('/api/admin/experience/experts/invites').set('X-CSRF-Token', csrf).send({ email, name: 'VIP', sendEmail: false }).expect(201)).body.data;
    const mine = await invite('holder@example.com');
    expect(mine.hasAccount).toBe(true);
    expect((await open('experts', holder)).allowed).toBe(true);
    const outsider = await invite('outsider@example.com');
    const token = { 'X-Invite-Token': outsider.link.split('#invite=')[1] };
    expect(await open('experts', token)).toMatchObject({ allowed: true, identity: { name: 'VIP' } });
    expect((await open('qa', token)).allowed).toBe(false); // one section only
    // Registering with an invited address later does not inherit the invitation.
    const copycat = await person('outsider@example.com', 'approved');
    expect((await open('experts', copycat)).allowed).toBe(false);
    await agent.delete(`/api/admin/experience/experts/invites/${outsider._id}`).set('X-CSRF-Token', csrf).expect(200);
    expect((await open('experts', token)).allowed).toBe(false);
  });
});
