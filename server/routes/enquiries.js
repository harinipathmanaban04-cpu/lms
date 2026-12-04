import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { asyncHandler, validate, ApiError } from '../utils/http.js';
import { config } from '../config/env.js';
import { isDbReady } from '../config/db.js';
import { Enquiry } from '../models/Enquiry.js';
import {
  appendEnrollmentToSheet,
  classifyGoogleSheetsError,
  getEnquiryDiagnostics,
  getGoogleSheetsConfigStatus,
} from '../services/googleSheets.js';

const router = Router();

const DUPLICATE_WINDOW_MS = 3 * 60 * 1000;
const recentEnquiries = new Map();
const inFlightEnquiries = new Set();

export function clearRecentEnquiries() {
  recentEnquiries.clear();
  inFlightEnquiries.clear();
}

function getDuplicateKey({ email, courseTrack, programDuration }) {
  return [
    String(email || '').trim().toLowerCase(),
    String(courseTrack || '').trim().toLowerCase(),
    String(programDuration || '').trim().toLowerCase(),
  ].join('|');
}

function pruneExpiredEnquiries(now = Date.now()) {
  for (const [key, ts] of recentEnquiries.entries()) {
    if (now - ts > DUPLICATE_WINDOW_MS) {
      recentEnquiries.delete(key);
    }
  }
}

const enquiryLimiter = createRateLimiter('enquiries', {
  windowMs: 15 * 60 * 1000,
  limit: config.isTest ? 10000 : 30,
  message: { message: 'Too many enquiries submitted. Please wait a few minutes and try again.' },
});

const enquirySchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
  phone: z
    .string()
    .trim()
    .min(6, 'Valid phone number is required')
    .max(30)
    .regex(/^[0-9+()\-\s]+$/, 'Phone may only contain digits, spaces, + - ( )'),
  email: z.string().trim().email('Valid email address is required').max(160),
  programDuration: z.string().trim().min(2, 'Program duration is required').max(100),
  courseTrack: z.string().trim().min(2, 'Course track is required').max(160),
  message: z.string().trim().max(2000).optional().default(''),
});

router.post(
  '/',
  enquiryLimiter,
  validate(enquirySchema),
  asyncHandler(async (req, res) => {
    const sheetsStatus = getGoogleSheetsConfigStatus();
    const dbReady = isDbReady();

    const now = Date.now();
    pruneExpiredEnquiries(now);
    const dedupKey = getDuplicateKey(req.body);
    if (recentEnquiries.has(dedupKey) || inFlightEnquiries.has(dedupKey)) {
      throw new ApiError(
        409,
        'We already received your enquiry for this course a moment ago. Please wait a few minutes before submitting again.',
        'DUPLICATE_ENQUIRY'
      );
    }

    inFlightEnquiries.add(dedupKey);
    const enquiryId = `ENQ-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const date = new Date().toISOString();
    let dbDoc = null;
    let saved;

    try {
      if (dbReady) {
        try {
          dbDoc = await Enquiry.create({
            enquiryId,
            fullName: req.body.fullName,
            phone: req.body.phone,
            email: req.body.email,
            programDuration: req.body.programDuration,
            courseTrack: req.body.courseTrack,
            message: req.body.message,
            status: 'New',
            storageTarget: 'mongodb',
            sheetsSyncStatus: 'pending',
          });
        } catch (dbErr) {
          console.warn('[enquiries] MongoDB pre-save failed:', dbErr?.message || dbErr);
        }
      }

      if (!sheetsStatus.configured) {
        console.error(`[enquiries] Google Sheets storage unavailable: ${sheetsStatus.reason}`);
        if (dbDoc) {
          try {
            dbDoc.sheetsSyncStatus = 'failed';
            dbDoc.sheetsSyncError = sheetsStatus.reason;
            await dbDoc.save();
          } catch (saveErr) {
            console.warn('[enquiries] Failed to update MongoDB sync error:', saveErr?.message || saveErr);
          }
        }
        throw new ApiError(
          503,
          'Enquiry service is temporarily unavailable. Please try again shortly or contact us via WhatsApp.',
          'SHEETS_NOT_CONFIGURED'
        );
      }

      try {
        saved = await appendEnrollmentToSheet({
          enquiryId,
          date,
          ...req.body,
        });
        console.info(`[enquiries] Saved ${saved.enquiryId} (${req.body.courseTrack}) to ${saved.updatedRange}`);
      } catch (err) {
        const classified = classifyGoogleSheetsError(err);
        console.error('[enquiries] Failed to append enquiry to Google Sheets:', {
          enquiryId,
          category: classified.category,
          code: classified.code,
          googleStatus: classified.googleStatus,
          message: classified.message,
        });
        if (dbDoc) {
          try {
            dbDoc.sheetsSyncStatus = 'failed';
            dbDoc.sheetsSyncError = classified.message;
            await dbDoc.save();
          } catch (saveErr) {
            console.warn('[enquiries] Failed to update MongoDB sync error:', saveErr?.message || saveErr);
          }
        }
        throw new ApiError(
          classified.httpStatus,
          'Could not save your enquiry right now. Please try again or contact us via WhatsApp.',
          classified.code
        );
      }

      if (dbDoc) {
        try {
          dbDoc.storageTarget = 'both';
          dbDoc.sheetsSyncStatus = 'synced';
          dbDoc.sheetsSyncError = '';
          dbDoc.sheetsSyncedAt = new Date();
          dbDoc.updatedRange = saved.updatedRange || '';
          await dbDoc.save();
        } catch (dbErr) {
          console.warn('[enquiries] Google Sheets saved, but MongoDB sync status update failed:', dbErr?.message || dbErr);
        }
      }

      recentEnquiries.set(dedupKey, now);
    } finally {
      inFlightEnquiries.delete(dedupKey);
    }

    const enquiry = {
      enquiryId: saved.enquiryId,
      date: saved.date,
      fullName: req.body.fullName,
      phone: req.body.phone,
      email: req.body.email,
      programDuration: req.body.programDuration,
      courseTrack: req.body.courseTrack,
      message: req.body.message,
      status: saved.status,
    };

    res.status(201).json({
      ok: true,
      message: 'Your enquiry has been received and saved. Our admissions team will contact you shortly.',
      enquiry,
    });
  })
);

router.get(
  '/health',
  authenticate,
  requireRole('admin'),
  asyncHandler(async (_req, res) => {
    const status = await getEnquiryDiagnostics({
      dbStatus: isDbReady() ? 'connected' : 'disconnected',
    });
    res.json(status);
  })
);

export default router;
