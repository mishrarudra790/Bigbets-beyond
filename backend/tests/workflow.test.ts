import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { connectDb } from '../src/config/db';
import { Admin, EmailLog, Payment, Registration, Ticket } from '../src/models';
import { expireHolds } from '../src/services/booking';
import { flushMail } from '../src/services/email';
import { SANDBOX_WEBHOOK_SECRET } from '../src/services/providers';
import { hmac, randomToken } from '../src/utils';

let db: MongoMemoryReplSet;
const app = createApp();
const admin = request.agent(app);
let csrf = '';
const password = randomToken(12);

const post = (url: string, body: object) => admin.post(url).set('X-CSRF-Token', csrf).send(body);
const patch = (url: string, body: object) => admin.patch(url).set('X-CSRF-Token', csrf).send(body);

const person = (email: string, ticketId: string) => ({
  fullName: 'Test Person', email, mobile: '+91 9876543210', country: 'India', organization: 'Test Org',
  designation: 'Engineer', linkedin: '', category: 'Student', ticketId,
});

const webhook = (event: object, eventId: string, secret = SANDBOX_WEBHOOK_SECRET) => {
  const raw = JSON.stringify(event);
  return request(app).post('/api/payments/webhook').set('Content-Type', 'application/json')
    .set('x-razorpay-signature', hmac(secret, raw)).set('x-razorpay-event-id', eventId).send(raw);
};

const captured = (orderId: string, paymentId: string, amount: number) => ({
  event: 'payment.captured',
  payload: { payment: { entity: { id: paymentId, order_id: orderId, amount, currency: 'INR' } } },
});

