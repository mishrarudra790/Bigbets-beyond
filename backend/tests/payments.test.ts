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
import { Admin, EventSettings, Registration, getEvent } from '../src/models';
import { flushMail } from '../src/services/email';

let db: MongoMemoryReplSet;
const app = createApp();
const pw = 'Admin-pass-12345';
let call: (m: 'get' | 'post' | 'put', url: string, body?: object) => any;
let freeTicket = '';
let paidTicket = '';

const person = (email: string, ticketId: string) => ({
  fullName: 'Pay Person', email, mobile: '+91 9876543210', country: 'India', organization: 'Org',
  designation: 'Engineer', linkedin: '', category: 'Student', ticketId, password: 'participant-pass',
  acceptTerms: true, acceptPrivacy: true, termsVersion: 1, privacyVersion: 1, communicationConsent: false, recordingConsent: false,
});
const sha = (s: string) => crypto.createHash('sha512').update(s).digest('hex');
/** What PayU would post back, signed with the same salt. */
const payuResult = (start: any, status: 'success' | 'failure', over: Record<string, string> = {}) => {
  const f = start.fields;
  const b: Record<string, string> = { key: 'testkey', txnid: f.txnid, amount: f.amount, productinfo: f.productinfo, firstname: f.firstname, email: f.email, udf1: f.udf1, udf2: '', udf3: '', udf4: '', udf5: '', status, mihpayid: '403993715', mode: 'UPI', ...over };
  b.hash = sha(['testsalt', b.status, '', '', '', '', '', b.udf5, b.udf4, b.udf3, b.udf2, b.udf1, b.email, b.firstname, b.productinfo, b.amount, b.txnid, b.key].join('|'));
  return b;
};
const register = async (email: string, ticket: string) => (await request(app).post('/api/registrations').send(person(email, ticket)).expect(201)).body.data;

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDb(db.getUri('test'));
  await Admin.create({ name: 'Root', email: 'root@example.com', passwordHash: await bcrypt.hash(pw, 4), role: 'superadmin' });
  const ev = await getEvent();
  ev.published = true;
  await ev.save();
  const agent = request.agent(app);
  const csrf = (await agent.post('/api/auth/login').send({ email: 'root@example.com', password: pw }).expect(200)).body.data.csrfToken;
  call = (m, url, body) => { const r = (agent as any)[m](url).set('X-CSRF-Token', csrf); return body ? r.send(body) : r; };
  const mk = async (name: string, price?: number) => (await call('post', '/api/tickets', { name, capacity: 10, benefits: [], bookingDeadline: '2099-01-01T00:00:00Z', enabled: true, ...(price === undefined ? {} : { price }) })).body.data._id;
  freeTicket = await mk('Free');
  paidTicket = await mk('Paid', 499);
});
afterAll(async () => {
  await flushMail();
  await mongoose.disconnect();
  await db?.stop();
});

