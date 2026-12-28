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
  // Newer models: their unique indexes (for example one active admission session per ticket) are built here, from the first request on.
  // A leftover index from an earlier version must never stop the site from starting, so a problem is reported rather than fatal.
  const newer = [models.Sponsor, models.SponsorCategory, models.Ad, models.AdSettings, models.AdStat, models.AdViewer, models.SiteConfig, models.MainStage, models.EventSession, models.SecurityEvent, models.EventMode, models.TempEvent, models.TempRegistration, models.Account];
  for (const model of newer) {
    try {
      await model.createCollection();
      await model.init();
    } catch (err) {
      console.error(`Index setup for ${model.modelName} needs attention:`, (err as Error).message);
    }
  }
}
