import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Award, BarChart3, Briefcase, Check, CheckCircle2, Clock, Code2, Compass, Cpu, Globe, Layers,
  MapPin, Megaphone, MessageCircle, Phone, PlayCircle, Rocket, Search, ShieldCheck, Sparkles, Target, Users, Video,
} from 'lucide-react';
import LandingShell, { useEnquiry } from './LandingShell.jsx';
import { BRAND, ABOUT_CONTENT, MISSION_VISION, PLATFORM_BENEFITS } from './landingData.js';
import { COURSES_CATALOG } from './coursesData.js';
import { CourseCard, Heading, Photo, Reveal, Ring, STEPS, WRAP, useSeo } from './LandingV2.jsx';

const U = (id, w = 900) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=70`;
const IMG = {
  students: U('1522202176988-66273c2fd55f'), coding: U('1517694712202-14dd9538aa97'), team: U('1531482615713-2afd69097998'),
  class: U('1524178232363-1fb2b075b655'), code2: U('1461749280684-dccba630e2f6'), workspace: U('1498050108023-c5249f4df085'),
};
const SITE_WHY = 'https://eco-friendly.tech/assets/img/why%20us';

function PageHero({ eyebrow, title, desc, crumb, children, icon }) {
  return (
    <section className="lp-hero relative overflow-hidden pb-14 pt-28 sm:pt-32 lg:pb-20 lg:pt-36">
      <div className="lp-grid-bg pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className={`${WRAP} relative grid items-center gap-10 ${children ? 'lg:grid-cols-12' : ''}`}>
        <div className={children ? 'lg:col-span-7' : 'max-w-3xl'}>
          <nav aria-label="Breadcrumb" className="mb-4 text-xs text-[#667984]"><Link to="/" className="hover:text-[#078F91]">Home</Link> <span className="mx-1">/</span> <span className="font-semibold text-[#087B80]">{crumb}</span></nav>
          <p className="inline-flex items-center gap-2 rounded-full border border-[#CEEBE9] bg-white/80 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-[#087B80] backdrop-blur">{icon || <Sparkles className="h-3.5 w-3.5" />}{eyebrow}</p>
          <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-[#103D4B] sm:text-5xl lg:text-[3.4rem]">{title}</h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#667984] sm:text-lg">{desc}</p>
        </div>
        {children && <div className="lg:col-span-5">{children}</div>}
      </div>
    </section>
  );
}

function FloatCluster({ img, alt }) {
  return (
    <div className="relative mx-auto max-w-md pb-6">
      <Photo src={img} alt={alt} className="aspect-[4/3] w-full rounded-[28px] object-cover shadow-2xl" />
      <div className="lp-glass lp-float absolute -left-3 top-8 flex items-center gap-3 p-3" style={{ '--d': '7s', '--a': '9px' }}><Ring value={72} size={52} stroke={6} /><div><p className="text-xs font-bold text-[#103D4B]">Learning progress</p><p className="text-[11px] text-[#667984]">Tracked in LearningHub</p></div></div>
      <div className="lp-glass lp-float absolute -right-3 bottom-0 flex items-center gap-2 p-3" style={{ '--d': '8s', '--a': '11px' }}><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FF704B] text-white"><Award className="h-4 w-4" /></span><div><p className="text-xs font-bold text-[#103D4B]">Certificates</p><p className="text-[11px] text-[#667984]">On course completion</p></div></div>
    </div>
  );
}

function CtaBand({ title, desc, primary }) {
  const { openEnquiry } = useEnquiry();
  return (
    <section className="py-16 lg:py-20">
      <div className={WRAP}>
        <Reveal>
          <div className="relative overflow-hidden rounded-[32px] bg-gradient-to-br from-[#103D4B] via-[#0D474A] to-[#078F91] px-6 py-12 text-center text-white shadow-2xl sm:px-12">
            <div className="lp-blob pointer-events-none absolute -right-10 -top-10 h-64 w-64 rounded-full bg-[#16B5AA]/30 blur-3xl" />
            <h2 className="relative font-display text-3xl font-extrabold sm:text-4xl">{title}</h2>
            <p className="relative mx-auto mt-3 max-w-xl text-white/75">{desc}</p>
            <div className="relative mt-7 flex flex-wrap justify-center gap-3">
              <button type="button" onClick={() => openEnquiry(primary || 'enquiry')} className="lp-btn-coral">Enquire now <ArrowRight className="h-4 w-4" /></button>
              <Link to="/login" className="inline-flex items-center rounded-full border border-white/30 bg-white/10 px-6 py-3 text-sm font-semibold text-white backdrop-blur hover:bg-white/20">Log in to LearningHub</Link>
              <a href={BRAND.whatsappHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-white/85 hover:text-white"><MessageCircle className="h-4 w-4" />WhatsApp</a>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ─────────────── COURSES LISTING ─────────────── */
export function CoursesPage() {
  useSeo(`Courses – ${BRAND.companyName}`, 'Explore industry-focused technology courses with mentor-led training and LearningHub LMS tracking at Eco Friendly Tech Solutions.');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('All');
  const cats = useMemo(() => ['All', ...new Set(COURSES_CATALOG.map((c) => c.category))], []);
  const list = COURSES_CATALOG.filter((c) => (cat === 'All' || c.category === cat) && `${c.title} ${c.tagline} ${c.tools.join(' ')}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <LandingShell>
      <PageHero crumb="Courses" eyebrow="Explore our courses" title={<>Find the course that <span className="lp-grad-text">builds your career</span></>} desc={`${COURSES_CATALOG.length} project-based programs covering web, mobile, design, marketing and security — each with a full syllabus, tools list and learning outcomes.`} />
      <section className="pb-20">
        <div className={WRAP}>
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Course categories">
              {cats.map((c) => <button key={c} type="button" onClick={() => setCat(c)} className={`rounded-full border px-4 py-2 text-xs font-semibold transition-colors ${cat === c ? 'border-[#078F91] bg-[#078F91] text-white' : 'border-[#DFECEB] bg-white text-[#103D4B] hover:border-[#078F91]'}`}>{c}</button>)}
            </div>
            <label className="relative block md:w-72"><span className="sr-only">Search courses</span><Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#667984]" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search courses or tools" className="w-full rounded-full border border-[#DFECEB] bg-white py-2.5 pl-10 pr-4 text-sm outline-none focus:border-[#078F91]" /></label>
          </div>
          <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {list.map((c, i) => <Reveal key={c.slug} delay={(i % 3) * 70}><CourseCard c={c} /></Reveal>)}
          </div>
          {list.length === 0 && <p className="py-16 text-center text-[#667984]">No courses match your search.</p>}
        </div>
      </section>
      <CtaBand title="Not sure which course fits you?" desc="Speak with our team and get a recommendation based on your background and goals." />
    </LandingShell>
  );
}

