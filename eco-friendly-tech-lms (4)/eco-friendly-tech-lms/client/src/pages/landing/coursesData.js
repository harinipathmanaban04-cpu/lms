import fullStackImg from '../../assets/courses/full-stack-development.svg';
import frontendImg from '../../assets/courses/frontend-development.svg';
import backendImg from '../../assets/courses/backend-development.svg';
import pythonImg from '../../assets/courses/python-programming.svg';
import javaImg from '../../assets/courses/java-programming.svg';
import reactImg from '../../assets/courses/react-development.svg';
import flutterImg from '../../assets/courses/flutter-development.svg';
import mobileAppImg from '../../assets/courses/mobile-app-development.svg';
import uiUxImg from '../../assets/courses/ui-ux-design.svg';
import digitalMarketingImg from '../../assets/courses/digital-marketing.svg';
import ethicalHackingImg from '../../assets/courses/ethical-hacking.svg';

export const COURSES_CATALOG = [
  {
    slug: 'full-stack-development',
    title: 'Full Stack Development',
    category: 'Web Engineering',
    iconKey: 'Layers',
    durationLabel: '6 Core Modules · Flexible Instructor-Led Schedule',
    levelNote: 'Structured Foundation to End-to-End Build',
    image: fullStackImg,
    imageAlt: 'Full Stack Development architecture with frontend, API server, and database modules',
    tagline:
      'Design, build, and connect responsive web interfaces, server-side APIs, and persistent databases into cohesive production-style applications.',
    overview:
      'Full Stack Development brings user interface design, RESTful backend engineering, and database modeling together inside one engineering workflow. Learners explore how HTTP requests flow from browser components through validation layers into MongoDB or relational schemas, gaining clarity across the complete application lifecycle.',
    whatYouWillLearn: [
      'Architect responsive multi-view web interfaces with semantic HTML, CSS systems, and JavaScript',
      'Build modular React client applications paired with predictable state and client-side routing',
      'Design RESTful backend APIs with Node.js and Express including request validation and error handling',
      'Model documents and relational entities with secure queries, indexing, and session authentication',
      'Structure end-to-end authentication flows using hashed credentials and role-based route protection',
      'Package, test, and deploy full-stack projects with version control and environment configuration',
    ],
    syllabus: [
      {
        module: 'Module 01',
        title: 'Modern Web & JavaScript Foundations',
        topics: ['Semantic DOM structure', 'Flexbox & Grid systems', 'ES6+ async patterns & fetch'],
      },
      {
        module: 'Module 02',
        title: 'Component-Driven Frontend Architecture',
        topics: ['Reusable React UI components', 'Routing & shared state flows', 'Form validation UX'],
      },
      {
        module: 'Module 03',
        title: 'Backend Services & API Engineering',
        topics: ['Node.js runtime & Express middleware', 'Input schema validation', 'Clean controller architecture'],
      },
      {
        module: 'Module 04',
        title: 'Databases & Data Modeling',
        topics: ['Schema design in MongoDB & SQL', 'Aggregation & indexing fundamentals', 'Relationship mapping'],
      },
      {
        module: 'Module 05',
        title: 'Security, Auth & Real-Time Features',
        topics: ['JWT authentication & password hashing', 'CORS & API safety practices', 'Live client-server sync'],
      },
      {
        module: 'Module 06',
        title: 'Integration Project & Code Review',
        topics: ['End-to-end capstone build', 'Debugging & API testing', 'Mentor walkthroughs'],
      },
    ],
    tools: ['HTML5', 'CSS3', 'JavaScript (ES6+)', 'React', 'Node.js', 'Express', 'MongoDB', 'Git'],
    skillsGained: [
      'End-to-end web architecture planning',
      'Frontend-to-API integration debugging',
      'REST API & schema design',
      'Authentication & session safety',
      'Collaborative Git version control',
    ],
    careerOpportunities: [
      'Junior Full Stack Developer',
      'Web Application Engineer',
      'MERN Stack Associate',
      'Software Engineer Trainee',
    ],
    whoShouldEnroll: [
      'Students building a complete portfolio across frontend and backend systems',
      'Beginners aiming to understand how complete modern web software works end to end',
      'Graduates preparing for practical full-stack technical evaluations',
      'Aspiring developers looking for structured mentor code feedback',
    ],
    courseBenefits: [
      'Balanced coverage of client UI, backend APIs, and database persistence',
      'Hands-on project milestones tracked inside LearningHub LMS',
      'Live mentor-led code walkthroughs and doubt resolution',
      'Practice quizzes and chapter-by-chapter progression tracking',
    ],
    relatedSlugs: ['frontend-development', 'backend-development', 'react-development'],
  },
  {
    slug: 'frontend-development',
    title: 'Frontend Development',
    category: 'Web Engineering',
    iconKey: 'Layout',
    durationLabel: '5 Core Modules · Flexible Instructor-Led Schedule',
    levelNote: 'Visual Craft to Interactive Browser Apps',
    image: frontendImg,
    imageAlt: 'Frontend Development desktop and mobile responsive UI grid studio workspace',
    tagline:
      'Craft accessible, responsive, high-clarity user interfaces across desktop, tablet, and mobile browsers with modern CSS and JavaScript.',
    overview:
      'Frontend Development focuses on everything learners and users see and interact with directly in the browser. You will practice translating visual layouts into clean HTML, scalable Tailwind or modern CSS rules, accessible interactive controls, and data-connected JavaScript interfaces.',
    whatYouWillLearn: [
      'Structure clean semantic HTML5 documents tailored for accessibility and screen readers',
      'Engineer fluid layouts with CSS Flexbox, Grid, and responsive utility workflows',
      'Manipulate DOM state cleanly and handle asynchronous API responses gracefully',
      'Build interactive navigation, dropdowns, forms, and responsive components from scratch',
      'Optimize layout performance, font hierarchy, asset sizing, and cross-device fidelity',
    ],
    syllabus: [
      {
        module: 'Module 01',
        title: 'Semantic HTML & Document Accessibility',
        topics: ['Landmark regions & ARIA attributes', 'Accessible forms & focus states', 'SEO-friendly structure'],
      },
      {
        module: 'Module 02',
        title: 'Modern CSS & Responsive Layout Systems',
        topics: ['Flexbox alignment', 'Two-dimensional CSS Grid', 'Responsive breakpoints & spacing tokens'],
      },
      {
        module: 'Module 03',
        title: 'Utility-First Design & Component Consistency',
        topics: ['Design token mapping', 'Interactive hover & transition states', 'Modular UI patterns'],
      },
      {
        module: 'Module 04',
        title: 'Browser JavaScript & API Integration',
        topics: ['Event delegation', 'Async/await REST consumption', 'Client-side validation & error states'],
      },
      {
        module: 'Module 05',
        title: 'UI Optimization & Portfolio Build',
        topics: ['Cross-browser checks', 'Asset optimization', 'Complete responsive web interface project'],
      },
    ],
    tools: ['HTML5', 'CSS3', 'Flexbox & Grid', 'Tailwind CSS', 'JavaScript (ES6+)', 'Browser DevTools', 'Git'],
    skillsGained: [
      'Pixel-accurate responsive layout translation',
      'Accessible keyboard and screen-reader markup',
      'Asynchronous frontend API fetching',
      'Cross-viewport debugging with DevTools',
      'Maintainable stylesheet organization',
    ],
    careerOpportunities: [
      'Junior Frontend Developer',
      'UI Engineer',
      'Web Interface Developer',
      'JavaScript Frontend Trainee',
    ],
    whoShouldEnroll: [
      'Creative problem-solvers who enjoy bringing interfaces to life in code',
      'UI/UX learners wanting to code their own responsive web designs',
      'Beginners starting a structured path into modern web software',
      'Students preparing to specialize later in React or full-stack tracks',
    ],
    courseBenefits: [
      'Direct practice translating real design references into responsive screens',
      'Mentor feedback on visual alignment, spacing, and responsiveness',
      'Structured LearningHub video lessons paired with coding exercises',
      'Downloadable study guides and interactive checkpoints',
    ],
    relatedSlugs: ['react-development', 'ui-ux-design', 'full-stack-development'],
  },
  {
    slug: 'backend-development',
    title: 'Backend Development',
    category: 'Server & APIs',
    iconKey: 'Server',
    durationLabel: '5 Core Modules · Flexible Instructor-Led Schedule',
    levelNote: 'APIs, Business Logic & Data Persistence',
    image: backendImg,
    imageAlt: 'Backend Development server API nodes and data validation pipeline diagram',
    tagline:
      'Design reliable server applications, clean REST APIs, database architectures, and secure authentication pipelines behind modern apps.',
    overview:
      'Backend Development powers application correctness, permissions, data integrity, and third-party service coordination. This track covers request routing, schema validation, database modeling, role-based access controls, structured logging, and resilient error handling.',
    whatYouWillLearn: [
      'Design clean HTTP endpoints following predictable status codes and REST conventions',
      'Enforce strict payload validation, authentication tokens, and authorization guards',
      'Model structured relational and NoSQL collections with query performance in mind',
      'Write clean service-layer business logic separated cleanly from HTTP transport',
      'Handle file uploads, background processing patterns, and automated backend testing',
    ],
    syllabus: [
      {
        module: 'Module 01',
        title: 'HTTP Fundamentals & Server Runtime Architecture',
        topics: ['Request/response lifecycles', 'Middleware pipelines', 'Environment & config safety'],
      },
      {
        module: 'Module 02',
        title: 'RESTful API Design & Validation',
        topics: ['Resource routing & pagination', 'Input schema validation', 'Centralized error handling'],
      },
      {
        module: 'Module 03',
        title: 'Database Modeling & Query Optimization',
        topics: ['Schema relationships', 'Indexes & aggregations', 'Transactions & data consistency'],
      },
      {
        module: 'Module 04',
        title: 'Authentication, Roles & API Defense',
        topics: ['Password hashing & verification', 'Stateless token workflows', 'Rate limiting & RBAC'],
      },
      {
        module: 'Module 05',
        title: 'Testing & Production Readiness',
        topics: ['API integration tests', 'Structured diagnostics', 'Deployment checklist'],
      },
    ],
    tools: ['Node.js', 'Express', 'MongoDB', 'PostgreSQL Concepts', 'REST APIs', 'JWT Auth', 'Postman', 'Git'],
    skillsGained: [
      'REST API contract design',
      'Relational and document schema modeling',
      'Authentication and role guard engineering',
      'Input validation and error recovery',
      'API debugging and verification testing',
    ],
    careerOpportunities: [
      'Junior Backend Developer',
      'API Integration Developer',
      'Node.js Developer Trainee',
      'Server-Side Software Associate',
    ],
    whoShouldEnroll: [
      'Learners interested in databases, business rules, and system reliability',
      'Frontend developers expanding into server APIs and authentication',
      'CS/IT students building backend systems for academic or capstone projects',
      'Problem-solvers drawn to structured server architecture',
    ],
    courseBenefits: [
      'Practical focus on clean separation of routes, controllers, and services',
      'Hands-on API testing habits using structured verification requests',
      'Direct trainer assistance during live sessions and LMS chat',
      'Clear progression through security, database, and testing modules',
    ],
    relatedSlugs: ['full-stack-development', 'python-programming', 'java-programming'],
  },
  {
    slug: 'python-programming',
    title: 'Python Programming',
    category: 'Core Programming',
    iconKey: 'Terminal',
    durationLabel: '5 Core Modules · Flexible Instructor-Led Schedule',
    levelNote: 'Clean Syntax to Applied Automation & Data',
    image: pythonImg,
    imageAlt: 'Python Programming code workstation with clean logic modules and analytical charts',
    tagline:
      'Build crisp algorithmic thinking and real-world software Fluency using Python across scripting, data handling, and backend utilities.',
    overview:
      'Python Programming introduces structured programming logic through readable, expressive code. Learners start with core syntax and control flow before advancing through object-oriented design, file handling, data structures, external packages, and applied problem-solving.',
    whatYouWillLearn: [
      'Write clean, idiomatic Python functions, loops, conditionals, and modular packages',
      'Apply core data structures including lists, dictionaries, tuples, and sets effectively',
      'Design reusable object-oriented classes using encapsulation and inheritance',
      'Automate file parsing, CSV/JSON transformation, and structured exception handling',
      'Connect Python scripts to APIs, databases, and introductory web/data frameworks',
    ],
    syllabus: [
      {
        module: 'Module 01',
        title: 'Python Essentials & Control Flow',
        topics: ['Variables, types & expressions', 'Conditional branching & loops', 'Readable function writing'],
      },
      {
        module: 'Module 02',
        title: 'Collections & Algorithmic Problem Solving',
        topics: ['Strings, lists, tuples & dictionaries', 'Comprehensions', 'Recursion & complexity intuition'],
      },
      {
        module: 'Module 03',
        title: 'Object-Oriented Python & Modularity',
        topics: ['Classes, methods & constructors', 'Inheritance & composition', 'Virtual environments & modules'],
      },
      {
        module: 'Module 04',
        title: 'File I/O, JSON & Error Resilience',
        topics: ['Working with files & structured data', 'Exception handling strategies', 'Logging & debugging'],
      },
      {
        module: 'Module 05',
        title: 'Applied Scripting, APIs & Next Pathways',
        topics: ['HTTP requests & JSON APIs', 'Database connectivity basics', 'Applied utility project'],
      },
    ],
    tools: ['Python 3', 'VS Code', 'Pip & Venv', 'JSON / CSV Processing', 'SQLite Basics', 'Git'],
    skillsGained: [
      'Algorithmic problem breakdown',
      'Clean readable Python coding habits',
      'Structured file & JSON data processing',
      'Object-oriented module organization',
      'Test-minded debugging and tracing',
    ],
    careerOpportunities: [
      'Junior Python Developer',
      'Automation Scripting Associate',
      'Backend / Data Foundation Trainee',
      'Software Developer Trainee',
    ],
    whoShouldEnroll: [
      'First-time programmers starting their coding foundation carefully',
      'Students preparing for data, automation, or Python web tracks',
      'Professionals automating manual file, report, or workflow tasks',
      'Security and backend learners seeking reliable scripting fluency',
    ],
    courseBenefits: [
      'Step-by-step introduction suited for beginners with real exercises',
      'Clear walkthroughs of common errors and debugging strategies',
      'Structured LearningHub LMS quizzes and trainer code reviews',
      'Direct bridge into full-stack, data, or automation domains',
    ],
    relatedSlugs: ['backend-development', 'full-stack-development', 'ethical-hacking'],
  },
  {
    slug: 'java-programming',
    title: 'Java Programming',
    category: 'Core Programming',
    iconKey: 'Cpu',
    durationLabel: '5 Core Modules · Flexible Instructor-Led Schedule',
    levelNote: 'Strongly-Typed OOP to Enterprise Services',
    image: javaImg,
    imageAlt: 'Java Programming object-oriented module hierarchy and structured engineering desk',
    tagline:
      'Master strongly-typed Java programming, object-oriented architecture, collections, exception safety, and structured backend foundations.',
    overview:
      'Java Programming remains a cornerstone of enterprise software systems, cross-platform backends, and technical interviews. Learners build solid command of JVM concepts, object-oriented principles, the Java Collections Framework, database connectivity, and clean testing practices.',
    whatYouWillLearn: [
      'Understand JVM execution, static typing, methods, arrays, and structured flow control',
      'Implement core OOP principles: encapsulation, inheritance, polymorphism, and interfaces',
      'Work fluently with the Java Collections Framework (List, Set, Map) and generics',
      'Design resilient exception handling, file streams, and structured package layouts',
      'Bridge core Java knowledge toward JDBC database access and Spring architecture concepts',
    ],
    syllabus: [
      {
        module: 'Module 01',
        title: 'Java Syntax & JVM Foundations',
        topics: ['JDK setup & memory basics', 'Types, operators & loops', 'Strings & arrays'],
      },
      {
        module: 'Module 02',
        title: 'Object-Oriented Software Design',
        topics: ['Classes & constructors', 'Abstract classes vs interfaces', 'Solid design principles intro'],
      },
      {
        module: 'Module 03',
        title: 'Collections Framework & Generics',
        topics: ['ArrayList, HashMap & TreeSet', 'Iterators & comparators', 'Type safety with generics'],
      },
      {
        module: 'Module 04',
        title: 'Exceptions, Streams & Concurrency Intro',
        topics: ['Checked vs unchecked exceptions', 'Streams & lambda expressions', 'Basic thread concepts'],
      },
      {
        module: 'Module 05',
        title: 'Database Connectivity & Console/Web Bridge',
        topics: ['JDBC query execution', 'Structured layered architecture', 'Applied Java project'],
      },
    ],
    tools: ['Java (JDK)', 'IntelliJ IDEA / Eclipse', 'Java Collections', 'JDBC', 'Maven Basics', 'Git'],
    skillsGained: [
      'Object-oriented modeling and refactoring',
      'Collection selection and generic typing',
      'Robust exception design',
      'Debugging compiled strongly-typed code',
      'Enterprise-style modular packaging',
    ],
    careerOpportunities: [
      'Junior Java Developer',
      'Core Software Trainee',
      'Backend Engineering Associate',
      'QA Automation Foundation Track',
    ],
    whoShouldEnroll: [
      'Engineering and computer science students strengthening core OOP fundamentals',
      'Learners preparing for Java-centric enterprise technical interviews',
      'Aspiring Android or enterprise Spring backend developers',
      'Developers transitioning from basic coding into strongly-typed languages',
    ],
    courseBenefits: [
      'Clear visual grounding in object models and class relationships',
      'Consistent mentor feedback on OOP structure and naming habits',
      'Structured LearningHub assignments and knowledge quizzes',
      'Strong gateway to backend enterprise engineering',
    ],
    relatedSlugs: ['backend-development', 'full-stack-development', 'mobile-app-development'],
  },
  {
    slug: 'react-development',
    title: 'React Development',
    category: 'Web Engineering',
    iconKey: 'Atom',
    durationLabel: '5 Core Modules · Flexible Instructor-Led Schedule',
    levelNote: 'Interactive SPAs & Component Systems',
    image: reactImg,
    imageAlt: 'React Development component tree diagram and modular user interface panels',
    tagline:
      'Architect scalable, component-driven web applications with React hooks, client-side routing, state patterns, and REST APIs.',
    overview:
      'React Development centers on building clean, predictable user interfaces out of composable components. Students move beyond basic JSX syntax to understand render cycles, custom hooks, URL routing, API synchronization, and practical UI maintainability.',
    whatYouWillLearn: [
      'Think in React by decomposing screens into reusable, single-responsibility components',
      'Manage local state, derived values, context providers, and side effects cleanly with Hooks',
      'Implement multi-page client navigation and protected routes with React Router',
      'Synchronize asynchronous REST API data with clear loading, empty, and error states',
      'Build clean forms, interactive tables, search filters, and modular component libraries',
    ],
    syllabus: [
      {
        module: 'Module 01',
        title: 'JSX, Props & Component Composition',
        topics: ['Component hierarchy', 'Props flow & children composition', 'Conditional & list rendering'],
      },
      {
        module: 'Module 02',
        title: 'React Hooks & State Architecture',
        topics: ['useState & controlled inputs', 'useEffect lifecycle hygiene', 'Custom reusable hooks'],
      },
      {
        module: 'Module 03',
        title: 'Routing & Multi-Page Experience',
        topics: ['React Router routes & params', 'Nested layouts', 'Protected route patterns'],
      },
      {
        module: 'Module 04',
        title: 'Shared Context & API Integration',
        topics: ['Context API trade-offs', 'Fetch/Axios patterns', 'Optimistic & error UI states'],
      },
      {
        module: 'Module 05',
        title: 'Performance, Bundling & Capstone UI',
        topics: ['Code splitting with lazy/Suspense', 'Memoization essentials', 'Production dashboard project'],
      },
    ],
    tools: ['React 18', 'Vite', 'React Router', 'JavaScript (ES6+)', 'Tailwind CSS', 'React DevTools', 'Git'],
    skillsGained: [
      'Modular UI component design',
      'Clean React Hook and state management',
      'Client-side routing and form UX',
      'Async data fetching and state synchronization',
      'Component debugging via React DevTools',
    ],
    careerOpportunities: [
      'Junior React Developer',
      'Frontend UI Engineer',
      'SPA Application Developer',
      'MERN Frontend Specialist',
    ],
    whoShouldEnroll: [
      'HTML/CSS/JavaScript learners ready for modern component frameworks',
      'Frontend developers formalizing React Hooks and routing architecture',
      'UI designers branching into interactive React prototype implementation',
      'Full-stack students strengthening client architecture depth',
    ],
    courseBenefits: [
      'Focused practice building real dashboard, modal, and filter interactions',
      'Code hygiene reviews avoiding duplicated UI logic and messy state',
      'Interactive LearningHub tracking and trainer feedback',
      'Smooth bridge into full MERN Stack development',
    ],
    relatedSlugs: ['frontend-development', 'full-stack-development', 'ui-ux-design'],
  },
  {
    slug: 'flutter-development',
    title: 'Flutter Development',
    category: 'Mobile Engineering',
    iconKey: 'Smartphone',
    durationLabel: '5 Core Modules · Flexible Instructor-Led Schedule',
    levelNote: 'Single Codebase for Android & iOS',
    image: flutterImg,
    imageAlt: 'Flutter Development dual smartphone screens displaying crisp cross-platform mobile interfaces',
    tagline:
      'Build expressive, cross-platform mobile experiences from one Dart and Flutter codebase with responsive widgets and API connectivity.',
    overview:
      'Flutter Development enables engineers to create cohesive mobile applications for Android and iOS using Dart and declarative widget trees. Learners explore layout composition, navigation flows, structured state management, local storage, and REST API data integration.',
    whatYouWillLearn: [
      'Write clean Dart programs leveraging null safety, futures, streams, and clean OOP patterns',
      'Compose adaptable mobile screens using Stateless and Stateful Flutter widgets',
      'Design responsive navigation stacks, bottom bars, drawers, and validated user forms',
      'Manage application state cleanly and integrate asynchronous REST backend data',
      'Test layout constraints across varied phone screen dimensions and prepare builds',
    ],
    syllabus: [
      {
        module: 'Module 01',
        title: 'Dart Language & Async Foundations',
        topics: ['Sound null safety', 'Classes & mixins', 'Futures & async/await in Dart'],
      },
      {
        module: 'Module 02',
        title: 'Flutter Widget Tree & Responsive UI',
        topics: ['Material layout widgets', 'Custom reusable cards & buttons', 'Adaptive spacing & theming'],
      },
      {
        module: 'Module 03',
        title: 'Navigation & Form Interactions',
        topics: ['Multi-screen routing', 'Form controllers & validation', 'Feedback snackbars & dialogs'],
      },
      {
        module: 'Module 04',
        title: 'State Management & API Persistence',
        topics: ['Clean state separation', 'HTTP REST requests & JSON models', 'Local preferences storage'],
      },
      {
        module: 'Module 05',
        title: 'Mobile Testing & Cross-Platform Project',
        topics: ['Widget debugging tools', 'Overflow prevention', 'Complete cross-platform app build'],
      },
    ],
    tools: ['Flutter SDK', 'Dart', 'Android Studio / VS Code', 'REST APIs', 'DevTools Inspector', 'Git'],
    skillsGained: [
      'Cross-platform widget composition',
      'Asynchronous Dart networking',
      'Clean mobile navigation structuring',
      'Adaptive multi-screen layout testing',
      'Reusable theme and component styling',
    ],
    careerOpportunities: [
      'Junior Flutter Developer',
      'Cross-Platform Mobile Trainee',
      'Mobile UI Developer',
      'App Engineering Associate',
    ],
    whoShouldEnroll: [
      'Students aiming to build both Android and iOS apps efficiently',
      'Web developers expanding into native-feeling mobile development',
      'Entrepreneurs and creators prototyping interactive mobile products',
      'Beginners excited by immediate visual feedback on emulators/devices',
    ],
    courseBenefits: [
      'Hands-on layout craft across different phone viewport dimensions',
      'Step-by-step Dart grounding before complex app architecture',
      'Direct guidance on avoiding common mobile scroll/overflow issues',
      'LMS-tracked progress and mentor walkthroughs',
    ],
    relatedSlugs: ['mobile-app-development', 'ui-ux-design', 'react-development'],
  },
  {
    slug: 'mobile-app-development',
    title: 'Mobile App Development',
    category: 'Mobile Engineering',
    iconKey: 'TabletSmartphone',
    durationLabel: '5 Core Modules · Flexible Instructor-Led Schedule',
    levelNote: 'Mobile Product Architecture & Native Lifecycle',
    image: mobileAppImg,
    imageAlt: 'Mobile App Development cross-device studio showing native interface components',
    tagline:
      'Learn end-to-end mobile application engineering covering device lifecycles, responsive touch UX, API sync, and store readiness concepts.',
    overview:
      'Mobile App Development goes beyond individual widgets to examine how mobile applications behave on real devices—from screen lifecycle events, touch ergonomics, offline awareness, and secure token persistence to connecting cleanly with backend cloud services.',
    whatYouWillLearn: [
      'Understand mobile OS architecture, activity/screen lifecycles, and permission workflows',
      'Design thumb-friendly navigation bars, lists, search screens, and onboarding layouts',
      'Handle offline states, local device caching, and resilient REST API synchronization',
      'Implement secure session token storage and input validation on mobile forms',
      'Package mobile artifacts and evaluate usability across physical and emulated devices',
    ],
    syllabus: [
      {
        module: 'Module 01',
        title: 'Mobile Platform Ecosystem & Setup',
        topics: ['Android & iOS UI guidelines', 'Emulators & physical device debugging', 'App lifecycles'],
      },
      {
        module: 'Module 02',
        title: 'Touch-First Interfaces & Navigation Patterns',
        topics: ['Stack, tab & drawer flows', 'Smooth scrolling lists', 'Responsive tablet adaptation'],
      },
      {
        module: 'Module 03',
        title: 'Backend Sync & Local Persistence',
        topics: ['REST API clients', 'SQLite / key-value caching', 'Graceful loading & retry states'],
      },
      {
        module: 'Module 04',
        title: 'Device Capabilities & App Security',
        topics: ['Runtime permissions etiquette', 'Secure credential handling', 'Error handling'],
      },
      {
        module: 'Module 05',
        title: 'Testing, Profiling & Release Prep',
        topics: ['UI performance profiling', 'Signed build concepts', 'Applied mobile project'],
      },
    ],
    tools: ['Mobile SDKs', 'Cross-Platform Frameworks', 'REST Clients', 'Device Emulators', 'Local Storage', 'Git'],
    skillsGained: [
      'Mobile screen lifecycle management',
      'Touch-ergonomic UI design patterns',
      'Offline-aware networking and caching',
      'Emulator and performance profiling',
      'Structured release preparation workflow',
    ],
    careerOpportunities: [
      'Junior Mobile App Developer',
      'Application Support Engineer',
      'Mobile Product Prototype Developer',
      'Junior Software Engineer',
    ],
    whoShouldEnroll: [
      'Learners interested in smartphone product workflows as a whole',
      'Students building mobile companion apps for backend platforms',
      'Developers comparing native vs cross-platform engineering trade-offs',
      'Aspiring product builders planning end-to-end mobile experiences',
    ],
    courseBenefits: [
      'Practical emphasis on mobile UX constraints and device behavior',
      'Structured assignments covering real API connectivity',
      'Instructor reviews focused on usability and clean architecture',
      'Integrated LearningHub materials, quizzes, and live Q&A',
    ],
    relatedSlugs: ['flutter-development', 'ui-ux-design', 'backend-development'],
  },
  {
    slug: 'ui-ux-design',
    title: 'UI/UX Design',
    category: 'Product & Design',
    iconKey: 'PenTool',
    durationLabel: '5 Core Modules · Flexible Instructor-Led Schedule',
    levelNote: 'User Research to Interactive Design Systems',
    image: uiUxImg,
    imageAlt: 'UI/UX Design studio desk displaying wireframe grids, color tokens, and layout systems',
    tagline:
      'Design intuitive digital products through structured user research, clear information architecture, visual hierarchy, and interactive prototypes.',
    overview:
      'UI/UX Design unites user empathy with visual clarity. Students practice understanding user journeys, framing problem statements, mapping user flows, crafting low-to-high-fidelity wireframes, building scalable Figma component systems, and conducting usability reviews.',
    whatYouWillLearn: [
      'Apply human-centered design thinking to map personas, user pain points, and task flows',
      'Organize navigation and information architecture so complex interfaces feel effortless',
      'Establish disciplined typography scales, color contrast ratios, spacing grids, and visual hierarchy',
      'Build reusable Figma component libraries, variants, and auto-layout responsive frames',
      'Create clickable interactive prototypes and prepare clean developer-ready specs',
    ],
    syllabus: [
      {
        module: 'Module 01',
        title: 'UX Foundations & User Research',
        topics: ['Empathy mapping & personas', 'Problem framing', 'Competitive usability review'],
      },
      {
        module: 'Module 02',
        title: 'Information Architecture & Wireframing',
        topics: ['Sitemaps & user journeys', 'Low-fidelity sketching', 'Task flow simplification'],
      },
      {
        module: 'Module 03',
        title: 'Visual Design & Design Systems',
        topics: ['Color accessibility & hierarchy', 'Typographic rhythm', 'Spacing & grid discipline'],
      },
      {
        module: 'Module 04',
        title: 'Component Libraries & Interactive Prototyping',
        topics: ['Figma auto-layout & variants', 'Micro-interaction transitions', 'Design system tokens'],
      },
      {
        module: 'Module 05',
        title: 'Usability Evaluation & Case Study Presentation',
        topics: ['Feedback iteration loops', 'Developer handoff discipline', 'Structured UI/UX portfolio project'],
      },
    ],
    tools: ['Figma', 'Wireframing Kits', 'Design Systems', 'Prototyping Flows', 'Contrast Checkers'],
    skillsGained: [
      'User flow mapping and wireframing',
      'Accessible typography and color pairing',
      'Reusable component system architecture',
      'Interactive Figma prototyping',
      'Structured design critique and iteration',
    ],
    careerOpportunities: [
      'Junior UI/UX Designer',
      'Product Design Trainee',
      'Visual Interface Designer',
      'Design Systems Associate',
    ],
    whoShouldEnroll: [
      'Creative thinkers drawn to product usability and visual craftsmanship',
      'Frontend developers wanting deeper command of UX hierarchy and Figma',
      'Career switchers entering digital product design with structured practice',
      'Students building thoughtful UI/UX case studies',
    ],
    courseBenefits: [
      'Practical critique focused on clarity, hierarchy, and restraint—not clutter',
      'Step-by-step practice from raw research notes to interactive prototype',
      'Direct mentorship bridging design choices and frontend feasibility',
      'Organized milestones and feedback inside LearningHub LMS',
    ],
    relatedSlugs: ['frontend-development', 'react-development', 'flutter-development'],
  },
  {
    slug: 'digital-marketing',
    title: 'Digital Marketing',
    category: 'Growth & Analytics',
    iconKey: 'Megaphone',
    durationLabel: '5 Core Modules · Flexible Instructor-Led Schedule',
    levelNote: 'Search, Content Strategy & Analytics',
    image: digitalMarketingImg,
    imageAlt: 'Digital Marketing growth curve chart and conversion funnel workspace display',
    tagline:
      'Plan measurable digital growth campaigns across search engine optimization, content positioning, social channels, and performance analytics.',
    overview:
      'Digital Marketing trains learners to connect real audience needs with structured, measurable online channels. Rather than guesswork posting, students study search intent, on-page and technical SEO structure, campaign copy clarity, funnel thinking, and ethical analytics interpretation.',
    whatYouWillLearn: [
      'Conduct keyword intent research and align landing page structure with search visibility',
      'Implement clean on-page SEO fundamentals including headings, meta tags, and internal linking',
      'Plan structured social and content calendars tailored for specific audience stages',
      'Configure conversion thinking, campaign goals, and landing-page clarity principles',
      'Interpret core web metrics responsibly to refine campaign ROI and messaging',
    ],
    syllabus: [
      {
        module: 'Module 01',
        title: 'Digital Ecosystem & Audience Positioning',
        topics: ['Customer journey stages', 'Value proposition clarity', 'Channel selection basics'],
      },
      {
        module: 'Module 02',
        title: 'Search Engine Optimization (SEO) Foundations',
        topics: ['Keyword research & intent', 'On-page content & metadata', 'Technical site health concepts'],
      },
      {
        module: 'Module 03',
        title: 'Content & Social Channel Strategy',
        topics: ['Editorial planning', 'Format adaptation across channels', 'Brand voice consistency'],
      },
      {
        module: 'Module 04',
        title: 'Paid Acquisition & Campaign Fundamentals',
        topics: ['Search & social ad structure concepts', 'Audience targeting logic', 'Landing page alignment'],
      },
      {
        module: 'Module 05',
        title: 'Analytics, Funnels & Reporting',
        topics: ['Traffic vs conversion metrics', 'A/B testing thinking', 'Applied campaign plan project'],
      },
    ],
    tools: ['SEO Audit Frameworks', 'Keyword Planning Tools', 'Web Analytics Concepts', 'Content Calendars', 'Spreadsheet Reporting'],
    skillsGained: [
      'Search intent mapping and on-page SEO',
      'Structured editorial and campaign planning',
      'Funnel conversion diagnostics',
      'Clear marketing copywriting habits',
      'Metric-based campaign reporting',
    ],
    careerOpportunities: [
      'Digital Marketing Executive Trainee',
      'SEO Analyst Associate',
      'Content & Social Media Coordinator',
      'Performance Marketing Trainee',
    ],
    whoShouldEnroll: [
      'Graduates pursuing strategic communication and measurable growth roles',
      'Small business builders wanting disciplined online visibility methods',
      'Content creators organizing structured SEO and campaign habits',
      'Designers and web builders seeking stronger conversion awareness',
    ],
    courseBenefits: [
      'Grounded approach prioritizing real metrics and audience clarity over hype',
      'Practical campaign briefs with constructive mentor evaluation',
      'Organized LMS study materials, live classes, and checkpoints',
      'Clear collaboration insight alongside web engineering teams',
    ],
    relatedSlugs: ['ui-ux-design', 'frontend-development', 'full-stack-development'],
  },
  {
    slug: 'ethical-hacking',
    title: 'Ethical Hacking',
    category: 'Cybersecurity & Defense',
    iconKey: 'ShieldCheck',
    durationLabel: '6 Core Modules · Flexible Instructor-Led Schedule',
    levelNote: 'Responsible Security & Defensive Practice',
    image: ethicalHackingImg,
    imageAlt: 'Ethical Hacking cybersecurity workstation showing emerald network shield and packet topology analysis',
    tagline:
      'Learn ethical hacking fundamentals, networking protocols, Linux command workflows, vulnerability discovery, and defensive security awareness responsibly.',
    overview:
      'Ethical Hacking focuses on understanding how systems fail so organizations can defend them responsibly and legally. Grounded strictly in authorized testing ethics, students build essential depth in TCP/IP networking, Linux systems, traffic observation, common web/application flaws (OWASP), and defensive remediation reporting.',
    whatYouWillLearn: [
      'Understand cybersecurity ethics, legal authorization boundaries, and responsible disclosure',
      'Analyze TCP/IP networking, DNS, HTTP/HTTPS, ports, and packet inspection fundamentals',
      'Navigate Linux terminals, file permissions, services, and shell administration comfortably',
      'Trace reconnaissance, network discovery, and authorized vulnerability scanning concepts in safe labs',
      'Recognize common application security risks (OWASP Top 10 concepts) and how engineers patch them',
      'Document security observations cleanly with practical remediation recommendations',
    ],
    syllabus: [
      {
        module: 'Module 01',
        title: 'Cybersecurity Foundations & Ethical Rules of Engagement',
        topics: ['CIA triad & threat landscape', 'Legal scope & authorization', 'Responsible vulnerability disclosure'],
      },
      {
        module: 'Module 02',
        title: 'Computer Networking & Protocol Analysis',
        topics: ['OSI & TCP/IP models', 'Subnetting, ports & DNS', 'Packet capture analysis basics'],
      },
      {
        module: 'Module 03',
        title: 'Linux Fundamentals & System Hardening',
        topics: ['Shell navigation & scripting basics', 'Users, groups & permissions', 'Logs & service inspection'],
      },
      {
        module: 'Module 04',
        title: 'Reconnaissance & Vulnerability Concepts (Lab Scope)',
        topics: ['Passive vs active information gathering', 'Service enumeration concepts', 'Understanding CVE severity'],
      },
      {
        module: 'Module 05',
        title: 'Web Application Security & OWASP Awareness',
        topics: ['Injection & XSS prevention concepts', 'Broken access control risks', 'Authentication & session hygiene'],
      },
      {
        module: 'Module 06',
        title: 'Security Awareness, Defense & Reporting',
        topics: ['Firewall & least-privilege basics', 'Social engineering defense', 'Writing clear security findings reports'],
      },
    ],
    tools: ['Linux Environment', 'Wireshark Basics', 'Nmap Concepts', 'Bash Shell', 'OWASP Guidelines', 'Security Checklists'],
    skillsGained: [
      'Network protocol and port inspection fluency',
      'Confident Linux terminal & permission hygiene',
      'Vulnerability identification and severity reasoning',
      'Web application security threat awareness',
      'Structured security documentation & remediation advice',
    ],
    careerOpportunities: [
      'Junior Cybersecurity Support Analyst',
      'Security Operations (SOC) Foundation Trainee',
      'Application Security Awareness Associate',
      'Network & System Administration Trainee',
    ],
    whoShouldEnroll: [
      'IT and computer science students building serious defensive security depth',
      'Web developers wanting to write breach-resistant APIs and user interfaces',
      'Aspiring network and system administrators learning hardening discipline',
      'Learners committed to strict ethical and authorized security practice',
    ],
    courseBenefits: [
      'Strong emphasis on networking and Linux foundations rather than shortcuts',
      'Dedicated focus on legal boundaries, security awareness, and clean remediation',
      'Instructor-led sessions and LearningHub LMS assessments',
      'Directly reinforces secure coding habits across backend and web projects',
    ],
    relatedSlugs: ['backend-development', 'python-programming', 'full-stack-development'],
  },
];

export function getCourseBySlug(slug) {
  return COURSES_CATALOG.find((course) => course.slug === slug) || null;
}

export function getRelatedCourses(course) {
  if (!course || !Array.isArray(course.relatedSlugs)) return [];
  return course.relatedSlugs.map((slug) => getCourseBySlug(slug)).filter(Boolean);
}
