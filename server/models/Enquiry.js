import mongoose from 'mongoose';

const { Schema } = mongoose;

const enquirySchema = new Schema(
  {
    enquiryId: { type: String, required: true, unique: true, index: true },
    fullName: { type: String, required: true, trim: true, maxlength: 120 },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 160, index: true },
    programDuration: { type: String, required: true, trim: true, maxlength: 100 },
    courseTrack: { type: String, required: true, trim: true, maxlength: 160 },
    message: { type: String, default: '', trim: true, maxlength: 2000 },
    status: { type: String, enum: ['New', 'Contacted', 'Enrolled', 'Closed'], default: 'New' },
    storageTarget: { type: String, enum: ['google-sheets', 'mongodb', 'both'], default: 'mongodb' },
    sheetsSyncStatus: { type: String, enum: ['pending', 'synced', 'failed'], default: 'pending' },
    sheetsSyncError: { type: String, default: '' },
    sheetsSyncedAt: { type: Date },
    updatedRange: { type: String, default: '' },
  },
  { timestamps: true }
);

export const Enquiry = mongoose.model('Enquiry', enquirySchema);
