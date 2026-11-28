import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Mail,
  MapPin,
  MessageCircle,
  PlayCircle,
  Phone,
} from 'lucide-react';
import workspaceImg from '../../assets/login-workspace.png';
import {
  ABOUT_CONTENT,
  BLOG_GUIDES,
  BRAND,
  PLATFORM_BENEFITS,
  PRICING_OPTIONS,
  WHY_CHOOSE_DATA,
} from './landingData.js';
import { COURSES_CATALOG, getCourseBySlug } from './coursesData.js';
import { photoFor } from './courseMedia.js';
import { getLandingIcon } from './iconMap.js';
import { useEnquiry } from './LandingShell.jsx';

const WRAP = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';

function SectionHeading({ icon: Icon = BookOpen, label, title, description, className = '' }) {
  return (
    <div className={`max-w-3xl ${className}`}>
      <p className="inline-flex items-center gap-2 text-sm font-medium text-[#0A646C]">
        <Icon className="h-4 w-4" aria-hidden="true" />
        <span>{label}</span>
      </p>
      <h2 className="mt-3 font-display text-3xl font-bold leading-tight tracking-tight text-[#0F3B44] sm:text-4xl">
        {title}
      </h2>
      {description && (
        <p className="mt-3 text-base leading-relaxed text-[#4A6670] sm:text-lg">{description}</p>
      )}
    </div>
  );
}

const moduleCount = (course) => course.syllabus.length;

