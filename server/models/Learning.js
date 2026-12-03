import mongoose from 'mongoose';
const { Schema } = mongoose;
const ref = (name, extra = {}) => ({ type: Schema.Types.ObjectId, ref: name, ...extra });

const fileSub = {
  provider: { type: String, enum: ['local', 'cloudinary', 'r2'], default: 'local' },
  key: String, // local file name, cloudinary public id, or R2 object key
  url: String, // internal/delivery reference (never exposed directly for protected media)
  originalName: String,
  mime: String,
  size: Number,
};

export const SPECIAL_VIDEO_STATUSES = [
  'UPLOADING',
  'UPLOADED',
  'AWAITING_TRAINER_REVIEW',
  'TRAINER_REVIEWED',
  'QUIZ_ADDED',
  'READY_TO_PUBLISH',
  'PUBLISHED_TO_STUDENTS',
  'UPLOAD_FAILED',
  'PROCESSING_FAILED',
  'REJECTED_BY_TRAINER',
  'AWAITING_TRAINER_ASSIGNMENT',
  'DRAFT',
];

const specialStatusHistorySub = new Schema(
  {
    status: { type: String, enum: SPECIAL_VIDEO_STATUSES, required: true },
    note: { type: String, default: '', maxlength: 500 },
    by: ref('User', { default: null }),
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const videoSchema = new Schema(
  {
    course: ref('Course', { required: true, index: true }),
    trainer: ref('User', { required: function () { return !this.isSpecialUpload; }, default: null, index: true }),
    assignedTrainerIds: [ref('User')],
    assignedStudents: { type: [ref('User')], default: undefined, index: true },
    uploadedBy: ref('User', { default: null, index: true }),
    uploadedByName: { type: String, default: '' },
    uploaderRole: { type: String, enum: ['trainer', 'admin', 'SPECIAL_UPLOAD_TRAINER'], default: 'trainer' },
    uploaderEmail: { type: String, default: '' },
    isSpecialUpload: { type: Boolean, default: false, index: true },
    chapterTitle: { type: String, required: true, trim: true, maxlength: 160 },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 4000 },
    sequence: { type: Number, required: true }, // global unlock order within the course
    durationSec: { type: Number, required: true, min: 1 },
    file: fileSub,
    thumbnail: fileSub,
    status: { type: String, enum: ['draft', 'published'], default: 'draft', index: true },
    specialStatus: { type: String, enum: SPECIAL_VIDEO_STATUSES, default: 'DRAFT', index: true },
    specialStatusHistory: [specialStatusHistorySub],
    uploadError: { type: String, default: '', maxlength: 1000 },
    rejectionReason: { type: String, default: '', maxlength: 1000 },
    reviewedBy: ref('User', { default: null }),
    reviewedAt: { type: Date, default: null },
    r2UploadId: { type: String, default: '' },
    verifiedInR2: { type: Boolean, default: false },
    publishedAt: Date,
    transcript: { type: String, default: '', maxlength: 60000 },
    transcriptStatus: { type: String, enum: ['none', 'pending', 'processing', 'completed', 'failed'], default: 'none' },
    transcriptError: { type: String, default: '' },
    transcribedAt: { type: Date, default: null },
    quizStatus: { type: String, enum: ['none', 'generating', 'ready', 'failed'], default: 'none' },
    quizSource: { type: String, enum: ['video', 'transcript', 'manual', ''], default: '' },
    quizError: { type: String, default: '' },
  },
  { timestamps: true }
);
videoSchema.index({ course: 1, sequence: 1 });
export const Video = mongoose.model('Video', videoSchema);

const questionSchema = new Schema({
  type: { type: String, enum: ['single', 'multiple', 'boolean', 'text'], default: 'single' },
  text: { type: String, required: true, trim: true },
  options: { type: [String], default: [] },
  correctIndex: { type: Number, default: 0 },
  correctIndices: { type: [Number], default: [] },
  correctText: { type: String, default: '' },
  marks: { type: Number, default: 1, min: 0 },
  negativeMarks: { type: Number, default: 0, min: 0 },
  difficulty: { type: String, enum: ['easy', 'medium', 'hard'], default: 'medium' },
  explanation: { type: String, default: '' },
});

const quizSchema = new Schema(
  {
    kind: { type: String, enum: ['video', 'weekly'], required: true, index: true },
    course: ref('Course', { required: true, index: true }),
    trainer: ref('User', { required: true, index: true }),
    uploadedBy: ref('User', { default: null, index: true }),
    uploadedByName: { type: String, default: '' },
    video: ref('Video', { default: null }),
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '', maxlength: 5000 },
    chapterTitle: { type: String, default: '', maxlength: 200 },
    week: { type: Number, default: null },
    questions: [questionSchema],
    status: { type: String, enum: ['draft', 'published'], default: 'draft', index: true },
    publishedAt: Date,
    version: { type: Number, default: 1 },
    source: { type: String, enum: ['video', 'transcript', 'gemini-text', 'manual', ''], default: 'manual' },
    durationMin: { type: Number, default: 0 }, // 0 = untimed (video quizzes)
    maxMarks: { type: Number, default: 0 },
    passMarks: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 0 }, // 0 = unlimited (video quizzes)
    targetType: { type: String, enum: ['all', 'students'], default: 'all' },
    assignedStudents: [ref('User')],
    randomizeQuestions: { type: Boolean, default: false },
    displayResultsImmediate: { type: Boolean, default: true },
    availableFrom: Date,
    availableTo: Date,
  },
  { timestamps: true }
);
quizSchema.index({ video: 1 }, { unique: true, partialFilterExpression: { video: { $type: 'objectId' } } });
export const Quiz = mongoose.model('Quiz', quizSchema);

