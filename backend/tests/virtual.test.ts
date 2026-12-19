import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { connectDb } from '../src/config/db';
import { Admin, EmailLog, RoomParticipant, Speaker, Stat, VirtualRoom, getEvent } from '../src/models';
import { flushMail } from '../src/services/email';
import { SECURITY_DEFAULTS, saveSecurity } from '../src/services/security';

let db: MongoMemoryReplSet;
const app = createApp();
const pw = 'Admin-pass-12345';

const signIn = async (email: string) => {
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email, password: pw }).expect(200);
  const csrf = res.body.data.csrfToken as string;
  const call = (method: 'get' | 'post' | 'put' | 'patch' | 'delete', url: string, body?: object) => {
    const r = (agent as any)[method](url).set('X-CSRF-Token', csrf);
    return body ? r.send(body) : r;
  };
  return call;
};

const person = (email: string, ticketId: string) => ({
  fullName: `Person ${email.split('@')[0]}`, email, mobile: '+91 9876543210', country: 'India', organization: 'Org',
  designation: 'Engineer', linkedin: '', category: 'Student', ticketId, password: 'participant-pass',
  acceptTerms: true, acceptPrivacy: true, termsVersion: 1, privacyVersion: 1, communicationConsent: false, recordingConsent: false,
});
const hdr = (a: { id: string; token: string }) => ({ 'X-Registration-Id': a.id, 'X-Access-Token': a.token });

let owner: Awaited<ReturnType<typeof signIn>>;
let manager: Awaited<ReturnType<typeof signIn>>;
let viewer: Awaited<ReturnType<typeof signIn>>;
const people: { id: string; token: string }[] = [];
let guestId = '';
const when = { startTime: '2027-01-30T04:30:00Z', endTime: '2027-01-30T05:30:00Z' };
const roomBody = (over: object = {}) => ({
  category: 'qa', name: 'Table', topic: 'Topic', guestId, capacity: 2, provider: 'external', meetingUrl: 'https://meet.example.com/secret-abc',
  accessType: 'open', status: 'upcoming', ...when, ...over,
});

// These tests are about room and section rules, so the one-device rule (tested in security.test.ts) is switched off here.
beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDb(db.getUri('test'));
  await saveSecurity({ ...SECURITY_DEFAULTS, singleSession: { free: false, 'main-stage': false, exhibitor: false, platinum: false, diamond: false } });
  const passwordHash = await bcrypt.hash(pw, 4);
  await Admin.create([
    { name: 'Root', email: 'root@example.com', passwordHash, role: 'superadmin' },
    { name: 'Mgr', email: 'mgr@example.com', passwordHash, role: 'manager' },
    { name: 'View', email: 'view@example.com', passwordHash, role: 'viewer' },
  ]);
  const ev = await getEvent();
  ev.published = true;
  await ev.save();
  owner = await signIn('root@example.com');
  manager = await signIn('mgr@example.com');
  viewer = await signIn('view@example.com');
  const ticket = (await owner('post', '/api/tickets', { name: 'Free', capacity: 50, benefits: ['x'], bookingDeadline: '2099-01-01T00:00:00Z', enabled: true })).body.data._id;
  for (const n of ['a', 'b', 'c', 'd']) {
    const reg = (await request(app).post('/api/registrations').send(person(`${n}@example.com`, ticket)).expect(201)).body.data;
    people.push({ id: reg.registrationId, token: (await request(app).post('/api/registrations/login').send({ email: `${n}@example.com`, password: 'participant-pass' }).expect(200)).body.data.accessToken });
  }
  guestId = (await owner('post', '/api/speakers', { name: 'Ada Guest', designation: 'CTO', organization: 'Acme', country: 'India', industry: 'Robotics', category: 'Investor', linkedin: 'https://www.linkedin.com/in/ada' })).body.data._id;
});
afterAll(async () => {
  await flushMail();
  await mongoose.disconnect();
  await db?.stop();
});

