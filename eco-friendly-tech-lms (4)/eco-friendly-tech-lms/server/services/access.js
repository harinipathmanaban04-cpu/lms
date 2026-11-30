import { Team, Course } from '../models/Course.js';
import { User } from '../models/User.js';
import { ApiError } from '../utils/http.js';

/** The trainer a student is assigned to (via their single team), or null. */
export async function trainerOfStudent(studentId) {
  const team = await Team.findOne({ students: studentId }).populate('trainer', 'name role status').select('trainer name');
  if (!team || !team.trainer) return null;
  // Guard against self-assignment or inactive/non-trainer accounts
  if (team.trainer.role !== 'trainer' || team.trainer.status !== 'active') return null;
  if (String(team.trainer._id || team.trainer) === String(studentId)) return null;
  return { trainerId: String(team.trainer._id || team.trainer), team };
}
export async function studentIdsOfTrainer(trainerId) {
  const teams = await Team.find({ trainer: trainerId }).select('students');
  const ids = [...new Set(teams.flatMap((t) => t.students.map(String)))];
  return ids.filter((id) => id !== String(trainerId));
}
export async function courseIdsOfStudent(studentId) {
  const t = await trainerOfStudent(studentId);
  if (!t) return [];
  const courses = await Course.find({ trainer: t.trainerId, status: 'active' }).select('_id');
  return courses.map((c) => String(c._id));
}
export async function studentIdsOfCourse(courseId) {
  const c = await Course.findById(courseId).select('trainer');
  if (!c?.trainer) return [];
  return studentIdsOfTrainer(c.trainer);
}

export async function assertTrainerOwnsCourse(trainerId, courseId) {
  const c = await Course.findById(courseId);
  if (!c) throw new ApiError(404, 'Course not found');
  if (String(c.trainer) !== String(trainerId)) throw new ApiError(403, 'This course is not assigned to you');
  return c;
}
export async function assertStudentHasCourse(studentId, courseId) {
  const ids = await courseIdsOfStudent(studentId);
  if (!ids.includes(String(courseId))) throw new ApiError(403, 'This course is not assigned to you');
}
export async function assertTrainerHasStudent(trainerId, studentId) {
  const ids = await studentIdsOfTrainer(trainerId);
  if (!ids.includes(String(studentId))) throw new ApiError(403, 'This student is not assigned to you');
  const u = await User.findById(studentId);
  return u;
}

/** Returns all active trainers and their teams for a student. */
export async function trainersOfStudent(studentId) {
  const teams = await Team.find({ students: studentId }).populate('trainer', 'name role status email phone avatar').select('trainer name');
  const valid = teams.filter((t) => t.trainer && t.trainer.role === 'trainer' && t.trainer.status === 'active' && String(t.trainer._id || t.trainer) !== String(studentId));
  return valid.map((t) => ({ trainerId: String(t.trainer._id || t.trainer), trainer: t.trainer, team: t }));
}

/** Returns all (trainer, course, team) assignment tuples for a student. */
export async function courseAssignmentsOfStudent(studentId) {
  const trainers = await trainersOfStudent(studentId);
  if (!trainers.length) return [];
  const results = [];
  for (const t of trainers) {
    const courses = await Course.find({ trainer: t.trainerId, status: 'active' }).select('title code image description trainer');
    if (courses.length > 0) {
      for (const c of courses) {
        results.push({ trainer: t.trainer, course: c, team: t.team });
      }
    } else {
      results.push({ trainer: t.trainer, course: null, team: t.team });
    }
  }
  return results;
}

/** Returns all (student, course) assignment tuples for a trainer across their teams and courses. */
export async function studentAssignmentsOfTrainer(trainerId) {
  const teams = await Team.find({ trainer: trainerId }).populate('students', 'name role status email phone avatar').select('students name');
  const courses = await Course.find({ trainer: trainerId, status: 'active' }).select('title code image description trainer');
  const studentMap = new Map();
  for (const t of teams) {
    for (const s of (t.students || [])) {
      if (s && s.role === 'student' && s.status === 'active' && String(s._id) !== String(trainerId)) {
        studentMap.set(String(s._id), s);
      }
    }
  }
  const students = [...studentMap.values()];
  const results = [];
  for (const s of students) {
    if (courses.length > 0) {
      for (const c of courses) {
        results.push({ student: s, course: c });
      }
    } else {
      results.push({ student: s, course: null });
    }
  }
  return results;
}
