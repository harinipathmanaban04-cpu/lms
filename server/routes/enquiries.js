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
  getGoogleSheetsConfigStatus,
  verifySpreadsheetAccess,
} from '../services/googleSheets.js';

const router = Router();

const DUPLICATE_WINDOW_MS = 3 * 60 * 1000;
const recentEnquiries = new Map();

export function clearRecentEnquiries() {
  recentEnquiries.clear();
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

    if (!sheetsStatus.configured && !dbReady) {
      console.error(`[enquiries] Enquiry storage unavailable: Google Sheets (${sheetsStatus.reason}) and MongoDB disconnected`);
      throw new ApiError(503, 'Enquiry service is temporarily unavailable. Please try again shortly.');
    }

    const now = Date.now();
    pruneExpiredEnquiries(now);
    const dedupKey = getDuplicateKey(req.body);
    if (recentEnquiries.has(dedupKey)) {
      throw new ApiError(
        409,
        'We already received your enquiry for this course a moment ago. Please wait a few minutes before submitting again.',
        'DUPLICATE_ENQUIRY'
      );
    }

    let saved;
    if (sheetsStatus.configured) {
      try {
        saved = await appendEnrollmentToSheet(req.body);
        console.info(`[enquiries] Saved ${saved.enquiryId} (${req.body.courseTrack}) to ${saved.updatedRange}`);
      } catch (err) {
        console.error('[enquiries] Failed to append enquiry to Google Sheets:', err?.message || err);
        throw new ApiError(502, 'Could not save your enquiry right now. Please try again or contact us via WhatsApp.');
      }

      if (dbReady) {
        try {
          await Enquiry.create({
            enquiryId: saved.enquiryId,
            fullName: req.body.fullName,
            phone: req.body.phone,
            email: req.body.email,
            programDuration: req.body.programDuration,
            courseTrack: req.body.courseTrack,
            message: req.body.message,
            status: saved.status,
            storageTarget: 'both',
            updatedRange: saved.updatedRange || '',
          });
        } catch (dbErr) {
          console.warn('[enquiries] Google Sheets saved, but MongoDB mirror failed:', dbErr?.message || dbErr);
        }
      }
    } else {
      const enquiryId = `ENQ-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const date = new Date().toISOString();
      const status = 'New';
      try {
        await Enquiry.create({
          enquiryId,
          fullName: req.body.fullName,
          phone: req.body.phone,
          email: req.body.email,
          programDuration: req.body.programDuration,
          courseTrack: req.body.courseTrack,
          message: req.body.message,
          status,
          storageTarget: 'mongodb',
        });
        saved = { ok: true, enquiryId, date, status, updatedRange: 'mongodb:enquiries' };
        console.info(
          `[enquiries] Saved ${saved.enquiryId} (${req.body.courseTrack}) to MongoDB (Google Sheets not configured: ${sheetsStatus.reason})`
        );
      } catch (dbErr) {
        console.error('[enquiries] Failed to save enquiry to MongoDB:', dbErr?.message || dbErr);
        throw new ApiError(502, 'Could not save your enquiry right now. Please try again or contact us via WhatsApp.');
      }
    }

    recentEnquiries.set(dedupKey, now);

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
    const status = await verifySpreadsheetAccess();
    res.json(status);
  })
);

export default router;