describe('permissions', () => {
  it('keeps organiser routes behind a session and the right role', async () => {
    await request(app).get('/api/admin/virtual/rooms').expect(401);
    await request(app).post('/api/admin/virtual/rooms').send(roomBody()).expect(401);
    await manager('post', '/api/admin/virtual/rooms', roomBody()).expect(403); // creating is Super Admin only
    await viewer('post', '/api/admin/virtual/rooms', roomBody()).expect(403);
    await viewer('get', '/api/admin/virtual/rooms').expect(200);
    await owner('post', '/api/admin/virtual/rooms', { ...roomBody(), capacity: 0 }).expect(422);
    await owner('post', '/api/admin/virtual/rooms', { ...roomBody(), endTime: when.startTime }).expect(422);
    await owner('post', '/api/admin/virtual/rooms', { ...roomBody(), meetingUrl: '' }).expect(422); // external needs a link
  });
});

describe('rooms', () => {
  let a = '';
  it('creates a draft that attendees cannot see, and never leaks the meeting link', async () => {
    const draft = (await owner('post', '/api/admin/virtual/rooms', roomBody({ status: 'draft', name: 'Hidden' })).expect(201)).body.data;
    expect(draft.tableNumber).toBe('Q-1');
    expect(draft.jitsiRoom).toMatch(/^beyond27-/);
    expect((await request(app).get('/api/virtual/rooms?category=qa').expect(200)).body.data.rooms).toHaveLength(0);
    a = (await owner('post', '/api/admin/virtual/rooms', roomBody({ name: 'Room A' })).expect(201)).body.data._id;
    const list = await request(app).get('/api/virtual/rooms?category=qa').expect(200);
    expect(list.body.data.rooms).toHaveLength(1);
    expect(list.body.data.signedIn).toBe(false);
    expect(JSON.stringify(list.body)).not.toMatch(/secret-abc|beyond27-|meetingUrl|jitsiRoom/);
    expect(list.body.data.rooms[0].guest.name).toBe('Ada Guest');
  });

  it('keeps startup rooms in their own category and list', async () => {
    const r = (await owner('post', '/api/admin/virtual/rooms', roomBody({ name: 'Startup Pitch', category: 'startup' })).expect(201)).body.data;
    expect(r.tableNumber).toBe('S-1');
    const list = (await request(app).get('/api/virtual/rooms?category=startup').expect(200)).body.data.rooms;
    expect(list.map((x: any) => x.name)).toEqual(['Startup Pitch']);
    expect((await request(app).get('/api/virtual/rooms?category=qa').expect(200)).body.data.rooms.map((x: any) => x.name)).not.toContain('Startup Pitch');
  });

  it('requires a confirmed attendee and an open room', async () => {
    await request(app).post(`/api/virtual/rooms/${a}/join`).expect(401);
    await request(app).post(`/api/virtual/rooms/${a}/join`).set({ ...hdr(people[0]), 'X-Access-Token': 'forged' }).expect(401);
    expect((await request(app).post(`/api/virtual/rooms/${a}/join`).set(hdr(people[0])).expect(409)).body.error.code).toBe('NOT_OPEN');
    await manager('post', `/api/admin/virtual/rooms/${a}/action`, { action: 'open' }).expect(200);
  });

  it('never overbooks when many attendees join at the same moment', async () => {
    const results = await Promise.all(people.map((p) => request(app).post(`/api/virtual/rooms/${a}/join`).set(hdr(p))));
    const joined = results.filter((r) => r.status === 200 && r.body.data.state === 'joined');
    const refused = results.filter((r) => r.status === 409);
    expect(joined).toHaveLength(2);
    expect(refused).toHaveLength(2);
    expect(refused[0].body.error.code).toBe('FULL');
    const room = await VirtualRoom.findById(a);
    expect(room!.participantCount).toBe(2);
    expect(await RoomParticipant.countDocuments({ roomId: a, status: 'active' })).toBe(2);
  });

  it('shows live seat counts and the Full state', async () => {
    const card = (await request(app).get('/api/virtual/rooms?category=qa').expect(200)).body.data.rooms[0];
    expect(card.state).toBe('full');
    expect(card.available).toBe(0);
    expect(card.participantCount).toBe(2);
  });

  it('serves the meeting to a joined attendee only', async () => {
    const active = await RoomParticipant.find({ roomId: a, status: 'active' }).populate('registrationId');
    const ids = active.map((p: any) => p.registrationId.registrationId);
    const inP = people.find((p) => ids.includes(p.id))!;
    const outP = people.find((p) => !ids.includes(p.id))!;
    const ok = (await request(app).get(`/api/virtual/rooms/${a}/session`).set(hdr(inP)).expect(200)).body.data;
    expect(ok.joined).toBe(true);
    expect(ok.meeting.url).toContain('secret-abc');
    expect(ok.participants).toHaveLength(2);
    const no = (await request(app).get(`/api/virtual/rooms/${a}/session`).set(hdr(outP)).expect(200)).body.data;
    expect(no.joined).toBe(false);
    expect(JSON.stringify(no)).not.toContain('secret-abc');
    await request(app).post(`/api/virtual/rooms/${a}/messages`).set(hdr(outP)).send({ text: 'hello' }).expect(403);
    await request(app).post(`/api/virtual/rooms/${a}/messages`).set(hdr(inP)).send({ text: 'hello room' }).expect(201);
    await request(app).post(`/api/virtual/rooms/${a}/hand`).set(hdr(inP)).expect(200);
    const again = (await request(app).get(`/api/virtual/rooms/${a}/session`).set(hdr(inP))).body.data;
    expect(again.messages.at(-1).text).toBe('hello room');
    expect(again.participants.some((p: any) => p.handRaised)).toBe(true);
  });

  it('allows only one interactive room at a time and frees the seat on leave', async () => {
    const b = (await owner('post', '/api/admin/virtual/rooms', roomBody({ name: 'Room B', capacity: 5, category: 'expert' })).expect(201)).body.data._id;
    await manager('post', `/api/admin/virtual/rooms/${b}/action`, { action: 'open' }).expect(200);
    const active = await RoomParticipant.find({ roomId: a, status: 'active' }).populate('registrationId');
    const ids = active.map((p: any) => p.registrationId.registrationId);
    const inP = people.find((p) => ids.includes(p.id))!;
    expect((await request(app).post(`/api/virtual/rooms/${b}/join`).set(hdr(inP)).expect(409)).body.error.code).toBe('ALREADY_IN_ROOM');
    await request(app).post(`/api/virtual/rooms/${a}/leave`).set(hdr(inP)).expect(200);
    expect((await VirtualRoom.findById(a))!.participantCount).toBe(1);
    await request(app).post(`/api/virtual/rooms/${b}/join`).set(hdr(inP)).expect(200);
    await request(app).post(`/api/virtual/rooms/${b}/leave`).set(hdr(inP)).expect(200);
  });

  it('releases seats of attendees who stop checking in', async () => {
    await RoomParticipant.updateMany({ roomId: a, status: 'active' }, { lastSeen: new Date(Date.now() - 10 * 60_000) });
    await request(app).get('/api/virtual/rooms?category=qa').expect(200);
    await new Promise((r) => setTimeout(r, 50));
    expect((await VirtualRoom.findById(a))!.participantCount).toBe(0);
  });

  it('supports a waiting list when a room is full', async () => {
    const w = (await owner('post', '/api/admin/virtual/rooms', roomBody({ name: 'Waitlist', capacity: 1, waitlistEnabled: true })).expect(201)).body.data._id;
    await manager('post', `/api/admin/virtual/rooms/${w}/action`, { action: 'start' }).expect(200);
    await request(app).post(`/api/virtual/rooms/${w}/join`).set(hdr(people[0])).expect(200);
    const second = await request(app).post(`/api/virtual/rooms/${w}/join`).set(hdr(people[1])).expect(202);
    expect(second.body.data.state).toBe('waitlisted');
    const card = (await request(app).get('/api/virtual/rooms?category=qa').set(hdr(people[1]))).body.data.rooms.find((r: any) => r._id === w);
    expect(card.me).toBe('waitlisted');
    await request(app).post(`/api/virtual/rooms/${w}/leave`).set(hdr(people[0])).expect(200);
    await request(app).post(`/api/virtual/rooms/${w}/join`).set(hdr(people[1])).expect(200); // the freed seat
    await manager('post', `/api/admin/virtual/rooms/${w}/action`, { action: 'close' }).expect(200);
    expect((await VirtualRoom.findById(w))!.participantCount).toBe(0);
  });

  it('keeps approval-only rooms closed until an organiser approves', async () => {
    const r = (await owner('post', '/api/admin/virtual/rooms', roomBody({ name: 'VIP', category: 'expert', capacity: 5, accessType: 'approval' })).expect(201)).body.data._id;
    await manager('post', `/api/admin/virtual/rooms/${r}/action`, { action: 'open' }).expect(200);
    expect((await request(app).post(`/api/virtual/rooms/${r}/join`).set(hdr(people[2])).expect(202)).body.data.state).toBe('pending');
    expect((await request(app).post(`/api/virtual/rooms/${r}/join`).set(hdr(people[2])).expect(202)).body.data.state).toBe('pending');
    await request(app).post(`/api/virtual/rooms/${r}/join`).set(hdr(people[3])).expect(202);
    const { requests } = (await manager('get', `/api/admin/virtual/rooms/${r}/people`)).body.data;
    expect(requests).toHaveLength(2);
    await viewer('post', `/api/admin/virtual/rooms/${r}/requests/${requests[0]._id}`, { decision: 'approved' }).expect(403);
    await manager('post', `/api/admin/virtual/rooms/${r}/requests/${requests[0]._id}`, { decision: 'approved' }).expect(200);
    await manager('post', `/api/admin/virtual/rooms/${r}/requests/${requests[1]._id}`, { decision: 'rejected' }).expect(200);
    await request(app).post(`/api/virtual/rooms/${r}/join`).set(hdr(people[2])).expect(200);
    expect((await request(app).post(`/api/virtual/rooms/${r}/join`).set(hdr(people[3])).expect(403)).body.error.code).toBe('REJECTED');
  });

  it('removes people, enforces capacity and protects rooms in use', async () => {
    const r = (await owner('post', '/api/admin/virtual/rooms', roomBody({ name: 'Ctl', capacity: 3 })).expect(201)).body.data._id;
    await manager('post', `/api/admin/virtual/rooms/${r}/action`, { action: 'start' }).expect(200);
    await request(app).post(`/api/virtual/rooms/${r}/join`).set(hdr(people[0])).expect(200);
    await request(app).post(`/api/virtual/rooms/${r}/join`).set(hdr(people[1])).expect(200);
    await owner('patch', `/api/admin/virtual/rooms/${r}/capacity`, { capacity: 1 }).expect(409);
    await manager('patch', `/api/admin/virtual/rooms/${r}/capacity`, { capacity: 5 }).expect(403);
    await owner('patch', `/api/admin/virtual/rooms/${r}/capacity`, { capacity: 4 }).expect(200);
    await owner('delete', `/api/admin/virtual/rooms/${r}`).expect(409);
    await owner('delete', `/api/speakers/${guestId}`).expect(409); // assigned to rooms
    await manager('post', `/api/admin/virtual/rooms/${r}/action`, { action: 'pause' }).expect(200);
    expect((await request(app).post(`/api/virtual/rooms/${r}/join`).set(hdr(people[3])).expect(409)).body.error.code).toBe('NOT_OPEN');
    const { participants } = (await manager('get', `/api/admin/virtual/rooms/${r}/people`)).body.data;
    await manager('delete', `/api/admin/virtual/rooms/${r}/participants/${participants[0]._id}`).expect(200);
    expect((await VirtualRoom.findById(r))!.participantCount).toBe(1);
    await manager('post', `/api/admin/virtual/rooms/${r}/action`, { action: 'resume' }).expect(200);
    await request(app).post(`/api/virtual/rooms/${r}/join`).set(hdr(people[0])).expect(403); // removed people stay out
    await manager('post', `/api/admin/virtual/rooms/${r}/action`, { action: 'publish' }).expect(403); // publishing: Super Admin only
    const copy = (await owner('post', `/api/admin/virtual/rooms/${r}/duplicate`).expect(201)).body.data;
    expect(copy.status).toBe('draft');
    expect(copy.participantCount).toBe(0);
    await manager('post', `/api/admin/virtual/rooms/${r}/action`, { action: 'complete' }).expect(200);
    expect(await RoomParticipant.countDocuments({ roomId: r, status: 'active' })).toBe(0);
    await owner('delete', `/api/admin/virtual/rooms/${r}`).expect(200);
  });

  it('shows the configuration requirement for Jitsi rooms instead of faking a meeting', async () => {
    const j = (await owner('post', '/api/admin/virtual/rooms', roomBody({ name: 'Jitsi', provider: 'jitsi', meetingUrl: '' })).expect(201)).body.data._id;
    await manager('post', `/api/admin/virtual/rooms/${j}/action`, { action: 'open' }).expect(200);
    await request(app).post(`/api/virtual/rooms/${j}/join`).set(hdr(people[3])).expect(200);
    const s = (await request(app).get(`/api/virtual/rooms/${j}/session`).set(hdr(people[3])).expect(200)).body.data;
    expect(s.meeting).toBeNull();
    expect(s.providerConfigured).toBe(false);
  });
});

