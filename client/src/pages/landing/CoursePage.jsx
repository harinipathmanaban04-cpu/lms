import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  Briefcase,
  CheckCircle2,
  ChevronRight,
  Clock,
  Layers,
  MessageCircle,
  Phone,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import LandingShell, { useEnquiry } from './LandingShell.jsx';
import { BRAND } from './landingData.js';
import { getCourseBySlug } from './coursesData.js';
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

function Section({ title, icon: Icon, children, id, className = '' }) {
  return (
    <section
      id={id}
      className={`group relative scroll-mt-28 overflow-hidden rounded-3xl border border-[#D3E5E3] bg-white p-6 shadow-[0_14px_34px_-22px_rgba(16,61,75,0.28)] transition-all duration-300 hover:-translate-y-1 hover:border-[#9DD7D4] hover:shadow-[0_24px_48px_-22px_rgba(7,143,145,0.32)] sm:p-8 ${className}`}
    >
      <span className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#078F91] via-[#16B5AA] to-[#087B80] opacity-75 transition-opacity duration-300 group-hover:opacity-100" aria-hidden="true" />
      <div className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-[#16B5AA]/10 opacity-0 blur-xl transition-opacity duration-500 group-hover:opacity-100" aria-hidden="true" />
      <h2 className={`${H2} relative flex items-center gap-3`}>
        {Icon && (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E3F4F2] text-[#0A646C] transition-all duration-300 group-hover:scale-105 group-hover:bg-gradient-to-br group-hover:from-[#078F91] group-hover:to-[#16B5AA] group-hover:text-white group-hover:shadow-sm">
            <Icon className="h-[18px] w-[18px]" />
          </span>
        )}
        <span>{title}</span>
      </h2>
      <div className="relative mt-5">{children}</div>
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

function EnquiryCard({ course, className = '' }) {
  const { openEnquiry } = useEnquiry();
  return (
    <div className={`group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-[#CEEBE9] bg-gradient-to-br from-[#F1FAF9] via-white to-[#E9F7F6] p-6 shadow-[0_14px_34px_-22px_rgba(16,61,75,0.28)] transition-all duration-300 hover:-translate-y-1 hover:border-[#9DD7D4] hover:shadow-[0_24px_48px_-22px_rgba(7,143,145,0.32)] sm:p-8 ${className}`}>
      <span className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#087B80] via-[#16B5AA] to-[#078F91]" aria-hidden="true" />
      <div className="relative">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F5F4] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#087B80]">
          <Sparkles className="h-3 w-3" /> Admissions
        </span>
        <h3 className="mt-3 font-display text-xl font-bold text-[#0F3B44]">Interested in {course.title}?</h3>
        <p className="mt-2 text-sm leading-relaxed text-[#4A6670]">
          Our admissions desk shares batch timings, prerequisites, and fees directly.
        </p>
        <button
          type="button"
          onClick={() => openEnquiry('signup', course.slug)}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#078F91] to-[#16B5AA] px-5 py-3 text-sm font-semibold text-white shadow-md shadow-[#078F91]/20 transition-all hover:opacity-95"
        >
          <span>Register Now</span>
          <ArrowRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => openEnquiry('enquiry', course.slug)}
          className="mt-3 inline-flex w-full items-center justify-center rounded-full border border-[#CBDCDA] bg-white px-5 py-3 text-sm font-semibold text-[#0F3B44] transition-colors hover:border-[#0E7C86] hover:bg-[#F1FAF9] hover:text-[#0A646C]"
        >
          Send an enquiry
        </button>
      </div>
      <div className="relative mt-6 space-y-2 border-t border-[#D9E6E4] pt-5 text-sm">
        <a href={BRAND.phoneHref} className="flex items-center gap-2.5 rounded-xl bg-white/80 px-3 py-2 text-[#0F3B44] ring-1 ring-[#E3EEEC] transition-colors hover:bg-[#E6F5F4] hover:text-[#0A646C]">
          <Phone className="h-4 w-4 text-[#0A646C]" />
          <span className="font-medium">{BRAND.phoneDisplay}</span>
        </a>
        <a href={BRAND.whatsappHref} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 rounded-xl bg-white/80 px-3 py-2 text-[#0F3B44] ring-1 ring-[#E3EEEC] transition-colors hover:bg-[#E6F5F4] hover:text-[#0A646C]">
          <MessageCircle className="h-4 w-4 text-[#0A646C]" />
          <span className="font-medium">WhatsApp admissions</span>
        </a>
      </div>
    </div>
  );
}

function CourseHero({ course, variant }) {
  const { openEnquiry } = useEnquiry();
  const Icon = getLandingIcon(course.iconKey);
  const imageFirst = variant === 'mobile' || variant === 'creative';

  const text = (
    <div className={imageFirst ? 'lg:order-2' : ''}>
      <p className="inline-flex items-center gap-2 text-sm font-medium text-[#0A646C]">
        <Icon className="h-4 w-4" aria-hidden="true" />
        <span>{course.category}</span>
      </p>
      <h1 className="mt-3 font-display text-4xl font-bold leading-[1.1] tracking-tight text-[#0F3B44] sm:text-5xl">
        {course.title}
      </h1>
      <p className="mt-4 max-w-xl text-base leading-relaxed text-[#4A6670] sm:text-lg">
        {course.tagline}
      </p>
      <div className="mt-4 flex flex-wrap gap-2 text-xs font-semibold text-[#087B80]">
        <span className="rounded-full border border-[#CEEBE9] bg-[#F1FAF9] px-3 py-1">{course.duration || course.durationLabel}</span>
        <span className="rounded-full border border-[#CEEBE9] bg-[#F1FAF9] px-3 py-1">{course.level || course.levelNote}</span>
        {course.languages && <span className="rounded-full border border-[#CEEBE9] bg-[#F1FAF9] px-3 py-1">{course.languages}</span>}
      </div>
      <div className="mt-7 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => openEnquiry('signup', course.slug)}
          className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#078F91] to-[#16B5AA] px-6 py-3 text-sm font-semibold text-white shadow-sm transition-all hover:opacity-95"
        >
          <span>Register Now</span>
          <ArrowRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => openEnquiry('enquiry', course.slug)}
          className="inline-flex items-center rounded-full border border-[#CBDCDA] bg-white px-6 py-3 text-sm font-semibold text-[#0F3B44] transition-colors hover:border-[#0E7C86] hover:text-[#0A646C]"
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
        className={`w-full rounded-2xl border border-[#D9E6E4] object-cover ${
          variant === 'mobile' ? 'aspect-[4/3]' : 'aspect-[5/3]'
        }`}
      />
    </div>
  );

  return (
    <section>
      <div className={`${WRAP} grid items-center gap-10 pb-10 pt-5 lg:grid-cols-2 lg:gap-14 lg:pb-12 lg:pt-6`}>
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
      <div className="lp-hero relative overflow-hidden pt-20 sm:pt-22">
        <div className="lp-grid-bg pointer-events-none absolute inset-0" aria-hidden="true" />
        <div className="relative">
          <nav aria-label="Breadcrumb" className={`${WRAP} pt-2 text-sm`}>
            <ol className="flex flex-wrap items-center gap-1.5 text-[#4A6670]">
              <li><Link to="/" className="hover:text-[#0E7C86]">Home</Link></li>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              <li>Courses</li>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              <li aria-current="page" className="font-medium text-[#0F3B44]">{course.title}</li>
            </ol>
          </nav>
          <CourseHero course={course} variant={variant} />
        </div>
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

      <div className={`${WRAP} space-y-6 py-12 lg:py-16`}>
        <div className="grid items-stretch gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <Section title="Course overview" icon={Layers} id="overview" className="h-full">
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
          </div>
          <div className="lg:col-span-5">
            <EnquiryCard course={course} className="h-full" />
          </div>
        </div>

        <div className="grid items-stretch gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <Section title="What you will learn" icon={CheckCircle2} id="learn" className="h-full">
              <CheckList items={course.whatYouWillLearn} />
            </Section>
          </div>
          <div className="lg:col-span-5">
            <Section title="Program Options" icon={Award} id="options" className="h-full">
              <div className="space-y-4">
                <div className="rounded-2xl border border-[#CEEBE9] border-l-4 border-l-[#078F91] bg-gradient-to-br from-[#F1FAF9] to-white p-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-[#0A646C] shadow-sm ring-1 ring-[#CEEBE9]">
                      <Clock className="h-3.5 w-3.5" />
                      30-Day Course
                    </span>
                    <Award className="h-5 w-5 text-[#078F91]" />
                  </div>
                  <h3 className="mt-3 font-display text-base font-bold text-[#0F3B44]">Certificate Only</h3>
                  <p className="mt-1 text-sm leading-relaxed text-[#4A6670]">
                    Short-term intensive training. Upon completion, you receive an official Course Completion Certificate.
                  </p>
                </div>

                <div className="rounded-2xl border border-[#FFD6C9] border-l-4 border-l-[#E84C3D] bg-gradient-to-br from-[#FFF6F3] to-white p-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-md sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E84C3D] px-3 py-1 text-xs font-bold text-white shadow-sm">
                      <Briefcase className="h-3.5 w-3.5" />
                      3-Month Course
                    </span>
                    <Award className="h-5 w-5 text-[#E84C3D]" />
                  </div>
                  <h3 className="mt-3 font-display text-base font-bold text-[#0F3B44]">Certificate + Placement Support</h3>
                  <p className="mt-1 text-sm leading-relaxed text-[#4A6670]">
                    Full-length career track including Course Completion Certificate, interview preparation, and dedicated placement support.
                  </p>
                </div>
              </div>
            </Section>
          </div>
        </div>
      </div>

      <section className="pb-14 pt-2 lg:pb-20">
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
