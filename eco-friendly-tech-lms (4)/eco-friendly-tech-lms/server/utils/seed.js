/* Development seed: creates the Super Admin and a small demo organisation. Safe to re-run (skips existing emails).
   NOT for production: it uses well-known passwords. */
import { config } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';
import { User } from '../models/User.js';
import { Course, Team } from '../models/Course.js';

if (config.isProd) { console.error('Refusing to seed demo data in production.'); process.exit(1); }

const PASS = { admin: process.env.ADMIN_PASSWORD || 'Admin@12345', trainer: 'Trainer@12345', student: 'Student@12345' };
await connectDB();

async function ensure(role, name, email, phone) {
  let u = await User.findOne({ email });
  if (!u) u = await User.create({ name, email, phone, role, passwordHash: await User.hash(PASS[role]) });
  return u;
}

const admin = await ensure('admin', config.adminSeed.name, config.adminSeed.email, '+91 90000 00001');
const t1 = await ensure('trainer', 'Anita Rao', 'anita.trainer@ecofriendlytech.com', '+91 90000 10001');
const t2 = await ensure('trainer', 'Vikram Nair', 'vikram.trainer@ecofriendlytech.com', '+91 90000 10002');
const students = await Promise.all([
  ['Rahul Verma', 'rahul.student@ecofriendlytech.com'], ['Sneha Iyer', 'sneha.student@ecofriendlytech.com'],
  ['Arjun Reddy', 'arjun.student@ecofriendlytech.com'], ['Meera Joshi', 'meera.student@ecofriendlytech.com'],
].map(([n, e], i) => ensure('student', n, e, `+91 90000 2000${i + 1}`)));

const c1 = (await Course.findOne({ title: 'Solar PV Fundamentals' })) || (await Course.create({ title: 'Solar PV Fundamentals', code: 'SOL101', description: 'Photovoltaic basics, system components and safe installation practice.', trainer: t1._id }));
const c2 = (await Course.findOne({ title: 'Energy Auditing Essentials' })) || (await Course.create({ title: 'Energy Auditing Essentials', code: 'EAU201', description: 'Measure, analyse and reduce energy consumption in buildings.', trainer: t1._id }));
const c3 = (await Course.findOne({ title: 'Wind Energy Basics' })) || (await Course.create({ title: 'Wind Energy Basics', code: 'WND101', description: 'Turbine types, siting and performance.', trainer: t2._id }));
if (!(await Team.findOne({ name: 'Solar Batch A' }))) await Team.create({ name: 'Solar Batch A', trainer: t1._id, students: [students[0]._id, students[1]._id], createdBy: admin._id });
if (!(await Team.findOne({ name: 'Wind Batch B' }))) await Team.create({ name: 'Wind Batch B', trainer: t2._id, students: [students[2]._id], createdBy: admin._id });

console.log('\nDevelopment accounts (change/delete before any real use):');
console.log(`  Super Admin : ${admin.email}  /  ${PASS.admin}`);
console.log(`  Trainer     : ${t1.email}  /  ${PASS.trainer}`);
console.log(`  Trainer     : ${t2.email}  /  ${PASS.trainer}`);
console.log(`  Students    : rahul|sneha|arjun|meera.student@ecofriendlytech.com  /  ${PASS.student}  (meera is intentionally unassigned)\n`);
await disconnectDB();
