import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { config, assertConfig, r2Enabled } from '../config/env.js';
import { connectDB, disconnectDB, isDbReady } from '../config/db.js';
import {
  r2HealthCheck,
  r2GetCors,
  r2PutObject,
  r2HeadObject,
  r2PresignGet,
  r2DeleteObject,
} from '../services/r2.js';
import { User } from '../models/User.js';
import { Course } from '../models/Course.js';
import { Video, StudyMaterial, Assignment, Certificate } from '../models/Learning.js';

async function main() {
  const report = {
    env: {},
    mongodb: {},
    r2: {},
  };

  assertConfig();
  report.env = {
    ok: true,
    mongoIsAtlas: config.mongoUri.startsWith('mongodb+srv://'),
    r2Enabled: r2Enabled(),
    bucket: config.r2.bucketName,
    region: config.r2.region,
  };

  // 1. MongoDB Atlas live verification (non-destructive)
  await connectDB();
  report.mongodb.connected = isDbReady();
  report.mongodb.collections = {
    users: await User.countDocuments(),
    courses: await Course.countDocuments(),
    videos: await Video.countDocuments(),
    materials: await StudyMaterial.countDocuments(),
    assignments: await Assignment.countDocuments(),
    certificates: await Certificate.countDocuments(),
  };

  const AuditSchema = new mongoose.Schema({ tag: String, createdAt: Date }, { collection: '_audit_checks' });
  const AuditModel = mongoose.models._AuditCheck || mongoose.model('_AuditCheck', AuditSchema);
  const tag = `audit-${crypto.randomUUID()}`;
  const doc = await AuditModel.create({ tag, createdAt: new Date() });
  const found = await AuditModel.findById(doc._id).lean();
  await AuditModel.deleteOne({ _id: doc._id });
  const afterDel = await AuditModel.findById(doc._id).lean();
  report.mongodb.crudRoundtrip = Boolean(found?.tag === tag && !afterDel);
  await disconnectDB();

  // 2. Cloudflare R2 live verification (temp object only)
  const health = await r2HealthCheck();
  const cors = await r2GetCors();
  const key = `lms/_audit/verify-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.txt`;
  const payload = `atlas-r2-audit-${Date.now()}`;

  const putRes = await r2PutObject({
    key,
    buffer: Buffer.from(payload, 'utf8'),
    contentType: 'text/plain',
    originalName: 'audit.txt',
  });
  const headRes = await r2HeadObject(key);
  const presignedUrl = r2PresignGet(key, { download: true, originalName: 'audit.txt' });
  const getRes = await fetch(presignedUrl);
  const downloaded = await getRes.text();
  await r2DeleteObject(key);
  const headAfterDelete = await r2HeadObject(key);

  report.r2 = {
    health,
    cors,
    putOk: Boolean(putRes?.key === key),
    headOk: Boolean(headRes?.exists && headRes.size === Buffer.byteLength(payload)),
    presignGetOk: Boolean(getRes.ok && downloaded === payload),
    deleteConfirmed: Boolean(headAfterDelete?.exists === false),
  };

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error('AUDIT_LIVE_ERROR:', err?.message || err);
  process.exitCode = 1;
});
