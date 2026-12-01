import { jest } from '@jest/globals';
import { formatIST, istDateKey, istDayStart, istDayEnd, istDateRange } from '../utils/datetime.js';
import { fmtDate, fmtTime, fmtDateTime, istDateKey as clientIstDateKey, istDayStart as clientIstDayStart, istDayEnd as clientIstDayEnd } from '../../client/src/utils/format.js';
import { REPORTS } from '../services/reports.js';
import { ActivityLog, Conversation, Notification } from '../models/Comms.js';

describe('Centralized IST (Asia/Kolkata) Date/Time Utilities', () => {
  test('formats UTC ISO timestamps in Asia/Kolkata without double conversion', () => {
    // 2026-12-01T08:40:00.000Z is 02:10 pm IST on 01 Dec 2026
    const utcMorning = new Date('2026-12-01T08:40:00.000Z');
    const backendStr = formatIST(utcMorning);
    const frontendStr = fmtDateTime(utcMorning);

    expect(backendStr).toMatch(/01 Dec 2026/i);
    expect(backendStr.toLowerCase()).toContain('02:10 pm');
    expect(frontendStr.toLowerCase()).toContain('2:10 pm');
    expect(fmtTime(utcMorning).toLowerCase()).toContain('2:10 pm');
    expect(fmtDate(utcMorning)).toMatch(/1 Dec 2026/i);
  });

  test('handles UTC-to-IST midnight rollover accurately', () => {
    // 2026-12-01T20:00:00.000Z is 2026-12-02 01:30 am IST
    const utcNight = new Date('2026-12-01T20:00:00.000Z');
    expect(istDateKey(utcNight)).toBe('2026-12-02');
    expect(clientIstDateKey(utcNight)).toBe('2026-12-02');
    expect(formatIST(utcNight)).toMatch(/02 Dec 2026/i);
    expect(formatIST(utcNight).toLowerCase()).toContain('01:30 am');
  });

  test('builds exact IST day boundaries as UTC Dates for MongoDB queries', () => {
    const start = istDayStart('2026-12-01');
    const end = istDayEnd('2026-12-01');
    expect(start.toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(end.toISOString()).toBe('2026-12-01T18:29:59.999Z');

    expect(clientIstDayStart('2026-12-01').toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(clientIstDayEnd('2026-12-01').toISOString()).toBe('2026-12-01T18:29:59.999Z');

    const range = istDateRange({ from: '2026-12-01', to: '2026-12-01' }, 'at');
    expect(range.at.$gte.toISOString()).toBe('2026-11-30T18:30:00.000Z');
    expect(range.at.$lte.toISOString()).toBe('2026-12-01T18:29:59.999Z');
  });

  test('handles null/invalid dates safely', () => {
    expect(formatIST(null)).toBe('');
    expect(formatIST('not-a-date')).toBe('');
    expect(fmtDate(null)).toBe('—');
    expect(fmtTime(undefined)).toBe('—');
    expect(fmtDateTime('invalid')).toBe('—');
  });
});

describe('Reports & Audit Log Chronological Sorting & Deduplication', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('REPORTS.activity formats timestamps in IST and preserves sort order', async () => {
    const logs = [
      { _id: '1', userName: 'Admin', role: 'admin', module: 'auth', action: 'login', detail: 'Signed in', status: 'success', at: new Date('2026-12-01T08:40:00.000Z') },
      { _id: '2', userName: 'Trainer', role: 'trainer', module: 'videos', action: 'video_upload', detail: 'Uploaded', status: 'success', at: new Date('2026-12-01T06:05:00.000Z') },
    ];
    const chain = {
      sort: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(logs),
    };
    jest.spyOn(ActivityLog, 'find').mockReturnValue(chain);

    const report = await REPORTS.activity({});
    expect(report.rows).toHaveLength(2);
    expect(report.rows[0].date.toLowerCase()).toContain('02:10 pm');
    expect(report.rows[1].date.toLowerCase()).toContain('11:35 am');
  });

  test('REPORTS.communications sorts chronologically by timestamp rather than formatted string', async () => {
    jest.spyOn(Notification, 'aggregate').mockResolvedValue([
      { _id: { batchId: 'b1', title: 'Older', type: 'general', audience: 'all' }, sentCount: 5, readCount: 2, sentAt: new Date('2026-11-30T10:00:00.000Z') },
      { _id: { batchId: 'b2', title: 'Newer', type: 'general', audience: 'all' }, sentCount: 3, readCount: 1, sentAt: new Date('2026-12-01T03:00:00.000Z') },
    ]);
    const convChain = {
      populate: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([]),
    };
    jest.spyOn(Conversation, 'find').mockReturnValue(convChain);

    const report = await REPORTS.communications({});
    expect(report.rows[0].subject).toBe('Newer');
    expect(report.rows[1].subject).toBe('Older');
  });
});
