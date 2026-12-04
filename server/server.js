import dns from 'node:dns';
import net from 'node:net';
import http from 'http';

try { dns.setDefaultResultOrder('ipv4first'); } catch {}
try { if (typeof net.setDefaultAutoSelectFamily === 'function') net.setDefaultAutoSelectFamily(false); } catch {}
import { config, assertConfig } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { createApp } from './app.js';
import { initSockets } from './sockets/index.js';
import { ensureAdmin } from './utils/ensureAdmin.js';
import { recoverStaleQuizJobs } from './services/quizJob.js';
import { startLiveClassScheduler, stopLiveClassScheduler } from './services/liveScheduler.js';
import { getGoogleSheetsConfigStatus } from './services/googleSheets.js';

// Catch unhandled rejections and exceptions (logged for diagnostics).
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection at:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception thrown:', err);
});

try {
  assertConfig();
  await connectDB();
  await ensureAdmin();
  await recoverStaleQuizJobs();
  startLiveClassScheduler();
} catch (err) {
  console.error('Backend startup failed:', err?.message || err);
  process.exit(1);
}

const app = createApp();
const server = http.createServer(app);
const io = initSockets(server);

// Handle HTTP server errors explicitly instead of letting them bubble up as
// uncaught exceptions (e.g. EADDRINUSE when another backend is already running).
server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(
      `\nPort ${config.port} is already in use (EADDRINUSE).\n` +
        'Another backend instance (or an unrelated process) is listening on this port.\n' +
        'Identify the conflicting process:\n' +
        '  Windows:  netstat -ano | findstr :' + config.port + '   then  tasklist /FI "PID eq <PID>"\n' +
        '  macOS/Linux:  lsof -i :' + config.port + '  or  ss -ltnp | grep :' + config.port + '\n' +
        'Stop it (Windows):  taskkill /PID <PID> /F\n' +
        'Stop it (macOS/Linux):  kill <PID>\n' +
        'Do NOT start a second backend while one is already running. Re-run after freeing the port.\n'
    );
    process.exit(1);
  }
  console.error('HTTP server error:', err);
  process.exit(1);
});

server.listen(config.port,'0.0.0.0', () => {
  console.log(`LMS API + Socket.IO listening on http://localhost:${config.port}`);
  const sheetsStatus = getGoogleSheetsConfigStatus();
  if (sheetsStatus.configured) {
    console.log(`[enquiries] Google Sheets configured (spreadsheetId=${config.googleSheets.spreadsheetId}, tab=${config.googleSheets.sheetTab}, source=${sheetsStatus.source})`);
  } else {
    console.warn(`[enquiries] Google Sheets NOT configured: ${sheetsStatus.reason}`);
  }
});

let shuttingDown = false;
const shutdown = (signal, { restart = false } = {}) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}, gracefully shutting down LMS API...`);

  try {
    stopLiveClassScheduler();
    if (io) io.close();
  } catch (err) {
    console.error('Error closing Socket.IO:', err);
  }

  // Stop accepting new connections and release the port.
  server.close(async () => {
    try {
      await disconnectDB();
      console.log('MongoDB connection closed.');
    } catch (err) {
      console.error('Error disconnecting MongoDB:', err);
    }
    if (restart) {
      // Let nodemon know it can restart the process.
      process.kill(process.pid, 'SIGUSR2');
    } else {
      process.exit(0);
    }
  });

  // Force-close lingering keep-alive / socket connections so the port is released
  // promptly (important for nodemon restarts).
  setTimeout(() => {
    try {
      server.closeAllConnections?.();
    } catch (err) {
      console.error('Error force-closing connections:', err);
    }
  }, 250);

  // Hard fallback in case graceful close hangs.
  setTimeout(() => {
    console.error('Forced shutdown after timeout.');
    process.exit(restart ? 0 : 1);
  }, 5000).unref();
};

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => shutdown(sig));
}

// nodemon sends SIGUSR2 on file changes; handle it for a clean restart.
process.on('SIGUSR2', () => shutdown('SIGUSR2', { restart: true }));