describe('main stage', () => {
  it('withholds the stream until a confirmed attendee enters, and ends room membership', async () => {
    const created = (await manager('post', '/api/admin/virtual/stage', { title: 'Keynote', speakerId: guestId, streamUrl: 'https://stream.example.com/live-xyz', ...when })).body.data._id;
    const idle = (await request(app).get('/api/virtual/stage').expect(200)).body.data;
    expect(idle.live).toBeNull();
    expect(idle.upcoming).toHaveLength(1);
    expect(JSON.stringify(idle)).not.toContain('live-xyz');
    await manager('post', `/api/admin/virtual/stage/${created}/action`, { action: 'start' }).expect(200);
    const live = (await request(app).get('/api/virtual/stage').expect(200)).body.data;
    expect(live.live.title).toBe('Keynote');
    expect(JSON.stringify(live)).not.toContain('live-xyz');
    await request(app).post('/api/virtual/stage/enter').expect(401);
    const entered = (await request(app).post('/api/virtual/stage/enter').set(hdr(people[1])).expect(200)).body.data;
    expect(entered.streamUrl).toBe('https://stream.example.com/live-xyz');
    expect(entered.viewers).toBe(1);
    expect((await request(app).get('/api/virtual/stage').expect(200)).body.data.viewers).toBe(1);
    await request(app).post('/api/virtual/stage/questions').set(hdr(people[1])).send({ text: 'What is next for agents?' }).expect(201);
    await request(app).post('/api/virtual/stage/questions').send({ text: 'anonymous?' }).expect(401);
    expect((await manager('get', '/api/admin/virtual/questions')).body.data).toHaveLength(1);
    await manager('post', '/api/admin/virtual/stage', { title: 'Second', ...when }).expect(201);
    await manager('post', `/api/admin/virtual/stage/${created}/action`, { action: 'end' }).expect(200);
    await manager('put', `/api/admin/virtual/stage/${created}`, { title: 'Keynote', speakerId: guestId, streamUrl: 'https://stream.example.com/live-xyz', recordingUrl: 'https://rec.example.com/r1', recordingPublished: true, ...when }).expect(200);
    const done = (await request(app).get('/api/virtual/stage').set(hdr(people[1]))).body.data;
    expect(done.completed[0].recordingUrl).toBe('https://rec.example.com/r1');
    expect((await request(app).get('/api/virtual/stage').expect(200)).body.data.completed[0].recordingUrl).toBe('');
  });

  it('records announcements', async () => {
    await manager('post', '/api/admin/virtual/announcements', { text: 'Welcome everyone', scope: 'all' }).expect(201);
    expect((await request(app).get('/api/virtual/stage')).body.data.announcements[0].text).toBe('Welcome everyone');
    await manager('post', '/api/admin/virtual/announcements', { text: 'x', scope: 'room' }).expect(400);
  });
});

