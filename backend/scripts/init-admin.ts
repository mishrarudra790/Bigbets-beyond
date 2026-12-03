// Creates (or resets) the first super administrator from environment variables.
//   ADMIN_EMAIL=... ADMIN_PASSWORD=... ADMIN_NAME=... npm run init-admin
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { connectDb } from '../src/config/db';
import { Admin } from '../src/models';
import { adminUserSchema } from '../src/validators';

async function main() {
  const data = adminUserSchema.parse({
    name: process.env.ADMIN_NAME || 'Summit Admin',
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
    role: 'superadmin',
  });
  await connectDb();
  const passwordHash = await bcrypt.hash(data.password, 12);
  await Admin.findOneAndUpdate(
    { email: data.email },
    { $set: { name: data.name, passwordHash, role: data.role }, $inc: { tokenVersion: 1 } },
    { upsert: true },
  );
  console.log(`Super admin ready: ${data.email}`);
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error('Could not create admin. Set ADMIN_EMAIL and ADMIN_PASSWORD (10+ characters).\n', e.message);
  process.exit(1);
});