/* ─────────────── ABOUT ─────────────── */
const SERVICES = [
  { icon: Code2, t: 'Software & web development', d: 'Custom software and responsive, professional websites built around business requirements.' },
  { icon: Layers, t: 'CRM solutions', d: 'Tools to organise customer information, enquiries and leads for better follow-up.' },
  { icon: Megaphone, t: 'Digital marketing & branding', d: 'Online visibility and a recognisable identity to support business growth.' },
  { icon: Users, t: 'Internship & IT training', d: 'Industry-oriented, project-based programs for students and fresh graduates.' },
];
export function AboutPage() {
  useSeo(`About Us – ${BRAND.companyName}`, 'Eco Friendly Tech Solutions provides software development, IT services and industry-oriented training in Tiruchirappalli.');
  return (
    <LandingShell>
      <PageHero crumb="About" eyebrow="About us" title={<>Shaping <span className="lp-grad-text">future-ready</span> tech professionals</>} desc="Eco Friendly Tech Solutions provides software development, web development, IT services and industry-oriented training to help businesses and students grow with technology."><FloatCluster img={IMG.team} alt="Team collaborating on a technology project" /></PageHero>

      <section className="py-16 lg:py-20">
        <div className={`${WRAP} grid items-center gap-12 lg:grid-cols-2`}>
          <Reveal>
            <Heading center={false} eyebrow="Who we are" icon={Globe} title="Practical technology training driven by mentorship" />
            <div className="mt-5 space-y-4 text-[#667984]">
              <p>We blend expert guidance with AI-driven learning to help learners master new skills and stay ahead in their careers, with hands-on experience on real-world projects.</p>
              {ABOUT_CONTENT.paragraphs.map((p) => <p key={p}>{p}</p>)}
              <p>We promote practical learning, innovation and eco-conscious development that supports a greener digital ecosystem.</p>
            </div>
          </Reveal>
          <Reveal delay={100}>
            <div className="grid grid-cols-2 gap-4">
              <Photo src={IMG.class} alt="Trainer teaching students in a technology classroom" className="col-span-2 aspect-[16/9] w-full rounded-3xl object-cover shadow-xl" />
              <Photo src={IMG.coding} alt="Developer writing code" className="aspect-square w-full rounded-3xl object-cover shadow-xl" />
              <div className="flex flex-col justify-center rounded-3xl bg-gradient-to-br from-[#078F91] to-[#16B5AA] p-6 text-white shadow-xl"><p className="font-display text-4xl font-extrabold">3000+</p><p className="text-sm text-white/85">students trained over 8+ years</p></div>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="bg-white py-16 lg:py-20">
        <div className={WRAP}>
          <Reveal><Heading eyebrow="What we do" icon={Cpu} title={<>Technology services <span className="lp-grad-text">and training</span></>} /></Reveal>
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {SERVICES.map(({ icon: I, t, d }, i) => <Reveal key={t} delay={i * 80}><div className="lp-card h-full p-6"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E6F5F4] text-[#078F91]"><I className="h-5 w-5" /></span><h3 className="mt-4 font-display text-base font-bold text-[#103D4B]">{t}</h3><p className="mt-2 text-sm leading-relaxed text-[#667984]">{d}</p></div></Reveal>)}
          </div>
        </div>
      </section>

      {(MISSION_VISION.mission || MISSION_VISION.vision) && (
        <section className="py-16"><div className={`${WRAP} grid gap-6 md:grid-cols-2`}>
          {MISSION_VISION.mission && <div className="lp-card p-8"><Target className="h-7 w-7 text-[#078F91]" /><h3 className="mt-3 font-display text-xl font-bold">Our mission</h3><p className="mt-2 text-[#667984]">{MISSION_VISION.mission}</p></div>}
          {MISSION_VISION.vision && <div className="lp-card p-8"><Compass className="h-7 w-7 text-[#FF704B]" /><h3 className="mt-3 font-display text-xl font-bold">Our vision</h3><p className="mt-2 text-[#667984]">{MISSION_VISION.vision}</p></div>}
        </div></section>
      )}

      <section className="py-16 lg:py-20">
        <div className={WRAP}>
          <Reveal><Heading eyebrow="Our learning approach" icon={Rocket} title="Learn by building, with mentors beside you" desc="Every track pairs structured modules with live classes, recorded lessons, assessments and real projects — all tracked inside LearningHub LMS." /></Reveal>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {[['Hands-on projects', 'Apply every concept in real-time projects that build a portfolio.', Code2], ['Mentor support', 'Personalised mentorship that guides, motivates and unblocks you.', Users], ['AI-powered interview practice', 'Personalised feedback to improve interview readiness and confidence.', Sparkles]].map(([t, d, I], i) => <Reveal key={t} delay={i * 90}><div className="lp-card h-full p-6"><I className="h-6 w-6 text-[#078F91]" /><h3 className="mt-3 font-display text-lg font-bold text-[#103D4B]">{t}</h3><p className="mt-2 text-sm text-[#667984]">{d}</p></div></Reveal>)}
          </div>
        </div>
      </section>

      <section className="bg-white py-14">
        <div className={`${WRAP} grid gap-6 md:grid-cols-3`}>
          <a href={BRAND.phoneHref} className="lp-card flex items-center gap-4 p-5"><Phone className="h-6 w-6 text-[#078F91]" /><div><p className="text-xs text-[#667984]">Call us</p><p className="font-semibold text-[#103D4B]">{BRAND.phoneDisplay}</p></div></a>
          <a href={BRAND.emailHref} className="lp-card flex items-center gap-4 p-5"><MessageCircle className="h-6 w-6 text-[#078F91]" /><div className="min-w-0"><p className="text-xs text-[#667984]">Email</p><p className="truncate font-semibold text-[#103D4B]">{BRAND.email}</p></div></a>
          <div className="lp-card flex items-center gap-4 p-5"><MapPin className="h-6 w-6 shrink-0 text-[#078F91]" /><div><p className="text-xs text-[#667984]">Visit</p><p className="text-sm font-semibold text-[#103D4B]">{BRAND.shortLocation}</p></div></div>
        </div>
      </section>
      <CtaBand title="Start your learning journey with us" desc="Tell us about your goals and our team will help you choose the right program." />
    </LandingShell>
  );
}

/* ─────────────── WHY CHOOSE US ─────────────── */
const WHY_POINTS = [
  ['img1', 'Proven experience', '8+ years of software training expertise and 3000+ students trained, with a curriculum continuously updated to match industry requirements.'],
  ['img2', 'Expert trainers', 'Experienced industry professionals with strong domain knowledge who deliver up-to-date, relevant guidance.'],
  ['img3', 'Real-world project exposure', 'Hands-on learning through real-time projects that build a strong portfolio to show employers.'],
  ['img4', 'Dedicated placement support', 'A placement team that connects students with relevant job opportunities in the industry.'],
  ['img5', 'Comprehensive mentor support', 'Personalised mentorship based on each learner’s needs to overcome challenges and succeed.'],
  ['img6', 'Cutting-edge technology', 'Modern tools, including AI-powered interview practice, for personalised feedback and confidence.'],
];
const INCLUDED = ['Live classes with attendance tracking', 'Sequential recorded video lessons', 'Quizzes and topic checkpoints', 'Study materials and notes', 'Trainer and cohort chat', 'Progress analytics and certificates'];
export function WhyChoosePage() {
  useSeo(`Why Choose Us – ${BRAND.companyName}`, 'Industry-focused training, experienced mentors, real projects and placement support at Eco Friendly Tech Solutions.');
  return (
    <LandingShell>
      <PageHero crumb="Why Choose Us" eyebrow="Why choose us" title={<>Training built around <span className="lp-grad-text">your career</span></>} desc="Industry-focused training, experienced mentors, practical projects and continuous support — everything you need to grow in the IT industry."><FloatCluster img={IMG.students} alt="Students learning together on laptops" /></PageHero>
      <section className="py-16 lg:py-20">
        <div className={WRAP}>
          <Reveal><Heading eyebrow="Our strengths" icon={Award} title={<>Six reasons learners <span className="lp-grad-text">choose Eco Friendly Tech</span></>} /></Reveal>
          <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {WHY_POINTS.map(([img, t, d], i) => (
              <Reveal key={t} delay={(i % 3) * 80}>
                <div className="lp-card h-full overflow-hidden">
                  <Photo src={`${SITE_WHY}/${img}.webp`} alt={t} className="aspect-[16/10] w-full object-cover" />
                  <div className="p-6"><h3 className="font-display text-lg font-bold text-[#103D4B]">{t}</h3><p className="mt-2 text-sm leading-relaxed text-[#667984]">{d}</p></div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>
      <section className="bg-[#103D4B] py-16 text-white lg:py-20">
        <div className={`${WRAP} grid items-center gap-12 lg:grid-cols-2`}>
          <Reveal>
            <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-[#5FD3C6]"><Video className="h-3.5 w-3.5" />Learning experience</p>
            <h2 className="mt-4 font-display text-3xl font-extrabold sm:text-4xl">What’s included in your <span className="text-[#5FD3C6]">LearningHub workspace</span></h2>
            <p className="mt-4 text-white/70">{PLATFORM_BENEFITS.subtitle}</p>
          </Reveal>
          <Reveal delay={100}>
            <ul className="grid gap-3 sm:grid-cols-2">{INCLUDED.map((x) => <li key={x} className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/5 p-4 text-sm"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#16B5AA]" />{x}</li>)}</ul>
          </Reveal>
        </div>
      </section>
      <section className="py-16 lg:py-20">
        <div className={`${WRAP} grid gap-5 md:grid-cols-3`}>
          {[[Briefcase, 'Career-oriented', 'Skill development aligned with what employers hire for.'], [BarChart3, 'Progress tracking', 'See completed chapters, quiz scores and milestones.'], [ShieldCheck, 'Professional support', 'Direct access to trainers and the admissions team.']].map(([I, t, d], i) => <Reveal key={t} delay={i * 90}><div className="lp-card h-full p-6"><I className="h-6 w-6 text-[#078F91]" /><h3 className="mt-3 font-display text-lg font-bold text-[#103D4B]">{t}</h3><p className="mt-2 text-sm text-[#667984]">{d}</p></div></Reveal>)}
        </div>
      </section>
      <CtaBand title="See the difference for yourself" desc="Talk to our team about the right course and upcoming batches." />
    </LandingShell>
  );
}

/* ─────────────── BOOTCAMP ─────────────── */
// Programs and durations as published on eco-friendly.tech (3 months, Advanced level, Tamil). Linked where an LMS course page exists.
const PROGRAMS = [
  ['Data Analytics'], ['Data Science'], ['Python Full Stack', 'python-programming'], ['Java Full Stack', 'java-programming'], ['UI/UX Design', 'ui-ux-design'], ['Software Testing'],
  ['Digital Marketing', 'digital-marketing'], ['Cyber Security', 'ethical-hacking'], ['Medical Coding'], ['MERN Stack'], ['MEAN Stack'], ['Robotic Automation'],
];
export function BootcampPage() {
  const { openEnquiry } = useEnquiry();
  useSeo(`Bootcamp – ${BRAND.companyName}`, 'Industry-oriented 3-month bootcamp and internship programs in Full Stack, Data, UI/UX, Digital Marketing and more.');
  return (
    <LandingShell>
      <PageHero crumb="Bootcamp" eyebrow="Bootcamp" title={<>Intensive, <span className="lp-grad-text">project-based</span> bootcamp programs</>} desc="Industry-oriented internship training that emphasises hands-on, project-based learning to prepare students for successful careers in the IT sector."><FloatCluster img={IMG.code2} alt="Coding workstation with laptop" /></PageHero>
      <section className="py-16 lg:py-20">
        <div className={WRAP}>
          <Reveal><Heading eyebrow="Available programs" icon={Layers} title={<>Choose your <span className="lp-grad-text">bootcamp track</span></>} desc="All programs run for 3 months at Advanced level, delivered in Tamil, as listed on our official website." /></Reveal>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PROGRAMS.map(([name, slug], i) => (
              <Reveal key={name} delay={(i % 4) * 70}>
                <div className="lp-card flex h-full flex-col p-5">
                  <h3 className="font-display text-base font-bold text-[#103D4B]">{name}</h3>
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-[#667984]"><Clock className="h-3.5 w-3.5 text-[#078F91]" />3 Months · Advanced · Tamil</p>
                  <div className="mt-auto flex flex-wrap gap-3 pt-5 text-sm font-semibold">
                    {slug && <Link to={`/courses/${slug}`} className="inline-flex items-center gap-1 text-[#078F91]">Syllabus <ArrowRight className="h-4 w-4" /></Link>}
                    <button type="button" onClick={() => openEnquiry('enquiry')} className="text-[#FF704B] hover:underline">Enquire</button>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>
      <section className="bg-white py-16 lg:py-20">
        <div className={WRAP}>
          <Reveal><Heading eyebrow="Learning format" icon={PlayCircle} title="How the bootcamp works" desc="Structured modules, live mentor sessions and real projects, supported by LearningHub LMS." /></Reveal>
          <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {[[Video, 'Live classes', 'Scheduled trainer-led sessions with attendance tracking.'], [PlayCircle, 'Recorded lessons', 'Chapter-by-chapter videos you can revisit anytime.'], [Code2, 'Practical projects', 'Real-time project work that builds your portfolio.'], [CheckCircle2, 'Assessments', 'Quizzes and trainer reviews with instant feedback.']].map(([I, t, d], i) => <Reveal key={t} delay={i * 80}><div className="lp-card h-full p-6"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E6F5F4] text-[#078F91]"><I className="h-5 w-5" /></span><h3 className="mt-4 font-display text-base font-bold text-[#103D4B]">{t}</h3><p className="mt-1.5 text-sm text-[#667984]">{d}</p></div></Reveal>)}
          </div>
        </div>
      </section>
      <section className="py-16 lg:py-20">
        <div className={WRAP}>
          <Reveal><Heading eyebrow="Your journey" icon={Rocket} title="From enrolment to career" /></Reveal>
          <ol className="mt-12 grid gap-x-8 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
            {STEPS.map(({ icon: I, t, d }, i) => <li key={t}><Reveal delay={(i % 3) * 90}><div className="lp-card relative h-full p-6 pt-9"><span className="absolute -top-5 left-6 flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#078F91] to-[#16B5AA] font-display text-lg font-extrabold text-white shadow-lg">{i + 1}</span><I className="absolute right-5 top-5 h-6 w-6 text-[#9DD7D4]" /><h3 className="font-display text-lg font-bold text-[#103D4B]">{t}</h3><p className="mt-2 text-sm text-[#667984]">{d}</p></div></Reveal></li>)}
          </ol>
          <p className="mt-8 text-center text-sm text-[#667984]">Detailed module-wise curriculum is available on each course page; batch dates and fees are shared by our admissions team.</p>
        </div>
      </section>
      <CtaBand title="Register your interest" desc="Share your details and our team will contact you with batch dates, fees and eligibility." />
    </LandingShell>
  );
}
