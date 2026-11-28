// Centralized landing page content and verified ECO FRIENDLY TECH SOLUTIONS details.
// About Us and Why Choose Us data objects are isolated cleanly for direct copy replacement when supplied.

export const BRAND = {
  companyName: 'ECO FRIENDLY TECH SOLUTIONS',
  shortBrand: 'Eco Friendly Tech',
  platformName: 'LearningHub LMS',
  heroEyebrow: 'Eco Friendly Tech Solutions · LearningHub LMS',
  heroHeadline: 'Modern Technology Education Built Around Real Craft.',
  heroSubheadline:
    'Learn software engineering, mobile apps, UI/UX design, digital marketing, and ethical hacking through structured mentor-led training and integrated LMS progress tracking.',
  phoneDisplay: '+91 90435 38838',
  phoneHref: 'tel:+919043538838',
  whatsappHref: 'https://wa.me/919043538838',
  email: 'info@eco-friendly.tech',
  emailHref: 'mailto:info@eco-friendly.tech',
  adminEmail: 'admin@ecofriendlytech.com',
  websiteUrl: 'https://eco-friendly.tech/',
  address:
    'D9, NBA Tower, 2nd Floor, Office #B3, 11th C Cross, Thillai Nagar, Tiruchirappalli, Tamil Nadu 620018',
  shortLocation: 'Thillai Nagar, Tiruchirappalli',
  instagramHref: 'https://www.instagram.com/eco_friendly_techsolutions',
  facebookHref: 'https://www.facebook.com/profile.php?id=61590948122303',
  linkedinHref: 'https://www.linkedin.com/company/eco-friendly-tech-solutions/',
};

export const PRIMARY_NAV_ITEMS = [
  { label: 'Home', to: '/' },
  { label: 'Courses', to: '/courses', hasDropdown: true },
  { label: 'About', to: '/about' },
  { label: 'Why Choose Us', to: '/why-choose-us' },
  { label: 'Bootcamp', to: '/bootcamp' },
];

// Modular About Us content block — ready for direct copy update when user provides custom text.
export const ABOUT_CONTENT = {
  eyebrow: 'About Us',
  title: 'Practical Technology Training Driven by Clarity & Mentorship',
  subtitle:
    'ECO FRIENDLY TECH SOLUTIONS combines classroom-focused guidance in Tiruchirappalli with our LearningHub LMS workspace to support focused technical skill growth.',
  paragraphs: [
    'At ECO FRIENDLY TECH SOLUTIONS, learners progress through structured domain curricula backed by live instructor classes, step-by-step recorded lessons, downloadable study resources, and practical project evaluations.',
    'Rather than overwhelming beginners with disconnected tutorials, every track connects foundational engineering thinking with hands-on exercises and trainer review inside one unified platform.',
  ],
  highlights: [
    'Instructor-led sessions supported by live LearningHub attendance & materials',
    'Focused hands-on curriculum spanning web, mobile, design, growth, and security',
    'Located in Thillai Nagar, Tiruchirappalli with structured batch coordination',
  ],
};

// Modular Why Choose Us cards — ready for direct copy replacement when user provides custom items.
export const WHY_CHOOSE_DATA = {
  eyebrow: 'Why Choose Us',
  title: 'A Focused Learning Environment Designed for Real Progress',
  subtitle:
    'Every part of our training model pairs approachable mentorship with consistent tools that keep your learning structured and measurable.',
  items: [
    {
      title: 'Structured Domain Roadmaps',
      description:
        'Each course follows a clear module sequence so fundamentals build cleanly before complex application patterns.',
      iconKey: 'Compass',
    },
    {
      title: 'Direct Mentor Guidance',
      description:
        'Work closely with experienced trainers through live sessions, code explanations, and cohort messaging.',
      iconKey: 'Users',
    },
    {
      title: 'Integrated LearningHub LMS',
      description:
        'Access chapter-unlocked lessons, quizzes, materials, and attendance tracking in one cohesive portal.',
      iconKey: 'Layers',
    },
    {
      title: 'Practical Project Focus',
      description:
        'Apply every core topic immediately through structured assignments and hands-on technical milestones.',
      iconKey: 'Code2',
    },
    {
      title: 'Disciplined Security & Engineering Habits',
      description:
        'Learn readable structure, accessibility awareness, input validation, and foundational systems thinking.',
      iconKey: 'ShieldCheck',
    },
    {
      title: 'Transparent Enrollment Guidance',
      description:
        'Connect directly with our admissions desk to discuss track suitability, batch schedules, and prerequisites.',
      iconKey: 'MessageSquare',
    },
  ],
};

// Grounded in actual working modules inside the existing MERN LearningHub LMS codebase.
export const PLATFORM_BENEFITS = {
  eyebrow: 'Benefits',
  title: 'Everything Your Cohort Needs Inside LearningHub LMS',
  subtitle:
    'Our web platform keeps daily lessons, live instruction, assessments, and trainer communication cleanly organized.',
  items: [
    {
      title: 'Live Jitsi Classes & Attendance Tracking',
      description: 'Join scheduled live trainer sessions seamlessly with real-time participant attendance logging.',
      iconKey: 'Video',
    },
    {
      title: 'Sequential Chapter Video Progression',
      description: 'Master lessons step by step with tracked watch completion and structured chapter unlocking.',
      iconKey: 'PlayCircle',
    },
    {
      title: 'Interactive Quizzes & Topic Checkpoints',
      description: 'Validate understanding after chapters through practice quizzes and instant feedback scores.',
      iconKey: 'CheckCircle2',
    },
    {
      title: 'Centralized Study Materials & Notes',
      description: 'Download structured reference sheets, guides, and trainer-shared files directly per course.',
      iconKey: 'BookOpen',
    },
    {
      title: 'Direct Cohort Chat & Notifications',
      description: 'Stay aligned with batch updates, trainer responses, and announcements in real time.',
      iconKey: 'MessageCircle',
    },
    {
      title: 'Progress Analytics & Completion Flow',
      description: 'Monitor completed chapters, quiz performance, and course milestones cleanly from your portal.',
      iconKey: 'BarChart3',
    },
  ],
};

