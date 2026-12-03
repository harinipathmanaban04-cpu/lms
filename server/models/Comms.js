import mongoose from 'mongoose';
import crypto from 'crypto';
const { Schema } = mongoose;
const ref = (name, extra = {}) => ({ type: Schema.Types.ObjectId, ref: name, ...extra });

const liveClassSchema = new Schema(
  {
    course: ref('Course', { required: true, index: true }),
    trainer: ref('User', { required: true, index: true }),
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    startsAt: { type: Date, required: true, index: true },
    endsAt: { type: Date, required: true },
    meetingLink: { type: String, required: true },
    roomName: { type: String, required: true },
    selectedStudents: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: undefined, index: true },
    meetingSettings: {
      startWithAudioMuted: { type: Boolean, default: false },
      startWithVideoMuted: { type: Boolean, default: false },
      prejoinPageEnabled: { type: Boolean, default: false },
    },
    recurrence: {
      enabled: { type: Boolean, default: false },
      frequency: { type: String, enum: ['none', 'daily', 'weekly'], default: 'none' },
      count: { type: Number, default: 1 },
      seriesId: { type: String, index: true, default: '' },
    },
    status: { type: String, enum: ['scheduled', 'live', 'completed', 'cancelled'], default: 'scheduled' },
    endedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancelledBy: ref('User', { default: null }),
    cancelledReason: { type: String, default: '', maxlength: 500 },
    finalizedAt: { type: Date, default: null },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    deletedBy: ref('User', { default: null }),
  },
  { timestamps: true }
);
liveClassSchema.index({ isDeleted: 1, status: 1, startsAt: 1, endsAt: 1 });
export const LiveClass = mongoose.model('LiveClass', liveClassSchema);

const attendanceSchema = new Schema(
  {
    liveClass: ref('LiveClass', { required: true, index: true }),
    student: ref('User', { required: true, index: true }),
    course: ref('Course', { index: true }),
    scheduledStartAt: { type: Date, default: null },
    scheduledEndAt: { type: Date, default: null },
    sessions: [
      {
        sessionId: { type: String, default: () => crypto.randomUUID() },
        joinedAt: { type: Date, required: true },
        leftAt: { type: Date, default: null },
        lastHeartbeatAt: { type: Date, default: null },
        durationSeconds: { type: Number, default: 0 },
        _id: false,
      },
    ],
    firstJoinedAt: { type: Date, default: null },
    lastLeftAt: { type: Date, default: null },
    joinAttempts: { type: Number, default: 0 },
    totalSeconds: { type: Number, default: 0 },
    attendancePercentage: { type: Number, default: 0 },
    status: { type: String, enum: ['present', 'partial', 'absent'], default: 'absent' },
    inClass: { type: Boolean, default: false },
    lastActiveAt: { type: Date, default: null },
    finalizedAt: { type: Date, default: null },
  },
  { timestamps: true }
);
attendanceSchema.index({ liveClass: 1, student: 1 }, { unique: true });
attendanceSchema.index({ student: 1, liveClass: 1, inClass: 1 });
export const Attendance = mongoose.model('Attendance', attendanceSchema);

const conversationSchema = new Schema(
  {
    trainer: ref('User', { required: true, index: true }),
    student: ref('User', { required: true, index: true }),
    course: ref('Course', { index: true, default: null }),
    lastMessage: { text: String, kind: String, sender: ref('User'), at: Date },
    unreadTrainer: { type: Number, default: 0 },
    unreadStudent: { type: Number, default: 0 },
  },
  { timestamps: true }
);
conversationSchema.index({ trainer: 1, student: 1, course: 1 }, { unique: true });
export const Conversation = mongoose.model('Conversation', conversationSchema);

const messageSchema = new Schema(
  {
    conversation: ref('Conversation', { required: true, index: true }),
    sender: ref('User', { required: true }),
    senderRole: { type: String, enum: ['trainer', 'student'], required: true },
    text: { type: String, default: '', maxlength: 4000 },
    attachment: {
      provider: String,
      key: String,
      originalName: String,
      mime: String,
      size: Number,
      kind: { type: String, enum: ['image', 'file'] },
    },
    clientId: { type: String },
    deliveredAt: Date,
    readAt: Date,
    // Doubt tracking: a student message that starts an unanswered streak is a "doubt".
    isDoubt: { type: Boolean, default: false },
    respondedAt: Date,
    responseSeconds: Number,
  },
  { timestamps: true }
);
messageSchema.index({ conversation: 1, createdAt: 1 });
messageSchema.index({ conversation: 1, clientId: 1 }, { unique: true, partialFilterExpression: { clientId: { $type: 'string' } } });
export const Message = mongoose.model('Message', messageSchema);

const notificationSchema = new Schema(
  {
    recipient: ref('User', { required: true, index: true }),
    sender: ref('User', { default: null }),
    title: { type: String, required: true },
    body: { type: String, default: '' },
    type: { type: String, default: 'general' },
    link: { type: String, default: '' },
    readAt: Date,
    batchId: { type: String, index: true, default: '' },
    audience: { type: String, default: '' },
  },
  { timestamps: true }
);
notificationSchema.index({ recipient: 1, createdAt: -1 });
export const Notification = mongoose.model('Notification', notificationSchema);

const activitySchema = new Schema(
  {
    user: ref('User', { index: true }),
    userName: String,
    role: { type: String, index: true },
    action: { type: String, index: true },
    module: { type: String, index: true, default: '' },
    entity: String,
    entityId: String,
    detail: String,
    metadata: { type: Schema.Types.Mixed, default: {} },
    status: { type: String, enum: ['success', 'failed', 'info'], default: 'success' },
    ip: String,
    at: { type: Date, default: Date.now, index: true },
  },
  { versionKey: false }
);
activitySchema.index({ at: -1, role: 1, action: 1 });
activitySchema.index({ module: 1, at: -1 });
export const ActivityLog = mongoose.model('ActivityLog', activitySchema);
