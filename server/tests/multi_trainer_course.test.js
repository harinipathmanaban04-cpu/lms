import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { Course, Team, courseTrainerIds, courseTrainerList } from '../models/Course.js';
import { User } from '../models/User.js';
import { applyTrainers } from '../routes/adminOrg.js';
import { assertTrainerOwnsCourse, studentIdsOfCourse } from '../services/access.js';

describe('Multi-trainer course assignment (max 3 trainers)', () => {
  const oid = () => new mongoose.Types.ObjectId();

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function mockActiveTrainers(ids) {
    jest.spyOn(User, 'find').mockReturnValue({
      select: () => Promise.resolve(ids.map((id, i) => ({ _id: id, name: `Trainer ${i + 1}`, role: 'trainer', status: 'active' }))),
    });
  }

  test('assigns 1, 2, and 3 trainers, prevents 4th and duplicates, removes and replaces trainers', async () => {
    const t1 = oid();
    const t2 = oid();
    const t3 = oid();
    const t4 = oid();
    const admin = { _id: oid(), role: 'admin' };
    const course = new Course({ title: 'Full Stack Development' });

    // 1 trainer
    mockActiveTrainers([t1]);
    await applyTrainers(admin, course, { trainerIds: [String(t1)] });
    expect(course.trainers.map(String)).toEqual([String(t1)]);
    expect(String(course.trainer)).toBe(String(t1));

    // 2 trainers
    mockActiveTrainers([t1, t2]);
    await applyTrainers(admin, course, { trainerIds: [String(t1), String(t2)] });
    expect(course.trainers.map(String)).toEqual([String(t1), String(t2)]);

    // 3 trainers
    mockActiveTrainers([t1, t2, t3]);
    await applyTrainers(admin, course, { trainerIds: [String(t1), String(t2), String(t3)] });
    expect(course.trainers.map(String)).toEqual([String(t1), String(t2), String(t3)]);

    // Prevent 4th trainer
    await expect(
      applyTrainers(admin, course, { trainerIds: [String(t1), String(t2), String(t3), String(t4)] })
    ).rejects.toThrow(/at most 3 trainers/i);

    // Prevent duplicate trainer
    await expect(
      applyTrainers(admin, course, { trainerIds: [String(t1), String(t1)] })
    ).rejects.toThrow(/Duplicate trainers/i);

    // Remove one trainer (t2)
    mockActiveTrainers([t1, t3]);
    await applyTrainers(admin, course, { trainerIds: [String(t1), String(t3)] });
    expect(course.trainers.map(String)).toEqual([String(t1), String(t3)]);
    expect(String(course.trainer)).toBe(String(t1));

    // Replace t1 with t4
    mockActiveTrainers([t4, t3]);
    await applyTrainers(admin, course, { trainerIds: [String(t4), String(t3)] });
    expect(course.trainers.map(String)).toEqual([String(t4), String(t3)]);
    expect(String(course.trainer)).toBe(String(t4));
  });

  test('supports legacy single-trainer courses and grants access to all assigned trainers & their students', async () => {
    const t1 = oid();
    const t2 = oid();
    const t3 = oid();
    const tOther = oid();
    const s1 = oid();
    const s2 = oid();

    // Legacy single-trainer document without trainers[]
    const legacy = { _id: oid(), trainer: t1, trainers: [] };
    expect(courseTrainerIds(legacy)).toEqual([String(t1)]);

    // Multi-trainer populated list
    const multi = {
      _id: oid(),
      trainer: { _id: t1, name: 'Geetha' },
      trainers: [{ _id: t1, name: 'Geetha' }, { _id: t2, name: 'Priya' }, { _id: t3, name: 'Karthik' }],
    };
    expect(courseTrainerList(multi).map((t) => t.name)).toEqual(['Geetha', 'Priya', 'Karthik']);

    // assertTrainerOwnsCourse allows t1, t2, t3 and blocks tOther
    jest.spyOn(Course, 'findById').mockResolvedValue(multi);
    await expect(assertTrainerOwnsCourse(t1, multi._id)).resolves.toBe(multi);
    await expect(assertTrainerOwnsCourse(t2, multi._id)).resolves.toBe(multi);
    await expect(assertTrainerOwnsCourse(t3, multi._id)).resolves.toBe(multi);
    await expect(assertTrainerOwnsCourse(tOther, multi._id)).rejects.toThrow(/not assigned to you/i);

    // studentIdsOfCourse combines teams of all assigned trainers without duplicates
    jest.spyOn(Course, 'findById').mockReturnValue({ select: () => Promise.resolve(multi) });
    jest.spyOn(Team, 'find').mockReturnValue({
      select: () => Promise.resolve([
        { trainer: t1, students: [s1] },
        { trainer: t2, students: [s1, s2] },
      ]),
    });
    const students = await studentIdsOfCourse(multi._id);
    expect(students).toEqual([String(s1), String(s2)]);
  });
});
