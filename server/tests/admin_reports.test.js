import { boot, createUser } from './helpers.js';

const ALL_TYPES = [
  'overview', 'userActivity', 'courses', 'videos', 'attendance',
  'quizzesAssignments', 'trainers', 'students', 'liveClasses',
  'certificates', 'communications', 'activity',
];

describe('Admin Reports & Continuous Activity Tracking', () => {
  let ctx;
  let trainer;
  let student;

  beforeAll(async () => {
    ctx = await boot('lms_test_reports');
    trainer = await createUser(ctx, 'trainer', 1);
    student = await createUser(ctx, 'student', 1);
  });

  afterAll(async () => {
    if (ctx) await ctx.close();
  });

  it('returns live summary cards and charts for admin only', async () => {
    const r = await ctx.api.get('/api/admin/reports/summary').set(ctx.adminAuth.h);
    expect(r.status).toBe(200);
    expect(r.body.cards.totalAdmins).toBe(1);
    expect(r.body.cards.totalTrainers).toBe(1);
    expect(r.body.cards.totalStudents).toBe(1);
    expect(r.body.cards.totalUsers).toBe(3);

    const asTrainer = await ctx.api.get('/api/admin/reports/summary').set(trainer.h);
    expect(asTrainer.status).toBe(403);

    const asStudent = await ctx.api.get('/api/admin/reports/summary').set(student.h);
    expect(asStudent.status).toBe(403);
  });

  it('serves all 12 report categories and exports CSV, XLSX, PDF, and Download All', async () => {
    for (const type of ALL_TYPES) {
      const r = await ctx.api.get(`/api/admin/reports/${type}`).set(ctx.adminAuth.h);
      expect(r.status).toBe(200);
      expect(Array.isArray(r.body.columns)).toBe(true);
      expect(Array.isArray(r.body.rows)).toBe(true);
    }

    const csv = await ctx.api.get('/api/admin/reports/activity?format=csv').set(ctx.adminAuth.h);
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');

    const xlsx = await ctx.api.get('/api/admin/reports/activity?format=xlsx').set(ctx.adminAuth.h);
    expect(xlsx.status).toBe(200);
    expect(xlsx.headers['content-type']).toContain('spreadsheetml.sheet');

    const pdf = await ctx.api.get('/api/admin/reports/activity?format=pdf').set(ctx.adminAuth.h);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');

    const allXlsx = await ctx.api.get('/api/admin/reports/export/all?format=xlsx').set(ctx.adminAuth.h);
    expect(allXlsx.status).toBe(200);
    expect(allXlsx.headers['content-type']).toContain('spreadsheetml.sheet');
  });
});
