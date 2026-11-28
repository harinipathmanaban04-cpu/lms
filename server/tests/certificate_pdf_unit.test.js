import { generateCertificatePdfBuffer } from '../services/certificatePdf.js';

describe('generateCertificatePdfBuffer', () => {
  it('generates a valid landscape PDF buffer with the Eco Friendly Tech Solutions template', async () => {
    const buf = await generateCertificatePdfBuffer({
      studentName: 'Priya Dharshini',
      courseName: 'Full Stack Development',
      completionDate: '2026-11-27',
      issueDate: '2026-11-27',
      certificateNo: 'ECO-2026-AB12CD',
    });

    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.slice(0, 5).toString('utf8')).toBe('%PDF-');
    expect(buf.length).toBeGreaterThan(5000);
  });
});