const attemptSchema = new Schema(
  {
    quiz: ref('Quiz', { required: true, index: true }),
    kind: { type: String, enum: ['video', 'weekly'], required: true },
    student: ref('User', { required: true, index: true }),
    course: ref('Course', { required: true, index: true }),
    video: ref('Video', { default: null }),
    attemptNo: { type: Number, required: true },
    quizVersion: { type: Number, default: 1 },
    // Per-attempt shuffle: for each question, the order in which original option indexes are shown.
    layout: [{ question: Schema.Types.ObjectId, optionOrder: [Number], _id: false }],
    status: { type: String, enum: ['in_progress', 'submitted'], default: 'in_progress' },
    startedAt: { type: Date, default: Date.now },
    submittedAt: Date,
    answers: [{ question: Schema.Types.ObjectId, selected: Number, selectedIndices: [Number], selectedText: String, correct: Boolean, _id: false }],
    totalQuestions: Number,
    attempted: { type: Number, default: 0 },
    correct: { type: Number, default: 0 },
    incorrect: { type: Number, default: 0 },
    marks: { type: Number, default: 0 },
    maxMarks: { type: Number, default: 0 },
    percentage: { type: Number, default: 0 },
    passed: { type: Boolean, default: false },
  },
  { timestamps: true }
);
attemptSchema.index({ quiz: 1, student: 1, attemptNo: 1 }, { unique: true });
export const QuizAttempt = mongoose.model('QuizAttempt', attemptSchema);

const progressSchema = new Schema(
  {
    student: ref('User', { required: true }),
    video: ref('Video', { required: true }),
    course: ref('Course', { required: true, index: true }),
    lastPosition: { type: Number, default: 0 },
    maxPosition: { type: Number, default: 0 },
    watchCompleted: { type: Boolean, default: false },
    completedAt: Date,
    passed: { type: Boolean, default: false },
    passedAt: Date,
    passedQuizVersion: { type: Number, default: null },
    bestScore: { type: Number, default: 0 },
    lastHeartbeatAt: Date,
  },
  { timestamps: true }
);
progressSchema.index({ student: 1, video: 1 }, { unique: true });
// AUDIT FIX: Add compound index for course-level passed progress queries
progressSchema.index({ course: 1, passed: 1 });
export const VideoProgress = mongoose.model('VideoProgress', progressSchema);

const materialSchema = new Schema(
  {
    course: ref('Course', { required: true, index: true }),
    trainer: ref('User', { required: true }),
    uploadedBy: ref('User', { default: null, index: true }),
    uploadedByName: { type: String, default: '' },
    video: ref('Video', { default: null }),
    chapterTitle: { type: String, default: '' },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    type: { type: String, default: 'other' }, // pdf | document | presentation | other
    assignedStudents: { type: [ref('User')], default: undefined, index: true },
    file: fileSub,
  },
  { timestamps: true }
);
export const StudyMaterial = mongoose.model('StudyMaterial', materialSchema);

