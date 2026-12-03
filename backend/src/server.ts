import { createApp } from './app';
import { connectDb } from './config/db';
import { env } from './config/env';
import { startScheduler } from './services/scheduler';

async function main() {
  await connectDb();
  startScheduler();
  createApp().listen(env.PORT, () => console.log(`API listening on port ${env.PORT} (${env.NODE_ENV})`));
}

main().catch((err) => {
  console.error('Failed to start', err);
  process.exit(1);
});
