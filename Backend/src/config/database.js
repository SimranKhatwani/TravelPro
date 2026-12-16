import dns from 'node:dns';
import mongoose from 'mongoose';

function cleanUri(rawUri) {
  if (!rawUri) return '';
  return String(rawUri).trim().replace(/^['"]|['"]$/g, '');
}

function ensureSrvDnsResolution(uri) {
  if (!uri.startsWith('mongodb+srv://')) return;

  const customServers = process.env.DNS_SERVERS
    ? process.env.DNS_SERVERS.split(',').map((s) => s.trim()).filter(Boolean)
    : null;

  if (customServers && customServers.length > 0) {
    dns.setServers(customServers);
    return;
  }

  const currentServers = dns.getServers();
  const onlyLoopback =
    currentServers.length === 0 ||
    currentServers.every((s) => s === '127.0.0.1' || s === '::1');

  if (onlyLoopback) {
    // Fallback to public resolvers when c-ares only sees a loopback DNS entry on Windows
    dns.setServers(['8.8.8.8', '1.1.1.1']);
  }
}

function resolveDbName(uri) {
  if (process.env.MONGODB_DB_NAME) {
    return process.env.MONGODB_DB_NAME.trim();
  }
  try {
    const parsed = new URL(uri);
    const pathDb = parsed.pathname.replace(/^\//, '').trim();
    return pathDb || 'travelpro_rbac';
  } catch {
    return 'travelpro_rbac';
  }
}

let listenersAttached = false;

function attachConnectionListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('error', (err) => {
    console.error('MongoDB connection error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    if (process.env.NODE_ENV !== 'test') {
      console.warn('MongoDB disconnected');
    }
  });
}

/**
 * Connect to MongoDB (Atlas SRV or local) using Mongoose.
 * @param {string} [uri]
 * @returns {Promise<typeof mongoose>}
 */
export async function connectDatabase(uri = process.env.MONGODB_URI || process.env.MONGO_URI) {
  const normalizedUri = cleanUri(uri);
  if (!normalizedUri) {
    throw new Error('MONGODB_URI environment variable is required');
  }

  mongoose.set('strictQuery', true);
  ensureSrvDnsResolution(normalizedUri);
  attachConnectionListeners();

  const dbName = resolveDbName(normalizedUri);
  return mongoose.connect(normalizedUri, {
    dbName,
    serverSelectionTimeoutMS: 10000,
    socketTimeoutMS: 45000,
  });
}

/**
 * Gracefully close the active MongoDB connection.
 */
export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