const certHistorySub = new Schema(
  {
    version: Number,
    studentName: String,
    courseName: String,
    trainingStartDate: Date,
    completionDate: Date,
    issuedAt: Date,
    issuedBy: ref('User'),
    editedBy: ref('User'),
    editedAt: Date,
    number: String,
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const certSchema = new Schema(
  {
    student: ref('User', { required: true, index: true }),
    course: ref('Course', { required: true }),
    trainer: ref('User', { default: null }),
    studentName: { type: String, trim: true, default: '' },
    courseName: { type: String, trim: true, default: '' },
    trainingStartDate: { type: Date, default: null },
    completionDate: { type: Date, default: null },
    number: { type: String, unique: true },
    status: { type: String, enum: ['pending', 'approved', 'issued', 'revoked'], default: 'pending' },
    issuedBy: ref('User'),
    issuedAt: Date,
    editedBy: ref('User', { default: null }),
    lastEditedAt: { type: Date, default: null },
    revokedAt: Date,
    version: { type: Number, default: 1 },
    history: [certHistorySub],
    file: fileSub, // stored PDF in R2 / Cloudinary / local private storage
  },
  { timestamps: true }
);
certSchema.index({ student: 1, course: 1 }, { unique: true });
export const Certificate = mongoose.model('Certificate', certSchema);

const assignmentSchema = new Schema(
  {
    course: ref('Course', { required: true, index: true }),
    trainer: ref('User', { required: true, index: true }),
    uploadedBy: ref('User', { default: null, index: true }),
    uploadedByName: { type: String, default: '' },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, default: '', maxlength: 5000 },
    chapterTitle: { type: String, default: '', maxlength: 200 },
    // AUDIT FIX: Allow empty instructions by default instead of failing Mongoose required String validation
    instructions: { type: String, default: '', maxlength: 20000 },
    referenceFiles: [fileSub],
    deadline: { type: Date, default: null },
    maxMarks: { type: Number, default: 100, min: 1 },
    passingMarks: { type: Number, default: 40, min: 0 },
    allowedFormats: { type: [String], default: ['file', 'link', 'text'] },
    targetType: { type: String, enum: ['all', 'students'], default: 'all' },
    assignedStudents: [ref('User')],
    allowResubmission: { type: Boolean, default: true },
    allowLateSubmission: { type: Boolean, default: false },
    status: { type: String, enum: ['draft', 'published', 'closed'], default: 'draft', index: true },
    publishedAt: Date,
  },
  { timestamps: true }
);
assignmentSchema.index({ course: 1, createdAt: -1 });
export const Assignment = mongoose.model('Assignment', assignmentSchema);

const submissionHistorySub = new Schema(
  {
    attemptNo: Number,
    textSubmission: { type: String, default: '' },
    linkSubmission: { type: String, default: '' },
    files: [fileSub],
    submittedAt: Date,
    marks: Number,
    feedback: String,
    evaluatedAt: Date,
    resubmissionReason: String,
    resubmissionDeadline: Date,
  },
  { _id: false }
);

const submissionSchema = new Schema(
  {
    assignment: ref('Assignment', { required: true, index: true }),
    course: ref('Course', { required: true, index: true }),
    trainer: ref('User', { required: true, index: true }),
    student: ref('User', { required: true, index: true }),
    textSubmission: { type: String, default: '', maxlength: 50000 },
    linkSubmission: { type: String, default: '', trim: true, maxlength: 2000 },
    files: [fileSub],
    submittedAt: { type: Date, default: Date.now },
    // AUDIT FIX: Include 'draft' in status enum to match draft submissions saved by studentAssignments route
    status: { type: String, enum: ['draft', 'submitted', 'evaluated', 'resubmission_requested'], default: 'submitted', index: true },
    isDraft: { type: Boolean, default: false },
    marks: { type: Number, default: null },
    feedback: { type: String, default: '', maxlength: 5000 },
    evaluatedAt: Date,
    resubmissionReason: { type: String, default: '', maxlength: 2000 },
    resubmissionDeadline: Date,
    attemptNo: { type: Number, default: 1 },
    history: [submissionHistorySub],
  },
  { timestamps: true }
);
submissionSchema.index({ assignment: 1, student: 1 }, { unique: true });
submissionSchema.index({ student: 1, status: 1 });
submissionSchema.index({ student: 1, evaluatedAt: -1 });
export const AssignmentSubmission = mongoose.model('AssignmentSubmission', submissionSchema);
