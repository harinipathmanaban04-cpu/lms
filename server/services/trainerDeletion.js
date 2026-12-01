import { User } from '../models/User.js';
import { Team, Course, courseQueryForTrainer } from '../models/Course.js';
import {
  Video,
  Quiz,
  StudyMaterial,
  Certificate,
  Assignment,
  AssignmentSubmission,
} from '../models/Learning.js';
import { Conversation, Notification, LiveClass } from '../models/Comms.js';
import { ApiError, mustId } from '../utils/http.js';
import { notifyUsers } from './notify.js';
import { logActivity } from './activity.js';
import { emitToUsers } from './realtime.js';
import { disconnectUser } from '../sockets/index.js';

/**
 * Backfill historical uploadedBy attribution on content created before this field existed.
 * Never overwrites an already-recorded uploadedBy ID.
 */
export async function preserveHistoricalUploader({ filter, trainerId, trainerName = '', session = null }) {
  const query = { ...filter, uploadedBy: null };
  const update = { $set: { uploadedBy: trainerId, uploadedByName: trainerName || '' } };
  const opts = session ? [update, { session }] : [update];
  await Promise.all([
    Video.updateMany(query, ...opts),
    StudyMaterial.updateMany(query, ...opts),
    Quiz.updateMany(query, ...opts),
    Assignment.updateMany(query, ...opts),
  ]);
}

/**
 * Reassigns all course-scoped content (videos, materials, quizzes, assignments, submissions, live classes)
 * to a new trainer while preserving original uploadedBy ownership.
 */
export async function reassignCourseContent({ courseId, fromTrainerId = null, toTrainerId, fromTrainerName = '' }) {
  if (!toTrainerId) return;
  if (fromTrainerId) {
    await preserveHistoricalUploader({
      filter: { course: courseId, trainer: fromTrainerId },
      trainerId: fromTrainerId,
      trainerName: fromTrainerName,
    });
  }
  const update = { $set: { trainer: toTrainerId } };
  await Promise.all([
    Video.updateMany({ course: courseId }, update),
    StudyMaterial.updateMany({ course: courseId }, update),
    Quiz.updateMany({ course: courseId }, update),
    Assignment.updateMany({ course: courseId }, update),
    AssignmentSubmission.updateMany({ course: courseId }, update),
    LiveClass.updateMany({ course: courseId }, update),
  ]);
}

export async function getTrainerDeletionImpact(trainerId) {
  const [
    courses,
    teams,
    videos,
    materials,
    quizzes,
    assignments,
    liveClasses,
    activeTrainers,
  ] = await Promise.all([
    Course.find(courseQueryForTrainer(trainerId)).select('title code').lean(),
    Team.find({ trainer: trainerId }).select('name students').lean(),
    Video.countDocuments({ trainer: trainerId }),
    StudyMaterial.countDocuments({ trainer: trainerId }),
    Quiz.countDocuments({ trainer: trainerId }),
    Assignment.countDocuments({ trainer: trainerId }),
    LiveClass.countDocuments({ trainer: trainerId }),
    User.find({ role: 'trainer', status: 'active', _id: { $ne: trainerId } }).select('name email').sort({ name: 1 }).lean(),
  ]);

  const studentIds = new Set(teams.flatMap((t) => (t.students || []).map(String)));
  return {
    counts: {
      courses: courses.length,
      teams: teams.length,
      students: studentIds.size,
      videos,
      materials,
      quizzes,
      assignments,
      liveClasses,
    },
    courses,
    teams: teams.map((t) => ({ _id: t._id, name: t.name, studentCount: (t.students || []).length })),
    activeTrainers,
  };
}

/**
 * Safely deletes a trainer account WITHOUT deleting any R2 files, videos, materials,
 * quizzes, assignments, student submissions, progress, quiz attempts, attendance, or certificates.
 * Optionally reassigns courses, teams, students, and content management to another active trainer.
 */
