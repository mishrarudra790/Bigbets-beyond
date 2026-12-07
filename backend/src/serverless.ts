// Entry point for Vercel, where there is no long-running server (see server.ts for that).
import type { IncomingMessage, ServerResponse } from 'http';
import { createApp } from './app';
import { connectDb } from './config/db';

const app = createApp();
// Kept between requests while the function instance stays warm.
let ready: Promise<void> | null = null;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    await (ready ??= connectDb());
  } catch (err) {
    ready = null; // try again on the next request
    console.error('Database connection failed', err);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ success: false, error: { code: 'UNAVAILABLE', message: 'The service is temporarily unavailable. Please try again.' } }));
    return;
  }
  app(req as any, res as any);
}
