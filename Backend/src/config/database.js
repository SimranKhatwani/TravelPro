import mongoose from 'mongoose';

/**
 * Connect to MongoDB using Mongoose.
 * @param {string} [uri]
 * @returns {Promise<typeof mongoose>}
 */
export async function connectDatabase(uri = process.env.MONGODB_URI) {
  if (!uri) {
    throw new Error('MONGODB_URI environment variable is required');
  }

  mongoose.set('strictQuery', true);
  return mongoose.connect(uri);
}

/**
 * Gracefully close the active MongoDB connection.
 */
export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