export async function deleteTrainerSafely({ trainerUser, adminUser, reassignToTrainerId = null, session = null }) {
  const trainerId = trainerUser._id;
  let newTrainer = null;
  const sOpt = session ? { session } : undefined;
  const withSession = (q) => (session && q && typeof q.session === 'function' ? q.session(session) : q);

  if (reassignToTrainerId) {
    const targetId = mustId(reassignToTrainerId, 'replacement trainer');
    if (String(targetId) === String(trainerId)) {
      throw new ApiError(400, 'Replacement trainer must be different from the trainer being deleted');
    }
    newTrainer = await withSession(User.findById(targetId));
    if (!newTrainer || newTrainer.role !== 'trainer' || newTrainer.status !== 'active') {
      throw new ApiError(400, 'Select an active trainer as the replacement');
    }
  }

  // 1. Always preserve historical uploadedBy attribution before changing or unassigning trainer
  await preserveHistoricalUploader({
    filter: { trainer: trainerId },
    trainerId,
    trainerName: trainerUser.name,
    session,
  });

  const teams = await withSession(Team.find({ trainer: trainerId })).select('name students').lean();
  const affectedStudentIds = [...new Set(teams.flatMap((t) => (t.students || []).map(String)))];

  if (newTrainer) {
    // 2A. Reassign courses, teams, and content management to the replacement trainer
    const affectedCourses = await withSession(Course.find(courseQueryForTrainer(trainerId)));
    for (const c of affectedCourses) {
      const nextTrainers = [...new Set([
        ...(c.trainers || []).map(String).filter((id) => id !== String(trainerId)),
        String(newTrainer._id),
      ])].slice(0, 3);
      c.trainers = nextTrainers;
      c.trainer = nextTrainers[0] || null;
      await (sOpt ? c.save(sOpt) : c.save());
    }
    const updArgs = (filter, update) => (sOpt ? [filter, update, sOpt] : [filter, update]);
    await Promise.all([
      Team.updateMany(...updArgs({ trainer: trainerId }, { $set: { trainer: newTrainer._id } })),
      Video.updateMany(...updArgs({ trainer: trainerId }, { $set: { trainer: newTrainer._id } })),
      StudyMaterial.updateMany(...updArgs({ trainer: trainerId }, { $set: { trainer: newTrainer._id } })),
      Quiz.updateMany(...updArgs({ trainer: trainerId }, { $set: { trainer: newTrainer._id } })),
      Assignment.updateMany(...updArgs({ trainer: trainerId }, { $set: { trainer: newTrainer._id } })),
      AssignmentSubmission.updateMany(...updArgs({ trainer: trainerId }, { $set: { trainer: newTrainer._id } })),
      LiveClass.updateMany(...updArgs({ trainer: trainerId }, { $set: { trainer: newTrainer._id } })),
      Certificate.updateMany(...updArgs({ trainer: trainerId }, { $set: { trainer: newTrainer._id } })),
    ]);

    // Reassign conversations where (newTrainer, student, course) doesn't already exist
    const convs = await withSession(Conversation.find({ trainer: trainerId })).select('_id student course').lean();
    for (const c of convs) {
      const clash = await withSession(Conversation.exists({ trainer: newTrainer._id, student: c.student, course: c.course || null }));
      if (!clash) {
        await Conversation.updateOne(...updArgs({ _id: c._id }, { $set: { trainer: newTrainer._id } }));
      }
    }
  } else {
    // 2B. Remove deleted trainer from courses (preserving any co-trainers) and unassign Team.trainer — preserve all teams, courses, content, R2 files, and student progress
    const affectedCourses = await withSession(Course.find(courseQueryForTrainer(trainerId)));
    for (const c of affectedCourses) {
      const nextTrainers = (c.trainers || []).map(String).filter((id) => id !== String(trainerId));
      c.trainers = nextTrainers;
      c.trainer = nextTrainers[0] || null;
      await (sOpt ? c.save(sOpt) : c.save());
    }
    const updArgs = (filter, update) => (sOpt ? [filter, update, sOpt] : [filter, update]);
    await Team.updateMany(...updArgs({ trainer: trainerId }, { $set: { trainer: null } }));
  }

  // 3. Delete ONLY the trainer's user account and their personal notifications
  await Notification.deleteMany(...(sOpt ? [{ recipient: trainerId }, sOpt] : [{ recipient: trainerId }]));
  await (sOpt ? trainerUser.deleteOne(sOpt) : trainerUser.deleteOne());

  // 4. Post-commit notifications, socket disconnect, and audit log
  if (newTrainer) {
    if (affectedStudentIds.length) {
      await notifyUsers(affectedStudentIds, {
        title: 'Trainer reassigned',
        body: `Your courses and team have been reassigned to ${newTrainer.name}. All your progress and materials remain intact.`,
        type: 'assignment',
        link: '/student/courses',
        sender: adminUser._id,
      });
    }
    await notifyUsers([newTrainer._id], {
      title: 'Courses & students reassigned to you',
      body: `You have been assigned the courses and teams previously managed by ${trainerUser.name}.`,
      type: 'course_assignment',
      link: '/trainer/courses',
      sender: adminUser._id,
    });
    emitToUsers([newTrainer._id, ...affectedStudentIds], 'assignment:changed', {
      type: 'trainer_reassigned',
      fromTrainerId: String(trainerId),
      toTrainerId: String(newTrainer._id),
    });
  } else if (affectedStudentIds.length) {
    emitToUsers(affectedStudentIds, 'assignment:changed', { type: 'trainer_unassigned' });
  }

  disconnectUser(String(trainerId));

  await logActivity(adminUser, 'account_delete', {
    entity: 'user',
    entityId: trainerId,
    detail: `trainer: ${trainerUser.name}${newTrainer ? ` (reassigned to ${newTrainer.name})` : ' (content & files preserved)'}`,
  });

  return {
    ok: true,
    preservedContent: true,
    reassignedTo: newTrainer ? { _id: newTrainer._id, name: newTrainer.name } : null,
  };
}