// Transparent training formats — avoids inventing specific pricing numbers or false promises.
export const PRICING_OPTIONS = {
  eyebrow: 'Pricing',
  title: 'Transparent Program Structure Without Hidden Surprises',
  subtitle:
    'Batch fees depend on the selected course depth, cohort schedule, and format. Contact our admissions team directly for current batch details.',
  plans: [
    {
      name: 'Individual Course Track',
      tag: 'Focused Single Skill',
      summary: 'Ideal for students choosing one dedicated specialization such as Python, React, UI/UX, or Ethical Hacking.',
      priceLabel: 'Admissions Quote',
      priceNote: 'Shared transparently per course track',
      features: [
        'Full access to chosen domain syllabus modules',
        'Student portal login on LearningHub LMS',
        'Chapter videos, study materials & topic quizzes',
        'Live trainer classes & doubt clarification',
      ],
      featured: false,
    },
    {
      name: 'Comprehensive Engineering Path',
      tag: 'Most Requested Format',
      summary: 'Designed for learners combining complete frontend, backend, database, or full-stack architecture mastery.',
      priceLabel: 'Custom Batch Plan',
      priceNote: 'Includes integrated multi-module project guidance',
      features: [
        'Multi-module practical architecture curriculum',
        'Guided end-to-end application exercises',
        'Trainer walkthroughs, assignments & progress tracking',
        'Direct admissions consultation for flexible scheduling',
      ],
      featured: true,
    },
    {
      name: 'Team & Campus Programs',
      tag: 'Group Training',
      summary: 'Tailored batch coordination for college cohorts or organizational skill-building initiatives.',
      priceLabel: 'Custom Cohort Plan',
      priceNote: 'Configured around group size and syllabus goals',
      features: [
        'Dedicated team setup inside LearningHub LMS',
        'Assigned cohort trainer & live session timetable',
        'Centralized attendance & performance visibility',
        'Direct coordination with our Tiruchirappalli desk',
      ],
      featured: false,
    },
  ],
};

// Concise, factual LearningHub tech & curriculum articles (zero fabricated authors/dates).
export const BLOG_GUIDES = {
  eyebrow: 'Blog & Learning Guides',
  title: 'Curriculum Notes & Technical Learning Guides',
  subtitle:
    'Concise reading from our training desk covering software foundations, mobile decisions, and cybersecurity literacy.',
  articles: [
    {
      id: 'guide-fullstack-foundations',
      category: 'Web Engineering',
      readTime: '4 min guide',
      title: 'How Frontend, Backend, and Databases Work Together in Full Stack Apps',
      excerpt:
        'Understand the clean separation between browser components, REST validation middleware, and database persistence before writing your first project.',
      body: [
        'Many beginners write UI code and backend endpoints without a mental map of how data travels cleanly across layers. Start by tracing one user action—such as submitting an attendance record or course query—from the form component in React to an Express validation schema and into a MongoDB collection.',
        'Separating transport handling from core business services keeps your code predictable, testable, and far easier to debug as application complexity grows.',
      ],
      relatedCourseSlug: 'full-stack-development',
      relatedCourseTitle: 'Full Stack Development',
    },
    {
      id: 'guide-ethical-hacking-basics',
      category: 'Cybersecurity',
      readTime: '5 min guide',
      title: 'Why Networking and Linux Come First in Ethical Hacking',
      excerpt:
        'Effective cybersecurity begins with understanding TCP/IP, ports, file permissions, and OWASP application logic—always within legal scope.',
      body: [
        'Before touching any security testing tool, every responsible ethical hacker needs strong command of how packets move across IP networks, what open TCP/UDP services expose, and how Linux controls process privileges.',
        'Pairing networking fundamentals with OWASP risk awareness helps future security analysts spot broken access controls or weak input validation clearly and explain practical fixes to development teams.',
      ],
      relatedCourseSlug: 'ethical-hacking',
      relatedCourseTitle: 'Ethical Hacking',
    },
    {
      id: 'guide-mobile-vs-react',
      category: 'Product & UI',
      readTime: '4 min guide',
      title: 'Choosing Between React, Flutter, and UI/UX Design Foundations',
      excerpt:
        'Clarify how visual design systems, browser applications, and cross-platform mobile widgets complement different career paths.',
      body: [
        'If you enjoy shaping user journeys, typography hierarchy, and wireframes before implementation, UI/UX Design gives you clear visual discipline. If building interactive web dashboards excites you most, React Development connects layout craft directly with live browser state.',
        'For learners targeting Android and iOS screens together from one structured language, Dart and Flutter provide fast multi-device composition with shared component logic.',
      ],
      relatedCourseSlug: 'flutter-development',
      relatedCourseTitle: 'Flutter Development',
    },
  ],
};

export const FOOTER_QUICK_LINKS = [
  { label: 'Home', to: '/' },
  { label: 'Courses', to: '/courses' },
  { label: 'About', to: '/about' },
  { label: 'Why Choose Us', to: '/why-choose-us' },
  { label: 'Bootcamp', to: '/bootcamp' },
  { label: 'Login', to: '/login' },
];

export const SECTION_IDS = [];

// Mission / vision are not published on eco-friendly.tech. Fill these in to show them on the About page (hidden while null).
export const MISSION_VISION = { mission: null, vision: null };
