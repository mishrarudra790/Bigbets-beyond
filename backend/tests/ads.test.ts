import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { connectDb } from '../src/config/db';
import { Admin, Registration } from '../src/models';

let db: MongoMemoryReplSet;
const app = createApp();
const pw = 'Admin-pass-12345';
type Call = (m: 'get' | 'post' | 'put' | 'delete', url: string, body?: object) => any;
let owner: Call;
let manager: Call;
let sponsorId = '';
const viewer = 'a1b2c3d4e5f60718';

const signIn = async (email: string) => {
  const agent = request.agent(app);
  const csrf = (await agent.post('/api/auth/login').send({ email, password: pw }).expect(200)).body.data.csrfToken;
  return ((m, url, body) => { const r = (agent as any)[m](url).set('X-CSRF-Token', csrf); return body ? r.send(body) : r; }) as Call;
};
const live = async () => (await request(app).get('/api/ads').expect(200)).body.data.placements;
const ad = (over: object = {}) => ({ placement: 'banner', sponsorId, title: 'Spring offer', description: '', image: '', mobileImage: '', video: '', linkUrl: 'https://sponsor.example.com/offer', buttonText: 'Learn More', ...over });
const gif = Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(20)]);

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDb(db.getUri('test'));
  const passwordHash = await bcrypt.hash(pw, 4);
  await Admin.create([{ name: 'R', email: 'root@example.com', passwordHash, role: 'superadmin' }, { name: 'M', email: 'mgr@example.com', passwordHash, role: 'manager' }]);
  owner = await signIn('root@example.com');
  manager = await signIn('mgr@example.com');
  sponsorId = (await owner('post', '/api/admin/sponsors', { name: 'Acme AI', company: 'Acme Ltd', website: 'https://acme.example.com', tier: 'presenting-partner', paymentStatus: 'paid', paymentAmount: 49999, paymentRef: 'UTR-1' }).expect(201)).body.data._id;
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});

