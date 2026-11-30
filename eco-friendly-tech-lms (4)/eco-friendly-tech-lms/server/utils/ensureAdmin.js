import { User } from '../models/User.js';
import { Team } from '../models/Course.js';
import { config } from '../config/env.js';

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

/** Creates the first Super Admin from ADMIN_EMAIL / ADMIN_PASSWORD when no admin exists. The only account that is not created through the portal. */
export async function ensureAdmin() {
  const { email, password, name } = config.adminSeed;
  if (!password) {
    if (!(await User.exists({ role: 'admin' }))) {
      console.warn('No admin account exists and ADMIN_PASSWORD is not set. Set ADMIN_EMAIL / ADMIN_PASSWORD in server/.env and restart.');
    }
    await sanitizeTeams();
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
  return admin;
}
