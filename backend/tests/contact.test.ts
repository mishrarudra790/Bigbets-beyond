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
const password = 'Admin-pass-12345';

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await connectDb(db.getUri('contact'));
  await Admin.create({ name: 'Boss', email: 'boss@example.test', role: 'manager', passwordHash: await bcrypt.hash(password, 4) });
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await db?.stop(); });

const ask = async (subject: string) => (await request(app).post('/api/contact').send({ name: 'Asha', email: 'asha@example.test', subject, message: 'A question long enough', reply: 'forged' }).expect(201)).body.data;
const mine = async (...items: { id: string; key: string }[]) => (await request(app).post('/api/contact/replies').send({ items }).expect(200)).body.data;

describe('contact replies', () => {
  it('shows each asker only their own questions, with the replies the admin writes', async () => {
    const one = await ask('First');
    const two = await ask('Second');
    expect((await mine(one, two)).map((q: any) => [q.subject, q.reply])).toEqual([['Second', ''], ['First', '']]);
    expect(await mine({ id: one.id, key: two.key })).toEqual([]);

    await request(app).post(`/api/admin/messages/${one.id}/reply`).send({ reply: 'Hello' }).expect(401);
    const agent = request.agent(app);
    const csrf = (await agent.post('/api/auth/login').send({ email: 'boss@example.test', password }).expect(200)).body.data.csrfToken;
    await agent.post(`/api/admin/messages/${one.id}/reply`).send({ reply: 'Hello' }).expect(403);
    await agent.post(`/api/admin/messages/${one.id}/reply`).set('X-CSRF-Token', csrf).send({ reply: 'Yes, you can.' }).expect(200);

    const [only] = await mine(one);
    expect(only.reply).toBe('Yes, you can.');
    expect(only).not.toHaveProperty('email');
    const inbox = (await agent.get('/api/admin/activity').expect(200)).body.data.messages;
    expect(JSON.stringify(inbox)).not.toContain('replyKey');
  });
});
