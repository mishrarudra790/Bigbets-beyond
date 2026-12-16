import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { connectDb } from '../src/config/db';
import { Admin } from '../src/models';

let db: MongoMemoryReplSet;
const app = createApp();
const pw = 'Admin-pass-12345';

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await connectDb(db.getUri('test'));
  const passwordHash = await bcrypt.hash(pw, 4);
  await Admin.create([{ name: 'M', email: 'm@example.com', passwordHash, role: 'manager' }, { name: 'V', email: 'v@example.com', passwordHash, role: 'viewer' }]);
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});

const signIn = async (email: string) => {
  const agent = request.agent(app);
  const csrf = (await agent.post('/api/auth/login').send({ email, password: pw }).expect(200)).body.data.csrfToken;
  return (body: object) => agent.put('/api/partners').set('X-CSRF-Token', csrf).send(body);
};
const partners = async () => (await request(app).get('/api/event').expect(200)).body.data.partners;

describe('partners and sponsors', () => {
  it('starts with the two original cards', async () => {
    expect((await partners()).map((p: any) => p.name)).toEqual(['ABTalksOnAI', 'ABTech']);
  });

  it('can be changed by a manager only, and bad links are refused', async () => {
    const body = { partners: [{ name: 'BigBets.ai', category: 'Organizer', description: '', logo: '', website: 'https://bigbets.ai' }] };
    await request(app).put('/api/partners').send(body).expect(401);
    await (await signIn('v@example.com'))(body).expect(403);
    const save = await signIn('m@example.com');
    await save({ partners: [{ name: 'X', category: 'Sponsor', website: 'javascript:alert(1)' }] }).expect(422);
    await save(body).expect(200);
    expect((await partners()).map((p: any) => p.name)).toEqual(['BigBets.ai']);
    await save({ partners: [] }).expect(200);
    expect(await partners()).toEqual([]);
  });
});
