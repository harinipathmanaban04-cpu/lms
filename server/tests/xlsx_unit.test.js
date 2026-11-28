import { buildXlsx } from '../utils/xlsx.js';

describe('buildXlsx OOXML generator', () => {
  it('generates a valid multi-sheet ZIP/XLSX buffer with Summary and report sheets', () => {
    const buf = buildXlsx([
      {
        name: 'Summary',
        columns: [['label', 'Metric'], ['value', 'Value']],
        rows: [{ label: 'Total Users', value: 42 }],
      },
      {
        name: 'System Activity & Audit Report',
        columns: [['date', 'Date'], ['user', 'User'], ['action', 'Action']],
        rows: [{ date: '2026-11-27 10:00', user: 'Admin <Root>', action: 'login' }],
      },
    ]);

    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.slice(0, 2).toString('utf8')).toBe('PK');
    expect(buf.toString('utf8')).toContain('xl/workbook.xml');
    expect(buf.toString('utf8')).toContain('xl/worksheets/sheet1.xml');
    expect(buf.toString('utf8')).toContain('xl/worksheets/sheet2.xml');
  });
});
