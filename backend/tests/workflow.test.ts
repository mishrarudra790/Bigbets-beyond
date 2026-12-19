import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { connectDb } from '../src/config/db';
import { Admin, ConsentRecord, EmailLog, Registration, Ticket } from '../src/models';
import { flushMail } from '../src/services/email';
import { randomToken } from '../src/utils';

let db: MongoMemoryReplSet;
const app = createApp();
const admin = request.agent(app);
let csrf = '';
const password = randomToken(12);

const post = (url: string, body: object) => admin.post(url).set('X-CSRF-Token', csrf).send(body);
const patch = (url: string, body: object) => admin.patch(url).set('X-CSRF-Token', csrf).send(body);

const person = (email: string, ticketId: string) => ({
  fullName: 'Test Person', email, mobile: '+91 9876543210', country: 'India', organization: 'Test Org',
  designation: 'Engineer', linkedin: '', category: 'Student', ticketId, password: 'participant-pass',
  acceptTerms: true, acceptPrivacy: true, termsVersion: 1, privacyVersion: 1, communicationConsent: false, recordingConsent: false,
});

let mainTicket = '';
let openTicket = '';
let speakerId = '';
let sessionId = '';
let roomId = '';
const ticketBody = (name: string, capacity: number) => ({
  name, capacity, benefits: ['Access'], bookingDeadline: '2099-01-01T00:00:00Z', enabled: true,
});

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDb(db.getUri('test'));
  await Admin.create({ name: 'Root', email: 'root@example.com', passwordHash: await bcrypt.hash(password, 4), role: 'superadmin' });
});

afterAll(async () => {
  await flushMail();
  await mongoose.disconnect();
  await db?.stop();
});

