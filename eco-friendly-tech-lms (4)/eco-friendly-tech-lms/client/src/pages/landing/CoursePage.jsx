import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowRight,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Layers,
  MessageCircle,
  Phone,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import LandingShell, { useEnquiry } from './LandingShell.jsx';
import { BRAND } from './landingData.js';
import { getCourseBySlug, getRelatedCourses } from './coursesData.js';
import { photoFor } from './courseMedia.js';
import { Photo } from './LandingV2.jsx';
import { getLandingIcon } from './iconMap.js';

const WRAP = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';
const H2 = 'font-display text-2xl font-bold tracking-tight text-[#0F3B44] sm:text-[1.7rem]';

// Each course family keeps the same design system but lays content out differently.
function getVariant(course) {
  if (course.category === 'Cybersecurity & Defense') return 'security';
  if (course.category === 'Mobile Engineering') return 'mobile';
  if (['Product & Design', 'Growth & Analytics'].includes(course.category)) return 'creative';
  return 'web';
}

function Section({ title, icon: Icon, children, id }) {
  return (
    <section id={id} className="scroll-mt-28">
      <h2 className={`${H2} flex items-center gap-3`}>
        {Icon && (
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E3F4F2] text-[#0A646C]">
            <Icon className="h-[18px] w-[18px]" />
          </span>
        )}
        <span>{title}</span>
      </h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function CheckList({ items, columns = false }) {
  return (
    <ul className={`grid gap-3 ${columns ? 'sm:grid-cols-2' : ''}`}>
      {items.map((t) => (
        <li key={t} className="flex items-start gap-3 text-[15px] leading-relaxed text-[#0F3B44]">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0E7C86]" />
          <span>{t}</span>
        </li>
      ))}
    </ul>
  );
}

function Syllabus({ course, variant }) {
  const [open, setOpen] = useState(0);

  if (variant === 'creative') {
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        {course.syllabus.map((m) => (
          <div key={m.module} className="rounded-2xl border border-[#D9E6E4] bg-white p-5">
            <p className="text-sm font-medium text-[#0A646C]">{m.module}</p>
            <h3 className="mt-1 font-display text-base font-semibold leading-snug text-[#0F3B44]">{m.title}</h3>
            <ul className="mt-3 space-y-1.5 text-sm text-[#4A6670]">
              {m.topics.map((t) => (
                <li key={t} className="flex gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#0E7C86]" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'security') {
    return (
      <div className="overflow-hidden rounded-2xl bg-[#0F3B44] p-5 font-mono text-sm text-[#E3F1EF] sm:p-6">
        <div className="space-y-5">
          {course.syllabus.map((m) => (
            <div key={m.module}>
              <p className="text-[#5FD3C6]">
                <span aria-hidden="true">$ </span>
                {m.module.toLowerCase().replace(' ', '-')}
                <span className="text-[#9CBDBB]"> # {m.title}</span>
              </p>
              <ul className="mt-1.5 space-y-1 pl-4 text-[#BFDAD8]">
                {m.topics.map((t) => (
                  <li key={t}>- {t}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // web + mobile: expandable module list
  return (
    <div className="divide-y divide-[#D9E6E4] overflow-hidden rounded-2xl border border-[#D9E6E4] bg-white">
      {course.syllabus.map((m, i) => {
        const isOpen = open === i;
        return (
          <div key={m.module}>
            <button
              type="button"
              onClick={() => setOpen(isOpen ? -1 : i)}
              aria-expanded={isOpen}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-[#F5F9F8]"
            >
              <span>
                <span className="block text-sm font-medium text-[#0A646C]">{m.module}</span>
                <span className="block font-display text-base font-semibold text-[#0F3B44]">{m.title}</span>
              </span>
              <ChevronDown className={`h-5 w-5 shrink-0 text-[#4A6670] transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            {isOpen && (
              <ul className="space-y-2 bg-[#F5F9F8] px-5 pb-5 pt-1 text-sm text-[#4A6670]">
                {m.topics.map((t) => (
                  <li key={t} className="flex gap-2.5">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#0E7C86]" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Tools({ course, variant }) {
  if (variant === 'security') {
    return (
      <div className="flex flex-wrap gap-2">
        {course.tools.map((t) => (
          <span key={t} className="rounded-lg bg-[#0F3B44] px-3 py-1.5 font-mono text-sm text-[#5FD3C6]">
            {t}
          </span>
        ))}
      </div>
    );
  }
  if (variant === 'creative' || variant === 'mobile') {
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {course.tools.map((t) => (
          <div key={t} className="rounded-xl border border-[#D9E6E4] bg-white px-4 py-3 text-sm font-semibold text-[#0F3B44]">
            {t}
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      {course.tools.map((t) => (
        <span key={t} className="rounded-full border border-[#CBDCDA] bg-white px-4 py-1.5 text-sm font-medium text-[#0F3B44]">
          {t}
        </span>
      ))}
    </div>
  );
}

function EnquiryCard({ course }) {
  const { openEnquiry } = useEnquiry();
  return (
    <div className="rounded-2xl border border-[#D9E6E4] bg-white p-6">
      <h3 className="font-display text-lg font-semibold text-[#0F3B44]">Interested in {course.title}?</h3>
      <p className="mt-2 text-sm leading-relaxed text-[#4A6670]">
        Our admissions desk shares batch timings, prerequisites, and fees directly.
      </p>
      <button
        type="button"
        onClick={() => openEnquiry('signup', course.slug)}
        className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#0E7C86] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0A646C]"
      >
        <span>Enroll now</span>
        <ArrowRight className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={() => openEnquiry('enquiry', course.slug)}
        className="mt-3 inline-flex w-full items-center justify-center rounded-full border border-[#CBDCDA] bg-white px-5 py-3 text-sm font-semibold text-[#0F3B44] transition-colors hover:border-[#0E7C86] hover:text-[#0A646C]"
      >
        Send an enquiry
      </button>
      <div className="mt-5 space-y-2.5 border-t border-[#D9E6E4] pt-5 text-sm">
        <a href={BRAND.phoneHref} className="flex items-center gap-2.5 text-[#0F3B44] hover:text-[#0A646C]">
          <Phone className="h-4 w-4 text-[#0A646C]" />
          <span>{BRAND.phoneDisplay}</span>
        </a>
        <a href={BRAND.whatsappHref} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 text-[#0F3B44] hover:text-[#0A646C]">
          <MessageCircle className="h-4 w-4 text-[#0A646C]" />
          <span>WhatsApp admissions</span>
        </a>
      </div>
    </div>
  );
}

function CourseHero({ course, variant }) {
  const { openEnquiry } = useEnquiry();
  const Icon = getLandingIcon(course.iconKey);
  const dark = variant === 'security';
  const imageFirst = variant === 'mobile' || variant === 'creative';

  const text = (
    <div className={imageFirst ? 'lg:order-2' : ''}>
      <p className={`inline-flex items-center gap-2 text-sm font-medium ${dark ? 'text-[#5FD3C6]' : 'text-[#0A646C]'}`}>
        <Icon className="h-4 w-4" aria-hidden="true" />
        <span>{course.category}</span>
      </p>
      <h1 className={`mt-3 font-display text-4xl font-bold leading-[1.1] tracking-tight sm:text-5xl ${dark ? 'text-white' : 'text-[#0F3B44]'}`}>
        {course.title}
      </h1>
      <p className={`mt-4 max-w-xl text-base leading-relaxed sm:text-lg ${dark ? 'text-[#BFDAD8]' : 'text-[#4A6670]'}`}>
        {course.tagline}
      </p>
      <div className="mt-7 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => openEnquiry('signup', course.slug)}
          className="inline-flex items-center gap-2 rounded-full bg-[#0E7C86] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0A646C]"
        >
          <span>Enroll now</span>
          <ArrowRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => openEnquiry('enquiry', course.slug)}
          className={`inline-flex items-center rounded-full border px-6 py-3 text-sm font-semibold transition-colors ${
            dark
              ? 'border-white/30 text-white hover:border-[#5FD3C6] hover:text-[#5FD3C6]'
              : 'border-[#CBDCDA] bg-white text-[#0F3B44] hover:border-[#0E7C86] hover:text-[#0A646C]'
          }`}
        >
          Send an enquiry
        </button>
      </div>
    </div>
  );

  const image = (
    <div className={imageFirst ? 'lg:order-1' : ''}>
      <Photo
        src={photoFor(course)}
        fallbackSrc={course.image}
        alt={course.imageAlt}
        className={`w-full rounded-2xl object-cover ${dark ? 'border border-white/15' : 'border border-[#D9E6E4]'} ${
          variant === 'mobile' ? 'aspect-[4/3]' : 'aspect-[5/3]'
        }`}
      />
    </div>
  );

  return (
    <section className={dark ? 'bg-[#0F3B44]' : ''}>
      <div className={`${WRAP} grid items-center gap-10 pb-12 pt-8 lg:grid-cols-2 lg:gap-14 lg:pb-16 lg:pt-12`}>
        {text}
        {image}
      </div>
    </section>
  );
}

function CourseNotFound() {
  return (
    <div className={`${WRAP} py-24 text-center`}>
      <h1 className="font-display text-3xl font-bold text-[#0F3B44]">Course not found</h1>
      <p className="mt-3 text-[#4A6670]">We could not find that course. Choose one from the Courses menu.</p>
      <Link
        to="/"
        className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#0E7C86] px-6 py-3 text-sm font-semibold text-white hover:bg-[#0A646C]"
      >
        <span>Back to home</span>
        <ArrowRight className="h-4 w-4" />
      </Link>
    </div>
  );
}

function CourseBody({ course }) {
  const variant = getVariant(course);
  const related = getRelatedCourses(course);
  const { openEnquiry } = useEnquiry();

  useEffect(() => {
    const prev = document.title;
    document.title = `${course.title} – ${BRAND.companyName}`;
    return () => {
      document.title = prev;
    };
  }, [course.title]);

  return (
    <>
      <div className={variant === 'security' ? 'bg-[#0F3B44]' : ''}>
        <nav aria-label="Breadcrumb" className={`${WRAP} pt-6 text-sm`}>
          <ol className={`flex flex-wrap items-center gap-1.5 ${variant === 'security' ? 'text-[#9CBDBB]' : 'text-[#4A6670]'}`}>
            <li><Link to="/" className="hover:text-[#0E7C86]">Home</Link></li>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <li>Courses</li>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <li aria-current="page" className={`font-medium ${variant === 'security' ? 'text-white' : 'text-[#0F3B44]'}`}>{course.title}</li>
          </ol>
        </nav>
        <CourseHero course={course} variant={variant} />
      </div>

      {/* Quick facts */}
      <div className="border-y border-[#D9E6E4] bg-white">
        <dl className={`${WRAP} grid gap-6 py-6 sm:grid-cols-3`}>
          <div className="flex items-start gap-3">
            <Clock className="mt-1 h-5 w-5 text-[#0A646C]" />
            <div>
              <dt className="text-sm text-[#4A6670]">Duration</dt>
              <dd className="font-semibold text-[#0F3B44]">{course.durationLabel}</dd>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Layers className="mt-1 h-5 w-5 text-[#0A646C]" />
            <div>
              <dt className="text-sm text-[#4A6670]">Approach</dt>
              <dd className="font-semibold text-[#0F3B44]">{course.levelNote}</dd>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Sparkles className="mt-1 h-5 w-5 text-[#0A646C]" />
            <div>
              <dt className="text-sm text-[#4A6670]">Tools covered</dt>
              <dd className="font-semibold text-[#0F3B44]">{course.tools.length} technologies</dd>
            </div>
          </div>
        </dl>
      </div>

      <div className={`${WRAP} grid gap-12 py-14 lg:grid-cols-12 lg:gap-14 lg:py-20`}>
        <div className="space-y-14 lg:col-span-8">
          <Section title="Course overview" id="overview">
            <p className="text-base leading-relaxed text-[#4A6670]">{course.overview}</p>
            {variant === 'security' && (
              <div className="mt-5 flex gap-3 rounded-2xl border border-[#0E7C86]/40 bg-[#E3F4F2] p-5">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#0A646C]" />
                <p className="text-sm leading-relaxed text-[#0F3B44]">
                  This course teaches security for defense and responsible disclosure. Practical work stays within
                  authorized lab scope, and testing any system without permission is never part of the curriculum.
                </p>
              </div>
            )}
          </Section>

          <Section title="What you will learn" icon={CheckCircle2} id="learn">
            <CheckList items={course.whatYouWillLearn} />
          </Section>

          <Section title="Syllabus" icon={Layers} id="syllabus">
            <Syllabus course={course} variant={variant} />
          </Section>

          <Section title="Technologies and tools" id="tools">
            <Tools course={course} variant={variant} />
          </Section>

          <div className="grid gap-10 sm:grid-cols-2">
            <Section title="Skills you will gain" icon={Sparkles}>
              <CheckList items={course.skillsGained} />
            </Section>
            <Section title="Career paths" icon={Briefcase}>
              <ul className="space-y-2.5">
                {course.careerOpportunities.map((c) => (
                  <li key={c} className="rounded-xl border border-[#D9E6E4] bg-white px-4 py-2.5 text-[15px] font-medium text-[#0F3B44]">
                    {c}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs leading-relaxed text-[#4A6670]">
                These are roles this skill set typically leads toward. Outcomes depend on individual effort, and
                placement is not guaranteed.
              </p>
            </Section>
          </div>

          <div className="grid gap-10 sm:grid-cols-2">
            <Section title="Who should enroll" icon={Users}>
              <CheckList items={course.whoShouldEnroll} />
            </Section>
            <Section title="Course benefits" icon={Check}>
              <CheckList items={course.courseBenefits} />
            </Section>
          </div>
        </div>

        <aside className="lg:col-span-4">
          <div className="space-y-6 lg:sticky lg:top-28">
            <EnquiryCard course={course} />
            <div className="rounded-2xl border border-[#D9E6E4] bg-white p-6">
              <h3 className="font-display text-base font-semibold text-[#0F3B44]">On this page</h3>
              <ul className="mt-3 space-y-2 text-sm">
                {[
                  ['Overview', 'overview'],
                  ['What you will learn', 'learn'],
                  ['Syllabus', 'syllabus'],
                  ['Tools', 'tools'],
                ].map(([label, id]) => (
                  <li key={id}>
                    <a
                      href={`#${id}`}
                      onClick={(e) => {
                        e.preventDefault();
                        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      className="text-[#4A6670] hover:text-[#0A646C]"
                    >
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </aside>
      </div>

      {/* Learning experience (LMS capabilities) */}
      <section className="border-t border-[#D9E6E4] py-14 lg:py-16">
        <div className={WRAP}>
          <h2 className={H2}>Learning experience</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[['Video learning', 'Chapter-by-chapter recorded lessons that unlock in sequence.'], ['Practical assignments', 'Hands-on exercises and project milestones for every module.'], ['Quizzes', 'Topic checkpoints with instant feedback scores.'], ['Trainer guidance', 'Live classes and direct trainer messaging inside LearningHub.']].map(([t, d]) => (
              <div key={t} className="lp-card p-5"><h3 className="font-display text-base font-bold text-[#103D4B]">{t}</h3><p className="mt-1.5 text-sm text-[#667984]">{d}</p></div>
            ))}
          </div>
        </div>
      </section>

      {/* Related courses */}
      {related.length > 0 && (
        <section className="border-t border-[#D9E6E4] bg-white py-14 lg:py-20">
          <div className={WRAP}>
            <h2 className={H2}>Related courses</h2>
            <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {related.map((r) => (
                <Link
                  key={r.slug}
                  to={`/courses/${r.slug}`}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-[#D9E6E4] bg-[#F5F9F8] transition-all hover:-translate-y-0.5 hover:border-[#0E7C86] hover:shadow-[0_14px_28px_-18px_rgba(15,59,68,0.3)]"
                >
                  <div className="overflow-hidden"><img src={r.image} alt={r.imageAlt} className="aspect-[16/9] w-full object-cover transition-transform duration-500 group-hover:scale-105" loading="lazy" /></div>
                  <div className="p-5">
                    <h3 className="font-display text-lg font-semibold text-[#0F3B44] group-hover:text-[#0E7C86]">{r.title}</h3>
                    <p className="mt-1 text-sm text-[#4A6670]">{r.levelNote}</p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="py-14 lg:py-20">
        <div className={WRAP}>
          <div className="flex flex-col items-start justify-between gap-6 rounded-3xl bg-[#0F3B44] p-8 sm:p-10 md:flex-row md:items-center">
            <div>
              <h2 className="font-display text-2xl font-bold text-white sm:text-3xl">Ready to start {course.title}?</h2>
              <p className="mt-2 max-w-xl text-[#BFDAD8]">Ask about the next batch, schedule, and fees.</p>
            </div>
            <button
              type="button"
              onClick={() => openEnquiry('signup', course.slug)}
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#0E7C86] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0A646C]"
            >
              <span>Enroll now</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>
    </>
  );
}

export default function CoursePage() {
  const { slug } = useParams();
  const course = getCourseBySlug(slug);
  return <LandingShell>{course ? <CourseBody key={course.slug} course={course} /> : <CourseNotFound />}</LandingShell>;
}
