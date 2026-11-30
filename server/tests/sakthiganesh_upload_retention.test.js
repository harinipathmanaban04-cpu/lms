import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { Course, Team } from '../models/Course.js';
import { Video, StudyMaterial, Quiz, Assignment, AssignmentSubmission, VideoProgress } from '../models/Learning.js';
import { Notification, LiveClass, ActivityLog } from '../models/Comms.js';
import { assertTrainerCanUploadToCourse } from '../services/access.js';
import { deleteTrainerSafely, reassignCourseContent } from '../services/trainerDeletion.js';
import { ensureSpecialTrainerPermissions } from '../utils/ensureAdmin.js';
import { DOC_EXT } from '../middleware/upload.js';

describe('Sakthiganesh special upload permission & permanent file retention', () => {
  const oid = () => new mongoose.Types.ObjectId();

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('User schema defaults canUploadWithoutTeam to false and ensureSpecialTrainerPermissions enables it only for Sakthiganesh', async () => {
    const normalTrainer = new User({ name: 'Other Trainer', email: 'other@test.io', role: 'trainer', passwordHash: 'hash' });
    expect(normalTrainer.canUploadWithoutTeam).toBe(false);

    const sakthiId = oid();
    jest.spyOn(User, 'findOne').mockReturnValue({
      select: () => Promise.resolve({ _id: sakthiId, email: 'sakthiganesh@ecofriendlytech.com', canUploadWithoutTeam: false }),
    });
    const updateOne = jest.spyOn(User, 'updateOne').mockResolvedValue({ modifiedCount: 1 });

    await ensureSpecialTrainerPermissions();
    expect(User.findOne).toHaveBeenCalledWith({
      role: 'trainer',
      email: 'sakthiganesh@ecofriendlytech.com',
    });
    expect(updateOne).toHaveBeenCalledWith(
      { _id: sakthiId },
      { $set: { canUploadWithoutTeam: true } }
    );
  });

  test('Sakthiganesh (canUploadWithoutTeam=true) can upload videos & materials to active course without team/course assignment', async () => {
    const sakthi = { _id: oid(), role: 'trainer', canUploadWithoutTeam: true };
    const activeCourse = { _id: oid(), title: 'Solar PV', status: 'active', trainer: null, trainers: [] };

    jest.spyOn(Course, 'findById').mockResolvedValue(activeCourse);

    await expect(assertTrainerCanUploadToCourse(sakthi, activeCourse._id)).resolves.toBe(activeCourse);
    expect(sakthi.role).toBe('trainer'); // Never elevated to admin
  });

  test('DOC_EXT supports PDF, PPT/PPTX, DOC/DOCX, and ZIP learning materials', () => {
    expect(DOC_EXT).toEqual(expect.arrayContaining(['.pdf', '.ppt', '.pptx', '.doc', '.docx', '.zip']));
  });

  test('Other trainers without canUploadWithoutTeam cannot upload to unassigned courses', async () => {
    const otherTrainer = { _id: oid(), role: 'trainer', canUploadWithoutTeam: false };
    const unassignedCourse = { _id: oid(), title: 'Solar PV', status: 'active', trainer: oid(), trainers: [] };

    jest.spyOn(Course, 'findById').mockResolvedValue(unassignedCourse);

    await expect(assertTrainerCanUploadToCourse(otherTrainer, unassignedCourse._id))
      .rejects.toThrow(/not assigned to you/i);
  });

  test('Deleting Sakthiganesh account preserves all R2 objects, videos, materials, quizzes, and student progress', async () => {
    const sakthiId = oid();
    const adminId = oid();
    const sakthiUser = {
      _id: sakthiId,
      name: 'Sakthiganesh',
      role: 'trainer',
      status: 'active',
      canUploadWithoutTeam: true,
      deleteOne: jest.fn().mockResolvedValue({ deletedCount: 1 }),
    };

    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    const videoDelSpy = jest.spyOn(Video, 'deleteMany');
    const matDelSpy = jest.spyOn(StudyMaterial, 'deleteMany');
    const quizDelSpy = jest.spyOn(Quiz, 'deleteMany');
    const progDelSpy = jest.spyOn(VideoProgress, 'deleteMany');

    const videoUpdate = jest.spyOn(Video, 'updateMany').mockResolvedValue({ modifiedCount: 3 });
    const matUpdate = jest.spyOn(StudyMaterial, 'updateMany').mockResolvedValue({ modifiedCount: 2 });
    jest.spyOn(Quiz, 'updateMany').mockResolvedValue({ modifiedCount: 1 });
    jest.spyOn(Assignment, 'updateMany').mockResolvedValue({ modifiedCount: 0 });
    jest.spyOn(AssignmentSubmission, 'updateMany').mockResolvedValue({ modifiedCount: 0 });
    jest.spyOn(LiveClass, 'updateMany').mockResolvedValue({ modifiedCount: 0 });
    jest.spyOn(Course, 'find').mockResolvedValue([]);
    jest.spyOn(Team, 'find').mockReturnValue({ select: () => ({ lean: () => Promise.resolve([]) }) });
    jest.spyOn(Team, 'updateMany').mockResolvedValue({ modifiedCount: 0 });
    jest.spyOn(Notification, 'deleteMany').mockResolvedValue({ deletedCount: 0 });
    jest.spyOn(ActivityLog, 'create').mockResolvedValue({});

    const res = await deleteTrainerSafely({
      trainerUser: sakthiUser,
      adminUser: { _id: adminId, name: 'Super Admin', role: 'admin' },
      reassignToTrainerId: null,
    });

    expect(res.ok).toBe(true);
    expect(res.preservedContent).toBe(true);
    expect(sakthiUser.deleteOne).toHaveBeenCalledTimes(1);

    // R2 objects and content records must NEVER be deleted
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(videoDelSpy).not.toHaveBeenCalled();
    expect(matDelSpy).not.toHaveBeenCalled();
    expect(quizDelSpy).not.toHaveBeenCalled();
    expect(progDelSpy).not.toHaveBeenCalled();

    // Historical uploader attribution is preserved
    expect(videoUpdate).toHaveBeenCalledWith(
      { trainer: sakthiId, uploadedBy: null },
      { $set: { uploadedBy: sakthiId, uploadedByName: 'Sakthiganesh' } }
    );
    expect(matUpdate).toHaveBeenCalledWith(
      { trainer: sakthiId, uploadedBy: null },
      { $set: { uploadedBy: sakthiId, uploadedByName: 'Sakthiganesh' } }
    );
  });

  test('Admin can later reassign course content from deleted trainer to another active trainer', async () => {
    const courseId = oid();
    const newTrainerId = oid();

    const videoUpdate = jest.spyOn(Video, 'updateMany').mockResolvedValue({ modifiedCount: 2 });
    const matUpdate = jest.spyOn(StudyMaterial, 'updateMany').mockResolvedValue({ modifiedCount: 1 });
    jest.spyOn(Quiz, 'updateMany').mockResolvedValue({ modifiedCount: 1 });
    jest.spyOn(Assignment, 'updateMany').mockResolvedValue({ modifiedCount: 0 });
    jest.spyOn(AssignmentSubmission, 'updateMany').mockResolvedValue({ modifiedCount: 0 });
    jest.spyOn(LiveClass, 'updateMany').mockResolvedValue({ modifiedCount: 0 });

    await reassignCourseContent({ courseId, fromTrainerId: null, toTrainerId: newTrainerId });

    expect(videoUpdate).toHaveBeenCalledWith({ course: courseId }, { $set: { trainer: newTrainerId } });
    expect(matUpdate).toHaveBeenCalledWith({ course: courseId }, { $set: { trainer: newTrainerId } });
  });
});
