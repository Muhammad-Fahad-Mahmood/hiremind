import mongoose from 'mongoose';
import { config } from './config.js';
import { logger } from './lib/logger.js';

mongoose.set('strictQuery', true);

export async function connectDb(uri = config.MONGODB_URI) {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  logger.info({ db: mongoose.connection.name }, 'MongoDB connected');
  return mongoose.connection;
}
export const disconnectDb = () => mongoose.disconnect();
export const dbStatus = () => (mongoose.connection.readyState === 1 ? 'up' : 'down');
