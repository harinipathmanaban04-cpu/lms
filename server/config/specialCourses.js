import { Course } from '../models/Course.js';

export const SPECIAL_COURSES = [
  {
    order: 1,
    slug: 'data-analytics',
    code: 'DA101',
    title: 'Data Analytics',
    description: 'Turn raw business datasets into clear dashboards, SQL reports, and actionable insights.',
  },
  {
    order: 2,
    slug: 'data-science',
    code: 'DS102',
    title: 'Data Science',
    description: 'Build predictive machine learning models, statistical workflows, and data-driven applications.',
  },
  {
    order: 3,
    slug: 'python-full-stack',
    code: 'PFS103',
    title: 'Python Full Stack',
    description: 'Build complete web applications using Python, Django, FastAPI, and SQL.',
  },
  {
    order: 4,
    slug: 'java-full-stack',
    code: 'JFS104',
    title: 'Java Full Stack',
    description: 'Master Core Java, Spring Boot microservices, Hibernate/JPA, and MySQL.',
  },
  {
    order: 5,
    slug: 'ui-ux-design',
    code: 'UIX105',
    title: 'UI/UX Design',
    description: 'Design intuitive user journeys, wireframes, design systems, and interactive prototypes.',
  },
  {
    order: 6,
    slug: 'software-testing',
    code: 'SWT106',
    title: 'Software Testing',
    description: 'Master manual QA, test case design, API testing with Postman, and automation fundamentals.',
  },
  {
    order: 7,
    slug: 'digital-marketing',
    code: 'DMK107',
    title: 'Digital Marketing',
    description: 'Plan, launch, and measure SEO, social media, content marketing, and advertising campaigns.',
  },
  {
    order: 8,
    slug: 'medical-coding',
    code: 'MED108',
    title: 'Medical Coding',
    description: 'Learn medical terminology, anatomy, ICD-10-CM, CPT, and HCPCS Level II coding.',
  },
  {
    order: 9,
    slug: 'mern-stack',
    code: 'MRN109',
    title: 'MERN Stack',
    description: 'Build modern full-stack JavaScript applications using MongoDB, Express, React, and Node.js.',
  },
  {
    order: 10,
    slug: 'mean-stack',
    code: 'MEN110',
    title: 'MEAN Stack',
    description: 'Develop enterprise web applications using MongoDB, Express, Angular, and Node.js.',
  },
  {
    order: 11,
    slug: 'cyber-security',
    code: 'CYB111',
    title: 'Cyber Security',
    description: 'Protect networks, cloud workloads, and organizational systems through security practices.',
  },
  {
    order: 12,
    slug: 'robotic-automation',
    code: 'RPA112',
    title: 'Robotic Automation',
    description: 'Design automated workflows, intelligent bots, and process automation solutions.',
  },
  {
    order: 13,
    slug: 'ethical-hacking',
    code: 'ETH113',
    title: 'Ethical Hacking',
    description: 'Master authorized penetration testing, vulnerability assessment, and security testing.',
  },
];

function escapeRx(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Links each of the 13 special courses to its existing Course document in MongoDB
 * (matching case-insensitively by title) or creates it if missing.
 * Never creates duplicates and never modifies existing trainer assignments.
 */
export async function ensureSpecialUploadCourses() {
  const existing = await Course.find({}).sort({ createdAt: 1 }).lean();
  const byLowerTitle = new Map();
  for (const c of existing) {
    const key = String(c.title || '').trim().toLowerCase();
    if (key && !byLowerTitle.has(key)) byLowerTitle.set(key, c);
  }

  const linked = [];
  for (const spec of SPECIAL_COURSES) {
    const key = spec.title.toLowerCase();
    let doc = byLowerTitle.get(key);
    if (!doc) {
      doc = await Course.findOne({ title: new RegExp(`^${escapeRx(spec.title)}$`, 'i') }).lean();
    }
    if (!doc) {
      const created = await Course.create({
        title: spec.title,
        code: spec.code,
        description: spec.description,
        trainer: null,
        trainers: [],
        status: 'active',
      });
      doc = created.toObject();
    }
    linked.push({
      ...spec,
      courseId: String(doc._id),
      course: doc,
    });
  }
  return linked;
}
