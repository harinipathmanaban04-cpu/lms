import { Video } from '../models/Learning.js';
import { Course, courseTrainerIds } from '../models/Course.js';
import { checkStoredExists } from './storage.js';
import { studentIdsOfCourse } from './access.js';

/**
 * Audits all published videos for missing/broken R2/storage files, missing course/trainer links,
 * and courses with zero assigned students. Safely repairs metadata without deleting records.
 */
export async function repairPublishedVideos({ checkStorage = true } = {}) {
  const videos = await Video.find({ status: 'published' }).lean();
  const report = {
    checked: videos.length,
    repairedMetadata: 0,
    unpublishedMissingFile: [],
    missingCourse: [],
    zeroStudents: [],
    healthy: 0,
  };

  for (const raw of videos) {
    const course = raw.course ? await Course.findById(raw.course) : null;
    if (!course) {
      report.missingCourse.push({ videoId: String(raw._id), title: raw.title });
      continue;
    }

    // Ensure Course.trainers is synced with Course.trainer for consistent queries
    if (course.trainer && (!course.trainers || course.trainers.length === 0)) {
      course.trainers = [course.trainer];
      await course.save();
      report.repairedMetadata += 1;
    }

    // Restore Video.trainer if missing but Course has a trainer or uploadedBy is recorded
    const tIds = courseTrainerIds(course);
    if (!raw.trainer && (raw.uploadedBy || tIds[0])) {
      await Video.updateOne({ _id: raw._id }, { $set: { trainer: raw.uploadedBy || tIds[0] } });
      report.repairedMetadata += 1;
    }

    if (checkStorage) {
      const check = await checkStoredExists(raw.file);
      if (!check.ok) {
        await Video.updateOne(
          { _id: raw._id },
          { $set: { status: 'draft', quizError: check.message || 'Video file missing in storage' } }
        );
        report.unpublishedMissingFile.push({
          videoId: String(raw._id),
          title: raw.title,
          courseId: String(course._id),
          reason: check.reason,
          message: check.message,
        });
        continue;
      }
    }

    const studentIds = await studentIdsOfCourse(course._id);
    if (studentIds.length === 0) {
      report.zeroStudents.push({
        videoId: String(raw._id),
        title: raw.title,
        courseId: String(course._id),
        courseTitle: course.title,
      });
    } else {
      report.healthy += 1;
    }
  }

  return report;
}
