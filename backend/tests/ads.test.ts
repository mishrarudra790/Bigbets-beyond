import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { connectDb } from '../src/config/db';
import { Admin, Sponsor } from '../src/models';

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
  // A company saved before sponsor management was removed: its ads keep their name and logo, whatever its payment state.
  sponsorId = (await Sponsor.create({ name: 'Acme AI', website: 'https://acme.example.com', logo: '/api/uploads/0123456789abcdef01234567' })).id;
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});

describe('advertisements', () => {
  it('are managed by the Super Admin only', async () => {
    await request(app).get('/api/admin/ads').expect(401);
    await request(app).post('/api/admin/ads').send({ placement: 'banner' }).expect(401);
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

  it('hides ads of a switched-off placement, and refuses unsafe links', async () => {
    await owner('put', '/api/admin/ads/placements/banner', { rotationSec: 12, enabled: false }).expect(200);
    expect((await live()).banner).toBeUndefined();
    await owner('put', '/api/admin/ads/placements/banner', { rotationSec: 12, enabled: true }).expect(200);
    expect((await live()).banner.rotationSec).toBe(12);
    await owner('post', '/api/admin/ads', ad({ linkUrl: 'javascript:alert(1)' })).expect(422);
    await owner('post', '/api/admin/ads', ad({ video: 'https://x.example.com/page.html' })).expect(422);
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
    expect(a.totals).toMatchObject({ impressions: 3, clicks: 1, uniqueViewers: 2 });
    expect(a.placements.find((p: any) => p.key === 'banner')).toMatchObject({ impressions: 3 });
    const xlsx = await owner('get', '/api/admin/ads/report?format=xlsx').buffer(true).parse((res: any, cb: any) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); }).expect(200);
    expect(xlsx.body.subarray(0, 2).toString()).toBe('PK');
    const pdf = await owner('get', '/api/admin/ads/report?format=pdf').buffer(true).parse((res: any, cb: any) => { const c: Buffer[] = []; res.on('data', (d: Buffer) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))); }).expect(200);
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.body.toString('latin1')).toContain('Placement performance');
  });

  it('removes an ad together with its statistics', async () => {
    const mine = (await owner('get', '/api/admin/ads?placement=banner').expect(200)).body.data;
    await owner('delete', `/api/admin/ads/${mine[0]._id}`).expect(200);
    expect((await owner('get', '/api/admin/ads/analytics').expect(200)).body.data.totals.impressions).toBe(0);
  });
});

