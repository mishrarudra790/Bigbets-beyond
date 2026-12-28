// Copies every collection of the database in MONGODB_URI to a folder of files. It only reads: nothing in the database is changed.
//   npm run backup-db              → backups/<database>-<time>/ next to the backend folder
//   npm run backup-db -- <folder>  → that folder
// To put a copy back, see "Event Mode: backup and rollback" in docs/EVENT_MODE.md.
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { env } from '../src/config/env';

async function main() {
  const { EJSON } = mongoose.mongo.BSON;
  await mongoose.connect(env.MONGODB_URI, { autoCreate: false, autoIndex: false });
  const db = mongoose.connection.db!;
  const folder = path.resolve(process.argv[2] ?? path.join(__dirname, '..', '..', 'backups', `${db.databaseName}-${new Date().toISOString().replace(/[:.]/g, '-')}`));
  if (fs.existsSync(folder) && fs.readdirSync(folder).length) throw new Error('The backup folder is not empty. Choose a new one.');
  fs.mkdirSync(folder, { recursive: true });
  const summary: Record<string, number> = {};
  for (const { name, type } of await db.listCollections().toArray()) {
    if (type === 'view' || name.startsWith('system.')) continue;
    // One document per line, with the exact database types kept (ids, dates, pictures).
    const out = fs.createWriteStream(path.join(folder, `${name}.jsonl`));
    let count = 0;
    for await (const doc of db.collection(name).find()) {
      if (!out.write(`${EJSON.stringify(doc, { relaxed: false })}\n`)) await new Promise<void>((r) => out.once('drain', () => r()));
      count++;
    }
    await new Promise<void>((done, failed) => out.end((err?: Error | null) => (err ? failed(err) : done())));
    const indexes = await db.collection(name).indexes();
    fs.writeFileSync(path.join(folder, `${name}.indexes.json`), JSON.stringify(indexes, null, 2));
    if (count !== (await db.collection(name).countDocuments())) console.warn(`${name} changed while it was being copied`);
    summary[name] = count;
  }
  fs.writeFileSync(path.join(folder, 'summary.json'), JSON.stringify({ database: db.databaseName, takenAt: new Date(), documents: summary }, null, 2));
  console.log(`Backup of "${db.databaseName}" written to ${folder}`);
  console.table(summary);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Backup failed:', err.message);
  process.exit(1);
});
