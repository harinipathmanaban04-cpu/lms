import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true, default: '' },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['admin', 'trainer', 'student', 'SPECIAL_UPLOAD_TRAINER'], required: true, index: true },
    status: { type: String, enum: ['active', 'inactive'], default: 'active', index: true },
    canUploadWithoutTeam: { type: Boolean, default: false },
    mustChangePassword: { type: Boolean, default: false },
    avatar: { type: String, default: '' },
    firstLoginAt: { type: Date, default: null },
    firstLoginCaptured: { type: Boolean, default: false },
    lastLoginAt: Date,
    lastActivityAt: Date,
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

userSchema.index({ name: 'text', email: 'text' });

userSchema.statics.hash = (plain) => bcrypt.hash(plain, 11);
userSchema.methods.verifyPassword = function verifyPassword(plain) {
  return bcrypt.compare(plain, this.passwordHash);
};
userSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.passwordHash;
    delete ret.__v;
    return ret;
  },
});

export const User = mongoose.model('User', userSchema);