describe('networking and analytics', () => {
  it('lists only published guests with no private details and counts engagement', async () => {
    await Speaker.create({ name: 'Hidden Person', designation: 'CEO', organization: 'Secret', country: 'USA', networkPublished: false });
    const res = await request(app).get('/api/virtual/guests').expect(200);
    expect(res.body.data.guests.map((g: any) => g.name)).toEqual(['Ada Guest']);
    expect(JSON.stringify(res.body)).not.toMatch(/email|mobile|phone/i);
    expect((await request(app).get('/api/virtual/guests?q=acme').expect(200)).body.data.guests).toHaveLength(1);
    expect((await request(app).get('/api/virtual/guests?q=nomatch').expect(200)).body.data.guests).toHaveLength(0);
    expect((await request(app).get('/api/virtual/guests?category=Investor').expect(200)).body.data.guests).toHaveLength(1);
    expect((await request(app).get('/api/virtual/guests?category=Founder').expect(200)).body.data.guests).toHaveLength(0);
    await request(app).post(`/api/virtual/guests/${guestId}/view`).expect(200);
    await request(app).post(`/api/virtual/guests/${guestId}/linkedin-click`).expect(200);
    await request(app).get('/api/virtual/guests?category=nonsense').expect(422);
    const a = (await viewer('get', '/api/admin/virtual/analytics').expect(200)).body.data;
    expect(a.registered).toBe(4);
    expect(a.profileViews).toBe(1);
    expect(a.linkedinClicks).toBe(1);
    expect(a.rooms.length).toBeGreaterThan(3);
    expect(a.stagePeak).toBeGreaterThanOrEqual(1);
    expect((await Stat.findOne({ key: 'stagePeak' }))!.value).toBeGreaterThanOrEqual(1);
    await request(app).get('/api/admin/virtual/analytics').expect(401);
  });
});

