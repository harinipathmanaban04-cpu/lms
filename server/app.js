import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { config, corsOrigins, cloudinaryEnabled, r2Enabled } from './config/env.js';
import { isDbReady } from './config/db.js';
import { notFound, errorHandler } from './middleware/error.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { PUBLIC_DIR } from './services/storage.js';
import { geminiConfigured } from './services/gemini.js';

import auth from './routes/auth.js';
import profile from './routes/profile.js';
import adminAccounts from './routes/adminAccounts.js';
import adminOrg from './routes/adminOrg.js';
import { trainerVideos, adminVideos, streamRouter } from './routes/videos.js';
import quizzes from './routes/quizzes.js';
import trainer from './routes/trainer.js';
import student from './routes/student.js';
import materials from './routes/materials.js';
import live from './routes/live.js';
import chat, { adminChat } from './routes/chat.js';
import notifications, { adminNotifications } from './routes/notifications.js';
import certificates from './routes/certificates.js';
import adminMonitor from './routes/adminMonitor.js';
import { trainerAssignments, studentAssignments, adminAssignments, assignmentFilesRouter } from './routes/assignments.js';
import storageRouter from './routes/storage.js';
import enquiries from './routes/enquiries.js';
import specialUpload from './routes/specialUpload.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  const corsOptions = {
    origin: corsOrigins(),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    optionsSuccessStatus: 204,
  };
  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(express.json({ limit: '1mb' }));
  app.use(
    '/api',
    createRateLimiter('api', {
      windowMs: 60 * 1000,
      limit: config.isTest ? 100000 : 600,
      message: { message: 'Too many requests, please slow down.' },
    })
  );

  // Only public images (avatars, course covers) are served statically; everything else goes through authorised routes.
  app.use('/uploads/public', express.static(PUBLIC_DIR, { maxAge: '7d', index: false, dotfiles: 'deny' }));

  // Avoid noisy 404s when browsers automatically probe /favicon.ico on the API origin
  app.get('/favicon.ico', (_req, res) => res.status(204).end());

  app.get('/api/health', (_req, res) =>
    res.json({
      ok: true,
      db: isDbReady() ? 'connected' : 'disconnected',
      gemini: geminiConfigured(),
      cloudStorage: r2Enabled() ? 'r2' : cloudinaryEnabled() ? 'cloudinary' : 'local',
    })
  );
  app.use('/api/auth', auth);
  app.use('/api/profile', profile);
  app.use('/api/admin/users', adminAccounts);
  app.use('/api/admin/videos', adminVideos);
  app.use('/api/admin/chat', adminChat);
  app.use('/api/admin/notifications', adminNotifications);
  app.use('/api/admin/assignments', adminAssignments);
  app.use('/api/admin', adminMonitor);
  app.use('/api/admin', adminOrg);
  app.use('/api/videos', streamRouter);
  app.use('/api/assignments', assignmentFilesRouter);
  app.use('/api/trainer/videos', trainerVideos);
  app.use('/api/trainer/quizzes', quizzes);
  app.use('/api/trainer/assignments', trainerAssignments);
  app.use('/api/trainer', trainer);
  app.use('/api/student/assignments', studentAssignments);
  app.use('/api/student', student);
  app.use('/api/materials', materials);
  app.use('/api/live', live);
  app.use('/api/chat', chat);
  app.use('/api/notifications', notifications);
  app.use('/api/certificates', certificates);
  app.use('/api/storage', storageRouter);
  app.use('/api/enquiries', enquiries);
  app.use('/api/special-upload', specialUpload);

  // Optional single-process deployment: serve the built React app and fall back to index.html for client routes.
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'client', 'dist');
  if (process.env.SERVE_CLIENT === 'true' && fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api|uploads|socket\.io).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
