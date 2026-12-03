import mongoose from 'mongoose';
import { env } from './env';
import * as models from '../models';

export async function connectDb(uri = env.MONGODB_URI) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);
  // Collections and indexes must exist before they are used inside transactions.
  for (const model of Object.values(models.all)) {
    await model.createCollection();
    await model.init();
  }
}
