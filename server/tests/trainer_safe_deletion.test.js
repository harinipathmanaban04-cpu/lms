import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { Team, Course } from '../models/Course.js';
import {
  Video,
  Quiz,
  StudyMaterial,
  Certificate,
  Assignment,
  AssignmentSubmission,
  VideoProgress,
  QuizAttempt,
} from '../models/Learning.js';
import { Conversation, Notification, LiveClass, Attendance, Message } from '../models/Comms.js';
import { deleteTrainerSafely } from '../services/trainerDeletion.js';
import { loadUser } from '../middleware/auth.js';

describe('Safe trainer account deletion & reassignment', () => {
  const oid = () => new mongoose.Types.ObjectId();

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('deletes only trainer account and preserves all content, teams, progress, and files when unassigned', async () => {
    const trainerId = oid();
    const adminId = oid();
    const studentId = oid();

    const trainerUser = {
      _id: trainerId,
      name: 'Trainer Old',
      role: 'trainer',
      status: 'active',
      deleteOne: jest.fn().mockResolvedValue({ deletedCount: 1 }),
    };

    const videoUpdate = jest.spyOn(Video, 'updateMany').mockResolvedValue({ modifiedCount: 2 });
    const matUpdate = jest.spyOn(StudyMaterial, 'updateMany').mockResolvedValue({ modifiedCount: 1 });
    const quizUpdate = jest.spyOn(Quiz, 'updateMany').mockResolvedValue({ modifiedCount: 1 });
    const assignUpdate = jest.spyOn(Assignment, 'updateMany').mockResolvedValue({ modifiedCount: 1 });
    const courseDoc = {
      _id: oid(),
      trainer: trainerId,
      trainers: [trainerId],
      save: jest.fn().mockResolvedValue(true),
    };
    jest.spyOn(Course, 'find').mockResolvedValue([courseDoc]);
    const teamUpdate = jest.spyOn(Team, 'updateMany').mockResolvedValue({ modifiedCount: 1 });
    jest.spyOn(Team, 'find').mockReturnValue({
      select: () => ({ lean: () => Promise.resolve([{ name: 'Batch A', students: [studentId] }]) }),
    });
    const notifDelete = jest.spyOn(Notification, 'deleteMany').mockResolvedValue({ deletedCount: 3 });
    jest.spyOn(Notification, 'insertMany').mockResolvedValue([]);

    // Ensure NO content/progress/storage models have deleteMany called
    const neverDeletedModels = [
      Video, StudyMaterial, Quiz, Assignment, AssignmentSubmission,
      VideoProgress, QuizAttempt, Certificate, LiveClass, Attendance,
      Course, Team, Conversation, Message,
    ];
    const deleteSpies = neverDeletedModels.map((M) => jest.spyOn(M, 'deleteMany'));

    const res = await deleteTrainerSafely({
      trainerUser,
      adminUser: { _id: adminId, name: 'Super Admin', role: 'admin' },
      reassignToTrainerId: null,
    });

    expect(res.ok).toBe(true);
    expect(res.preservedContent).toBe(true);
    expect(res.reassignedTo).toBeNull();

    // Historical uploadedBy backfilled on content
    expect(videoUpdate).toHaveBeenCalledWith(
      { trainer: trainerId, uploadedBy: null },
      { $set: { uploadedBy: trainerId, uploadedByName: 'Trainer Old' } }
    );
    expect(matUpdate).toHaveBeenCalled();
    expect(quizUpdate).toHaveBeenCalled();
    expect(assignUpdate).toHaveBeenCalled();

    // Courses & teams unassigned, NOT deleted
    expect(courseDoc.trainer).toBeNull();
    expect(courseDoc.trainers).toEqual([]);
    expect(courseDoc.save).toHaveBeenCalledTimes(1);
    expect(teamUpdate).toHaveBeenCalledWith({ trainer: trainerId }, { $set: { trainer: null } });

    for (const spy of deleteSpies) {
      expect(spy).not.toHaveBeenCalled();
    }

    // Only trainer account & personal notifications deleted
    expect(notifDelete).toHaveBeenCalledWith({ recipient: trainerId });
    expect(trainerUser.deleteOne).toHaveBeenCalledTimes(1);
  });

  test('reassigns courses, teams, and content to new active trainer while preserving uploadedBy', async () => {
    const trainerId = oid();
    const newTrainerId = oid();
    const adminId = oid();
    const studentId = oid();

    const trainerUser = {
      _id: trainerId,
      name: 'Trainer Old',
      role: 'trainer',
      status: 'active',
      deleteOne: jest.fn().mockResolvedValue({ deletedCount: 1 }),
    };

    jest.spyOn(User, 'findById').mockResolvedValue({
      _id: newTrainerId,
      name: 'Trainer New',
      role: 'trainer',
      status: 'active',
    });

    const videoUpdate = jest.spyOn(Video, 'updateMany').mockResolvedValue({ modifiedCount: 2 });
    const matUpdate = jest.spyOn(StudyMaterial, 'updateMany').mockResolvedValue({ modifiedCount: 1 });
    const quizUpdate = jest.spyOn(Quiz, 'updateMany').mockResolvedValue({ modifiedCount: 1 });
    const assignUpdate = jest.spyOn(Assignment, 'updateMany').mockResolvedValue({ modifiedCount: 1 });
    const subUpdate = jest.spyOn(AssignmentSubmission, 'updateMany').mockResolvedValue({ modifiedCount: 1 });
    const liveUpdate = jest.spyOn(LiveClass, 'updateMany').mockResolvedValue({ modifiedCount: 1 });
    const certUpdate = jest.spyOn(Certificate, 'updateMany').mockResolvedValue({ modifiedCount: 1 });
    const courseDoc = {
      _id: oid(),
      trainer: trainerId,
      trainers: [trainerId],
      save: jest.fn().mockResolvedValue(true),
    };
    jest.spyOn(Course, 'find').mockResolvedValue([courseDoc]);
    const teamUpdate = jest.spyOn(Team, 'updateMany').mockResolvedValue({ modifiedCount: 1 });

    jest.spyOn(Team, 'find').mockReturnValue({
      select: () => ({ lean: () => Promise.resolve([{ name: 'Batch A', students: [studentId] }]) }),
    });
    jest.spyOn(Conversation, 'find').mockReturnValue({
      select: () => ({ lean: () => Promise.resolve([]) }),
    });
    jest.spyOn(Notification, 'deleteMany').mockResolvedValue({ deletedCount: 0 });
    jest.spyOn(Notification, 'insertMany').mockResolvedValue([]);

    const res = await deleteTrainerSafely({
      trainerUser,
      adminUser: { _id: adminId, name: 'Super Admin', role: 'admin' },
      reassignToTrainerId: String(newTrainerId),
    });

    expect(res.ok).toBe(true);
    expect(res.reassignedTo).toEqual({ _id: newTrainerId, name: 'Trainer New' });
    expect(courseDoc.trainers.map(String)).toEqual([String(newTrainerId)]);
    expect(String(courseDoc.trainer)).toBe(String(newTrainerId));
    expect(courseDoc.save).toHaveBeenCalledTimes(1);
    expect(teamUpdate).toHaveBeenCalledWith({ trainer: trainerId }, { $set: { trainer: newTrainerId } });
    expect(videoUpdate).toHaveBeenCalledWith({ trainer: trainerId }, { $set: { trainer: newTrainerId } });
    expect(matUpdate).toHaveBeenCalledWith({ trainer: trainerId }, { $set: { trainer: newTrainerId } });
    expect(quizUpdate).toHaveBeenCalledWith({ trainer: trainerId }, { $set: { trainer: newTrainerId } });
    expect(assignUpdate).toHaveBeenCalledWith({ trainer: trainerId }, { $set: { trainer: newTrainerId } });
    expect(subUpdate).toHaveBeenCalledWith({ trainer: trainerId }, { $set: { trainer: newTrainerId } });
    expect(liveUpdate).toHaveBeenCalledWith({ trainer: trainerId }, { $set: { trainer: newTrainerId } });
    expect(certUpdate).toHaveBeenCalledWith({ trainer: trainerId }, { $set: { trainer: newTrainerId } });
    expect(trainerUser.deleteOne).toHaveBeenCalledTimes(1);
  });

  test('rejects inactive replacement trainer and deleted trainer cannot pass loadUser auth', async () => {
    const trainerId = oid();
    const inactiveId = oid();
    jest.spyOn(User, 'findById').mockResolvedValue({
      _id: inactiveId,
      name: 'Inactive Trainer',
      role: 'trainer',
      status: 'inactive',
    });

    await expect(
      deleteTrainerSafely({
        trainerUser: { _id: trainerId, name: 'Old', role: 'trainer', status: 'active' },
        adminUser: { _id: oid(), name: 'Admin', role: 'admin' },
        reassignToTrainerId: String(inactiveId),
      })
    ).rejects.toThrow(/Select an active trainer/);

    // Once deleted, loadUser rejects any remaining JWT
    jest.spyOn(User, 'findById').mockResolvedValue(null);
    await expect(loadUser({ id: String(trainerId), role: 'trainer' })).rejects.toThrow(/Session is no longer valid/);
  });
});