let paidTicket = '';
let freeTicket = '';
let speakerId = '';
let sessionId = '';
let roomId = '';
const ticketBody = (name: string, price: number, capacity: number) => ({
  name, price, capacity, currency: 'INR', benefits: ['Access'], bookingDeadline: '2099-01-01T00:00:00Z', enabled: true, requiresApproval: price > 0,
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
    await admin.post('/api/tickets').send(ticketBody('No CSRF', 10, 1)).expect(403);
  });

  it('creates tickets, speaker, session and room', async () => {
    paidTicket = (await post('/api/tickets', ticketBody('Premium', 4999, 5)).expect(201)).body.data._id;
    freeTicket = (await post('/api/tickets', ticketBody('Free', 0, 50)).expect(201)).body.data._id;
    speakerId = (await post('/api/speakers', { name: 'A Speaker', designation: 'CTO', organization: 'Org', country: 'India' }).expect(201)).body.data._id;
    sessionId = (await post('/api/agenda', { title: 'Keynote', category: 'Keynote', speakerId, startTime: '2027-01-23T04:30:00Z', endTime: '2027-01-23T05:30:00Z' }).expect(201)).body.data._id;
    await post('/api/rooms', { name: 'Too big', capacity: 30 }).expect(422);
    roomId = (await post('/api/rooms', { name: 'Room A', capacity: 20, leaderId: speakerId, sessionId, meetingUrl: 'https://meet.example.com/a' }).expect(201)).body.data._id;
  });

  it('hides content and blocks registration until published', async () => {
    expect((await request(app).get('/api/speakers').expect(200)).body.data).toHaveLength(0);
    await request(app).post('/api/registrations').send(person('early@example.com', paidTicket)).expect(403);
    await admin.put('/api/event').set('X-CSRF-Token', csrf).send({
      name: 'Summit', tagline: 'Tag', startTime: '2027-01-23T04:30:00Z', endTime: '2027-01-23T12:30:00Z', organizers: 'ABTalksOnAI × ABTech', about: 'About', published: true,
    }).expect(200);
    expect((await request(app).get('/api/speakers').expect(200)).body.data[0].sessionIds[0].title).toBe('Keynote');
    const rooms = (await request(app).get('/api/rooms').expect(200)).body.data;
    expect(rooms[0].meetingUrl).toBeUndefined();
    expect(rooms[0].availableSeats).toBe(20);
  });

  it('registers, pays, verifies, confirms, approves, assigns and emails', async () => {
    const reg = (await request(app).post('/api/registrations').send({ ...person('buyer@example.com', paidTicket), amount: 1 }).expect(201)).body.data;
    expect(reg.registrationStatus).toBe('pending_payment');
    const auth = { 'X-Access-Token': reg.accessToken };
    await request(app).get(`/api/registrations/${reg.registrationId}`).expect(401);
    await request(app).post('/api/registrations').send(person('BUYER@example.com', paidTicket)).expect(409);

    const order = (await request(app).post('/api/payments/create-order').set(auth).send({ registrationId: reg.registrationId, amount: 1 }).expect(201)).body.data;
    expect(order.amount).toBe(499900); // from the database, not the client
    const again = (await request(app).post('/api/payments/create-order').set(auth).send({ registrationId: reg.registrationId }).expect(201)).body.data;
    expect(again.orderId).toBe(order.orderId);

    const checkout = (await request(app).post('/api/payments/sandbox').set(auth).send({ orderId: order.orderId, outcome: 'success' }).expect(200)).body.data;
    await request(app).post('/api/payments/verify').set(auth).send({ ...checkout, razorpay_signature: 'forged' }).expect(400);
    const verified = (await request(app).post('/api/payments/verify').set(auth).send(checkout).expect(200)).body.data;
    expect(verified.paymentStatus).toBe('paid');
    expect(verified.registrationStatus).toBe('pending');
    expect(verified.confirmed).toBe(false);

    // Webhook after verification: accepted, no double booking; replay ignored; bad signature refused.
    const event = captured(order.orderId, checkout.razorpay_payment_id, order.amount);
    await webhook(event, 'evt_1', 'wrong').expect(400);
    expect((await webhook(event, 'evt_1').expect(200)).body.data.processed).toBe(true);
    expect((await webhook(event, 'evt_1').expect(200)).body.data.processed).toBe(false);
    expect((await Ticket.findById(paidTicket))!.available).toBe(4);
    await request(app).get(`/api/payments/${checkout.razorpay_payment_id}`).expect(404);
    await request(app).get(`/api/payments/${checkout.razorpay_payment_id}`).set(auth).expect(200);

    const dbReg = (await Registration.findOne({ registrationId: reg.registrationId }))!;
    await post(`/api/rooms/${roomId}/assign`, { registrationId: dbReg.id }).expect(409); // not approved yet
    await patch(`/api/registrations/${dbReg.id}/status`, { status: 'approved' }).expect(200);
    await request(app).get(`/api/registrations/${reg.registrationId}/join`).set(auth).expect(403); // no room yet
    await post(`/api/rooms/${roomId}/assign`, { registrationId: dbReg.id }).expect(200);
    const join = (await request(app).get(`/api/registrations/${reg.registrationId}/join`).set(auth).expect(200)).body.data;
    expect(join.meetingUrl).toBe('https://meet.example.com/a');

    await flushMail();
    const types = await EmailLog.find({ to: 'buyer@example.com' }).distinct('type');
    expect(types).toEqual(expect.arrayContaining(['registration_received', 'payment_success', 'registration_approved', 'booking_confirmation', 'room_assignment']));
  });

  it('keeps free applications pending until approval', async () => {
    const reg = (await request(app).post('/api/registrations').send(person('free@example.com', freeTicket)).expect(201)).body.data;
    expect(reg.registrationStatus).toBe('pending');
    expect(reg.paymentRequired).toBe(false);
    expect((await Ticket.findById(freeTicket))!.available).toBe(50);
    const dbReg = (await Registration.findOne({ registrationId: reg.registrationId }))!;
    await patch(`/api/registrations/${dbReg.id}/status`, { status: 'approved' }).expect(200);
    expect((await Ticket.findById(freeTicket))!.available).toBe(49);
    await patch(`/api/registrations/${dbReg.id}/status`, { status: 'rejected' }).expect(200);
    expect((await Ticket.findById(freeTicket))!.available).toBe(50);
  });

  it('never oversells under concurrent bookings, and releases expired holds', async () => {
    const id = (await post('/api/tickets', ticketBody('Scarce', 100, 3)).expect(201)).body.data._id;
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) => request(app).post('/api/registrations').send(person(`rush${i}@example.com`, id))));
    expect(results.filter((r) => r.status === 201)).toHaveLength(3);
    expect(results.filter((r) => r.status === 409)).toHaveLength(9);
    expect((await Ticket.findById(id))!.available).toBe(0);

    expect(await expireHolds(new Date(Date.now() + 16 * 60_000))).toBe(3);
    expect((await Ticket.findById(id))!.available).toBe(3);
  });

  it('flags a late payment for refund when the seat has gone', async () => {
    const id = (await post('/api/tickets', ticketBody('Single', 100, 1)).expect(201)).body.data._id;
    const first = (await request(app).post('/api/registrations').send(person('late@example.com', id)).expect(201)).body.data;
    const order = (await request(app).post('/api/payments/create-order').set('X-Access-Token', first.accessToken).send({ registrationId: first.registrationId }).expect(201)).body.data;
    await expireHolds(new Date(Date.now() + 16 * 60_000));
    await request(app).post('/api/registrations').send(person('other@example.com', id)).expect(201);

    await webhook(captured(order.orderId, 'pay_late', 10000), 'evt_late').expect(200);
    expect((await Payment.findOne({ orderId: order.orderId }))!.status).toBe('refund_due');
    expect((await Registration.findOne({ registrationId: first.registrationId }))!.registrationStatus).toBe('cancelled');
    expect((await Ticket.findById(id))!.available).toBe(0);
  });

  it('handles a failed attempt, ignores a wrong amount, then refunds a success', async () => {
    const reg = (await request(app).post('/api/registrations').send(person('retry@example.com', paidTicket)).expect(201)).body.data;
    const auth = { 'X-Access-Token': reg.accessToken };
    const order = (await request(app).post('/api/payments/create-order').set(auth).send({ registrationId: reg.registrationId }).expect(201)).body.data;
    await request(app).post('/api/payments/sandbox').set(auth).send({ orderId: order.orderId, outcome: 'failure' }).expect(200);
    expect((await request(app).get(`/api/registrations/${reg.registrationId}`).set(auth)).body.data.paymentStatus).toBe('failed');

    await webhook(captured(order.orderId, 'pay_retry', 1), 'evt_amount').expect(200);
    expect((await Payment.findOne({ orderId: order.orderId }))!.status).toBe('failed');
    await webhook(captured(order.orderId, 'pay_retry', order.amount), 'evt_retry').expect(200);

    const payment = (await Payment.findOne({ orderId: order.orderId }))!;
    expect(payment.status).toBe('successful');
    const before = (await Ticket.findById(paidTicket))!.available;
    await post(`/api/payments/${payment.id}/refund`, { amount: 999999 }).expect(400);
    await post(`/api/payments/${payment.id}/refund`, {}).expect(200);
    await post(`/api/payments/${payment.id}/refund`, {}).expect(409);
    expect((await Ticket.findById(paidTicket))!.available).toBe(before + 1);
  });

  it('never assigns more people than a room holds', async () => {
    const id = (await post('/api/tickets', ticketBody('Bulk', 0, 40)).expect(201)).body.data._id;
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
    expect(stats.revenue[0]).toEqual({ currency: 'INR', amount: 4999 });
    await Registration.updateOne({ email: 'buyer@example.com' }, { fullName: '=HYPERLINK("x")' });
    const csv = await admin.get('/api/admin/reports?type=registrations&format=csv').expect(200);
    expect(csv.text).toContain(`"'=HYPERLINK`);
    await admin.get('/api/admin/reports?type=payments&format=xlsx').expect(200);
    const found = await admin.get('/api/registrations?search=buyer%40example&country=India').expect(200);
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
