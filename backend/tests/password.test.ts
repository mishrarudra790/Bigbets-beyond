import crypto from 'crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { connectDb } from '../src/config/db';
import { Account, EmailLog } from '../src/models';
import { flushMail } from '../src/services/email';

let db: MongoMemoryReplSet;
const app = createApp();
const post = (url: string, body: object) => request(app).post(`/api/registrations/${url}`).send(body);
const sha = (t: string) => crypto.createHash('sha256').update(t).digest('hex');
const email = 'meera@example.com';
const account = () => Account.findOne({ email }).select('+resetHash +resetExpires +passwordHash');
const mails = async () => { await flushMail(); return EmailLog.find({ type: 'password_reset' }).sort({ createdAt: 1 }).lean(); };

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await connectDb(db.getUri());
  await Account.create({ email, passwordHash: 'x'.repeat(60) });
}, 120_000);
afterAll(async () => { await flushMail(); await mongoose.disconnect(); await db.stop(); });

describe('forgot password', () => {
  it('answers the same for every address, and writes only to a registered one', async () => {
    const unknown = (await post('forgot-password', { email: 'nobody@example.com' }).expect(200)).body.data;
    const known = (await post('forgot-password', { email }).expect(200)).body.data;
    expect(known).toEqual(unknown);
    expect(known.message).toContain('If an account exists with this email address');
    await post('forgot-password', { email: 'not-an-email' }).expect(422);
    expect((await mails()).map((m) => [m.to, m.subject])).toEqual([[email, 'Reset Your ABTalksOnAI Password']]);
    expect(await Account.exists({ email: 'nobody@example.com' })).toBeNull();
  });

  it('keeps a hashed link for 30 minutes and does not send a second one straight away', async () => {
    const doc = (await account())!;
    expect(doc.resetHash).toMatch(/^[a-f0-9]{64}$/);
    const minutes = (doc.resetExpires!.getTime() - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(29);
    expect(minutes).toBeLessThanOrEqual(30);
    await post('forgot-password', { email }).expect(200);
    expect((await account())!.resetHash).toBe(doc.resetHash);
    expect(await mails()).toHaveLength(1);
  });

  it('checks the link, changes the password once, and says so by email', async () => {
    const token = 'c'.repeat(64);
    const check = async () => (await post('reset-password/check', { token }).expect(200)).body.data.valid;
    await Account.updateOne({ email }, { resetHash: sha(token), resetExpires: new Date(Date.now() - 1000) });
    expect(await check()).toBe(false);
    const expired = await post('reset-password', { token, password: 'Brand-new-pass-1' }).expect(400);
    expect(expired.body.error.message).toBe('This password reset link is invalid or has expired. Please request a new link.');
    await Account.updateOne({ email }, { resetExpires: new Date(Date.now() + 60_000) });
    expect(await check()).toBe(true);
    await post('reset-password', { token, password: 'short' }).expect(422);
    await post('reset-password', { token, password: 'Brand-new-pass-1' }).expect(200);
    expect(await check()).toBe(false);
    await post('reset-password', { token, password: 'Brand-new-pass-2' }).expect(400);
    await post('login', { email, password: 'Brand-new-pass-1' }).expect(200);
    expect((await mails()).map((m) => m.subject)).toContain('Your ABTalksOnAI password was changed');
  });
});