export function HeroSection() {
  const { openEnquiry } = useEnquiry();
  const mosaic = ['full-stack-development', 'ethical-hacking', 'ui-ux-design', 'flutter-development']
    .map(getCourseBySlug)
    .filter(Boolean);

  const goCourses = () => document.getElementById('why-choose-us')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <section id="home" className="scroll-mt-24 pb-16 pt-8 sm:pt-10 lg:pb-20 lg:pt-12">
      <div className={`${WRAP} grid items-start gap-10 lg:grid-cols-12 lg:gap-10`}>
        <div className="lg:col-span-6">
          <p className="inline-flex items-center gap-2 text-sm font-medium text-[#0A646C]">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            <span>{BRAND.platformName}</span>
          </p>
          <h1 className="mt-4 font-display text-4xl font-bold leading-[1.1] tracking-tight text-[#0F3B44] sm:text-5xl lg:text-[3.4rem]">
            {BRAND.heroHeadline}
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-[#4A6670] sm:text-lg">
            {BRAND.heroSubheadline}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={goCourses}
              className="inline-flex items-center gap-2 rounded-full bg-[#0E7C86] px-6 py-3 text-sm font-semibold text-white shadow-[0_8px_18px_-8px_rgba(14,124,134,0.55)] transition-colors hover:bg-[#0A646C]"
            >
              <span>Why choose us</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => openEnquiry('enquiry')}
              className="inline-flex items-center rounded-full border border-[#CBDCDA] bg-white px-6 py-3 text-sm font-semibold text-[#0F3B44] transition-colors hover:border-[#0E7C86] hover:text-[#0A646C]"
            >
              Enquire now
            </button>
          </div>

          <dl className="mt-10 flex flex-wrap gap-x-10 gap-y-4 border-t border-[#D9E6E4] pt-6">
            <div>
              <dt className="text-sm text-[#4A6670]">Courses</dt>
              <dd className="font-display text-xl font-bold text-[#0F3B44]">{COURSES_CATALOG.length}</dd>
            </div>
            <div>
              <dt className="text-sm text-[#4A6670]">Learning format</dt>
              <dd className="font-display text-xl font-bold text-[#0F3B44]">Live + recorded</dd>
            </div>
            <div>
              <dt className="text-sm text-[#4A6670]">Campus</dt>
              <dd className="font-display text-xl font-bold text-[#0F3B44]">Tiruchirappalli</dd>
            </div>
          </dl>
        </div>

        <div className="lg:col-span-6">
          <div className="grid grid-cols-2 gap-4 sm:gap-5">
            {mosaic.map((course, i) => (
              <Link
                key={course.slug}
                to={`/courses/${course.slug}`}
                className="group block overflow-hidden rounded-2xl border border-[#D9E6E4] bg-white transition-all hover:-translate-y-0.5 hover:border-[#0E7C86] hover:shadow-[0_14px_28px_-18px_rgba(15,59,68,0.3)]"
              >
                <img
                  src={photoFor(course)}
                  alt={course.imageAlt}
                  onError={(e) => { if (e.currentTarget.dataset.fb) return; e.currentTarget.dataset.fb = '1'; e.currentTarget.src = course.image; }}
                  className="aspect-[5/3] w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  loading={i === 0 ? 'eager' : 'lazy'}
                />
                <div className="px-4 py-3">
                  <p className="text-sm font-semibold leading-snug text-[#0F3B44] group-hover:text-[#0A646C]">
                    {course.title}
                  </p>
                  <p className="truncate text-xs text-[#4A6670]">{course.category}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function AboutSection() {
  return (
    <section id="about" className="scroll-mt-24 border-y border-[#D9E6E4] bg-white py-16 lg:py-24">
      <div className={`${WRAP} grid items-center gap-12 lg:grid-cols-12 lg:gap-14`}>
        <div className="lg:col-span-6">
          <SectionHeading
            label={ABOUT_CONTENT.eyebrow}
            title={ABOUT_CONTENT.title}
            description={ABOUT_CONTENT.subtitle}
          />
          <div className="mt-6 space-y-4 text-base leading-relaxed text-[#4A6670]">
            {ABOUT_CONTENT.paragraphs.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
          <ul className="mt-6 space-y-3">
            {ABOUT_CONTENT.highlights.map((h) => (
              <li key={h} className="flex items-start gap-3 text-[15px] text-[#0F3B44]">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#0E7C86]" />
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-6">
          <div className="overflow-hidden rounded-2xl border border-[#D9E6E4] bg-[#F5F9F8] p-3">
            <img
              src={workspaceImg}
              alt="LearningHub LMS workspace with laptop and study resources"
              className="h-auto w-full rounded-xl object-cover"
              loading="lazy"
            />
            <div className="flex items-center gap-2 px-2 pb-1 pt-3 text-sm font-medium text-[#0F3B44]">
              <MapPin className="h-4 w-4 text-[#0A646C]" />
              <span>{BRAND.shortLocation}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function WhyChooseSection() {
  return (
    <section id="why-choose-us" className="scroll-mt-24 py-16 lg:py-24">
      <div className={WRAP}>
        <SectionHeading
          label={WHY_CHOOSE_DATA.eyebrow}
          title={WHY_CHOOSE_DATA.title}
          description={WHY_CHOOSE_DATA.subtitle}
          icon={CheckCircle2}
        />
        <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {WHY_CHOOSE_DATA.items.map((item, idx) => {
            const Icon = getLandingIcon(item.iconKey);
            return (
              <article
                key={item.title}
                className="group flex h-full min-h-[210px] flex-col rounded-2xl border border-[#D9E6E4] bg-white p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0E7C86] hover:shadow-[0_14px_28px_-18px_rgba(15,59,68,0.25)]"
              >
                <span className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors group-hover:text-white ${idx % 3 === 1 ? 'bg-[#FDECE8] text-[#E5583F] group-hover:bg-[#E5583F]' : 'bg-[#E3F4F2] text-[#0A646C] group-hover:bg-[#0E7C86]'}`}>
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-5 font-display text-lg font-semibold leading-snug text-[#0F3B44]">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#4A6670]">{item.description}</p>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function CoursesSection() {
  return (
    <section id="courses" className="scroll-mt-24 border-t border-[#D9E6E4] bg-white py-16 lg:py-24">
      <div className={WRAP}>
        <SectionHeading
          label="Courses"
          title="Courses That Shape the Future"
          description="Mentor-led programs across web, mobile, design, marketing, and security. Open any course to see its syllabus, tools, and who it is for."
        />
        <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {COURSES_CATALOG.map((course) => {
            const Icon = getLandingIcon(course.iconKey);
            return (
              <Link
                key={course.slug}
                to={`/courses/${course.slug}`}
                className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[#D9E6E4] bg-[#F5F9F8] transition-colors hover:border-[#0E7C86]"
              >
                <img
                  src={photoFor(course)}
                  alt={course.imageAlt}
                  onError={(e) => { if (e.currentTarget.dataset.fb) return; e.currentTarget.dataset.fb = '1'; e.currentTarget.src = course.image; }}
                  className="aspect-[16/9] w-full object-cover"
                  loading="lazy"
                />
                <div className="flex flex-1 flex-col p-6">
                  <h3 className="font-display text-xl font-semibold leading-snug text-[#0F3B44] transition-colors group-hover:text-[#0E7C86]">
                    {course.title}
                  </h3>
                  <p className="mt-3 inline-flex items-center gap-2 text-sm text-[#4A6670]">
                    <PlayCircle className="h-4 w-4" aria-hidden="true" />
                    <span>{moduleCount(course)} modules</span>
                  </p>
                  <div className="mt-auto flex items-center justify-between gap-3 pt-6">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0F3B44] text-white">
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="truncate text-sm text-[#4A6670]">{course.category}</span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-[#0F3B44] transition-transform group-hover:translate-x-0.5 group-hover:text-[#0E7C86]" />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function BenefitsSection() {
  return (
    <section id="benefits" className="scroll-mt-24 py-16 lg:py-24">
      <div className={WRAP}>
        <SectionHeading
          label={PLATFORM_BENEFITS.eyebrow}
          title={PLATFORM_BENEFITS.title}
          description={PLATFORM_BENEFITS.subtitle}
          icon={PlayCircle}
        />
        <div className="mt-10 grid grid-cols-1 gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {PLATFORM_BENEFITS.items.map((item) => {
            const Icon = getLandingIcon(item.iconKey);
            return (
              <div key={item.title} className="flex gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#CBDCDA] bg-white text-[#0A646C]">
                  <Icon className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-display text-base font-semibold leading-snug text-[#0F3B44]">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#4A6670]">{item.description}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function PricingSection() {
  const { openEnquiry } = useEnquiry();
  return (
    <section id="pricing" className="scroll-mt-24 border-y border-[#D9E6E4] bg-white py-16 lg:py-24">
      <div className={WRAP}>
        <SectionHeading
          label={PRICING_OPTIONS.eyebrow}
          title={PRICING_OPTIONS.title}
          description={PRICING_OPTIONS.subtitle}
          icon={Check}
        />
        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
          {PRICING_OPTIONS.plans.map((plan) => (
            <article
              key={plan.name}
              className={`flex h-full flex-col rounded-2xl border p-7 ${
                plan.featured
                  ? 'border-[#0F3B44] bg-[#0F3B44] text-white'
                  : 'border-[#D9E6E4] bg-[#F5F9F8] text-[#0F3B44]'
              }`}
            >
              <p className={`text-sm font-medium ${plan.featured ? 'text-[#5FD3C6]' : 'text-[#0A646C]'}`}>{plan.tag}</p>
              <h3 className={`mt-2 font-display text-xl font-semibold ${plan.featured ? 'text-white' : ''}`}>{plan.name}</h3>
              <p className={`mt-3 text-sm leading-relaxed ${plan.featured ? 'text-[#BFDAD8]' : 'text-[#4A6670]'}`}>{plan.summary}</p>
              <p className="mt-6 font-display text-2xl font-bold">{plan.priceLabel}</p>
              <p className={`text-xs ${plan.featured ? 'text-[#BFDAD8]' : 'text-[#4A6670]'}`}>{plan.priceNote}</p>
              <ul className="mt-6 flex-1 space-y-3">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2.5 text-sm">
                    <Check className={`mt-0.5 h-4 w-4 shrink-0 ${plan.featured ? 'text-[#5FD3C6]' : 'text-[#0E7C86]'}`} />
                    <span className={plan.featured ? 'text-[#E3F1EF]' : 'text-[#0F3B44]'}>{f}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => openEnquiry('enquiry')}
                className={`mt-8 inline-flex w-full items-center justify-center rounded-full px-5 py-3 text-sm font-semibold transition-colors ${
                  plan.featured
                    ? 'bg-[#0E7C86] text-white hover:bg-[#0A646C]'
                    : 'border border-[#CBDCDA] bg-white text-[#0F3B44] hover:border-[#0E7C86] hover:text-[#0A646C]'
                }`}
              >
                Ask about this plan
              </button>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function BlogSection() {
  const [openId, setOpenId] = useState(null);
  return (
    <section id="blog" className="scroll-mt-24 py-16 lg:py-24">
      <div className={WRAP}>
        <SectionHeading
          label={BLOG_GUIDES.eyebrow}
          title={BLOG_GUIDES.title}
          description={BLOG_GUIDES.subtitle}
        />
        <div className="mt-10 grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
          {BLOG_GUIDES.articles.map((a) => {
            const open = openId === a.id;
            return (
              <article key={a.id} className="flex flex-col rounded-2xl border border-[#D9E6E4] bg-white p-6">
                <p className="text-sm text-[#0A646C]">
                  {a.category} <span className="text-[#4A6670]">&middot; {a.readTime}</span>
                </p>
                <h3 className="mt-2 font-display text-lg font-semibold leading-snug text-[#0F3B44]">{a.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-[#4A6670]">{a.excerpt}</p>
                {open && (
                  <div className="mt-4 space-y-3 border-t border-[#D9E6E4] pt-4 text-sm leading-relaxed text-[#0F3B44]">
                    {a.body.map((p) => (
                      <p key={p}>{p}</p>
                    ))}
                    <Link
                      to={`/courses/${a.relatedCourseSlug}`}
                      className="inline-flex items-center gap-1.5 font-semibold text-[#0A646C] hover:text-[#0F3B44]"
                    >
                      <span>View {a.relatedCourseTitle}</span>
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setOpenId(open ? null : a.id)}
                  aria-expanded={open}
                  className="mt-5 inline-flex items-center gap-1.5 self-start text-sm font-semibold text-[#0F3B44] hover:text-[#0A646C]"
                >
                  <span>{open ? 'Show less' : 'Read guide'}</span>
                  <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function ContactSection() {
  const { openEnquiry } = useEnquiry();
  return (
    <section id="contact" className="scroll-mt-24 pb-16 lg:pb-24">
      <div className={WRAP}>
        <div className="grid items-center gap-10 rounded-3xl bg-[#0F3B44] p-8 sm:p-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <h2 className="font-display text-3xl font-bold leading-tight text-white sm:text-4xl">
              Not sure which course fits you?
            </h2>
            <p className="mt-3 max-w-xl text-base leading-relaxed text-[#BFDAD8]">
              Talk to our admissions desk in Tiruchirappalli about batch timings, prerequisites, and fees.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => openEnquiry('enquiry')}
                className="inline-flex items-center gap-2 rounded-full bg-[#0E7C86] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0A646C]"
              >
                <span>Enquire now</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <a
                href={BRAND.phoneHref}
                className="inline-flex items-center gap-2 rounded-full border border-white/25 px-6 py-3 text-sm font-semibold text-white transition-colors hover:border-[#5FD3C6] hover:text-[#5FD3C6]"
              >
                <Phone className="h-4 w-4" />
                <span>{BRAND.phoneDisplay}</span>
              </a>
            </div>
          </div>
          <ul className="space-y-3 lg:col-span-5">
            {[
              { icon: Mail, label: 'Email', value: BRAND.email, href: BRAND.emailHref },
              { icon: MessageCircle, label: 'WhatsApp', value: 'Chat with admissions', href: BRAND.whatsappHref, ext: true },
            ].map(({ icon: Icon, label, value, href, ext }) => (
              <li key={label}>
                <a
                  href={href}
                  {...(ext ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                  className="flex items-center gap-4 rounded-2xl border border-white/15 bg-white/5 p-4 transition-colors hover:border-[#5FD3C6]"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0E7C86] text-white">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs text-[#BFDAD8]">{label}</span>
                    <span className="block truncate text-sm font-semibold text-white">{value}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
