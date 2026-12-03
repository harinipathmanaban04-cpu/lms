import { LiveClass } from '../models/Comms.js';
import { ApiError } from '../utils/http.js';
import { IST_TIMEZONE, istDateKey, toValidDate } from '../utils/datetime.js';

export function formatIstRange(startsAtInput, endsAtInput) {
  const startsAt = toValidDate(startsAtInput);
  const endsAt = toValidDate(endsAtInput);
  if (!startsAt || !endsAt) return '';

  const dateFmt = { timeZone: IST_TIMEZONE, day: 'numeric', month: 'short', year: 'numeric' };
  const timeFmt = { timeZone: IST_TIMEZONE, hour: '2-digit', minute: '2-digit' };
  const startDate = startsAt.toLocaleDateString('en-IN', dateFmt);
  const endDate = endsAt.toLocaleDateString('en-IN', dateFmt);
  const startTime = startsAt.toLocaleTimeString('en-IN', timeFmt);
  const endTime = endsAt.toLocaleTimeString('en-IN', timeFmt);

  if (istDateKey(startsAt) !== istDateKey(endsAt)) {
    return `${startDate} · ${startTime} – ${endDate} · ${endTime} IST`;
  }
  return `${startDate} · ${startTime} – ${endTime} IST`;
}

export function buildConflictQuery({ trainerId, selectedStudentIds = [], startsAt, endsAt, ignoreIds = [] }) {
  const start = toValidDate(startsAt);
  const end = toValidDate(endsAt);
  if (!start || !end) {
    throw new ApiError(400, 'Valid start time and end time are required');
  }
  if (end <= start) {
    throw new ApiError(400, 'End time must be after start time');
  }

  const studentIds = [...new Set((selectedStudentIds || []).map(String).filter(Boolean))];
  const ignoreList = [...new Set((Array.isArray(ignoreIds) ? ignoreIds : [ignoreIds]).filter(Boolean).map(String))];

  const resourceMatches = [{ trainer: trainerId }];
  if (studentIds.length > 0) {
    resourceMatches.push({ selectedStudents: { $in: studentIds } });
  }

  return {
    isDeleted: { $ne: true },
    status: { $nin: ['cancelled', 'completed'] },
    finalizedAt: null,
    startsAt: { $lt: end },
    endsAt: { $gt: start },
    $or: resourceMatches,
    ...(ignoreList.length ? { _id: { $nin: ignoreList } } : {}),
  };
}

export function formatConflictMessage(clash, { trainerId, selectedStudentIds = [] }) {
  const courseTitle = clash.course?.title || 'Course';
  const timeRange = formatIstRange(clash.startsAt, clash.endsAt);
  const isTrainerClash = String(clash.trainer?._id || clash.trainer) === String(trainerId);

  if (isTrainerClash) {
    return `Trainer schedule conflict with "${clash.title}" (${courseTitle}) on ${timeRange}.`;
  }

  const requestedSet = new Set((selectedStudentIds || []).map(String));
  const overlapping = (clash.selectedStudents || []).filter((s) => requestedSet.has(String(s?._id || s)));
  const names = overlapping.map((s) => s?.name || 'Student').slice(0, 3);
  const more = overlapping.length > 3 ? ` +${overlapping.length - 3} more` : '';
  const studentLabel = names.length ? names.join(', ') + more : 'selected student';
  const trainerName = clash.trainer?.name ? ` by ${clash.trainer.name}` : '';

  return `Student schedule conflict for ${studentLabel} with "${clash.title}" (${courseTitle}${trainerName}) on ${timeRange}.`;
}

export async function assertNoConflict({ trainerId, selectedStudentIds = [], startsAt, endsAt, ignoreIds = [] }) {
  const query = buildConflictQuery({ trainerId, selectedStudentIds, startsAt, endsAt, ignoreIds });
  const clash = await LiveClass.findOne(query).populate([
    { path: 'course', select: 'title' },
    { path: 'trainer', select: 'name' },
    { path: 'selectedStudents', select: 'name' },
  ]);

  if (clash) {
    throw new ApiError(409, formatConflictMessage(clash, { trainerId, selectedStudentIds }));
  }
}