describe('main stage banner', () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const base = { image: '', platform: 'youtube', linkUrl: '', linkEnabled: false, status: 'upcoming', bannerEnabled: true, playIcon: true, buttonText: 'Join Live Session', published: false };
  let imageUrl = '';

  it('is hidden until published, and the link never reaches visitors', async () => {
    expect((await request(app).get('/api/virtual/stage')).body.data.banner).toBeNull();
    const up = await manager('post', '/api/admin/virtual/banner/image').attach('image', png, { filename: 'b.png', contentType: 'image/png' }).expect(201);
    imageUrl = up.body.data.url;
    await manager('post', '/api/admin/virtual/banner/image').attach('image', Buffer.from('not an image'), { filename: 'x.png', contentType: 'image/png' }).expect(400);
    await request(app).post('/api/admin/virtual/banner/image').attach('image', png, 'b.png').expect(401);
    await manager('put', '/api/admin/virtual/banner', { ...base, image: imageUrl, linkUrl: 'https://youtube.com/live/abc', linkEnabled: true }).expect(200);
    expect((await request(app).get('/api/virtual/stage')).body.data.banner).toBeNull(); // saved, not published
  });

  it('only the Super Admin can publish or unpublish', async () => {
    const draft = { ...base, image: imageUrl, linkUrl: 'https://youtube.com/live/abc', linkEnabled: true, status: 'live' };
    await manager('put', '/api/admin/virtual/banner', { ...draft, published: true }).expect(403);
    await viewer('put', '/api/admin/virtual/banner', draft).expect(403);
    await owner('put', '/api/admin/virtual/banner', { ...draft, published: true }).expect(200);
    await manager('put', '/api/admin/virtual/banner', { ...draft, published: true, status: 'completed' }).expect(200); // status changes are fine
    await owner('put', '/api/admin/virtual/banner', { ...draft, published: true, status: 'live' }).expect(200);
  });

  it('gives the streaming link only to confirmed attendees', async () => {
    const visitor = (await request(app).get('/api/virtual/stage').expect(200)).body.data.banner;
    expect(visitor.image).toBe(imageUrl);
    expect(visitor.status).toBe('live');
    expect(visitor.linkable).toBe(true);
    expect(visitor.link).toBe('');
    expect(JSON.stringify(visitor)).not.toContain('youtube.com');
    expect((await request(app).get('/api/virtual/stage').set({ ...hdr(people[0]), 'X-Access-Token': 'forged' })).body.data.banner.link).toBe('');
    expect((await request(app).get('/api/virtual/stage').set(hdr(people[0])).expect(200)).body.data.banner.link).toBe('https://youtube.com/live/abc');
  });

  it('keeps access off until the link is enabled, and rejects unsafe links', async () => {
    const draft = { ...base, image: imageUrl, linkUrl: 'https://zoom.us/j/123', platform: 'zoom', published: true };
    await owner('put', '/api/admin/virtual/banner', { ...draft, linkEnabled: false }).expect(200);
    const b = (await request(app).get('/api/virtual/stage').set(hdr(people[0]))).body.data.banner;
    expect(b.linkable).toBe(false);
    expect(b.link).toBe('');
    for (const bad of ['http://zoom.us/j/1', 'javascript:alert(1)', 'https://localhost/x', 'https://user:pw@zoom.us/j/1', 'ftp://x.com/a']) {
      await owner('put', '/api/admin/virtual/banner', { ...draft, linkUrl: bad }).expect(422);
    }
    await owner('put', '/api/admin/virtual/banner', { ...draft, linkUrl: '', linkEnabled: true }).expect(422);
    await owner('put', '/api/admin/virtual/banner', { ...draft, image: '' }).expect(422); // cannot publish without an image
    await owner('put', '/api/admin/virtual/banner', { ...draft, image: 'https://evil.example/x.png' }).expect(422); // only our own uploads
  });

  it('shows nothing when the banner is disabled', async () => {
    await owner('put', '/api/admin/virtual/banner', { ...base, image: imageUrl, published: true, bannerEnabled: false }).expect(200);
    expect((await request(app).get('/api/virtual/stage')).body.data.banner).toBeNull();
  });
});

