// Puts a backup made by backup-db into an EMPTY database. It refuses to touch a database that already holds anything.
//   npm run restore-db -- <backup folder> <mongodb address of the empty database>
import fs from 'fs';
import path from 'path';
import readline from 'readline';
import mongoose from 'mongoose';

async function main() {
  const [folder, uri] = process.argv.slice(2);
  if (!folder || !uri) throw new Error('Usage: npm run restore-db -- <backup folder> <address of an empty database>');
  const { EJSON } = mongoose.mongo.BSON;
  const { documents } = JSON.parse(fs.readFileSync(path.join(folder, 'summary.json'), 'utf8')) as { documents: Record<string, number> };
  await mongoose.connect(uri, { autoCreate: false, autoIndex: false });
  const db = mongoose.connection.db!;
  for (const { name } of await db.listCollections().toArray()) {
    if (!name.startsWith('system.') && (await db.collection(name).findOne())) throw new Error(`"${db.databaseName}" already holds data in "${name}". Restore into an empty database.`);
  }
  for (const [name, expected] of Object.entries(documents)) {
    let batch: any[] = [];
    const flush = async () => { if (batch.length) await db.collection(name).insertMany(batch); batch = []; };
    for await (const line of readline.createInterface({ input: fs.createReadStream(path.join(folder, `${name}.jsonl`)) })) {
      if (line) batch.push(EJSON.parse(line, { relaxed: false }));
      if (batch.length >= 200) await flush();
    }
    await flush();
    for (const { v: _v, ...index } of JSON.parse(fs.readFileSync(path.join(folder, `${name}.indexes.json`), 'utf8'))) {
      const { key, ...options } = index;
      if (options.name !== '_id_') await db.collection(name).createIndex(key, options);
    }
    const found = await db.collection(name).countDocuments();
    if (found !== expected) throw new Error(`${name}: ${found} of ${expected} documents restored`);
  }
  console.log(`Restored ${Object.keys(documents).length} collections into "${db.databaseName}"`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Restore failed:', err.message);
  process.exit(1);
});