describe('sponsors and advertisements', () => {
  it('are managed by the Super Admin only', async () => {
    await request(app).get('/api/admin/ads').expect(401);
    await request(app).post('/api/admin/sponsors').send({ name: 'x' }).expect(401);
    await manager('get', '/api/admin/ads').expect(403);
    await manager('post', '/api/admin/ads', ad()).expect(403);
    await manager('get', '/api/admin/ads/analytics').expect(403);
    expect(await live()).toEqual({});
  });

  it('publishes automatically, or waits for Publish in manual mode', async () => {
    const auto = (await owner('post', '/api/admin/ads', ad()).expect(201)).body.data;
    expect(auto.status).toBe('published');
    const manual = (await owner('post', '/api/admin/ads', ad({ placement: 'stage-left', publishMode: 'manual', title: 'Left ad' })).expect(201)).body.data;
    expect(manual.status).toBe('draft');
    let p = await live();
    expect(p.banner.ads).toHaveLength(1);
    expect(p['stage-left']).toBeUndefined();
    expect(p.banner.ads[0]).toMatchObject({ title: 'Spring offer', linkUrl: 'https://sponsor.example.com/offer', sponsor: { name: 'Acme AI' } });
    await owner('post', `/api/admin/ads/${manual._id}/action`, { action: 'publish' }).expect(200);
    p = await live();
    expect(p['stage-left'].ads).toHaveLength(1);
    // Pausing one placement never touches another.
    await owner('post', `/api/admin/ads/${manual._id}/action`, { action: 'pause' }).expect(200);
    p = await live();
    expect(p['stage-left']).toBeUndefined();
    expect(p.banner.ads).toHaveLength(1);
  });

  it('respects start and expiry dates, priority and the active switch', async () => {
    const day = 86400000;
    const future = (await owner('post', '/api/admin/ads', ad({ placement: 'agenda', title: 'Later', startsAt: new Date(Date.now() + day).toISOString() })).expect(201)).body.data;
    const past = (await owner('post', '/api/admin/ads', ad({ placement: 'agenda', title: 'Ended', endsAt: new Date(Date.now() - day).toISOString() })).expect(201)).body.data;
    expect([future.state, past.state]).toEqual(['scheduled', 'expired']);
    expect((await live()).agenda).toBeUndefined();
    await owner('put', `/api/admin/ads/${future._id}`, ad({ placement: 'agenda', title: 'Now', startsAt: '', endsAt: '', priority: 5 })).expect(200);
    await owner('post', '/api/admin/ads', ad({ placement: 'agenda', title: 'Top', priority: 50 })).expect(201);
    expect((await live()).agenda.ads.map((a: any) => a.title)).toEqual(['Top', 'Now']);
    await owner('put', `/api/admin/ads/${future._id}`, ad({ placement: 'agenda', title: 'Now', active: false })).expect(200);
    expect((await live()).agenda.ads.map((a: any) => a.title)).toEqual(['Top']);
    await owner('put', `/api/admin/ads/${future._id}`, ad({ endsAt: '2020-01-01T00:00:00Z', startsAt: '2021-01-01T00:00:00Z' })).expect(422);
  });

  it('hides ads of a switched-off sponsor or placement, and refuses unsafe links', async () => {
    await owner('put', '/api/admin/ads/placements/banner', { rotationSec: 12, enabled: false }).expect(200);
    expect((await live()).banner).toBeUndefined();
    await owner('put', '/api/admin/ads/placements/banner', { rotationSec: 12, enabled: true }).expect(200);
    expect((await live()).banner.rotationSec).toBe(12);
    await owner('post', '/api/admin/ads', ad({ linkUrl: 'javascript:alert(1)' })).expect(422);
    await owner('post', '/api/admin/ads', ad({ video: 'https://x.example.com/page.html' })).expect(422);
    const other = (await owner('post', '/api/admin/sponsors', { name: 'Off Co', active: false, paymentStatus: 'paid' }).expect(201)).body.data._id;
    await owner('post', '/api/admin/ads', ad({ sponsorId: other, placement: 'footer' })).expect(201);
    expect((await live()).footer).toBeUndefined();
    await owner('delete', `/api/admin/sponsors/${sponsorId}`).expect(409);
  });

  it('accepts GIF creatives by their signature and refuses other files', async () => {
    const up = (buf: Buffer) => owner('post', '/api/admin/ads/media').attach('file', buf, 'a.bin');
    const r = (await up(gif).expect(201)).body.data;
    expect(r).toMatchObject({ type: 'image' });
    expect((await request(app).get(r.url).expect(200)).headers['content-type']).toBe('image/gif');
    await up(Buffer.from('<html>nope</html>')).expect(400);
  });

  it('counts impressions, clicks and video plays, and reports them', async () => {
    const id = (await live()).banner.ads[0].id as string;
    const send = (events: object[], v = viewer) => request(app).post('/api/ads/events').send({ viewer: v, events });
    await send([{ adId: id, type: 'impression' }, { adId: id, type: 'impression' }, { adId: id, type: 'click' }, { adId: id, type: 'video_start' }, { adId: id, type: 'video_complete' }]).expect(200);
    await send([{ adId: id, type: 'impression' }], 'ffffffffffffffff').expect(200);
    await send([{ adId: '0123456789abcdef01234567', type: 'impression' }]).expect(200); // unknown ads are ignored
    await send([{ adId: id, type: 'hack' }]).expect(422);
    const a = (await owner('get', '/api/admin/ads/analytics').expect(200)).body.data;
    const row = a.ads.find((x: any) => x.id === id);
    expect(row).toMatchObject({ impressions: 3, clicks: 1, uniqueViewers: 2, videoStarts: 1, videoCompletes: 1, completionRate: 100 });
    expect(row.ctr).toBeCloseTo(33.33, 1);
    expect(a.totals).toMatchObject({ impressions: 3, clicks: 1, uniqueViewers: 2, activeSponsors: 1 });
    expect(a.sponsors[0]).toMatchObject({ name: 'Acme AI', impressions: 3 });
    expect(a.placements.find((p: any) => p.key === 'banner')).toMatchObject({ impressions: 3 });
    const xlsx = await owner('get', '/api/admin/ads/report?format=xlsx').buffer(true).parse((res: any, cb: any) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); }).expect(200);
    expect(xlsx.body.subarray(0, 2).toString()).toBe('PK');
    const pdf = await owner('get', `/api/admin/ads/report?format=pdf&sponsorId=${sponsorId}`).buffer(true).parse((res: any, cb: any) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); }).expect(200);
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.body.toString('latin1')).toContain('Sponsor performance');
  });

  it('removes an ad together with its statistics', async () => {
    const mine = (await owner('get', '/api/admin/ads?placement=banner').expect(200)).body.data;
    await owner('delete', `/api/admin/ads/${mine[0]._id}`).expect(200);
    expect((await owner('get', '/api/admin/ads/analytics').expect(200)).body.data.totals.impressions).toBe(0);
  });
});

