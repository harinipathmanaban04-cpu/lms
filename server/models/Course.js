import mongoose from 'mongoose';
const { Schema } = mongoose;

const courseSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    code: { type: String, trim: true, uppercase: true, default: '' },
    description: { type: String, default: '', maxlength: 4000 },
    image: { type: String, default: '' },
    trainer: { type: Schema.Types.ObjectId, ref: 'User', index: true, default: null },
    trainers: [{ type: Schema.Types.ObjectId, ref: 'User', index: true }],
    status: { type: String, enum: ['active', 'archived'], default: 'active' },
  },
  { timestamps: true }
);
export const Course = mongoose.model('Course', courseSchema);

/** Returns deduplicated string IDs of all trainers assigned to a course (supporting legacy single `trainer` and `trainers[]`). */
export function courseTrainerIds(course) {
  if (!course) return [];
  const raw = [
    ...(Array.isArray(course.trainers) ? course.trainers : []),
    ...(course.trainer ? [course.trainer] : []),
  ];
  return [...new Set(raw.map((t) => String(t?._id || t)).filter(Boolean))];
}

/** Returns populated trainer objects for a course, deduplicated and preserving order. */
export function courseTrainerList(course) {
  if (!course) return [];
  const seen = new Set();
  const list = [];
  for (const t of [...(Array.isArray(course.trainers) ? course.trainers : []), ...(course.trainer ? [course.trainer] : [])]) {
    const id = String(t?._id || t || '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (t && typeof t === 'object' && t.name) list.push(t);
  }
  return list;
}

/** MongoDB filter matching any course assigned to `trainerId` (either via `trainers[]` or legacy `trainer`). */
export function courseQueryForTrainer(trainerId) {
  return { $or: [{ trainers: trainerId }, { trainer: trainerId }] };
}

const teamSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, unique: true, maxlength: 120 },
    trainer: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    // A student can belong to only one team: the multikey unique index enforces it across documents.
    students: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);
teamSchema.index({ students: 1 }, { unique: true, sparse: true });
export const Team = mongoose.model('Team', teamSchema);
