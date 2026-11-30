import dns from 'node:dns';
import mongoose from 'mongoose';
import { config } from './env.js';

mongoose.set('strictQuery', true);

// Prefer IPv4 on dual-stack Windows/ISP networks where broken IPv6 routes cause Atlas timeouts.
try {
  dns.setDefaultResultOrder('ipv4first');
} catch {
  // Older Node builds without setDefaultResultOrder
}

const PUBLIC_DNS_FALLBACKS = ['1.1.1.1', '8.8.8.8', '1.0.0.1', '8.8.4.4'];
let connectPromise = null;

/** Safely redact credentials from a MongoDB URI before logging. */
export function redactMongoUri(uri = '') {
  return String(uri).replace(/(mongodb(?:\+srv)?:\/\/)([^@/]+)@/i, '$1***:***@');
}

function extractSrvHost(uri = '') {
  if (!String(uri).startsWith('mongodb+srv://')) return null;
  try {
    return new URL(uri).hostname || null;
  } catch {
    const m = String(uri).match(/^mongodb\+srv:\/\/(?:[^@/]+@)?([^/?]+)/i);
    return m ? m[1] : null;
  }
}

async function resolveSrvWithTimeout(resolver, srvName, timeoutMs = 3500) {
  let timer;
  try {
    return await Promise.race([
      resolver.resolveSrv(srvName),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error(`querySrv ETIMEOUT ${srvName}`);
          err.code = 'ETIMEOUT';
          reject(err);
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Adaptive SRV DNS resolution for MongoDB Atlas:
 * 1. Try the OS/system default DNS first (avoids ETIMEOUT when port 53 to 8.8.8.8 is blocked).
 * 2. If system DNS fails to resolve _mongodb._tcp.<host>, switch to public DNS (1.1.1.1 / 8.8.8.8) and retry.
 * 3. If SRV DNS is completely blocked on the current network and MONGODB_STANDARD_URI is configured,
 *    fall back to the standard mongodb:// seed-list URI automatically.
 */
export async function resolveMongoUriWithDnsFallback(
  uri = config.mongoUri,
  {
    standardUri = config.mongoStandardUri,
    dnsModule = dns,
    timeoutMs = 3500,
  } = {}
) {
  const host = extractSrvHost(uri);
  if (!host) return { uri, mode: 'direct' };

  const srvName = `_mongodb._tcp.${host}`;
  try {
    await resolveSrvWithTimeout(dnsModule.promises, srvName, timeoutMs);
    return { uri, mode: 'srv-system' };
  } catch (sysErr) {
    const prevServers = typeof dnsModule.getServers === 'function' ? dnsModule.getServers() : [];
    try {
      dnsModule.setServers(PUBLIC_DNS_FALLBACKS);
      await resolveSrvWithTimeout(dnsModule.promises, srvName, timeoutMs);
      console.warn(`System DNS failed for ${srvName} (${sysErr.code || sysErr.message}); using public DNS fallback (1.1.1.1 / 8.8.8.8).`);
      return { uri, mode: 'srv-public-dns' };
    } catch (pubErr) {
      if (prevServers.length && typeof dnsModule.setServers === 'function') {
        try { dnsModule.setServers(prevServers); } catch { /* ignore */ }
      }
      if (standardUri && standardUri.startsWith('mongodb://')) {
        console.warn(`SRV DNS unavailable for ${srvName} (${pubErr.code || pubErr.message}); falling back to MONGODB_STANDARD_URI.`);
        return { uri: standardUri, mode: 'standard-uri-fallback' };
      }
      const err = new Error(
        `MongoDB Atlas SRV DNS lookup failed for ${srvName} (${pubErr.code || pubErr.message}). ` +
        `Your current network/DNS is blocking SRV queries. Either switch DNS/network or set MONGODB_STANDARD_URI (standard mongodb:// connection string from Atlas) in server/.env.`
      );
      err.code = pubErr.code || 'ETIMEOUT';
      throw err;
    }
  }
}

// Connection lifecycle event handlers
mongoose.connection.on('connected', () => {
  console.log('MongoDB connected successfully');
});

mongoose.connection.on('reconnected', () => {
  console.log('MongoDB reconnected successfully');
});

mongoose.connection.on('error', (err) => {
  console.error('MongoDB connection error:', err?.message || err);
});

mongoose.connection.on('disconnected', () => {
  console.warn('MongoDB disconnected');
});

export const isDbReady = () => mongoose.connection.readyState === 1;

export async function connectDB(uri = config.mongoUri, { retries = config.isTest ? 0 : 2, standardUri = config.mongoStandardUri } = {}) {
  if (mongoose.connection.readyState === 1) return mongoose.connection;
  if (connectPromise) return connectPromise;

  connectPromise = (async () => {
    const resolved = await resolveMongoUriWithDnsFallback(uri, { standardUri });
    const opts = {
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      heartbeatFrequencyMS: 10000,
      family: 4,
      maxPoolSize: 20,
    };
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        await mongoose.connect(resolved.uri, opts);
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
  })();

  try {
    return await connectPromise;
  } finally {
    connectPromise = null;
  }
}

export const disconnectDB = () => mongoose.disconnect();
