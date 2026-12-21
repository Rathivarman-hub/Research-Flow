import dotenv from 'dotenv';
import dns from 'dns';
import mongoose from 'mongoose';
import path from 'path';
import { fileURLToPath } from 'url';
import LearningModule from '../models/LearningModule.js';
import learningModules from './learningContent.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const isClearMode = process.argv.includes('--clear');

const run = async () => {
  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    console.error('FATAL: MONGO_URI is not set in server/.env');
    process.exitCode = 1;
    return;
  }

  try {
    // Match server/config/db.js DNS setting so mongodb+srv:// resolves on networks blocking local SRV lookups
    dns.setServers(['1.1.1.1']);
    await mongoose.connect(mongoUri);
    console.log('Connected to MongoDB.');

    if (isClearMode) {
      const result = await LearningModule.deleteMany({});
      console.log(`Cleared ${result.deletedCount} learning module(s).`);
      return;
    }

    let created = 0;
    let updated = 0;

    for (const mod of learningModules) {
      const existing = await LearningModule.findOne({ slug: mod.slug }).select('_id');
      await LearningModule.findOneAndUpdate(
        { slug: mod.slug },
        { $set: mod },
        { upsert: true, new: true, runValidators: true }
      );
      if (existing) {
        updated += 1;
      } else {
        created += 1;
      }
    }

    console.log(
      `Learning modules seed complete: ${created} created, ${updated} updated (${learningModules.length} total).`
    );
  } catch (err) {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
};

run();
