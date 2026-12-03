import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { LiveClass } from '../models/Comms.js';
import { assertNoConflict, formatIstRange } from '../services/liveConflict.js';

const oid = () => new mongoose.Types.ObjectId();

function matchesQuery(doc, query) {
  for (const [key, cond] of Object.entries(query)) {
    if (key === '$or') {
      if (!cond.some((sub) => matchesQuery(doc, sub))) return false;
      continue;
    }
    const val = doc[key];
    const idStr = (x) => String(x?._id || x);
    if (cond && typeof cond === 'object' && !(cond instanceof Date) && !Array.isArray(cond) && !(cond instanceof mongoose.Types.ObjectId)) {
      if ('$ne' in cond && idStr(val) === idStr(cond.$ne)) return false;
      if ('$nin' in cond && cond.$nin.map(idStr).includes(idStr(val))) return false;
      if ('$lt' in cond && !(new Date(val) < new Date(cond.$lt))) return false;
      if ('$gt' in cond && !(new Date(val) > new Date(cond.$gt))) return false;
      if ('$in' in cond) {
        const arr = Array.isArray(val) ? val.map(idStr) : [idStr(val)];
        const targets = cond.$in.map(idStr);
        if (!arr.some((v) => targets.includes(v))) return false;
      }
    } else if (cond === null) {
      if (val !== null && val !== undefined) return false;
    } else if (idStr(val) !== idStr(cond)) {
      return false;
    }
  }
  return true;
}

