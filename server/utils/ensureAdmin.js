import { User } from '../models/User.js';
import { Team } from '../models/Course.js';
import { config } from '../config/env.js';
import { ensureSpecialUploadCourses } from '../config/specialCourses.js';

export async function sanitizeTeams() {
  try {
    const teams = await Team.find({}).populate('trainer', 'role').lean();
    for (const t of teams) {
      const trainerId = String(t.trainer?._id || t.trainer);
      const cleanStudents = (t.students || []).filter((s) => String(s) !== trainerId);
      if (cleanStudents.length !== (t.students || []).length) {
        await Team.updateOne({ _id: t._id }, { $set: { students: cleanStudents } });
        console.log(`Sanitized team ${t.name}: removed self-assigned trainer from students list`);
      }
    }
  } catch (err) {
    console.warn('Team sanitization notice:', err.message);
  }
}

export async function ensureSpecialTrainerPermissions() {
  try {
    const targetEmail = String(process.env.SPECIAL_UPLOAD_TRAINER_EMAIL || '').trim().toLowerCase();
    const query = { role: 'trainer', email: targetEmail || 'sakthiganesh@ecofriendlytech.com' };
    const trainer = await User.findOne(query).select('_id email canUploadWithoutTeam');
    if (trainer && !trainer.canUploadWithoutTeam) {
      await User.updateOne({ _id: trainer._id }, { $set: { canUploadWithoutTeam: true } });
      console.log(`Enabled canUploadWithoutTeam permission for trainer ${trainer.email} (${trainer._id})`);
    }
  } catch (err) {
    console.warn('Special trainer permission check notice:', err.message);
  }
}

export async function ensureSpecialUploadTrainer() {
  try {
    const email = config.specialUploader?.email || 'sakthiganesh@ecofriendlytech.com';
    const name = config.specialUploader?.name || 'Sakthiganesh';
    const password = config.specialUploader?.password || '';
    if (!email) return null;

    let user = await User.findOne({ email });
    if (!user) {
      if (!password) {
        console.warn(`Special Upload Trainer (${email}) not created: SPECIAL_UPLOAD_TRAINER_PASSWORD is not set.`);
        return null;
      }
      user = await User.create({
        name,
        email,
        role: 'SPECIAL_UPLOAD_TRAINER',
        status: 'active',
        mustChangePassword: true,
        passwordHash: await User.hash(password),
      });
      console.log(`Special Upload Trainer created: ${email}`);
    } else if (user.role !== 'admin' && user.role !== 'SPECIAL_UPLOAD_TRAINER') {
      user.role = 'SPECIAL_UPLOAD_TRAINER';
      user.status = 'active';
      if (!user.firstLoginAt) user.mustChangePassword = true;
      await user.save();
      console.log(`Special Upload Trainer role provisioned for ${email}`);
    }
    await ensureSpecialUploadCourses();
    return user;
  } catch (err) {
    console.warn('Special upload trainer provisioning notice:', err.message);
    return null;
  }
}

/** Creates the first Super Admin from ADMIN_EMAIL / ADMIN_PASSWORD when no admin exists. The only account that is not created through the portal. */
export async function ensureAdmin() {
  const { email, password, name } = config.adminSeed;
  if (!password) {
    if (!(await User.exists({ role: 'admin' }))) {
      console.warn('No admin account exists and ADMIN_PASSWORD is not set. Set ADMIN_EMAIL / ADMIN_PASSWORD in server/.env and restart.');
    }
    await sanitizeTeams();
    await ensureSpecialTrainerPermissions();
    await ensureSpecialUploadTrainer();
    return null;
  }
  let admin = await User.findOne({ email });
  if (!admin) {
    admin = await User.create({ name, email, role: 'admin', passwordHash: await User.hash(password) });
    console.log(`Super Admin created: ${email}`);
  } else {
    // AUDIT FIX: Do not overwrite existing admin passwordHash on restart (preserves UI password changes)
    if (admin.status !== 'active') {
      admin.status = 'active';
      await admin.save();
    }
    console.log(`Super Admin credentials verified: ${email}`);
  }
  await sanitizeTeams();
  await ensureSpecialTrainerPermissions();
  await ensureSpecialUploadTrainer();
  return admin;
}