describe('PayU payments', () => {
  it('keeps everything free while paid registration is switched off', async () => {
    const r = await register('off@example.com', paidTicket);
    expect(r.confirmed).toBe(true);
    expect(r.payment).toBeNull();
  });

  it('holds a paid booking as pending and signs the PayU request without exposing the salt', async () => {
    await EventSettings.updateOne({ key: 'main' }, { paidRegistrationEnabled: true });
    expect((await register('free@example.com', freeTicket)).confirmed).toBe(true);
    const r = await register('pay1@example.com', paidTicket);
    expect(r.confirmed).toBe(false);
    expect(r.registrationStatus).toBe('pending');
    expect(r.payment).toEqual({ status: 'pending', amount: 499 });

    await request(app).post(`/api/payments/payu/start/${r.registrationId}`).expect(401);
    const start = (await request(app).post(`/api/payments/payu/start/${r.registrationId}`).set('X-Access-Token', r.accessToken).expect(200)).body.data;
    expect(start.url).toBe('https://test.payu.in/_payment');
    expect(start.fields.amount).toBe('499.00');
    expect(start.fields.udf1).toBe(r.registrationId);
    expect(JSON.stringify(start)).not.toContain('testsalt');
    const f = start.fields;
    expect(f.hash).toBe(sha(['testkey', f.txnid, f.amount, f.productinfo, f.firstname, f.email, f.udf1, '', '', '', '', '', '', '', '', '', 'testsalt'].join('|')));
  });

  it('confirms the booking only after a correctly signed, correct-amount success', async () => {
    const r = await register('pay2@example.com', paidTicket);
    const start = (await request(app).post(`/api/payments/payu/start/${r.registrationId}`).set('X-Access-Token', r.accessToken).expect(200)).body.data;
    const status = async () => (await request(app).get(`/api/registrations/${r.registrationId}`).set('X-Access-Token', r.accessToken).expect(200)).body.data;

    // Forged, tampered and underpaid responses are all refused.
    const forged = payuResult(start, 'success'); forged.hash = 'f'.repeat(128);
    await request(app).post('/api/payments/payu/return').type('form').send(forged).expect(400);
    await request(app).post('/api/payments/payu/return').type('form').send({ ...payuResult(start, 'success'), status: 'failure' }).expect(400);
    const cheap = await request(app).post('/api/payments/payu/return').type('form').send(payuResult(start, 'success', { amount: '1.00' })).expect(303);
    expect(cheap.headers.location).toContain('payment=failed');
    expect((await status()).confirmed).toBe(false);

    // A cancelled attempt leaves it pending and retryable.
    const retry = (await request(app).post(`/api/payments/payu/start/${r.registrationId}`).set('X-Access-Token', r.accessToken).expect(200)).body.data;
    expect(retry.fields.txnid).not.toBe(start.fields.txnid);
    await request(app).post('/api/payments/payu/return').type('form').send(payuResult(retry, 'failure')).expect(303);
    expect((await status()).payment.status).toBe('failed');

    const again = (await request(app).post(`/api/payments/payu/start/${r.registrationId}`).set('X-Access-Token', r.accessToken).expect(200)).body.data;
    const ok = await request(app).post('/api/payments/payu/return').type('form').send(payuResult(again, 'success')).expect(303);
    expect(ok.headers.location).toContain('payment=success');
    const done = await status();
    expect(done.confirmed).toBe(true);
    expect(done.payment.status).toBe('paid');

    const saved = await Registration.findOne({ registrationId: r.registrationId });
    expect(saved?.payment?.gatewayPaymentId).toBe('403993715');
    expect(saved?.payment?.paidAt).toBeTruthy();
    // Repeating the callback changes nothing, and a paid booking cannot be paid twice.
    await request(app).post('/api/payments/payu/return').type('form').send(payuResult(again, 'success')).expect(303);
    await request(app).post(`/api/payments/payu/start/${r.registrationId}`).set('X-Access-Token', r.accessToken).expect(409);
  });

  it('visitors and unpaid bookings can look at rooms but cannot join any', async () => {
    const room = (await call('post', '/api/admin/virtual/rooms', { category: 'startup', name: 'Pitch', capacity: 5, provider: 'external', meetingUrl: 'https://meet.example.com/secret-xyz', accessType: 'open', status: 'upcoming', startTime: '2027-01-30T04:30:00Z', endTime: '2027-01-30T05:30:00Z' })).body.data._id;
    const unpaid = await register('pay3@example.com', paidTicket);
    expect(unpaid.confirmed).toBe(false);
    const who = { 'X-Registration-Id': unpaid.registrationId, 'X-Access-Token': unpaid.accessToken };

    // Everyone can browse the list, and nobody sees the meeting link there.
    for (const h of [{}, who]) {
      const list = await request(app).get('/api/virtual/rooms?category=startup').set(h).expect(200);
      expect(list.body.data.signedIn).toBe(false);
      expect(JSON.stringify(list.body)).not.toContain('secret-xyz');
    }
    // Joining, entering and asking questions need a confirmed booking.
    for (const h of [{}, who]) {
      await request(app).post(`/api/virtual/rooms/${room}/join`).set(h).expect((r) => expect([401, 403]).toContain(r.status));
      await request(app).get(`/api/virtual/rooms/${room}/session`).set(h).expect((r) => expect([401, 403]).toContain(r.status));
      await request(app).post('/api/virtual/stage/questions').set(h).send({ text: 'Hello there' }).expect((r) => expect([401, 403]).toContain(r.status));
    }
    // Once the payment succeeds the same person can join.
    const start = (await request(app).post(`/api/payments/payu/start/${unpaid.registrationId}`).set('X-Access-Token', unpaid.accessToken).expect(200)).body.data;
    await request(app).post('/api/payments/payu/return').type('form').send(payuResult(start, 'success')).expect(303);
    await call('post', `/api/admin/virtual/rooms/${room}/action`, { action: 'open' });
    await request(app).post(`/api/virtual/rooms/${room}/join`).set(who).expect(200);
  });
});
