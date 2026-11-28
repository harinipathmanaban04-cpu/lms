import { User } from '../models/User.js';
import { Certificate } from '../models/Learning.js';
import { generateCertificatePdfBuffer, fmtCertDate } from '../services/certificatePdf.js';

describe('Certificate generation, schemas, and training start date', () => {
  test('User and Certificate schemas define firstLoginAt, trainingStartDate, and edit audit fields', () => {
    expect(User.schema.path('firstLoginAt')).toBeDefined();
    expect(User.schema.path('firstLoginCaptured')).toBeDefined();
    expect(Certificate.schema.path('trainingStartDate')).toBeDefined();
    expect(Certificate.schema.path('editedBy')).toBeDefined();
    expect(Certificate.schema.path('lastEditedAt')).toBeDefined();
  });

  test('generateCertificatePdfBuffer renders A4 landscape PDF with original assets and training period', async () => {
    const start = new Date('2026-10-01T09:00:00Z');
    const comp = new Date('2026-11-27T15:30:00Z');
    const issue = new Date('2026-11-27T16:00:00Z');

    const buf = await generateCertificatePdfBuffer({
      studentName: 'Priya Sharma',
      courseName: 'Full Stack Development',
      trainingStartDate: start,
      completionDate: comp,
      issueDate: issue,
      certificateNo: 'ECO-2026-AB12CD',
    });

    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.slice(0, 5).toString('ascii')).toBe('%PDF-');
    // Embedded original seals, logo, and signatures produce a rich multi-hundred KB PDF
    expect(buf.length).toBeGreaterThan(50000);
    expect(fmtCertDate(comp)).toMatch(/27 November 2026|November 27, 2026/);
  });

  test('generateCertificatePdfBuffer handles long names and missing trainingStartDate gracefully', async () => {
    const buf = await generateCertificatePdfBuffer({
      studentName: 'Thirumalai Venkataramanan Subramanian',
      courseName: 'Advanced Full Stack Web & Cloud Engineering Bootcamp',
      trainingStartDate: null,
      completionDate: new Date('2026-11-27T00:00:00Z'),
      issueDate: new Date('2026-11-27T00:00:00Z'),
      certificateNo: 'ECO-2026-998877',
    });

    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.slice(0, 5).toString('ascii')).toBe('%PDF-');
  });
});
