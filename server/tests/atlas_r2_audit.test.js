import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { config, corsOrigins, assertConfig, r2Enabled } from '../config/env.js';
import { signAccess, signMedia, verifyToken } from '../middleware/auth.js';
import { r2GetCors } from '../services/r2.js';
import { User } from '../models/User.js';
import { Course, Team } from '../models/Course.js';
import {
  Video,
  Quiz,
  QuizAttempt,
  VideoProgress,
  StudyMaterial,
  Certificate,
  Assignment,
  AssignmentSubmission,
} from '../models/Learning.js';
import { LiveClass, Attendance, Conversation, Message, Notification, ActivityLog } from '../models/Comms.js';

describe('MongoDB Atlas & Cloudflare R2 Integration Audit', () => {
  const savedR2 = { ...config.r2 };
  const savedClientUrl = config.clientUrl;
  const savedIsProd = config.isProd;
  const savedJwt = config.jwtSecret;

  afterEach(() => {
    Object.assign(config.r2, savedR2);
    config.clientUrl = savedClientUrl;
    config.isProd = savedIsProd;
    config.jwtSecret = savedJwt;
    jest.restoreAllMocks();
  });

  test('all 17 Mongoose models are registered with valid schemas and metadata-only fileSub', () => {
    const models = [
      User, Course, Team,
      Video, Quiz, QuizAttempt, VideoProgress, StudyMaterial, Certificate, Assignment, AssignmentSubmission,
      LiveClass, Attendance, Conversation, Message, Notification, ActivityLog,
    ];
    for (const M of models) {
      expect(M.modelName).toBeTruthy();
      expect(mongoose.models[M.modelName]).toBe(M);
    }

    // Verify fileSub stores metadata & R2 object keys only (no Buffer fields)
    const videoFilePaths = Object.keys(Video.schema.paths).filter((p) => p.startsWith('file.'));
    expect(videoFilePaths).toEqual(
      expect.arrayContaining(['file.provider', 'file.key', 'file.url', 'file.originalName', 'file.mime', 'file.size'])
    );
    expect(Video.schema.path('file.provider').options.enum).toEqual(['local', 'cloudinary', 'r2']);
  });

  test('JWT access and media tokens sign and verify user identity and role', () => {
    config.jwtSecret = 'audit-test-secret-minimum-32-characters-long';
    const fakeUser = { _id: new mongoose.Types.ObjectId(), role: 'trainer' };

    const access = signAccess(fakeUser);
    const decodedAccess = verifyToken(access, 'access');
    expect(decodedAccess.id).toBe(String(fakeUser._id));
    expect(decodedAccess.role).toBe('trainer');
    expect(decodedAccess.typ).toBe('access');

    const media = signMedia(fakeUser);
    const decodedMedia = verifyToken(media, 'media');
    expect(decodedMedia.id).toBe(String(fakeUser._id));
    expect(decodedMedia.typ).toBe('media');
  });

  test('corsOrigins supports localhost:5173, localhost:3000 in dev and configured production origins', () => {
    config.isProd = false;
    const devOrigins = corsOrigins();
    const regexOrigin = devOrigins.find((o) => o instanceof RegExp);
    expect(regexOrigin).toBeInstanceOf(RegExp);
    expect(regexOrigin.test('http://localhost:5173')).toBe(true);
    expect(regexOrigin.test('http://localhost:3000')).toBe(true);

    config.isProd = true;
    config.clientUrl = 'https://lms.example.com, https://admin.example.com/';
    const prodOrigins = corsOrigins();
    expect(prodOrigins).toContain('https://lms.example.com');
    expect(prodOrigins).toContain('https://admin.example.com');
  });

  test('r2GetCors treats HTTP 403 AccessDenied as token scope limitation, not broken R2', async () => {
    Object.assign(config.r2, {
      accountId: 'acc123',
      accessKeyId: 'key123',
      secretAccessKey: 'sec123',
      bucketName: 'eco-friendly-storage',
      endpoint: 'https://acc123.r2.cloudflarestorage.com',
      region: 'auto',
    });
    expect(r2Enabled()).toBe(true);

    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('<Error><Code>AccessDenied</Code></Error>', { status: 403 })
    );

    const cors = await r2GetCors();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(cors.ok).toBe(true);
    expect(cors.status).toBe(403);
    expect(cors.permissionDenied).toBe(true);
  });

  test('assertConfig validates required env vars in production', () => {
    config.isProd = true;
    config.jwtSecret = 'short';
    expect(() => assertConfig()).toThrow(/JWT_SECRET/);

    config.jwtSecret = 'strong-production-jwt-secret-at-least-32-chars';
    expect(() => assertConfig()).not.toThrow();
  });
});