describe('guest room invitation', () => {
  let withEmail = '';
  let noEmail = '';
  let roomId = '';
  const inviteBody = (guest: string) => ({ ...roomBody({ name: 'Hosted table', guestId: guest, provider: 'external', meetingUrl: 'https://meet.example.com/host-secret' }) });
  const tokenOf = (url: string) => url.split('#token=')[1];

  it('keeps the guest email private', async () => {
    withEmail = (await owner('post', '/api/speakers', { name: 'Grace Hopper', designation: 'Rear Admiral', organization: 'Navy', country: 'USA', email: 'grace@example.com' })).body.data._id;
    noEmail = (await owner('post', '/api/speakers', { name: 'No Email Guest', designation: 'CEO', organization: 'Org', country: 'UK' })).body.data._id;
    expect(JSON.stringify((await request(app).get('/api/speakers')).body)).not.toContain('grace@example.com');
    expect(JSON.stringify((await request(app).get('/api/virtual/guests')).body)).not.toContain('grace@example.com');
    const admin = (await owner('get', '/api/speakers')).body.data.find((g: any) => g._id === withEmail);
    expect(admin.email).toBe('grace@example.com');
    // saving without an email field keeps the stored one
    await owner('put', `/api/speakers/${withEmail}`, { name: 'Grace Hopper', designation: 'Rear Admiral', organization: 'Navy', country: 'USA' }).expect(200);
    expect((await owner('get', '/api/speakers')).body.data.find((g: any) => g._id === withEmail).email).toBe('grace@example.com');
    await owner('put', `/api/speakers/${withEmail}`, { name: 'Grace Hopper', designation: 'Rear Admiral', organization: 'Navy', country: 'USA', email: 'not-an-email' }).expect(422);
  });

  it('emails the assigned guest the room details and a personal link when a room is created', async () => {
    const before = await EmailLog.countDocuments({ type: 'guest_room_invitation' });
    const res = await owner('post', '/api/admin/virtual/rooms', inviteBody(withEmail)).expect(201);
    roomId = res.body.data._id;
    expect(res.body.data.invitation.state).toBe('not_configured'); // tests run without an SMTP server
    expect(res.body.data.invitation.to).toBe('grace@example.com');
    const logs = await EmailLog.find({ type: 'guest_room_invitation' });
    expect(logs).toHaveLength(before + 1);
    expect(logs.at(-1)!.to).toBe('grace@example.com');
    expect(logs.at(-1)!.subject).toContain('Hosted table');
    expect(res.body.data.invitation.link).toMatch(new RegExp(`/guest/room/${roomId}#token=[a-f0-9]{64}$`));
  });

  it('reports a guest with no email address instead of failing silently', async () => {
    const res = await owner('post', '/api/admin/virtual/rooms', inviteBody(noEmail)).expect(201);
    expect(res.body.data.invitation.state).toBe('no_email');
    const none = await owner('post', '/api/admin/virtual/rooms', roomBody({ name: 'No guest', guestId: null })).expect(201);
    expect(none.body.data.invitation).toBeUndefined();
  });

  it('sends again only when the guest changes or when asked', async () => {
    const count = () => EmailLog.countDocuments({ type: 'guest_room_invitation' });
    const n = await count();
    await owner('put', `/api/admin/virtual/rooms/${roomId}`, { ...inviteBody(withEmail), name: 'Hosted table renamed' }).expect(200);
    expect(await count()).toBe(n); // same guest: no new mail
    const swap = await owner('put', `/api/admin/virtual/rooms/${roomId}`, inviteBody(noEmail)).expect(200);
    expect(swap.body.data.invitation.state).toBe('no_email');
    await owner('put', `/api/admin/virtual/rooms/${roomId}`, inviteBody(withEmail)).expect(200);
    expect(await count()).toBe(n + 1); // reassigned back: mailed again
    const again = await manager('post', `/api/admin/virtual/rooms/${roomId}/invite`).expect(200);
    expect(again.body.data.invitation.state).toBe('not_configured');
    expect(await count()).toBe(n + 2);
    await viewer('post', `/api/admin/virtual/rooms/${roomId}/invite`).expect(403);
    await request(app).post(`/api/admin/virtual/rooms/${roomId}/invite`).expect(401);
  });

  it('lets only the assigned guest in, with the personal link', async () => {
    const link = (await manager('get', `/api/admin/virtual/rooms/${roomId}/guest-link`).expect(200)).body.data.link as string;
    const token = tokenOf(link);
    await request(app).get(`/api/virtual/guest-room/${roomId}`).expect(403);
    await request(app).get(`/api/virtual/guest-room/${roomId}`).set('X-Guest-Token', 'f'.repeat(64)).expect(403);
    const early = (await request(app).get(`/api/virtual/guest-room/${roomId}`).set('X-Guest-Token', token).expect(200)).body.data;
    expect(early.guest.name).toBe('Grace Hopper');
    expect(early.room.name).toBe('Hosted table');
    expect(early.open).toBe(false);
    expect(early.meeting).toBeNull(); // upcoming: not open yet
    expect(JSON.stringify(early)).not.toContain('host-secret');
    await manager('post', `/api/admin/virtual/rooms/${roomId}/action`, { action: 'open' }).expect(200);
    const open = (await request(app).get(`/api/virtual/guest-room/${roomId}`).set('X-Guest-Token', token).expect(200)).body.data;
    expect(open.open).toBe(true);
    expect(open.meeting.url).toBe('https://meet.example.com/host-secret');
    // guests do not take a seat
    expect((await VirtualRoom.findById(roomId))!.participantCount).toBe(0);
    // another room's token, and a replaced guest's token, are useless
    const other = (await owner('post', '/api/admin/virtual/rooms', inviteBody(withEmail)).expect(201)).body.data;
    await request(app).get(`/api/virtual/guest-room/${roomId}`).set('X-Guest-Token', tokenOf(other.invitation.link)).expect(403);
    await owner('put', `/api/admin/virtual/rooms/${roomId}`, inviteBody(noEmail)).expect(200);
    await request(app).get(`/api/virtual/guest-room/${roomId}`).set('X-Guest-Token', token).expect(403);
    await manager('get', `/api/admin/virtual/rooms/${(await owner('post', '/api/admin/virtual/rooms', roomBody({ name: 'x', guestId: null })).expect(201)).body.data._id}/guest-link`).expect(409);
  });
});
