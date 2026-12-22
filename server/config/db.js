import mongoose from 'mongoose';
import dns from 'dns';

const connectDB = async () => {
  const mongoUri = process.env.MONGO_URI?.trim();
  if (!mongoUri) {
    console.error('Database connection error: MONGO_URI environment variable is not set.');
    return;
  }

  try {
    const conn = await mongoose.connect(mongoUri);
    console.log(`MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    const isDnsError =
      error?.code === 'ENOTFOUND' ||
      error?.code === 'EREFUSED' ||
      String(error?.message || '').includes('querySrv');

    if (isDnsError) {
      try {
        dns.setServers(['1.1.1.1', '8.8.8.8']);
        const conn = await mongoose.connect(mongoUri);
        console.log(`MongoDB Connected (fallback DNS): ${conn.connection.host}`);
        return;
      } catch (retryError) {
        console.error(`Database connection error: ${retryError.message}`);
        return;
      }
    }

    console.error(`Database connection error: ${error.message}`);
  }
};

export default connectDB;