describe('saving an ad is enough to put it on the website', () => {
  const slot = async (p: string) => (await live())[p];
  const gifPath = '/api/uploads/aaaaaaaaaaaaaaaaaaaaaaaa';

  it('takes a banner in the left and right Main Stage areas with no sponsor, payment or approval', async () => {
    for (const placement of ['stage-left', 'stage-right']) {
      const saved = (await owner('post', '/api/admin/ads', ad({ placement, sponsorId: null, title: '', linkUrl: '', buttonText: '', image: gifPath })).expect(201)).body.data;
      expect(saved.state).toBe('live');
      expect((await slot(placement)).ads.at(-1)).toMatchObject({ image: gifPath });
    }
  });

  it('uses the uploaded picture as the logo, and the name typed with it', async () => {
    await owner('post', '/api/admin/ads', ad({ placement: 'partners', sponsorId: null, name: 'Beta Co', image: gifPath, linkUrl: 'https://beta.example.com' })).expect(201);
    expect((await slot('partners')).ads[0]).toMatchObject({ linkUrl: 'https://beta.example.com', sponsor: { name: 'Beta Co', logo: gifPath } });
  });

  it('keeps showing ads made earlier with a company, using that company\'s logo', async () => {
    await owner('post', '/api/admin/ads', ad({ placement: 'footer', linkUrl: '' })).expect(201);
    expect((await slot('footer')).ads[0]).toMatchObject({ linkUrl: 'https://acme.example.com', sponsor: { name: 'Acme AI', logo: '/api/uploads/0123456789abcdef01234567' } });
  });

  it('shows a blank side panel only while a side is empty and the admin allows it', async () => {
    const blank = async () => (await request(app).get('/api/ads').expect(200)).body.data.blank;
    const set = (body: object) => owner('put', '/api/admin/ads/placements/stage-right', { rotationSec: 8, ...body }).expect(200);
    const ads = (await owner('get', '/api/admin/ads').expect(200)).body.data.filter((a: any) => a.placement === 'stage-right');
    for (const a of ads) await owner('delete', `/api/admin/ads/${a._id}`).expect(200);
    expect(await blank()).toContain('stage-right');
    await set({ enabled: true, showBlank: false });
    expect(await blank()).not.toContain('stage-right');
    await set({ enabled: false, showBlank: true });
    expect(await blank()).not.toContain('stage-right');
    await set({ enabled: true, showBlank: true });
    await owner('post', '/api/admin/ads', ad({ placement: 'stage-right', sponsorId: null })).expect(201);
    expect(await blank()).not.toContain('stage-right');
  });

  it('no longer has sponsorship management', async () => {
    await owner('get', '/api/admin/sponsors').expect(404);
    await owner('post', '/api/admin/sponsors', { name: 'x' }).expect(404);
    await owner('get', '/api/admin/sponsor-categories').expect(404);
  });

  it('duplicates an ad as a draft, accepts approved video links and keeps a history', async () => {
    const orig = (await owner('post', '/api/admin/ads', ad({ placement: 'awards', name: 'Original', video: 'https://www.youtube.com/watch?v=abc123XYZ', format: 'external-video' })).expect(201)).body.data;
    expect(orig.format).toBe('external-video');
    await owner('post', '/api/admin/ads', ad({ placement: 'awards', video: 'https://evil.example.com/watch?v=1' })).expect(422);
    const copy = (await owner('post', `/api/admin/ads/${orig._id}/duplicate`).expect(201)).body.data;
    expect(copy).toMatchObject({ name: 'Original (copy)', status: 'draft', state: 'draft' });
    expect((await slot('awards')).ads).toHaveLength(1);
    await owner('put', `/api/admin/ads/${orig._id}`, ad({ placement: 'awards', name: 'Original', video: orig.video, priority: 9 })).expect(200);
    const history = (await owner('get', '/api/admin/ads/history').expect(200)).body.data;
    expect(history.map((h: any) => h.action)).toEqual(expect.arrayContaining(['ad.create', 'ad.duplicate', 'ad.update']));
    await manager('get', '/api/admin/ads/history').expect(403);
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

describe('3D venue switch', () => {
  const shown = async () => (await request(app).get('/api/homepage').expect(200)).body.data.venue3d;
  it('is on until the Super Admin closes it, and leaves the rest of the homepage alone', async () => {
    expect(await shown()).toBe(true);
    const before = (await request(app).get('/api/homepage')).body.data;
    const off = (await owner('put', '/api/admin/venue', { enabled: false }).expect(200)).body.data;
    expect(off.enabled).toBe(false);
    expect(off.changedAt).toBeTruthy();
    expect((await request(app).get('/api/homepage')).body.data).toEqual({ ...before, venue3d: false });
    // Saving the homepage wording does not switch it back on.
    await owner('put', '/api/admin/homepage?publish=true', { hero: before.hero, sections: before.sections }).expect(200);
    expect(await shown()).toBe(false);
    await owner('put', '/api/admin/venue', { enabled: true }).expect(200);
    expect(await shown()).toBe(true);
  });
  it('can be used by the Super Admin only', async () => {
    await request(app).get('/api/admin/venue').expect(401);
    await manager('get', '/api/admin/venue').expect(403);
    await manager('put', '/api/admin/venue', { enabled: false }).expect(403);
    await owner('put', '/api/admin/venue', { enabled: 'no' }).expect(422);
    expect(await shown()).toBe(true);
  });
});