describe('sponsorship rules', () => {
  const sponsor = (over: object = {}) => ({ name: 'Rule Co', paymentStatus: 'pending', tier: 'media-partner', ...over });
  const slot = async (p: string) => (await live())[p];

  it('shows an ad only after payment is verified and its material is approved', async () => {
    const sp = (await owner('post', '/api/admin/sponsors', sponsor()).expect(201)).body.data;
    expect(sp.paymentVerifiedAt).toBeNull();
    const a = (await owner('post', '/api/admin/ads', ad({ sponsorId: sp._id, placement: 'partners', approval: 'pending', name: 'Gated' })).expect(201)).body.data;
    expect(a.state).toBe('awaiting-approval');
    expect(await slot('partners')).toBeUndefined();
    await owner('post', `/api/admin/ads/${a._id}/action`, { action: 'approve' }).expect(200);
    // Approved, but the sponsor has not paid.
    expect((await owner('get', '/api/admin/ads?placement=partners').expect(200)).body.data[0].state).toBe('awaiting-payment');
    expect(await slot('partners')).toBeUndefined();
    const paid = (await owner('put', `/api/admin/sponsors/${sp._id}`, sponsor({ paymentStatus: 'paid', paymentAmount: 49999 })).expect(200)).body.data;
    expect(paid.paymentVerifiedAt).toBeTruthy();
    expect((await slot('partners')).ads).toHaveLength(1);
    await owner('post', `/api/admin/ads/${a._id}/action`, { action: 'reject' }).expect(200);
    expect(await slot('partners')).toBeUndefined();
    await owner('put', `/api/admin/sponsors/${sp._id}`, sponsor({ paymentStatus: 'refunded' })).expect(200);
    expect((await owner('get', '/api/admin/sponsors').expect(200)).body.data.find((x: any) => x._id === sp._id).status).toBe('unpaid');
  });

  it('follows the sponsorship dates and the assigned placements', async () => {
    const day = 86400000;
    const sp = (await owner('post', '/api/admin/sponsors', sponsor({ name: 'Dated Co', paymentStatus: 'complimentary', startsAt: new Date(Date.now() + day).toISOString(), placements: ['footer'] })).expect(201)).body.data;
    await owner('post', '/api/admin/ads', ad({ sponsorId: sp._id, placement: 'banner' })).expect(422); // not an assigned placement
    const f = (await owner('post', '/api/admin/ads', ad({ sponsorId: sp._id, placement: 'footer' })).expect(201)).body.data;
    expect(f.state).toBe('sponsor-scheduled');
    expect((await slot('footer'))).toBeUndefined();
    await owner('put', `/api/admin/sponsors/${sp._id}`, sponsor({ name: 'Dated Co', paymentStatus: 'complimentary', placements: ['footer'] })).expect(200);
    expect((await slot('footer')).ads).toHaveLength(1);
    await owner('put', `/api/admin/sponsors/${sp._id}`, sponsor({ name: 'Dated Co', paymentStatus: 'complimentary', endsAt: new Date(Date.now() - day).toISOString(), startsAt: new Date(Date.now() - 2 * day).toISOString() })).expect(200);
    expect(await slot('footer')).toBeUndefined();
  });

  it('counts a paid, approved Sponsorship Pass booking as verified payment', async () => {
    const sp = (await owner('post', '/api/admin/sponsors', sponsor({ name: 'Pass Co', registrationRef: 'BYD-PASS-1' })).expect(201)).body.data;
    await owner('post', '/api/admin/ads', ad({ sponsorId: sp._id, placement: 'rooms', title: 'Pass sponsor' })).expect(201);
    expect(await slot('rooms')).toBeUndefined();
    await Registration.collection.insertOne({ registrationId: 'BYD-PASS-1', registrationStatus: 'approved', payment: { status: 'pending' } });
    expect(await slot('rooms')).toBeUndefined();
    await Registration.collection.updateOne({ registrationId: 'BYD-PASS-1' }, { $set: { 'payment.status': 'paid' } });
    expect((await slot('rooms')).ads[0].title).toBe('Pass sponsor');
  });

  it('manages categories, including custom ones', async () => {
    const list = (await owner('get', '/api/admin/sponsor-categories').expect(200)).body.data;
    expect(list.map((c: any) => c.name)).toEqual(expect.arrayContaining(['Title Sponsor', 'Presenting Partner', 'Diamond Partner', 'Technology Partner', 'Media Partner', 'Startup Ecosystem Partner', 'Awards Partner', 'Community Partner']));
    await owner('post', '/api/admin/sponsor-categories', { name: 'Education Partner' }).expect(201);
    await owner('post', '/api/admin/sponsor-categories', { name: 'education partner' }).expect(409);
    const sp = (await owner('post', '/api/admin/sponsors', sponsor({ name: 'Edu Co', tier: 'education-partner' })).expect(201)).body.data;
    await owner('post', '/api/admin/sponsors', sponsor({ tier: 'made-up' })).expect(422);
    await owner('delete', '/api/admin/sponsor-categories/education-partner').expect(409);
    await owner('delete', '/api/admin/sponsor-categories/title-sponsor').expect(400);
    await owner('delete', `/api/admin/sponsors/${sp._id}`).expect(200);
    await owner('delete', '/api/admin/sponsor-categories/education-partner').expect(200);
    await manager('post', '/api/admin/sponsor-categories', { name: 'Nope Partner' }).expect(403);
  });

  it('duplicates an ad as a draft, accepts approved video links and keeps a history', async () => {
    const orig = (await owner('post', '/api/admin/ads', ad({ placement: 'awards', name: 'Original', video: 'https://www.youtube.com/watch?v=abc123XYZ', format: 'external-video', muted: true })).expect(201)).body.data;
    expect(orig.format).toBe('external-video');
    await owner('post', '/api/admin/ads', ad({ placement: 'awards', video: 'https://evil.example.com/watch?v=1' })).expect(422);
    const copy = (await owner('post', `/api/admin/ads/${orig._id}/duplicate`).expect(201)).body.data;
    expect(copy).toMatchObject({ name: 'Original (copy)', status: 'draft', state: 'draft', video: orig.video });
    expect((await slot('awards')).ads).toHaveLength(1); // the copy is not live
    await owner('put', `/api/admin/ads/${orig._id}`, ad({ placement: 'awards', name: 'Original', video: orig.video, priority: 9 })).expect(200);
    const history = (await owner('get', '/api/admin/ads/history').expect(200)).body.data;
    expect(history.map((h: any) => h.action)).toEqual(expect.arrayContaining(['ad.create', 'ad.duplicate', 'ad.update', 'sponsor.create']));
    expect(history.find((h: any) => h.action === 'ad.update').detail.changed).toContain('priority');
    expect(history[0].admin).toBe('root@example.com');
    await manager('get', '/api/admin/ads/history').expect(403);
    const t = (await owner('get', '/api/admin/ads/analytics').expect(200)).body.data.totals;
    expect(t.totalSponsors).toBeGreaterThan(3);
    expect(typeof t.scheduledAds).toBe('number');
  });

  it('shows ads for Guest & Investor rooms as their own placement', async () => {
    await owner('post', '/api/admin/ads', ad({ placement: 'guest-rooms', title: 'Investor room sponsor' })).expect(201);
    expect((await slot('guest-rooms')).ads[0].title).toBe('Investor room sponsor');
  });
});