describe('Live Class Scheduling Conflict Detection (Unit)', () => {
  const trainerA = { _id: oid(), name: 'Trainer Alpha' };
  const trainerB = { _id: oid(), name: 'Trainer Beta' };
  const student1 = { _id: oid(), name: 'Haritha' };
  const student2 = { _id: oid(), name: 'Priya' };
  const student3 = { _id: oid(), name: 'Karthik' };
  const courseDA = { _id: oid(), title: 'Data Analytics' };
  const courseML = { _id: oid(), title: 'Machine Learning' };

  let storedClasses = [];

  beforeEach(() => {
    storedClasses = [];
    jest.spyOn(LiveClass, 'findOne').mockImplementation((query) => {
      const hit = storedClasses.find((doc) => matchesQuery(doc, query)) || null;
      const chain = {
        populate: () => chain,
        then: (resolve, reject) => Promise.resolve(hit).then(resolve, reject),
      };
      return chain;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('1. Same trainer, overlapping classes -> throws 409 with trainer conflict in IST', async () => {
    storedClasses.push({
      _id: oid(),
      title: 'Revision 1',
      course: courseDA,
      trainer: trainerA,
      selectedStudents: [student1],
      startsAt: new Date('2026-12-03T08:55:00.000Z'), // 14:25 IST
      endsAt: new Date('2026-12-03T09:55:00.000Z'),   // 15:25 IST
      status: 'scheduled',
      finalizedAt: null,
      isDeleted: false,
    });

    await expect(
      assertNoConflict({
        trainerId: trainerA._id,
        selectedStudentIds: [student1._id],
        startsAt: new Date('2026-12-03T09:15:00.000Z'),
        endsAt: new Date('2026-12-03T10:15:00.000Z'),
      })
    ).rejects.toThrow(/Trainer schedule conflict with "Revision 1" \(Data Analytics\).*IST/);
  });

  test('2. Same trainer, non-overlapping classes -> allowed', async () => {
    storedClasses.push({
      _id: oid(),
      title: 'Morning Batch',
      course: courseDA,
      trainer: trainerA,
      selectedStudents: [student1],
      startsAt: new Date('2026-12-03T04:30:00.000Z'),
      endsAt: new Date('2026-12-03T05:30:00.000Z'),
      status: 'scheduled',
      finalizedAt: null,
      isDeleted: false,
    });

    await expect(
      assertNoConflict({
        trainerId: trainerA._id,
        selectedStudentIds: [student1._id],
        startsAt: new Date('2026-12-03T06:00:00.000Z'),
        endsAt: new Date('2026-12-03T07:00:00.000Z'),
      })
    ).resolves.toBeUndefined();
  });

  test('3. Different trainers, different students -> allowed even at same time', async () => {
    storedClasses.push({
      _id: oid(),
      title: 'DA Session',
      course: courseDA,
      trainer: trainerA,
      selectedStudents: [student1],
      startsAt: new Date('2026-12-03T09:00:00.000Z'),
      endsAt: new Date('2026-12-03T10:00:00.000Z'),
      status: 'scheduled',
      finalizedAt: null,
      isDeleted: false,
    });

    await expect(
      assertNoConflict({
        trainerId: trainerB._id,
        selectedStudentIds: [student2._id, student3._id],
        startsAt: new Date('2026-12-03T09:00:00.000Z'),
        endsAt: new Date('2026-12-03T10:00:00.000Z'),
      })
    ).resolves.toBeUndefined();
  });

  test('4. Different trainers, one common student -> throws 409 identifying overlapping student', async () => {
    storedClasses.push({
      _id: oid(),
      title: 'DA Session',
      course: courseDA,
      trainer: trainerA,
      selectedStudents: [student1, student2],
      startsAt: new Date('2026-12-03T09:00:00.000Z'),
      endsAt: new Date('2026-12-03T10:00:00.000Z'),
      status: 'scheduled',
      finalizedAt: null,
      isDeleted: false,
    });

    await expect(
      assertNoConflict({
        trainerId: trainerB._id,
        selectedStudentIds: [student2._id, student3._id],
        startsAt: new Date('2026-12-03T09:30:00.000Z'),
        endsAt: new Date('2026-12-03T10:30:00.000Z'),
      })
    ).rejects.toThrow(/Student schedule conflict for Priya with "DA Session" \(Data Analytics by Trainer Alpha\).*IST/);
  });

  test('5. Same trainer with different students (overlapping) -> throws 409 trainer conflict', async () => {
    storedClasses.push({
      _id: oid(),
      title: 'DA Batch 1',
      course: courseDA,
      trainer: trainerA,
      selectedStudents: [student1],
      startsAt: new Date('2026-12-03T09:00:00.000Z'),
      endsAt: new Date('2026-12-03T10:00:00.000Z'),
      status: 'live',
      finalizedAt: null,
      isDeleted: false,
    });

    await expect(
      assertNoConflict({
        trainerId: trainerA._id,
        selectedStudentIds: [student3._id],
        startsAt: new Date('2026-12-03T09:15:00.000Z'),
        endsAt: new Date('2026-12-03T10:15:00.000Z'),
      })
    ).rejects.toThrow(/Trainer schedule conflict with "DA Batch 1"/);
  });

  test('6. Cancelled, completed/finalized, and deleted classes are ignored', async () => {
    storedClasses.push(
      {
        _id: oid(),
        title: 'Cancelled Class',
        course: courseDA,
        trainer: trainerA,
        selectedStudents: [student1],
        startsAt: new Date('2026-12-03T08:55:00.000Z'),
        endsAt: new Date('2026-12-03T09:55:00.000Z'),
        status: 'cancelled',
        finalizedAt: null,
        isDeleted: false,
      },
      {
        _id: oid(),
        title: 'Reivison 5',
        course: courseDA,
        trainer: trainerA,
        selectedStudents: [student1],
        startsAt: new Date('2026-12-03T08:55:00.000Z'),
        endsAt: new Date('2026-12-03T09:55:00.000Z'),
        status: 'completed',
        finalizedAt: new Date('2026-12-03T09:00:00.000Z'),
        isDeleted: false,
      },
      {
        _id: oid(),
        title: 'Deleted Class',
        course: courseML,
        trainer: trainerA,
        selectedStudents: [student1],
        startsAt: new Date('2026-12-03T08:55:00.000Z'),
        endsAt: new Date('2026-12-03T09:55:00.000Z'),
        status: 'scheduled',
        finalizedAt: null,
        isDeleted: true,
      }
    );

    await expect(
      assertNoConflict({
        trainerId: trainerA._id,
        selectedStudentIds: [student1._id],
        startsAt: new Date('2026-12-03T09:05:00.000Z'),
        endsAt: new Date('2026-12-03T10:05:00.000Z'),
      })
    ).resolves.toBeUndefined();
  });

  test('7. UTC and IST conversion formats accurately without double shift', () => {
    // 2026-12-03T08:55:00.000Z === 02:25 pm IST, 09:55:00.000Z === 03:25 pm IST
    const formatted = formatIstRange(
      new Date('2026-12-03T08:55:00.000Z'),
      new Date('2026-12-03T09:55:00.000Z')
    );
    expect(formatted).toContain('3 Dec 2026');
    expect(formatted).toMatch(/02:25|14:25/);
    expect(formatted).toMatch(/03:25|15:25/);
    expect(formatted).toContain('IST');
  });

  test('8. Classes crossing midnight (IST) detect overlap and format both dates', async () => {
    const start = new Date('2026-12-03T23:30:00+05:30'); // 18:00 UTC Dec 3
    const end = new Date('2026-12-04T00:30:00+05:30');   // 19:00 UTC Dec 3
    storedClasses.push({
      _id: oid(),
      title: 'Midnight Lab',
      course: courseML,
      trainer: trainerA,
      selectedStudents: [student1],
      startsAt: start,
      endsAt: end,
      status: 'scheduled',
      finalizedAt: null,
      isDeleted: false,
    });

    await expect(
      assertNoConflict({
        trainerId: trainerB._id,
        selectedStudentIds: [student1._id],
        startsAt: new Date('2026-12-04T00:00:00+05:30'),
        endsAt: new Date('2026-12-04T01:00:00+05:30'),
      })
    ).rejects.toThrow(/3 Dec 2026.*4 Dec 2026.*IST/);
  });

  test('9. Exact boundary where one class ends when another begins -> allowed', async () => {
    storedClasses.push({
      _id: oid(),
      title: 'Slot 1',
      course: courseDA,
      trainer: trainerA,
      selectedStudents: [student1],
      startsAt: new Date('2026-12-03T09:00:00.000Z'),
      endsAt: new Date('2026-12-03T10:00:00.000Z'),
      status: 'scheduled',
      finalizedAt: null,
      isDeleted: false,
    });

    // Starts exactly when Slot 1 ends
    await expect(
      assertNoConflict({
        trainerId: trainerA._id,
        selectedStudentIds: [student1._id],
        startsAt: new Date('2026-12-03T10:00:00.000Z'),
        endsAt: new Date('2026-12-03T11:00:00.000Z'),
      })
    ).resolves.toBeUndefined();

    // Ends exactly when Slot 1 starts
    await expect(
      assertNoConflict({
        trainerId: trainerA._id,
        selectedStudentIds: [student1._id],
        startsAt: new Date('2026-12-03T08:00:00.000Z'),
        endsAt: new Date('2026-12-03T09:00:00.000Z'),
      })
    ).resolves.toBeUndefined();
  });

  test('10. End time <= start time throws 400 validation error', async () => {
    await expect(
      assertNoConflict({
        trainerId: trainerA._id,
        selectedStudentIds: [student1._id],
        startsAt: new Date('2026-12-03T10:00:00.000Z'),
        endsAt: new Date('2026-12-03T10:00:00.000Z'),
      })
    ).rejects.toThrow('End time must be after start time');
  });
});
