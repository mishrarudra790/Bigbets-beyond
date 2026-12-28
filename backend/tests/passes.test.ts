import crypto from 'crypto';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

process.env.PAYU_KEY = 'testkey';
process.env.PAYU_SALT = 'testsalt';

let db: MongoMemoryReplSet;
let app: any;
let m: typeof import('../src/models');
const pw = 'Admin-pass-12345';
const agents: Record<string, { agent: any; csrf: string }> = {};

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  const { createApp } = await import('../src/app');
  const { connectDb } = await import('../src/config/db');
  m = await import('../src/models');
  app = createApp();
  await connectDb(db.getUri('test'));
  const ev = await m.getEvent(); ev.published = true; ev.paidEntry = true; await ev.save();
  await m.Ticket.create({ name: 'General Admission', price: 0, capacity: 10, available: 10, bookingDeadline: new Date('2028-01-01') });
  for (const role of ['superadmin', 'manager'] as const) {
    await m.Admin.create({ name: role, email: `${role}@example.com`, passwordHash: await bcrypt.hash(pw, 4), role });
    const agent = request.agent(app);
    const csrf = (await agent.post('/api/auth/login').send({ email: `${role}@example.com`, password: pw }).expect(200)).body.data.csrfToken;
    agents[role] = { agent, csrf };
  }
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});

const owner = (method: 'post' | 'put' | 'patch', url: string, body: object) => agents.superadmin.agent[method](url).set('X-CSRF-Token', agents.superadmin.csrf).send(body);
const consent = { acceptTerms: true, acceptPrivacy: true, termsVersion: 1, privacyVersion: 1 };
const person = (email: string) => ({ fullName: 'Asha Rao', email, mobile: '+919876543210', organization: 'Acme', designation: 'Founder', password: 'secret-pass-1', ...consent });
const book = (email: string, ticketId: string) => request(app).post('/api/registrations').send({ ...person(email), country: 'India', category: 'Student', linkedin: '', ticketId });
const who = (r: { registrationId: string; accessToken: string }) => ({ 'X-Registration-Id': r.registrationId, 'X-Access-Token': r.accessToken });
const open = async (key: string, headers: Record<string, string>) => (await request(app).post(`/api/experience/${key}/open`).set(headers).expect(200)).body.data;

async function pay(id: string, token: string, amount?: string) {
  const { fields } = (await request(app).post(`/api/payments/payu/start/${id}`).set('X-Access-Token', token).expect(200)).body.data;
  const body: Record<string, string> = { ...fields, status: 'success', mihpayid: '1', mode: 'UPI', ...(amount ? { amount } : {}) };
  const seq = ['testsalt', body.status, '', '', '', '', '', body.udf5 ?? '', body.udf4 ?? '', body.udf3 ?? '', body.udf2 ?? '', body.udf1, body.email, body.firstname, body.productinfo, body.amount, body.txnid, 'testkey'].join('|');
  body.hash = crypto.createHash('sha512').update(seq).digest('hex');
  await request(app).post('/api/payments/payu/return').type('form').send(body).expect(303);
  return fields.amount as string;
}

let passes: any[];
const pass = (tier: string) => passes.find((p) => p.tier === tier);

