import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { connectDb } from '../src/config/db';
import { Admin, EventSettings, Session } from '../src/models';
import { inZone } from '../src/services/email';

let db: MongoMemoryReplSet;
const app = createApp();
const pw = 'Admin-pass-12345';

async function login(role: 'superadmin' | 'manager') {
  await Admin.create({ name: role, email: `${role}@example.com`, passwordHash: await bcrypt.hash(pw, 4), role });
  const agent = request.agent(app);
  const csrf = (await agent.post('/api/auth/login').send({ email: `${role}@example.com`, password: pw }).expect(200)).body.data.csrfToken;
  return { agent, csrf };
}

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDb(db.getUri('test'));
  // Settings and a session as they were saved before time zones existed.
  await EventSettings.collection.insertOne({ key: 'main', name: 'Summit', published: true, startTime: new Date('2027-01-23T04:30:00Z'), endTime: new Date('2027-01-23T12:30:00Z') });
  await Session.create({ title: 'Keynote', category: 'Keynote', startTime: new Date('2027-01-23T05:00:00Z'), endTime: new Date('2027-01-23T06:00:00Z') });
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});

const event = async () => (await request(app).get('/api/event').expect(200)).body.data;
const firstSession = async () => (await request(app).get('/api/agenda').expect(200)).body.data[0];

describe('event date and time', () => {
  it('moves the old default date to 30 January 2027 once, with its sessions', async () => {
    const e = await event();
    expect(e).toMatchObject({ startTime: '2027-01-30T04:30:00.000Z', endTime: '2027-01-30T12:30:00.000Z', timeZone: 'Asia/Kolkata' });
    expect(Math.abs(new Date(e.serverTime).getTime() - Date.now())).toBeLessThan(5000);
    expect((await firstSession()).startTime).toBe('2027-01-30T05:00:00.000Z');
  });

  it('lets only the super admin change it, moving sessions when asked', async () => {
    const manager = await login('manager');
    const owner = await login('superadmin');
    const next = { startTime: '2027-02-06T15:00:00.000Z', endTime: '2027-02-06T23:00:00.000Z', timeZone: 'America/New_York', moveSessions: true };
    await request(app).put('/api/admin/event-time').send(next).expect(401);
    await manager.agent.put('/api/admin/event-time').set('X-CSRF-Token', manager.csrf).send(next).expect(403);
    await owner.agent.put('/api/admin/event-time').set('X-CSRF-Token', owner.csrf).send({ ...next, timeZone: 'Mars/Base' }).expect(422);
    await owner.agent.put('/api/admin/event-time').set('X-CSRF-Token', owner.csrf).send({ ...next, endTime: next.startTime }).expect(422);
    await owner.agent.put('/api/admin/event-time').set('X-CSRF-Token', owner.csrf).send(next).expect(200);
    expect(await event()).toMatchObject({ startTime: next.startTime, timeZone: next.timeZone });
    expect((await firstSession()).startTime).toBe('2027-02-06T15:30:00.000Z');

    // The details form still works for a manager, without and only without a time change.
    const details = { name: 'Summit', tagline: 'Tag', organizers: 'Org', about: 'About', published: true };
    await manager.agent.put('/api/event').set('X-CSRF-Token', manager.csrf).send(details).expect(200);
    await manager.agent.put('/api/event').set('X-CSRF-Token', manager.csrf).send({ ...details, startTime: '2027-03-01T10:00:00Z', endTime: '2027-03-01T11:00:00Z' }).expect(403);
    expect((await event()).startTime).toBe(next.startTime);
  });

  it('quotes the event zone and UTC in emails, across a date line', () => {
    expect(inZone(new Date('2027-01-30T20:00:00Z'), 'Asia/Kolkata')).toMatch(/31 January 2027.*01:30 IST \(.*30 January 2027.*20:00 UTC\)/);
  });
});
