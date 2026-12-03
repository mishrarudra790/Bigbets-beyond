// Local MongoDB (single-node replica set, needed for transactions).
// Development only. Use MongoDB Atlas in production.
import fs from 'fs';
import os from 'os';
import path from 'path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

async function main() {
  // Kept outside the project: cloud-synced folders such as OneDrive lock database files.
  const dbPath = process.env.DEV_DB_PATH || path.join(process.env.LOCALAPPDATA || os.homedir(), 'ai-summit-2027', 'mongo-data');
  fs.mkdirSync(dbPath, { recursive: true });
  const set = await MongoMemoryReplSet.create({
    replSet: { name: 'rs0', count: 1, storageEngine: 'wiredTiger' },
    instanceOpts: [{ port: 27018, dbPath, launchTimeout: 90_000 }],
  });
  console.log(`MongoDB ready: ${set.getUri('ai_summit')}\nPress Ctrl+C to stop.`);
  const stop = async () => {
    await set.stop({ doCleanup: false });
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