describe('ticket passes', () => {
  it('offers only the two public passes and keeps them out of the older ticket list', async () => {
    const pub = (await request(app).get('/api/passes').expect(200)).body.data;
    expect(pub.passes.map((p: any) => [p.tier, p.price])).toEqual([['free', 0], ['main-stage', 2499]]);
    expect(JSON.stringify(pub)).not.toMatch(/9999|Diamond|Platinum|Exhibitor/);
    expect(JSON.stringify((await request(app).get('/api/tickets')).body)).not.toMatch(/Free Entry|Diamond|Main Stage Pass/);
    passes = (await agents.superadmin.agent.get('/api/admin/passes').expect(200)).body.data.passes;
    expect(passes.map((p) => p.price)).toEqual([0, 2499, 9999, 24999, 49999]);
  });

  it('refuses private passes and old tickets on the public form', async () => {
    await book('x@example.com', pass('diamond')._id).expect(400);
    const old = await m.Ticket.findOne({ name: 'General Admission' });
    await book('x@example.com', old!.id).expect(400);
  });

  it('gives a free pass without payment, and only free areas', async () => {
    const free = (await book('free@example.com', pass('free')._id).expect(201)).body.data;
    expect(free.confirmed).toBe(true);
    expect((await open('stage', who(free))).reason).toBe('upgrade');
    expect((await open('qa', who(free))).reason).toBe('upgrade');
    expect((await open('startups', who(free))).allowed).toBe(true);

    // ... and can move up to the Main Stage by paying for it.
    await request(app).post('/api/passes/upgrade').set(who(free)).send({ tier: 'main-stage' }).expect(200);
    expect((await open('stage', who(free))).reason).toBe('upgrade'); // nothing changes before payment
    expect(await pay(free.registrationId, free.accessToken)).toBe('2499.00');
    expect((await open('stage', who(free))).allowed).toBe(true);
    expect((await open('experts', who(free))).reason).toBe('upgrade');
  });

  it('charges the server price for the Main Stage Pass', async () => {
    const r = (await book('stage@example.com', pass('main-stage')._id).expect(201)).body.data;
    expect(r.confirmed).toBe(false);
    await pay(r.registrationId, r.accessToken, '1.00');
    expect((await open('stage', who(r))).allowed).toBe(false);
    await pay(r.registrationId, r.accessToken);
    expect((await open('stage', who(r))).allowed).toBe(true);
  });

  it('lets only the super admin invite, and the invitation books one private pass', async () => {
    const mgr = agents.manager;
    await mgr.agent.post('/api/admin/passes/platinum/invites').set('X-CSRF-Token', mgr.csrf).send({}).expect(403);
    await mgr.agent.put('/api/admin/passes/platinum').set('X-CSRF-Token', mgr.csrf).send({}).expect(403);
    const invite = (await owner('post', '/api/admin/passes/platinum/invites', { email: 'vip@example.com' }).expect(201)).body.data;
    const key = { 'X-Pass-Invite': invite.link.split('#key=')[1] };
    expect(invite.link).toContain('/invite/platinum#key=');
    await request(app).get('/api/passes/invite').expect(403);
    await request(app).get('/api/passes/invite').set('X-Pass-Invite', 'guess').expect(403);
    const shown = (await request(app).get('/api/passes/invite').set(key).expect(200)).body.data;
    expect(shown.pass).toMatchObject({ tier: 'platinum', price: 24999 });

    const form = { ...person('vip@example.com'), companyWebsite: 'acme.example.com', linkedin: 'https://www.linkedin.com/in/asha' };
    const send = (body: object) => request(app).post('/api/passes/invite/register').set(key).send(body);
    await send({ ...form, email: 'other@example.com' }).expect(403);
    await send({ ...form, companyWebsite: '' }).expect(422);
    const r = (await send(form).expect(201)).body.data;
    expect(r.paymentDue).toBe(true);
    await send(form).expect(409);
    expect(await pay(r.registrationId, r.accessToken)).toBe('24999.00');
    expect((await open('experts', who(r))).allowed).toBe(true);
    const saved = await m.Registration.findOne({ registrationId: r.registrationId });
    expect(saved).toMatchObject({ country: 'India', companyWebsite: 'https://acme.example.com', registrationStatus: 'approved' });
    const listed = (await agents.superadmin.agent.get('/api/admin/passes/platinum/invites').expect(200)).body.data[0];
    expect(listed.registration).toMatchObject({ payment: 'paid', status: 'approved' });
  });

  it('stops deactivated and expired invitations', async () => {
    const make = async () => {
      const i = (await owner('post', '/api/admin/passes/exhibitor/invites', {}).expect(201)).body.data;
      return { id: i._id, key: { 'X-Pass-Invite': i.link.split('#key=')[1] } };
    };
    const a = await make();
    await owner('patch', `/api/admin/passes/exhibitor/invites/${a.id}`, { active: false }).expect(200);
    await request(app).get('/api/passes/invite').set(a.key).expect(403);
    await owner('patch', `/api/admin/passes/exhibitor/invites/${a.id}`, { active: true, expiresAt: '2020-01-01T00:00:00Z' }).expect(200);
    await request(app).get('/api/passes/invite').set(a.key).expect(403);
  });

  const settings = (over: object = {}) => ({ name: 'Main Stage Pass', description: '', price: 2999, benefits: ['Main Stage'], sections: ['stage'], status: 'open', opensAt: null, bookingDeadline: '2028-01-01T00:00:00Z', capacity: 50, offer: { type: 'none' }, ...over });
  const save = (over: object = {}) => owner('put', '/api/admin/passes/main-stage', settings(over));
  const publicStage = async () => (await request(app).get('/api/passes')).body.data.passes[1];
  const startPay = (r: { registrationId: string; accessToken: string }, body: object = {}) => request(app).post(`/api/payments/payu/start/${r.registrationId}`).set('X-Access-Token', r.accessToken).send(body);

  it('shows each booking status and refuses purchases while not open', async () => {
    const p = pass('main-stage');
    for (const status of ['coming-soon', 'paused', 'sold-out', 'closed']) {
      await save({ status }).expect(200);
      expect(await publicStage()).toMatchObject({ status, open: false });
      await book(`${status}@example.com`, p._id).expect(409);
    }
    await save({ opensAt: '2027-12-01T00:00:00Z' }).expect(200);
    expect((await publicStage()).status).toBe('coming-soon');
    await save({ opensAt: '2028-02-01T00:00:00Z' }).expect(422);
  });

  it('applies offers only inside their dates', async () => {
    await save({ offer: { type: 'percent', value: 10, label: 'Early bird' } }).expect(200);
    expect(await publicStage()).toMatchObject({ price: 2699.1, regularPrice: 2999, offerLabel: 'Early bird' });
    await save({ offer: { type: 'fixed', value: 500 } }).expect(200);
    expect((await publicStage()).price).toBe(2499);
    await save({ offer: { type: 'price', value: 1999, endsAt: '2020-01-01T00:00:00Z' } }).expect(200);
    expect(await publicStage()).toMatchObject({ price: 2999, offerLabel: '' });
    await save({ offer: { type: 'percent', value: 100 } }).expect(422);
  });

  it('asks the buyer to confirm a changed price, and keeps quoted and paid amounts', async () => {
    const p = pass('main-stage');
    await save().expect(200);
    const stale = await request(app).post('/api/registrations').send({ ...person('n@example.com'), country: 'India', category: 'Student', linkedin: '', ticketId: p._id, expectedPrice: 2499 }).expect(409);
    expect(stale.body.error).toMatchObject({ code: 'PRICE_CHANGED', details: { price: 2999 } });
    const r = (await book('n@example.com', p._id).expect(201)).body.data;
    const quoted = (await startPay(r).expect(200)).body.data.fields;
    await save({ price: 3999 }).expect(200);
    // Already at PayU with the old amount: that payment is still accepted.
    const body: Record<string, string> = { ...quoted, status: 'success', mihpayid: '9', mode: 'UPI' };
    body.hash = crypto.createHash('sha512').update(['testsalt', 'success', '', '', '', '', '', body.udf5 ?? '', body.udf4 ?? '', body.udf3 ?? '', body.udf2 ?? '', body.udf1, body.email, body.firstname, body.productinfo, body.amount, body.txnid, 'testkey'].join('|')).digest('hex');
    await request(app).post('/api/payments/payu/return').type('form').send(body).expect(303);
    expect((await m.Registration.findOne({ registrationId: r.registrationId }))!.payment).toMatchObject({ status: 'paid', amount: 2999 });

    const later = (await book('o@example.com', p._id).expect(201)).body.data;
    await save({ price: 4999 }).expect(200);
    expect((await startPay(later).expect(409)).body.error.details.price).toBe(4999);
    expect((await startPay(later, { expectedPrice: 4999 }).expect(200)).body.data.fields.amount).toBe('4999.00');
    await save({ price: 4999, status: 'paused' }).expect(200);
    await startPay(later, { expectedPrice: 4999 }).expect(409);
  });

  it('honours a special invitation price and the chosen access, and blocks old links when closed', async () => {
    const invite = (await owner('post', '/api/admin/passes/diamond/invites', { price: 30000 }).expect(201)).body.data;
    const key = { 'X-Pass-Invite': invite.link.split('#key=')[1] };
    expect((await request(app).get('/api/passes/invite').set(key)).body.data.pass).toMatchObject({ price: 30000, regularPrice: 49999 });
    const diamond = { name: 'Diamond', price: 49999, sections: ['stage'], benefits: ['x'] };
    const form = { ...person('d@example.com'), companyWebsite: 'd.example.com', linkedin: 'https://www.linkedin.com/in/d' };
    await owner('put', '/api/admin/passes/diamond', settings({ ...diamond, status: 'closed' })).expect(200);
    await request(app).post('/api/passes/invite/register').set(key).send(form).expect(409);
    await owner('put', '/api/admin/passes/diamond', settings(diamond)).expect(200);
    const r = (await request(app).post('/api/passes/invite/register').set(key).send(form).expect(201)).body.data;
    expect(await pay(r.registrationId, r.accessToken)).toBe('30000.00');
    expect((await open('experts', who(r))).reason).toBe('upgrade');
    expect((await open('stage', who(r))).allowed).toBe(true);
  });

  it('keeps a price history for the super admin only', async () => {
    const history = (await agents.superadmin.agent.get('/api/admin/passes/main-stage/history').expect(200)).body.data;
    expect(history.some((h: any) => h.detail?.price?.to === 4999 && h.by === 'superadmin@example.com')).toBe(true);
    await agents.manager.agent.get('/api/admin/passes/main-stage/history').expect(403);
  });
});

