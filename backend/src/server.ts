import { createApp } from './app';
import { connectDb } from './config/db';
import { env } from './config/env';
import { startScheduler } from './services/scheduler';
import { backfillTicketCodes } from './services/security';

async function main() {
  await connectDb();
  startScheduler();
  // Existing confirmed bookings get their ticket IDs in the background; it never blocks startup and can safely repeat.
  backfillTicketCodes().then((n) => n && console.log(`Issued ticket IDs to ${n} existing bookings`), (err) => console.error('Ticket ID backfill failed', err));
  createApp().listen(env.PORT, () => console.log(`API listening on port ${env.PORT} (${env.NODE_ENV})`));
}

main().catch((err) => {
  console.error('Failed to start', err);
  process.exit(1);
});
