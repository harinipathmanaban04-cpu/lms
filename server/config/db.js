import mongoose from 'mongoose';
import { config } from './env.js';

mongoose.set('strictQuery', true);

// Connection lifecycle event handlers
mongoose.connection.on('connected', () => {
  console.log('MongoDB connected successfully');
});

mongoose.connection.on('error', (err) => {
  console.error('MongoDB connection error:', err?.message || err);
});

mongoose.connection.on('disconnected', () => {
  console.warn('MongoDB disconnected');
});

export const isDbReady = () => mongoose.connection.readyState === 1;

export async function connectDB(uri = config.mongoUri, { retries = config.isTest ? 0 : 3 } = {}) {
  const opts = {
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
    maxPoolSize: 20,
  };
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      await mongoose.connect(uri, opts);
      return mongoose.connection;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        const delayMs = 1500 * (attempt + 1);
        console.warn(`MongoDB connection attempt ${attempt + 1} failed (${err.message}); retrying in ${delayMs}ms...`);
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }
  }
  throw lastErr;
}

export const disconnectDB = () => mongoose.disconnect();
