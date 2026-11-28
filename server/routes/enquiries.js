import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler, validate, ApiError } from '../utils/http.js';
import { config } from '../config/env.js';
import {
  appendEnrollmentToSheet,
  googleSheetsConfigured,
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

const enquiryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.isTest ? 10000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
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
    if (!googleSheetsConfigured()) {
      console.error('[enquiries] Google Sheets integration is not configured');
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
    try {
      saved = await appendEnrollmentToSheet(req.body);
      recentEnquiries.set(dedupKey, now);
      console.info(`[enquiries] Saved ${saved.enquiryId} (${req.body.courseTrack}) to ${saved.updatedRange}`);
    } catch (err) {
      console.error('[enquiries] Failed to append enquiry to Google Sheets:', err?.message || err);
      throw new ApiError(502, 'Could not save your enquiry right now. Please try again or contact us via WhatsApp.');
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
    const status = await verifySpreadsheetAccess();
    res.json(status);
  })
);

export default router;
