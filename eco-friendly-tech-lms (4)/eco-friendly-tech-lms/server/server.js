import http from 'http';
import { config, assertConfig } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { createApp } from './app.js';
import { initSockets } from './sockets/index.js';
import { ensureAdmin } from './utils/ensureAdmin.js';
import { recoverStaleQuizJobs } from './services/quizJob.js';

// Catch unhandled rejections and exceptions
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection at:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception thrown:', err);
});

assertConfig();
await connectDB();
await ensureAdmin();
await recoverStaleQuizJobs();
const server = http.createServer(createApp());
initSockets(server);
server.listen(config.port, () => console.log(`LMS API + Socket.IO listening on http://localhost:${config.port}`));

const shutdown = async (signal) => {
  console.log(`Received ${signal}, gracefully shutting down LMS API...`);
  server.close(async () => {
    try {
      await disconnectDB();
      console.log('MongoDB connection closed.');
    } catch (err) {
      console.error('Error disconnecting MongoDB:', err);
    }
    process.exit(0);
  });
};

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => shutdown(sig));
}