describe('stopping paid entry', () => {
  const tiers = async () => (await request(app).get('/api/passes').expect(200)).body.data.passes.map((p: any) => p.tier);
  const paidEntry = (paidEntry: boolean) => m.EventSettings.updateOne({ key: 'main' }, { paidEntry });
  const idOf = async (tier: string) => String((await m.Ticket.findOne({ tier }))._id);
  // Earlier tests leave the pass closed or on offer.
  beforeAll(() => m.Ticket.updateMany({ tier: { $in: ['free', 'main-stage'] } }, { status: 'open', opensAt: null, offer: { type: 'none' }, available: 5, bookingDeadline: new Date('2028-01-01') }));
  it('is stopped by default, whatever the earlier setting said', async () => {
    await m.EventSettings.collection.updateOne({ key: 'main' }, { $unset: { paidEntry: 1 }, $set: { paidRegistrationEnabled: true } });
    expect(await tiers()).not.toContain('main-stage');
    expect((await request(app).get('/api/passes')).body.data.paymentsOpen).toBe(false);
  });
  it('hides and refuses paid passes, takes no seat, and leaves free entry open', async () => {
    const before = (await m.Ticket.findOne({ tier: 'main-stage' })).available;
    await book('stopped-paid@example.com', await idOf('main-stage')).expect(503);
    expect(await m.Registration.exists({ email: 'stopped-paid@example.com' })).toBeNull();
    expect((await m.Ticket.findOne({ tier: 'main-stage' })).available).toBe(before);
    const free = (await book('stopped-free@example.com', await idOf('free')).expect(201)).body.data;
    expect(free.registrationStatus).toBe('approved');
    await request(app).post('/api/passes/upgrade').set(who(free)).send({ tier: 'main-stage' }).expect(503);
  });
  it('starts no new payment, but still confirms one that was already under way', async () => {
    await paidEntry(true);
    expect(await tiers()).toContain('main-stage');
    const reg = (await book('stopped-midway@example.com', await idOf('main-stage')).expect(201)).body.data;
    const { fields } = (await request(app).post(`/api/payments/payu/start/${reg.registrationId}`).set('X-Access-Token', reg.accessToken).expect(200)).body.data;
    await paidEntry(false);
    await request(app).post(`/api/payments/payu/start/${reg.registrationId}`).set('X-Access-Token', reg.accessToken).expect(503);
    const b: Record<string, string> = { ...fields, status: 'success', mihpayid: '77', mode: 'UPI' };
    b.hash = crypto.createHash('sha512').update(['testsalt', b.status, '', '', '', '', '', b.udf5 ?? '', b.udf4 ?? '', b.udf3 ?? '', b.udf2 ?? '', b.udf1, b.email, b.firstname, b.productinfo, b.amount, b.txnid, 'testkey'].join('|')).digest('hex');
    await request(app).post('/api/payments/payu/return').type('form').send(b).expect(303);
    const done = await m.Registration.findOne({ registrationId: reg.registrationId });
    expect([done.registrationStatus, done.payment.status]).toEqual(['approved', 'paid']);
    // Someone who has already paid keeps the access they bought.
    expect((await open('networking', who(reg))).allowed).toBe(true);
  });
});