describe('end-to-end workflow', () => {
  it('admin signs in with an HTTP-only cookie', async () => {
    await request(app).post('/api/auth/login').send({ email: 'root@example.com', password: 'wrong-password' }).expect(401);
    const res = await admin.post('/api/auth/login').send({ email: 'root@example.com', password }).expect(200);
    csrf = res.body.data.csrfToken;
    expect(String(res.headers['set-cookie'])).toContain('HttpOnly');
  });

  it('protects admin routes and requires the CSRF header', async () => {
    await request(app).get('/api/admin/dashboard').expect(401);
    await request(app).get('/api/registrations').expect(401);
    await request(app).post('/api/auth/register').send({}).expect(404);
    await admin.post('/api/tickets').send(ticketBody('No CSRF', 1)).expect(403);
  });

  it('creates tickets, speaker, session and room', async () => {
    mainTicket = (await post('/api/tickets', ticketBody('Main', 5)).expect(201)).body.data._id;
    openTicket = (await post('/api/tickets', ticketBody('Open', 50)).expect(201)).body.data._id;
    speakerId = (await post('/api/speakers', { name: 'A Speaker', designation: 'CTO', organization: 'Org', country: 'India' }).expect(201)).body.data._id;
    sessionId = (await post('/api/agenda', { title: 'Keynote', category: 'Keynote', speakerId, startTime: '2027-01-23T04:30:00Z', endTime: '2027-01-23T05:30:00Z' }).expect(201)).body.data._id;
    await post('/api/rooms', { name: 'Too big', capacity: 30 }).expect(422);
    roomId = (await post('/api/rooms', { name: 'Room A', capacity: 20, leaderId: speakerId, sessionId, meetingUrl: 'https://meet.example.com/a' }).expect(201)).body.data._id;
  });

  it('hides content and blocks registration until published', async () => {
    expect((await request(app).get('/api/speakers').expect(200)).body.data).toHaveLength(0);
    await request(app).post('/api/registrations').send(person('early@example.com', openTicket)).expect(403);
    await admin.put('/api/event').set('X-CSRF-Token', csrf).send({
      name: 'Summit', tagline: 'Tag', startTime: '2027-01-23T04:30:00Z', endTime: '2027-01-23T12:30:00Z', organizers: 'ABTalksOnAI × ABTech', about: 'About', published: true,
    }).expect(200);
    expect((await request(app).get('/api/speakers').expect(200)).body.data[0].sessionIds[0].title).toBe('Keynote');
    const rooms = (await request(app).get('/api/rooms').expect(200)).body.data;
    expect(rooms[0].meetingUrl).toBeUndefined();
    expect(rooms[0].availableSeats).toBe(20);
  });

  it('confirms on registration and lets the participant log in again', async () => {
    const res = await request(app).post('/api/registrations').send(person('guest@example.com', mainTicket)).expect(201);
    const reg = res.body.data;
    expect(reg.confirmed).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');
    expect((await Ticket.findById(mainTicket))!.available).toBe(4);
    await request(app).post('/api/registrations').send({ ...person('short@example.com', mainTicket), password: '1234567' }).expect(422);
    // A repeated request from the owner returns the same ticket and takes no second seat.
    const again = (await request(app).post('/api/registrations').send(person('GUEST@example.com', mainTicket)).expect(200)).body.data;
    expect(again.registrationId).toBe(reg.registrationId);
    expect((await Ticket.findById(mainTicket))!.available).toBe(4);
    // Anyone else using that email is told to log in instead.
    const clash = (await request(app).post('/api/registrations').send({ ...person('guest@example.com', mainTicket), password: 'another-password' }).expect(409)).body.error;
    expect(clash).toMatchObject({ code: 'ALREADY_REGISTERED', message: 'This email is already registered for BEYOND 2027. Please log in to access your existing ticket.' });

    const login = (email: string, pw: string) => request(app).post('/api/registrations/login').send({ email, password: pw });
    await login('guest@example.com', 'wrong-password').expect(401);
    await login('nobody@example.com', 'participant-pass').expect(401);
    const session = (await login('GUEST@example.com', 'participant-pass').expect(200)).body.data;
    expect(session.registrationId).toBe(reg.registrationId);
    const auth = { 'X-Access-Token': session.accessToken };
    await request(app).get(`/api/registrations/${reg.registrationId}`).expect(401);
    await request(app).get(`/api/registrations/${reg.registrationId}`).set(auth).expect(200);

    const dbReg = (await Registration.findOne({ registrationId: reg.registrationId }))!;
    await request(app).get(`/api/registrations/${reg.registrationId}/join`).set(auth).expect(403); // no room yet
    await post(`/api/rooms/${roomId}/assign`, { registrationId: dbReg.id }).expect(200);
    const join = (await request(app).get(`/api/registrations/${reg.registrationId}/join`).set(auth).expect(200)).body.data;
    expect(join.meetingUrl).toBe('https://meet.example.com/a');

    await flushMail();
    const types = await EmailLog.find({ to: 'guest@example.com' }).distinct('type');
    expect(types).toEqual(expect.arrayContaining(['booking_confirmation', 'room_assignment']));
  });

  it('confirms at once when no approval is needed, and releases the seat on rejection', async () => {
    const reg = (await request(app).post('/api/registrations').send(person('open@example.com', openTicket)).expect(201)).body.data;
    expect(reg.registrationStatus).toBe('approved');
    expect(reg.confirmed).toBe(true);
    expect((await Ticket.findById(openTicket))!.available).toBe(49);
    const dbReg = (await Registration.findOne({ registrationId: reg.registrationId }))!;
    await patch(`/api/registrations/${dbReg.id}/status`, { status: 'rejected' }).expect(200);
    expect((await Ticket.findById(openTicket))!.available).toBe(50);
    await flushMail();
    expect(await EmailLog.find({ to: 'open@example.com' }).distinct('type')).toContain('booking_confirmation');
  });

  it('never oversells under concurrent bookings', async () => {
    const id = (await post('/api/tickets', ticketBody('Scarce', 3)).expect(201)).body.data._id;
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => request(app).post('/api/registrations').send(person(`rush${i}@example.com`, id))));
    expect(results.filter((r) => r.status === 201)).toHaveLength(3);
    expect(results.filter((r) => r.status === 409)).toHaveLength(9);
    expect((await Ticket.findById(id))!.available).toBe(0);
  });

  it('lets only logged-in participants see and join tables, and admins manage them', async () => {
    const card = { name: 'Asha Rao', designation: 'Investor', organization: 'Fund', meetingUrl: 'https://meet.example.com/table-1' };
    await request(app).post('/api/admin/tables').send(card).expect(401);
    const tableId = (await post('/api/admin/tables', card).expect(201)).body.data._id;
    await request(app).get('/api/tables').expect(401);
    await request(app).get(`/api/tables/${tableId}/join`).expect(401);

    const session = (await request(app).post('/api/registrations/login').send({ email: 'guest@example.com', password: 'participant-pass' }).expect(200)).body.data;
    const auth = { 'X-Registration-Id': session.registrationId, 'X-Access-Token': session.accessToken };
    await request(app).get('/api/tables').set({ ...auth, 'X-Access-Token': 'forged' }).expect(401);
    const list = await request(app).get('/api/tables').set(auth).expect(200);
    expect(list.body.data[0]).toMatchObject({ name: 'Asha Rao', designation: 'Investor', open: true });
    expect(JSON.stringify(list.body)).not.toContain('meet.example.com');
    expect((await request(app).get(`/api/tables/${tableId}/join`).set(auth).expect(200)).body.data.meetingUrl).toBe(card.meetingUrl);

    await admin.put(`/api/admin/tables/${tableId}`).set('X-CSRF-Token', csrf).send({ ...card, designation: 'SVP', enabled: false }).expect(200);
    expect((await request(app).get('/api/tables').set(auth)).body.data).toHaveLength(0);
    await request(app).get(`/api/tables/${tableId}/join`).set(auth).expect(404);
    await admin.delete(`/api/admin/tables/${tableId}`).set('X-CSRF-Token', csrf).expect(200);
    expect((await admin.get('/api/admin/tables')).body.data).toHaveLength(0);
  });

  it('requires consent, keeps an audit trail and asks again after a material update', async () => {
    const id = (await post('/api/tickets', ticketBody('Legal', 10)).expect(201)).body.data._id;
    const body = person('consent@example.com', id);
    for (const missing of [{ acceptTerms: false }, { acceptPrivacy: undefined }]) {
      const res = await request(app).post('/api/registrations').send({ ...body, ...missing }).expect(422);
      expect(res.body.error.details[0].message).toMatch(/You must accept/);
    }
    await request(app).post('/api/registrations').send({ ...body, termsVersion: 9 }).expect(409);
    expect(await Registration.countDocuments({ email: body.email })).toBe(0);

    const reg = (await request(app).post('/api/registrations').send({ ...body, recordingConsent: true }).expect(201)).body.data;
    const auth = { 'X-Access-Token': reg.accessToken, 'X-Registration-Id': reg.registrationId };
    const url = `/api/registrations/${reg.registrationId}/consent`;
    const first = (await ConsentRecord.findOne({ registrationId: reg.registrationId }))!;
    expect(first).toMatchObject({ termsVersion: 1, privacyVersion: 1, recordingConsent: true, communicationConsent: false, action: 'registration' });
    expect(first.userId).toBeTruthy();
    expect(reg.consent.needsAcceptance).toBe(false);

    await admin.patch(url).set('X-CSRF-Token', csrf).send({ communicationConsent: true, recordingConsent: true }).expect(401);
    await request(app).patch(url).set(auth).send({ communicationConsent: true, recordingConsent: false }).expect(200);
    expect(await ConsentRecord.countDocuments({ registrationId: reg.registrationId })).toBe(2);

    const terms = { baseVersion: 1, title: 'Terms & Conditions', content: 'Updated terms text that is long enough to pass the minimum length check.', requiresReacceptance: false };
    await request(app).post('/api/admin/policies/terms').send(terms).expect(401);
    await post('/api/admin/policies/terms', terms).expect(201);
    await post('/api/admin/policies/terms', terms).expect(409); // stale base version
    await request(app).get('/api/tables').set(auth).expect(200); // minor change: nothing to re-accept

    await post('/api/admin/policies/terms', { ...terms, baseVersion: 2, requiresReacceptance: true }).expect(201);
    expect((await request(app).get('/api/tables').set(auth).expect(403)).body.error.code).toBe('CONSENT_REQUIRED');
    await request(app).patch(url).set(auth).send({ communicationConsent: true, recordingConsent: true }).expect(409);
    const accept = { acceptTerms: true, acceptPrivacy: true, termsVersion: 3, privacyVersion: 1, communicationConsent: true, recordingConsent: false };
    await request(app).post(url).set(auth).send({ ...accept, termsVersion: 1 }).expect(409);
    await request(app).post(url).set(auth).send(accept).expect(200);
    await request(app).get('/api/tables').set(auth).expect(200);
    expect(await ConsentRecord.countDocuments({ registrationId: reg.registrationId })).toBe(3);

    const versions = (await admin.get('/api/admin/policies').expect(200)).body.data.versions;
    expect(versions.filter((v: any) => v.type === 'terms').map((v: any) => v.version)).toEqual([3, 2, 1]);
    expect((await admin.get('/api/admin/consents?search=consent%40').expect(200)).body.meta.total).toBe(3);
    await request(app).get('/api/admin/consents').expect(401);
    expect((await admin.get('/api/admin/reports?type=consents&format=csv').expect(200)).text).toContain('consent@example.com');

    // Later tests register with version 1.
    await mongoose.connection.collection('policies').deleteMany({ type: 'terms', version: { $gt: 1 } });
  });

  it('keeps payment terms hidden until paid registration is properly enabled', async () => {
    const paid = (body: object) => admin.put('/api/admin/paid-registration').set('X-CSRF-Token', csrf).send(body);
    await paid({ enabled: true }).expect(409);
    await paid({ enabled: true, gatewayApproved: true }).expect(409); // still the default refund policy
    await post('/api/admin/policies/refund', { baseVersion: 1, title: 'Refunds', content: 'Our approved cancellation text, long enough to pass validation rules.', paymentContent: 'Approved payment terms.' }).expect(201);
    expect((await request(app).get('/api/legal')).body.data.policies.refund.paymentContent).toBe('');
    await paid({ enabled: true, gatewayApproved: true }).expect(200);
    expect((await request(app).get('/api/legal')).body.data.policies.refund.paymentContent).toBe('Approved payment terms.');
    await paid({ enabled: false }).expect(200);
  });

  it('never assigns more people than a room holds', async () => {
    const id = (await post('/api/tickets', ticketBody('Bulk', 40)).expect(201)).body.data._id;
    const ids: string[] = [];
    for (let i = 0; i < 24; i++) {
      const reg = (await request(app).post('/api/registrations').send(person(`bulk${i}@example.com`, id)).expect(201)).body.data;
      const doc = (await Registration.findOne({ registrationId: reg.registrationId }))!;
      await patch(`/api/registrations/${doc.id}/status`, { status: 'approved' }).expect(200);
      ids.push(doc.id);
    }
    const results = await Promise.all(ids.map((registrationId) => post(`/api/rooms/${roomId}/assign`, { registrationId })));
    expect(results.filter((r) => r.status === 200)).toHaveLength(19); // one seat was already taken
    expect((await request(app).get('/api/rooms')).body.data[0].availableSeats).toBe(0);
  });

  it('reports statistics and exports safely', async () => {
    const stats = (await admin.get('/api/admin/dashboard').expect(200)).body.data;
    expect(stats.totalRegistrations).toBeGreaterThan(20);
    await Registration.updateOne({ email: 'guest@example.com' }, { fullName: '=HYPERLINK("x")' });
    const csv = await admin.get('/api/admin/reports?type=registrations&format=csv').expect(200);
    expect(csv.text).toContain(`"'=HYPERLINK`);
    await admin.get('/api/admin/reports?type=registrations&format=xlsx').expect(200);
    // Country is no longer asked at sign-up; it arrives through "Complete your profile".
    await Registration.updateOne({ email: 'guest@example.com' }, { country: 'India' });
    const found = await admin.get('/api/registrations?search=guest%40example&country=India').expect(200);
    expect(found.body.meta.total).toBe(1);
  });

  it('rejects injection and non-images, and logout revokes the session', async () => {
    await request(app).post('/api/auth/login').send({ email: { $ne: null }, password: 'x' }).expect(422);
    await admin.post('/api/uploads').set('X-CSRF-Token', csrf).attach('image', Buffer.from('<svg onload=alert(1)>'), 'x.png').expect(400);
    const old = (await admin.post('/api/auth/login').send({ email: 'root@example.com', password })).headers['set-cookie'];
    csrf = (await admin.get('/api/auth/me')).body.data.csrfToken;
    await post('/api/auth/logout', {}).expect(200);
    await request(app).get('/api/auth/me').set('Cookie', old).expect(401);
  });
});