describe('homepage settings', () => {
  const settings = (over: object = {}) => ({
    hero: { kicker: 'BEYOND 2027', subKicker: 'VIRTUAL GLOBAL AI SUMMIT', line1: 'One Global Stage.', line2: 'Infinite Possibilities.', description: 'Hello', registerText: 'Register Now', registerUrl: '/register', exploreText: 'Explore Speakers', exploreUrl: '/#speakers', countdownLabel: 'Countdown to BEYOND 2027', animation: true, ...over },
    sections: [{ key: 'stage', visible: true }, { key: 'presenting', visible: false }],
  });
  it('has defaults, keeps drafts private and lists every section', async () => {
    const d = (await request(app).get('/api/homepage').expect(200)).body.data;
    expect(d.hero.line1).toBe('One Global Stage.');
    expect(d.sections.map((s: any) => s.key)[0]).toBe('presenting');
    await owner('put', '/api/admin/homepage', settings({ line1: 'Draft line' })).expect(200);
    expect((await request(app).get('/api/homepage')).body.data.hero.line1).toBe('One Global Stage.');
    await manager('put', '/api/admin/homepage', settings()).expect(403);
    await owner('put', '/api/admin/homepage', settings({ registerUrl: 'javascript:x' })).expect(422);
    await owner('put', '/api/admin/homepage?publish=true', settings({ line1: 'Published line' })).expect(200);
    const p = (await request(app).get('/api/homepage')).body.data;
    expect(p.hero.line1).toBe('Published line');
    expect(p.sections.slice(0, 2)).toEqual([{ key: 'stage', visible: true }, { key: 'presenting', visible: false }]);
    expect(p.sections).toHaveLength(13);
  });
});
