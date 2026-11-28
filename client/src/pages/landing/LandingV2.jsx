import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Award, BarChart3, Bell, BookOpen, Briefcase, CheckCircle2, ChevronRight, Clock, Compass, Gauge,
  Globe, GraduationCap, Layers, Lock, MessageCircle, Phone, PlayCircle, Rocket, ShieldCheck, Star,
  Target, Users, Video, Sparkles, Code2, Trophy,
} from 'lucide-react';
import logoImg from '../../assets/logo.png';
import videoPreviewImg from '../../assets/video-lesson-preview.jpg';
import { BRAND } from './landingData.js';
import { COURSES_CATALOG } from './coursesData.js';
import { photoFor } from './courseMedia.js';
import { useEnquiry } from './LandingShell.jsx';

export const WRAP = 'mx-auto max-w-7xl px-4 sm:px-6 lg:px-8';
const U = (id, w = 800) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=70`;
const SITE = 'https://eco-friendly.tech/assets/img/testimonials';

/* ───────────── helpers ───────────── */
const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function Reveal({ children, delay = 0, className = '' }) {
  const ref = useRef(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (!('IntersectionObserver' in window) || reduced()) { setOn(true); return undefined; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setOn(true); io.disconnect(); } }, { threshold: 0.12 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <div ref={ref} style={{ transitionDelay: `${delay}ms` }} className={`lp-reveal ${on ? 'in' : ''} ${className}`}>{children}</div>;
}

export function Photo({ src, alt, className = '', fallbackSrc }) {
  const [bad, setBad] = useState(false);
  if (bad && fallbackSrc) return <img src={fallbackSrc} alt={alt} loading="lazy" className={className} />;
  if (bad) return <div role="img" aria-label={alt} className={`${className} lp-photo-fallback`} />;
  return <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setBad(true)} className={className} />;
}

export function useSeo(title, description) {
  useEffect(() => {
    const prev = document.title;
    document.title = title;
    let m = document.querySelector('meta[name="description"]');
    const created = !m;
    if (!m) { m = document.createElement('meta'); m.name = 'description'; document.head.appendChild(m); }
    const prevDesc = m.content;
    m.content = description;
    return () => { document.title = prev; if (created) m.remove(); else m.content = prevDesc; };
  }, [title, description]);
}

export function CourseCard({ c }) {
  const { openEnquiry } = useEnquiry();
  const dur = c.duration || c.durationLabel?.split('·')[0]?.trim() || '3 Months';
  const lvl = c.level || c.levelNote || 'Beginner to Advanced';
  const langs = c.languages || 'English · Tamil';

  return (
    <article className="lp-card group flex h-full flex-col overflow-hidden">
      <Link to={`/courses/${c.slug}`} className="relative block overflow-hidden bg-[#E6F5F4]">
        <Photo
          src={photoFor(c)}
          fallbackSrc={c.image}
          alt={c.imageAlt}
          className="aspect-[16/10] w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-[11px] font-semibold text-[#087B80] shadow-xs backdrop-blur">
          {c.category}
        </span>
      </Link>
      <div className="flex flex-1 flex-col p-5">
        <Link to={`/courses/${c.slug}`} className="block">
          <h3 className="font-display text-[17px] font-bold leading-snug text-[#103D4B] transition-colors group-hover:text-[#078F91] line-clamp-1">
            {c.title}
          </h3>
        </Link>
        <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-[#667984]">
          {c.tagline}
        </p>

        <dl className="mt-4 space-y-1.5 border-t border-[#E8F2F1] pt-3 text-xs text-[#526B78]">
          <div className="flex items-center justify-between gap-2">
            <dt className="inline-flex items-center gap-1.5 text-[#667984]">
              <Clock className="h-3.5 w-3.5 text-[#078F91] shrink-0" />
              <span>Duration</span>
            </dt>
            <dd className="font-semibold text-[#103D4B] truncate">{dur}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="inline-flex items-center gap-1.5 text-[#667984]">
              <Gauge className="h-3.5 w-3.5 text-[#078F91] shrink-0" />
              <span>Level</span>
            </dt>
            <dd className="font-semibold text-[#103D4B] truncate">{lvl}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="inline-flex items-center gap-1.5 text-[#667984]">
              <Globe className="h-3.5 w-3.5 text-[#078F91] shrink-0" />
              <span>Languages</span>
            </dt>
            <dd className="font-semibold text-[#103D4B] truncate">{langs}</dd>
          </div>
        </dl>

        <div className="mt-auto flex items-center gap-2 pt-4">
          <button
            type="button"
            onClick={() => openEnquiry('signup', c.slug)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#078F91] to-[#FF704B] px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:opacity-95 cursor-pointer"
          >
            <span>Register Now</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <Link
            to={`/courses/${c.slug}`}
            className="inline-flex items-center justify-center rounded-full border border-[#CEEBE9] bg-[#F1FAF9] px-3.5 py-2.5 text-xs font-semibold text-[#087B80] transition-colors hover:border-[#078F91] hover:bg-[#E6F5F4]"
          >
            Details
          </Link>
        </div>
      </div>
    </article>
  );
}

export function Avatar({ src, name, size = 40, className = '' }) {
  const [bad, setBad] = useState(false);
  const initials = name.split(' ').map((p) => p[0]).slice(0, 2).join('');
  const st = { width: size, height: size };
  if (bad || !src) return <span style={st} className={`inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#078F91] to-[#16B5AA] text-xs font-bold text-white ${className}`}>{initials}</span>;
  return <img src={src} alt={name} style={st} loading="lazy" onError={() => setBad(true)} className={`shrink-0 rounded-full object-cover ring-2 ring-white ${className}`} />;
}

function CountUp({ to, decimals = 0, suffix = '' }) {
  const ref = useRef(null);
  const [v, setV] = useState(reduced() ? to : 0);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced() || !('IntersectionObserver' in window)) { setV(to); return undefined; }
    let raf;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const tick = (t) => {
        const p = Math.min(1, (t - t0) / 1400);
        setV(to * (1 - (1 - p) ** 3));
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [to]);
  return <span ref={ref}>{v.toFixed(decimals)}{suffix}</span>;
}

export function Ring({ value = 72, size = 76, stroke = 8, label = true }) {
  const [on, setOn] = useState(false);
  useEffect(() => { const t = setTimeout(() => setOn(true), 300); return () => clearTimeout(t); }, []);
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#DFECEB" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="url(#lpg)" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={on ? c * (1 - value / 100) : c} style={{ transition: 'stroke-dashoffset 1.6s cubic-bezier(.2,.8,.2,1)' }} />
        <defs><linearGradient id="lpg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#078F91" /><stop offset="1" stopColor="#16B5AA" /></linearGradient></defs>
      </svg>
      {label && <span className="absolute inset-0 flex items-center justify-center font-display text-sm font-bold text-[#103D4B]">{value}%</span>}
    </div>
  );
}

export function Heading({ eyebrow, title, desc, center = true, icon: Icon = Sparkles }) {
  return (
    <div className={`max-w-3xl ${center ? 'mx-auto text-center' : ''}`}>
      <p className="inline-flex items-center gap-2 rounded-full border border-[#CEEBE9] bg-white/70 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-[#087B80]">
        <Icon className="h-3.5 w-3.5" aria-hidden="true" />{eyebrow}
      </p>
      <h2 className="mt-4 font-display text-3xl font-extrabold leading-tight tracking-tight text-[#103D4B] sm:text-4xl lg:text-[2.6rem]">{title}</h2>
      {desc && <p className="mt-4 text-base leading-relaxed text-[#667984] sm:text-lg">{desc}</p>}
    </div>
  );
}

/* ───────────── HERO 3D SCENE (CSS 3D + mouse parallax) ───────────── */
const PARTICLES = Array.from({ length: 16 }, (_, i) => ({
  l: (i * 37 + 11) % 96, t: (i * 53 + 7) % 92, s: 4 + (i % 4) * 2, d: 5 + (i % 5), z: 20 + (i % 6) * 22,
}));

function Layer({ z = 0, className = '', style, children }) {
  return <div className={`absolute ${className}`} style={{ transform: `translateZ(${z}px)`, ...style }}>{children}</div>;
}

export function HeroScene() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced() || window.matchMedia('(pointer: coarse)').matches) return undefined;
    let raf;
    const move = (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - (r.left + r.width / 2)) / window.innerWidth;
      const y = (e.clientY - (r.top + r.height / 2)) / window.innerHeight;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { el.style.setProperty('--ry', `${x * 24}deg`); el.style.setProperty('--rx', `${-y * 18}deg`); });
    };
    window.addEventListener('mousemove', move, { passive: true });
    return () => { window.removeEventListener('mousemove', move); cancelAnimationFrame(raf); };
  }, []);

  return (
    <div className="lp-scene relative mx-auto h-[270px] w-full max-w-[620px] sm:h-[420px] lg:h-[520px]" aria-hidden="false">
      <div ref={ref} className="lp-stage absolute inset-0">
        <Layer z={-90} className="inset-0"><div className="lp-blob absolute left-[12%] top-[14%] h-[70%] w-[70%] rounded-full bg-[#16B5AA]/30 blur-3xl" /><div className="lp-blob absolute bottom-[6%] right-[4%] h-[40%] w-[40%] rounded-full bg-[#FF704B]/20 blur-3xl" style={{ animationDelay: '-4s' }} /></Layer>

        {PARTICLES.map((p, i) => (
          <Layer key={i} z={p.z} style={{ left: `${p.l}%`, top: `${p.t}%` }}>
            <span className="lp-float block rounded-full bg-[#16B5AA]" style={{ width: p.s, height: p.s, opacity: 0.55, '--d': `${p.d}s`, '--a': '10px', boxShadow: '0 0 12px #16B5AA' }} />
          </Layer>
        ))}

        {/* Laptop */}
        <Layer z={20} className="left-[11%] top-[12%] w-[78%] sm:left-[14%] sm:top-[18%] sm:w-[72%] lg:left-[6%] lg:top-[20%] lg:w-[68%]">
          <div className="lp-float" style={{ '--d': '8s', '--a': '8px' }}>
            <div className="lp-laptop">
              <div className="lp-lid">
                <div className="flex h-full gap-2 rounded-[10px] bg-[#F1FAF9] p-2">
                  <div className="flex w-[13%] flex-col items-center gap-2 rounded-lg bg-[#103D4B] py-2">
                    <img src={logoImg} alt="" className="h-3.5 w-3.5 rounded-sm bg-white object-contain p-px" />
                    {[0, 1, 2, 3].map((i) => <span key={i} className={`h-1.5 w-4 rounded-full ${i === 0 ? 'bg-[#16B5AA]' : 'bg-white/25'}`} />)}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="flex items-center justify-between"><span className="h-2 w-1/3 rounded-full bg-[#103D4B]/80" /><span className="h-3 w-3 rounded-full bg-[#FF704B]" /></div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[['#078F91', '12'], ['#FF704B', '86%'], ['#704181', '4']].map(([c, t]) => (
                        <div key={c} className="rounded-md bg-white p-1.5 shadow-sm"><span className="block h-1 w-5 rounded-full" style={{ background: c }} /><span className="mt-1 block font-display text-[9px] font-bold text-[#103D4B] sm:text-[11px]">{t}</span></div>
                      ))}
                    </div>
                    <div className="flex flex-1 items-end gap-1 rounded-md bg-white p-2 shadow-sm">
                      {[40, 62, 48, 78, 58, 92, 70].map((h, i) => <span key={i} className="lp-bar flex-1 rounded-t bg-gradient-to-t from-[#078F91] to-[#52BAB5]" style={{ height: `${h}%`, animationDelay: `${i * 120}ms` }} />)}
                    </div>
                  </div>
                </div>
              </div>
              <div className="lp-base" />
            </div>
          </div>
        </Layer>

      </div>
    </div>
  );
}

const CM = (file) => `https://commons.wikimedia.org/wiki/Special:FilePath/${file}`;

const PLACED_AT = [
  {
    name: 'Wipro',
    logoUrl: CM('Wipro_Primary_Logo_Color_RGB.svg'),
    imgClass: 'h-9 sm:h-10 w-auto max-w-[130px] shrink-0 object-contain',
    mark: (
      <svg viewBox="0 0 98 28" className="h-6 w-auto shrink-0" aria-hidden="true">
        <circle cx="13" cy="14" r="2.1" fill="#0072BC" />
        <circle cx="13" cy="5.5" r="1.9" fill="#E31837" />
        <circle cx="19" cy="7.8" r="1.9" fill="#F58220" />
        <circle cx="21.5" cy="14" r="1.9" fill="#FFCB05" />
        <circle cx="19" cy="20.2" r="1.9" fill="#00A651" />
        <circle cx="13" cy="22.5" r="1.9" fill="#0072BC" />
        <circle cx="7" cy="20.2" r="1.9" fill="#7B2D8E" />
        <circle cx="4.5" cy="14" r="1.9" fill="#E31837" />
        <circle cx="7" cy="7.8" r="1.9" fill="#00A651" />
        <text x="28" y="19.5" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="16" letterSpacing="-0.4" fill="#371464">wipro</text>
      </svg>
    ),
  },
  {
    name: 'Accenture',
    logoUrl: CM('Accenture.svg'),
    mark: (
      <svg viewBox="0 0 96 28" className="h-6 w-auto shrink-0" aria-hidden="true">
        <path d="M52 2l9 4.2-9 4.2V7.8l4-1.6-4-1.6V2z" fill="#A100FF" />
        <text x="4" y="22" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="15" letterSpacing="-0.3" fill="#111827">accenture</text>
      </svg>
    ),
  },
  {
    name: 'TCS',
    logoUrl: CM('TATA_Consultancy_Services_Logo.svg'),
    mark: (
      <svg viewBox="0 0 74 28" className="h-6 w-auto shrink-0" aria-hidden="true">
        <defs>
          <linearGradient id="tcs-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#0070AD" />
            <stop offset="48%" stopColor="#7B2D8E" />
            <stop offset="80%" stopColor="#E31837" />
            <stop offset="100%" stopColor="#F58220" />
          </linearGradient>
        </defs>
        <text x="3" y="21" fontFamily="system-ui, sans-serif" fontWeight="900" fontSize="20" letterSpacing="-0.8" fill="url(#tcs-grad)">tcs</text>
        <text x="40" y="12" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="7.5" letterSpacing="0.8" fill="#00529B">TATA</text>
        <rect x="40" y="14.5" width="26" height="2" rx="1" fill="url(#tcs-grad)" />
      </svg>
    ),
  },
  {
    name: 'IBM',
    logoUrl: CM('IBM_logo.svg'),
    mark: (
      <svg viewBox="0 0 54 22" className="h-5 w-auto shrink-0" aria-hidden="true">
        <defs>
          <mask id="ibm-stripes">
            <rect width="54" height="22" fill="#000" />
            {[1, 3.6, 6.2, 8.8, 11.4, 14, 16.6, 19.2].map((y) => (
              <rect key={y} x="0" y={y} width="54" height="1.4" fill="#fff" />
            ))}
          </mask>
        </defs>
        <text x="3" y="19" fontFamily="Georgia, serif" fontWeight="900" fontSize="22" letterSpacing="1" fill="#0F62FE" mask="url(#ibm-stripes)">IBM</text>
      </svg>
    ),
  },
  {
    name: 'HCLTech',
    logoUrl: CM('HCLTech-new-logo.svg'),
    mark: (
      <svg viewBox="0 0 92 26" className="h-6 w-auto shrink-0" aria-hidden="true">
        <text x="4" y="18.5" fontFamily="system-ui, sans-serif" fontWeight="900" fontSize="15" letterSpacing="-0.3" fill="#006BB6">HCL</text>
        <text x="38" y="18.5" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="15" letterSpacing="-0.3" fill="#5F259F">Tech</text>
      </svg>
    ),
  },
  {
    name: 'Zoho',
    logoUrl: CM('ZOHO_logo_2023.svg'),
    mark: (
      <svg viewBox="0 0 74 26" className="h-6 w-auto shrink-0" aria-hidden="true">
        <rect x="3" y="5" width="14" height="15" rx="2.5" fill="#E42527" transform="rotate(-7 10 12.5)" />
        <text x="7.5" y="16" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="10" fill="#fff">Z</text>
        <rect x="19" y="5" width="14" height="15" rx="2.5" fill="#089949" transform="rotate(5 26 12.5)" />
        <text x="23" y="16" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="10" fill="#fff">O</text>
        <rect x="35" y="5" width="14" height="15" rx="2.5" fill="#226DB4" transform="rotate(6 42 12.5)" />
        <text x="39" y="16" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="10" fill="#fff">H</text>
        <rect x="51" y="5" width="14" height="15" rx="2.5" fill="#F7B500" transform="rotate(-5 58 12.5)" />
        <text x="55" y="16" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="10" fill="#fff">O</text>
      </svg>
    ),
  },
  {
    name: 'Freshworks',
    logoUrl: CM('Freshworks-vector-logo.svg'),
    imgClass: 'h-10 sm:h-11 w-auto max-w-[150px] scale-125 shrink-0 object-contain',
    mark: (
      <svg viewBox="0 0 112 26" className="h-6 w-auto shrink-0" aria-hidden="true">
        <path d="M12 3C6.5 3 2 7.5 2 13v8a2 2 0 002 2h8c5.5 0 10-4.5 10-10S17.5 3 12 3z" fill="#25C16F" />
        <path d="M9 16v-6h6v2h-4v1.5h3v2h-3V16H9z" fill="#fff" />
        <text x="27" y="17.5" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="13.5" fill="#0B1320">freshworks</text>
      </svg>
    ),
  },
  {
    name: 'Baker Hughes',
    logoUrl: CM('Baker_Hughes_logo.svg'),
    mark: (
      <svg viewBox="0 0 118 26" className="h-6 w-auto shrink-0" aria-hidden="true">
        <path d="M12 3l9 10-9 10-9-10L12 3z" fill="#00B140" />
        <path d="M12 7.5L17 13l-5 5.5L7 13l5-5.5z" fill="#fff" />
        <text x="26" y="17.5" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="13" fill="#006E3A">Baker Hughes</text>
      </svg>
    ),
  },
  {
    name: 'SurveySparrow',
    mark: (
      <svg viewBox="0 0 124 26" className="h-6 w-auto shrink-0" aria-hidden="true">
        <circle cx="12" cy="13" r="9.5" fill="#25B07F" />
        <path d="M7.5 15c2-4 5.5-5.5 9.5-4.5-2 2-3 4.5-6 6-1.5.7-2.8.2-3.5-1.5z" fill="#fff" />
        <text x="26" y="17.5" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="13" fill="#1E293B">SurveySparrow</text>
      </svg>
    ),
  },
  {
    name: 'DatAvail',
    logoUrl: CM('Datavail_logo.svg'),
    mark: (
      <svg viewBox="0 0 92 26" className="h-6 w-auto shrink-0" aria-hidden="true">
        <circle cx="6.5" cy="13" r="2.6" fill="#0077C8" />
        <circle cx="15.5" cy="8" r="2.6" fill="#00A3E0" />
        <circle cx="15.5" cy="18" r="2.6" fill="#005A9C" />
        <path d="M8.8 11.8l4.5-2.5M8.8 14.2l4.5 2.5" stroke="#0077C8" strokeWidth="1.8" />
        <text x="23" y="17.5" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="13.5" fill="#005A9C">DatAvail</text>
      </svg>
    ),
  },
  {
    name: 'Freston Analytics',
    mark: (
      <svg viewBox="0 0 132 26" className="h-6 w-auto shrink-0" aria-hidden="true">
        <rect x="2" y="14" width="3.8" height="7" rx="1.2" fill="#1D4ED8" />
        <rect x="8" y="9" width="3.8" height="12" rx="1.2" fill="#0EA5E9" />
        <rect x="14" y="5" width="3.8" height="16" rx="1.2" fill="#F97316" />
        <text x="23" y="17.5" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="12.5" fill="#1E3A8A">Freston Analytics</text>
      </svg>
    ),
  },
  {
    name: 'YoungMinds',
    mark: (
      <svg viewBox="0 0 110 26" className="h-6 w-auto shrink-0" aria-hidden="true">
        <circle cx="12" cy="13" r="9.5" fill="#E11D48" />
        <path d="M8.5 9l3.5 4.8L15.5 9M12 13.8V18" stroke="#FDE047" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <text x="26" y="17.5" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize="13" fill="#BE123C">YoungMinds</text>
      </svg>
    ),
  },
];

function CompanyLogo({ company }) {
  const [bad, setBad] = useState(false);
  if (bad || !company.logoUrl) return company.mark;
  return (
    <img
      src={company.logoUrl}
      alt={company.name}
      loading="lazy"
      decoding="async"
      onError={() => setBad(true)}
      className={company.imgClass || 'h-7 sm:h-8 w-auto max-w-[140px] shrink-0 object-contain'}
    />
  );
}

export const TESTIMONIALS = [
  { name: 'Jelin', course: 'Digital Marketing', img: `${SITE}/img2.webp`, text: 'I had a great learning experience throughout the course. The trainers were friendly and always willing to help with doubts. The program enhanced both my technical knowledge and confidence.' },
  { name: 'Namitha', course: 'Medical Coding', img: `${SITE}/img1.webp`, text: 'The learning environment was beneficial, and the internship enhanced my coding skills while giving me insight into real-world practices — a valuable career stepping stone.' },
  { name: 'Josephin Susana', course: 'Software Testing', img: `${SITE}/img4.webp`, text: 'The internship was well-structured with clear guidance and practical sessions. I learned how to apply concepts in real projects, which made me industry-ready.' },
  { name: 'Anandhi', course: 'UI/UX Design', img: `${SITE}/img3.webp`, text: 'A very professional and supportive learning experience. The mentors helped me understand every concept clearly and gave me the confidence to start my career in IT.' },
  { name: 'Vijay', course: 'Data Analytics', img: `${SITE}/img8.jpg`, text: 'The internship was completely hands-on from day one. Trainers explained everything with live data and practical tasks. I finished with strong skills and clear confidence.' },
  { name: 'Balaji', course: 'Medical Coding', img: `${SITE}/img6.webp`, text: 'The course provided valuable practical knowledge and industry insights. The mentors guided us effectively at every stage, and I feel far better prepared for my career.' },
];

const Scene3D = lazy(() => import('./HeroScene3D.jsx'));
class Boundary extends Component {
  constructor(p) { super(p); this.state = { failed: false }; }
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
const webgl = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } };
/** Real 3D (React Three Fiber) on capable desktops; lightweight CSS-3D scene on mobile, reduced-motion or no WebGL. */
function HeroVisual({ scrollProgressRef }) {
  const [use3d, setUse3d] = useState(false);
  useEffect(() => {
    setUse3d(!reduced() && webgl());
  }, []);
  const fb = <HeroScene />;
  if (!use3d) return fb;
  return <Boundary fallback={fb}><Suspense fallback={fb}><Scene3D scrollProgressRef={scrollProgressRef} /></Suspense></Boundary>;
}

export function HeroV2() {
  const { openEnquiry } = useEnquiry();
  const heroWrapRef = useRef(null);
  const scrollProgressRef = useRef(0);

  useEffect(() => {
    const update = () => {
      const el = heroWrapRef.current;
      if (!el) return;
      const total = Math.max(1, el.offsetHeight - window.innerHeight);
      const top = Math.max(0, -el.getBoundingClientRect().top);
      scrollProgressRef.current = Math.min(1, Math.max(0, top / total));
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return (
    <section id="home" ref={heroWrapRef} className="lp-hero relative h-[210vh] md:h-[300vh]">
      <div className="sticky top-0 flex min-h-screen items-start overflow-hidden pb-6 pt-[82px] sm:items-center sm:pb-12 sm:pt-28 lg:py-24 lg:pb-20">
        <div className="lp-grid-bg pointer-events-none absolute inset-0" aria-hidden="true" />
        <div className={`${WRAP} relative grid items-center gap-5 sm:gap-10 lg:grid-cols-12`}>
          <div className="min-w-0 lg:col-span-6">
            <span className="lp-reveal in inline-flex items-center gap-2 rounded-full border border-[#CEEBE9] bg-white/80 px-3 py-1 text-[10px] font-semibold text-[#087B80] shadow-sm backdrop-blur sm:px-3.5 sm:py-1.5 sm:text-xs">
              <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#FF704B] opacity-70" /><span className="relative inline-flex h-2 w-2 rounded-full bg-[#FF704B]" /></span>
              NEXT GENERATION LEARNING PLATFORM
            </span>
            <h1 className="mt-3 font-display text-[2.05rem] font-extrabold leading-[1.06] tracking-tight text-[#103D4B] sm:mt-5 sm:text-6xl lg:text-[4.1rem]">
              <span className="lp-grad-text">Learn</span> Today.<br />Build <span className="lp-grad-text">Tomorrow.</span>
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#667984] sm:mt-5 sm:text-lg">
              Transform your future with industry-focused technology training, expert mentorship and practical learning experiences.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-2.5 sm:mt-8 sm:gap-3">
              <Link to="/courses" className="lp-btn-primary !px-5 !py-2.5 text-xs sm:!px-7 sm:!py-3.5 sm:text-sm">Explore Courses <ArrowRight className="h-4 w-4" /></Link>
              <button type="button" onClick={() => openEnquiry('signup')} className="lp-btn-coral !px-5 !py-2.5 text-xs sm:!px-7 sm:!py-3.5 sm:text-sm">Enroll Now <ArrowRight className="h-4 w-4" /></button>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-x-8 gap-y-3.5 sm:mt-9 sm:gap-y-5">
              <div className="flex items-center gap-3">
                <div className="flex -space-x-2.5">{TESTIMONIALS.slice(0, 4).map((t) => <Avatar key={t.name} src={t.img} name={t.name} size={34} />)}</div>
                <div><div className="flex items-center gap-0.5">{[0, 1, 2, 3, 4].map((i) => <Star key={i} className="h-3.5 w-3.5 fill-[#FF704B] text-[#FF704B]" />)}</div><p className="text-xs font-medium text-[#667984]">4.6 Google rating</p></div>
              </div>
              <dl className="grid w-full grid-cols-3 gap-3 sm:flex sm:w-auto sm:flex-wrap sm:gap-7">
                {[['3000+', 'Students trained'], ['8+', 'Years of expertise'], [`${COURSES_CATALOG.length}`, 'Career tracks']].map(([n, l]) => (
                  <div key={l} className="min-w-0"><dt className="sr-only">{l}</dt><dd className="font-display text-xl font-extrabold text-[#103D4B] sm:text-2xl">{n}</dd><p className="text-[11px] leading-snug text-[#667984] sm:text-xs">{l}</p></div>
                ))}
              </dl>
            </div>
          </div>
          <div className="min-w-0 lg:col-span-6"><HeroVisual scrollProgressRef={scrollProgressRef} /></div>
        </div>
      </div>
    </section>
  );
}

/* ───────────── TRUST ───────────── */
export function TrustSection() {
  const stats = [
    { icon: Users, to: 3000, suffix: '+', label: 'Students trained' },
    { icon: Trophy, to: 8, suffix: '+', label: 'Years of training expertise' },
    { icon: Star, to: 4.6, decimals: 1, label: 'Google rating' },
    { icon: Layers, to: COURSES_CATALOG.length, label: 'Industry-focused courses' },
  ];
  return (
    <section className="relative z-10 -mt-4 bg-gradient-to-b from-[#E9F7F6] to-[#F1FAF9] pb-6 md:bg-none">
      <div className={WRAP}>
        <Reveal>
          <div className="lp-glass grid grid-cols-2 gap-px overflow-hidden !rounded-3xl bg-[#DFECEB] p-0 lg:grid-cols-4">
            {stats.map(({ icon: I, to, suffix, decimals, label }, idx) => (
              <div key={label} className="flex items-center gap-3 bg-white/90 px-3.5 py-4 sm:gap-4 sm:px-7 sm:py-6">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-lg sm:h-12 sm:w-12 sm:rounded-2xl ${idx % 2 === 1 ? 'bg-gradient-to-br from-[#E84C3D] to-[#FF704B] shadow-[#E84C3D]/25' : 'bg-gradient-to-br from-[#078F91] to-[#16B5AA] shadow-[#078F91]/25'}`}><I className="h-4 w-4 sm:h-5 sm:w-5" /></span>
                <div className="min-w-0"><p className="font-display text-xl font-extrabold text-[#103D4B] sm:text-3xl"><CountUp to={to} decimals={decimals || 0} suffix={suffix || ''} /></p><p className="text-[11px] leading-snug text-[#667984] sm:text-sm">{label}</p></div>
              </div>
            ))}
          </div>
        </Reveal>
        <div className="mt-10 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#667984]">Our students are placed at</p>
          <div className="lp-marquee mt-5 overflow-hidden py-2" aria-label="Companies where our students are placed">
            <div className="lp-marquee-track flex w-max items-center gap-10 sm:gap-14">
              {[...PLACED_AT, ...PLACED_AT].map((c, i) => (
                <span
                  key={`${c.name}-${i}`}
                  aria-label={c.name}
                  title={c.name}
                  className="inline-flex h-10 items-center justify-center px-1 opacity-90 transition-opacity hover:opacity-100"
                >
                  <CompanyLogo company={c} />
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ───────────── COURSES ───────────── */
export function CoursesV2() {
  const { openEnquiry } = useEnquiry();
  return (
    <section id="courses" className="scroll-mt-20 py-16 lg:py-24">
      <div className={WRAP}>
        <Reveal><Heading eyebrow="Explore Our Courses" icon={BookOpen} title={<>Skills that <span className="lp-grad-text">employers hire for</span></>} desc="Project-based, mentor-led programs designed around what the IT industry actually needs — each one tracked inside your LearningHub workspace." /></Reveal>
        <div className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {COURSES_CATALOG.map((c, i) => (
            <Reveal key={c.slug} delay={(i % 4) * 60}><CourseCard c={c} /></Reveal>
          ))}
        </div>
        <Reveal delay={120}>
          <div className="mt-10 flex flex-col items-center justify-between gap-5 rounded-[24px] bg-gradient-to-r from-[#103D4B] via-[#0D474A] to-[#087B80] p-6 text-white shadow-xl sm:flex-row sm:px-8">
            <div className="flex items-center gap-4 text-center sm:text-left">
              <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/10 sm:inline-flex">
                <Rocket className="h-6 w-6 text-[#FF704B]" />
              </span>
              <div>
                <h3 className="font-display text-lg font-bold sm:text-xl">Not sure where to start?</h3>
                <p className="mt-1 text-sm text-white/80">Talk to our counsellors and get a course track recommended for your background and goals.</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 shrink-0">
              <button type="button" onClick={() => openEnquiry('enquiry')} className="lp-btn-coral">Enquire now <ArrowRight className="h-4 w-4" /></button>
              <Link to="/courses" className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/20">Compare all {COURSES_CATALOG.length}</Link>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ───────────── WHY CHOOSE ───────────── */
const WHY = [
  { icon: Target, t: 'Industry-focused training', d: 'Curriculum refined over 8+ years to match what hiring teams expect today.' },
  { icon: Users, t: 'Expert trainers', d: 'Experienced professionals with strong domain knowledge and patient mentoring.' },
  { icon: Code2, t: 'Practical projects', d: 'Build a real portfolio through hands-on, project-based assignments.' },
  { icon: Briefcase, t: 'Career development', d: 'Placement support, resume guidance and AI-powered interview practice.' },
  { icon: Video, t: 'Live learning', d: 'Scheduled live classes with attendance tracking, plus recorded lessons.' },
  { icon: ShieldCheck, t: 'Real-world experience', d: 'Work with live data and workflows that mirror professional teams.' },
];

export function WhySection() {
  return (
    <section id="why-choose-us" className="scroll-mt-20 bg-[#F1FAF9] py-16 md:bg-white lg:py-24">
      <div className={`${WRAP} grid items-center gap-12 lg:grid-cols-12`}>
        <Reveal className="lg:col-span-5">
          <div className="relative mx-auto max-w-md lg:max-w-none">
            <div className="pointer-events-none absolute -left-5 -top-5 h-36 w-36 rounded-full bg-[#FF704B]/22 blur-2xl" aria-hidden="true" />
            <div className="pointer-events-none absolute -bottom-5 -right-5 h-40 w-40 rounded-full bg-[#16B5AA]/25 blur-2xl" aria-hidden="true" />
            <div className="relative rounded-[32px] border border-[#CEEBE9] bg-gradient-to-br from-[#FFF3EE] via-[#F1FAF9] to-[#E6F5F4] p-3 shadow-[0_24px_50px_-24px_rgba(16,61,75,0.28)] sm:p-4">
              <div className="overflow-hidden rounded-[24px] border border-white/80">
                <Photo src={U('1522202176988-66273c2fd55f', 900)} alt="Students learning together on laptops" className="aspect-[4/4.6] w-full object-cover" />
              </div>
            </div>
          </div>
        </Reveal>
        <div className="lg:col-span-7">
          <Reveal><Heading center={false} eyebrow="Why Choose Us" icon={Award} title={<>Why choose <span className="lp-grad-text">Eco Friendly Tech Solutions?</span></>} desc="We help learners from every background overcome challenges and grow their careers through comprehensive training, hands-on experience and continuous mentorship." /></Reveal>
          <div className="mt-9 grid gap-4 sm:grid-cols-2">
            {WHY.map(({ icon: I, t, d }, i) => (
              <Reveal key={t} delay={(i % 2) * 90}>
                <div className="lp-card group relative h-full overflow-hidden p-5 pb-6">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E6F5F4] text-[#078F91] transition-colors group-hover:bg-[#078F91] group-hover:text-white"><I className="h-5 w-5" /></span>
                  <h3 className="mt-4 font-display text-base font-bold text-[#103D4B]">{t}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#667984]">{d}</p>
                  <span className="absolute bottom-0 left-5 h-[3px] w-16 rounded-full bg-gradient-to-r from-[#078F91] via-[#16B5AA] to-[#FF704B] transition-all duration-300 group-hover:w-28" aria-hidden="true" />
                </div>
              </Reveal>
            ))}
          </div>
          <Link to="/why-choose-us" className="lp-btn-primary mt-8">See why learners choose us <ArrowRight className="h-4 w-4" /></Link>
        </div>
      </div>
    </section>
  );
}

/* ───────────── INTERACTIVE LEARNING EXPERIENCE ───────────── */
const TABS = [
  { id: 'dash', label: 'Student dashboard', icon: BarChart3, color: 'bg-[#078F91]', d: 'Courses, progress and performance in one clear view.' },
  { id: 'video', label: 'Video lessons', icon: PlayCircle, color: 'bg-[#0E7C86]', d: 'Sequential chapters that unlock as you complete them.' },
  { id: 'quiz', label: 'Quizzes', icon: CheckCircle2, color: 'bg-[#704181]', d: 'Topic checkpoints with instant feedback scores.' },
  { id: 'cert', label: 'Certificates', icon: Award, color: 'bg-[#FF704B]', d: 'Showcase your achievements with verified certificates.' },
];

function QuizMock() {
  const [pick, setPick] = useState(1);
  const opts = ['A server-side database', 'A reusable UI building block', 'A CSS framework', 'A testing tool'];
  return (
    <div>
      <div className="flex items-center justify-between text-xs text-[#667984]"><span>Question 3 of 10</span><span className="font-semibold text-[#078F91]">React basics</span></div>
      <div className="mt-2 h-1.5 rounded-full bg-[#DFECEB]"><div className="h-full w-[30%] rounded-full bg-[#16B5AA]" /></div>
      <p className="mt-5 font-display text-base font-bold text-[#103D4B]">What is a React component?</p>
      <div className="mt-4 space-y-2.5">
        {opts.map((o, i) => (
          <button key={o} type="button" onClick={() => setPick(i)} className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition-all ${pick === i ? 'border-[#078F91] bg-[#E6F5F4] font-semibold text-[#103D4B]' : 'border-[#DFECEB] bg-white text-[#667984] hover:border-[#9DD7D4]'}`}>
            <span className={`flex h-5 w-5 items-center justify-center rounded-full border ${pick === i ? 'border-[#078F91] bg-[#078F91]' : 'border-[#CEEBE9]'}`}>{pick === i && <CheckCircle2 className="h-3.5 w-3.5 text-white" />}</span>{o}
          </button>
        ))}
      </div>
    </div>
  );
}

function ExperienceMock({ tab }) {
  if (tab === 'dash') return (
    <div>
      <p className="font-display text-lg font-bold text-[#103D4B]">Welcome back 👋</p>
      <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
        {[
          { l: 'Courses', v: '3', I: GraduationCap, bg: 'bg-[#E3F4F2]', fg: 'text-[#078F91]' },
          { l: 'Lessons', v: '18', I: BookOpen, bg: 'bg-[#E6F5F4]', fg: 'text-[#0E7C86]' },
          { l: 'Quiz avg', v: '86%', I: BarChart3, bg: 'bg-[#FFF3EE]', fg: 'text-[#FF704B]' },
        ].map(({ l, v, I, bg, fg }) => (
          <div key={l} className="flex items-center gap-2 rounded-xl border border-[#E8F2F1] bg-[#F5F9F8] p-2 sm:gap-2.5 sm:p-3">
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:h-9 sm:w-9 ${bg} ${fg}`}><I className="h-3.5 w-3.5 sm:h-4 sm:w-4" /></span>
            <div className="min-w-0"><p className="truncate text-[10px] text-[#667984] sm:text-[11px]">{l}</p><p className="font-display text-base font-extrabold leading-tight text-[#103D4B] sm:text-lg">{v}</p></div>
          </div>
        ))}
      </div>
      <div className="mt-4 flex h-28 items-end gap-2 rounded-xl border border-[#E8F2F1] bg-[#F5F9F8] p-3">
        {[35, 55, 45, 70, 60, 85, 75, 95].map((h, i) => (
          <div key={i} className="flex-1 rounded-t-md bg-gradient-to-t from-[#078F91] to-[#52BAB5]" style={{ height: `${h}%` }} />
        ))}
      </div>
      <div className="mt-4 space-y-3">
        {[
          { n: 'Full Stack Development', p: 72, I: Layers },
          { n: 'UI/UX Design', p: 45, I: Code2 },
        ].map(({ n, p, I }) => (
          <div key={n}>
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#103D4B]"><I className="h-3.5 w-3.5 text-[#078F91]" />{n}</span>
              <span className="font-semibold text-[#667984]">{p}%</span>
            </div>
            <div className="mt-1.5 h-1.5 rounded-full bg-[#DFECEB]"><div className="h-full rounded-full bg-gradient-to-r from-[#078F91] to-[#16B5AA]" style={{ width: `${p}%` }} /></div>
          </div>
        ))}
      </div>
    </div>
  );
  if (tab === 'video') return (
    <div>
      <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-[#103D4B] via-[#0D474A] to-[#087B80]">
        <img src={videoPreviewImg} alt="React video lesson preview" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A252E]/70 via-[#0A252E]/20 to-transparent" aria-hidden="true" />
        <Code2 className="absolute right-4 top-4 z-10 h-10 w-10 text-white/25" />
        <span className="relative z-10 flex h-14 w-14 items-center justify-center rounded-full bg-white/95 text-[#078F91] shadow-xl"><PlayCircle className="h-8 w-8" /></span>
        <div className="absolute inset-x-3 bottom-3 z-10 h-1.5 rounded-full bg-white/25"><div className="h-full w-[42%] rounded-full bg-[#FF704B]" /></div>
      </div>
      <div className="mt-4 space-y-2">{[['1. Introduction', true], ['2. Components & props', true], ['3. State & hooks', false], ['4. Routing', null]].map(([n, s]) => <div key={n} className="flex items-center justify-between rounded-lg border border-[#DFECEB] px-3 py-2 text-sm"><span className={s === null ? 'text-[#9DB3B8]' : 'text-[#103D4B]'}>{n}</span>{s === true ? <CheckCircle2 className="h-4 w-4 text-[#16B5AA]" /> : s === false ? <PlayCircle className="h-4 w-4 text-[#FF704B]" /> : <Lock className="h-4 w-4 text-[#9DB3B8]" />}</div>)}</div>
    </div>
  );
  if (tab === 'quiz') return <QuizMock />;
  return (
    <div className="rounded-2xl border-2 border-[#CEEBE9] bg-gradient-to-br from-white to-[#F1FAF9] p-6 text-center">
      <img src={logoImg} alt="Eco Friendly Tech Solutions" className="mx-auto h-12 w-auto object-contain" />
      <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#087B80]">Certificate of completion</p>
      <p className="mt-3 font-display text-2xl font-extrabold text-[#103D4B]">Your Name</p>
      <p className="mt-1 text-xs text-[#667984]">has successfully completed the course</p>
      <p className="mt-2 font-display text-sm font-bold text-[#078F91]">Full Stack Development</p>
      <span className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-[#E6F5F4] px-3 py-1 text-xs font-semibold text-[#087B80]"><Award className="h-3.5 w-3.5" />Sample preview</span>
    </div>
  );
}

export function ExperienceSection() {
  const [tab, setTab] = useState('dash');
  return (
    <section id="benefits" className="lp-dark relative scroll-mt-20 overflow-hidden bg-gradient-to-br from-[#0A252E] via-[#0F3540] to-[#0B2D36] py-16 text-white lg:py-24">
      <div className="pointer-events-none absolute -left-24 top-10 h-80 w-80 rounded-full bg-[#16B5AA]/15 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -right-20 bottom-10 h-80 w-80 rounded-full bg-[#FF704B]/10 blur-3xl" aria-hidden="true" />
      <div className={`${WRAP} relative grid items-center gap-12 lg:grid-cols-12 lg:gap-16`}>
        <div className="lg:col-span-5">
          <Reveal>
            <p className="inline-flex items-center gap-2 rounded-full bg-[#E3F4F2] px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-[#0A646C]"><Video className="h-3.5 w-3.5" />Interactive Learning Experience</p>
            <h2 className="mt-4 font-display text-3xl font-extrabold leading-tight !text-white sm:text-4xl">Everything you need, <span className="text-[#5FD3C6]">inside LearningHub</span></h2>
            <p className="mt-4 text-white/75">A single workspace for live classes, video lessons, assessments, materials and certificates. Tap a feature to preview it.</p>
          </Reveal>
          <div className="mt-8 space-y-3">
            {TABS.map(({ id, label, icon: I, color, d }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`flex w-full items-center gap-4 rounded-2xl border bg-white/95 p-3.5 text-left text-[#103D4B] transition-all sm:p-4 ${
                    active
                      ? 'border-[#16B5AA] ring-2 ring-[#16B5AA]/40 shadow-[0_14px_30px_-10px_rgba(22,181,170,0.45)]'
                      : 'border-white/60 opacity-90 hover:opacity-100'
                  }`}
                >
                  <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-sm ${color}`}><I className="h-5 w-5" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-sm font-bold text-[#103D4B]">{label}</span>
                    <span className="block text-xs text-[#667984]">{d}</span>
                  </span>
                  <ChevronRight className={`h-4 w-4 shrink-0 transition-transform ${active ? 'translate-x-0.5 text-[#078F91]' : 'text-[#9DB3B8]'}`} />
                </button>
              );
            })}
          </div>
        </div>
        <div className="relative lg:col-span-7 lg:pt-28">
          <div className="pointer-events-none absolute inset-4 rounded-full bg-[#16B5AA]/20 blur-3xl" aria-hidden="true" />
          <div className="lp-window relative z-10 mx-auto w-full max-w-xl rounded-3xl bg-white p-4 text-[#103D4B] shadow-[0_32px_80px_-20px_rgba(22,181,170,0.35)] sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#FF704B]" />
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#F5C242]" />
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#16B5AA]" />
                <span className="ml-2 truncate rounded-md bg-[#F1FAF9] px-3 py-1 text-[11px] text-[#667984]">learninghub / {TABS.find((t) => t.id === tab).label.toLowerCase()}</span>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Bell className="h-4 w-4 text-[#667984]" />
                <Avatar src={TESTIMONIALS[0].img} name="Student" size={28} />
              </div>
            </div>
            <div key={tab} className="lp-swap min-h-[330px]"><ExperienceMock tab={tab} /></div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ───────────── JOURNEY / BOOTCAMP ───────────── */
export const STEPS = [
  { icon: Compass, t: 'Choose your course', d: 'Pick a track that fits your goals with help from our counsellors.' },
  { icon: Users, t: 'Learn from expert trainers', d: 'Live sessions and recorded lessons, guided by industry mentors.' },
  { icon: Code2, t: 'Complete practical projects', d: 'Apply every concept in hands-on, portfolio-ready projects.' },
  { icon: CheckCircle2, t: 'Attend assessments', d: 'Quizzes and trainer reviews validate your understanding.' },
  { icon: Award, t: 'Earn certificates', d: 'Receive a certificate when you complete your program.' },
  { icon: Briefcase, t: 'Build your career', d: 'Interview practice and placement support to land your first role.' },
];

export function JourneySection() {
  const { openEnquiry } = useEnquiry();
  const [activeStep, setActiveStep] = useState(null);
  const [activeTrack, setActiveTrack] = useState(null);
  return (
    <section id="bootcamp" className="scroll-mt-20 py-16 lg:py-24">
      <div className={WRAP}>
        <Reveal><Heading eyebrow="Bootcamp · Learning Journey" icon={Rocket} title={<>Your path from <span className="lp-grad-text">beginner to professional</span></>} desc="A clear, guided bootcamp journey — six steps that take you from choosing a course to building your career." /></Reveal>
        <ol className="lp-steps relative mt-14 grid gap-x-8 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
          {STEPS.map(({ icon: I, t, d }, i) => {
            const selected = activeStep === i;
            return (
              <li key={t}>
                <Reveal delay={(i % 3) * 100}>
                  <button
                    type="button"
                    onClick={() => setActiveStep(selected ? null : i)}
                    className={`group relative block h-full w-full rounded-[22px] text-left transition-all duration-300 hover:-translate-y-1 hover:bg-gradient-to-r hover:from-[#078F91] hover:via-[#16B5AA] hover:to-[#FF704B] hover:p-[2px] hover:shadow-[0_18px_40px_-18px_rgba(7,143,145,0.45)] ${
                      selected
                        ? 'bg-gradient-to-r from-[#078F91] via-[#16B5AA] to-[#FF704B] p-[2px] shadow-[0_18px_40px_-18px_rgba(7,143,145,0.45)]'
                        : 'p-[1px]'
                    }`}
                  >
                    <div className={`relative h-full rounded-[20px] bg-white p-6 pt-9 transition-all duration-300 ${selected ? '' : 'border border-[#DFECEB] shadow-[0_10px_30px_-22px_rgba(16,61,75,0.35)] group-hover:border-transparent group-hover:shadow-none'}`}>
                      <span className="absolute -top-5 left-6 flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#078F91] to-[#16B5AA] font-display text-lg font-extrabold text-white shadow-lg shadow-[#078F91]/30 transition-transform duration-300 group-hover:scale-110">{i + 1}</span>
                      <I className="absolute right-5 top-5 h-6 w-6 text-[#9DD7D4] transition-all duration-300 group-hover:scale-110 group-hover:text-[#078F91]" />
                      <h3 className="font-display text-lg font-bold text-[#103D4B] transition-colors group-hover:text-[#078F91]">{t}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-[#667984]">{d}</p>
                    </div>
                  </button>
                </Reveal>
              </li>
            );
          })}
        </ol>
        <Reveal>
          <div className="mt-12 grid gap-5 md:grid-cols-2">
            {[
              {
                badge: '30-Day Course',
                Icon: Clock,
                badgeCls: 'bg-[#E6F5F4] text-[#087B80]',
                title: 'Certificate Only',
                desc: 'Focused 30-day skill track. Learners receive an official Course Completion Certificate upon finishing the program.',
              },
              {
                badge: '3-Month Course',
                Icon: Briefcase,
                badgeCls: 'bg-[#FFF0EC] text-[#D93B2B]',
                title: 'Certificate + Placement Support',
                desc: 'Comprehensive 3-month career track providing both an official Certificate and dedicated placement support.',
              },
            ].map(({ badge, Icon, badgeCls, title, desc }, idx) => {
              const selected = activeTrack === idx;
              return (
                <button
                  key={badge}
                  type="button"
                  onClick={() => setActiveTrack(selected ? null : idx)}
                  className={`group block w-full rounded-[22px] text-left transition-all duration-300 hover:-translate-y-1 hover:bg-gradient-to-r hover:from-[#078F91] hover:via-[#16B5AA] hover:to-[#FF704B] hover:p-[2px] hover:shadow-[0_18px_40px_-18px_rgba(7,143,145,0.45)] ${
                    selected
                      ? 'bg-gradient-to-r from-[#078F91] via-[#16B5AA] to-[#FF704B] p-[2px] shadow-[0_18px_40px_-18px_rgba(7,143,145,0.45)]'
                      : 'p-[1px]'
                  }`}
                >
                  <div className={`h-full rounded-[20px] bg-white p-6 transition-all duration-300 ${selected ? '' : 'border border-[#DFECEB] shadow-[0_10px_30px_-22px_rgba(16,61,75,0.35)] group-hover:border-transparent group-hover:shadow-none'}`}>
                    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${badgeCls}`}>
                      <Icon className="h-3.5 w-3.5" /> {badge}
                    </span>
                    <h3 className="mt-3 font-display text-lg font-bold text-[#103D4B] transition-colors group-hover:text-[#078F91]">{title}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#667984]">{desc}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </Reveal>
        <Reveal>
          <div className="lp-bootcamp-cta mt-8 flex flex-col items-center justify-between gap-5 rounded-3xl border border-[#CEEBE9] bg-gradient-to-r from-[#FFF5F2] via-[#E6F5F4] to-white p-6 sm:flex-row sm:p-8">
            <div><h3 className="font-display text-xl font-bold text-[#103D4B]">Ready to join the next bootcamp batch?</h3><p className="mt-1 text-sm text-[#667984]">Share your details and our team will contact you with batch dates and fees.</p></div>
            <div className="flex shrink-0 flex-wrap gap-3"><Link to="/bootcamp" className="lp-btn-ghost">Bootcamp details</Link><button type="button" onClick={() => openEnquiry('enquiry')} className="lp-btn-coral">Join the bootcamp <ArrowRight className="h-4 w-4" /></button></div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ───────────── TESTIMONIALS ───────────── */
export function TestimonialsSection() {
  return (
    <section id="success" className="scroll-mt-20 bg-[#F1FAF9] py-16 md:bg-white lg:py-24">
      <div className={WRAP}>
        <Reveal><Heading eyebrow="Student Success" icon={Star} title={<>Stories from our <span className="lp-grad-text">learners</span></>} desc="Real feedback from students who trained with Eco Friendly Tech Solutions." /></Reveal>
        <Reveal><div className="mx-auto mt-6 flex w-fit items-center gap-3 rounded-full border border-[#DFECEB] bg-[#F1FAF9] px-5 py-2.5"><div className="flex">{[0, 1, 2, 3, 4].map((i) => <Star key={i} className="h-4 w-4 fill-[#FF704B] text-[#FF704B]" />)}</div><span className="font-display text-sm font-bold text-[#103D4B]">4.6</span><span className="text-xs text-[#667984]">Google rating</span></div></Reveal>
        <div className="mt-12 columns-1 gap-6 md:columns-2 lg:columns-3 [&>*]:mb-6">
          {TESTIMONIALS.map((t, i) => (
            <Reveal key={t.name} delay={(i % 3) * 90} className="break-inside-avoid">
              <figure className="lp-card group relative overflow-hidden p-6 transition-all duration-300 hover:-translate-y-1.5 hover:border-[#9DD7D4] hover:shadow-[0_26px_50px_-22px_rgba(7,143,145,0.35)]">
                <span className="absolute inset-x-0 top-0 h-1 origin-left scale-x-0 bg-gradient-to-r from-[#078F91] via-[#16B5AA] to-[#FF704B] transition-transform duration-300 group-hover:scale-x-100" aria-hidden="true" />
                <div className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-gradient-to-br from-[#16B5AA]/15 to-[#FF704B]/15 opacity-0 blur-xl transition-opacity duration-500 group-hover:opacity-100" aria-hidden="true" />
                <span className="pointer-events-none absolute right-5 top-3 select-none font-display text-5xl font-extrabold leading-none text-[#E6F5F4] transition-all duration-300 group-hover:scale-110 group-hover:text-[#BCE6E2]" aria-hidden="true">&ldquo;</span>
                <div className="relative flex gap-0.5">{[0, 1, 2, 3, 4].map((k) => <Star key={k} className="h-4 w-4 fill-[#FF704B] text-[#FF704B] transition-transform duration-300 group-hover:scale-110" style={{ transitionDelay: `${k * 35}ms` }} />)}</div>
                <blockquote className="relative mt-4 text-sm leading-relaxed text-[#142B38]">“{t.text}”</blockquote>
                <figcaption className="relative mt-5 flex items-center gap-3 border-t border-[#E8F2F1] pt-4">
                  <Avatar src={t.img} name={t.name} size={44} className="ring-2 ring-[#E6F5F4] transition-all duration-300 group-hover:ring-[#16B5AA]" />
                  <div className="min-w-0">
                    <p className="font-display text-sm font-bold text-[#103D4B] transition-colors group-hover:text-[#078F91]">{t.name}</p>
                    <p className="inline-block rounded-full bg-[#F1FAF9] px-2.5 py-0.5 text-[11px] font-semibold text-[#078F91] transition-colors group-hover:bg-[#E6F5F4]">{t.course}</p>
                  </div>
                </figcaption>
              </figure>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ───────────── FINAL CTA ───────────── */
export function CtaSection() {
  const { openEnquiry } = useEnquiry();
  return (
    <section className="py-16 lg:py-24">
      <div className={WRAP}>
        <Reveal>
          <div className="relative overflow-hidden rounded-[32px] bg-gradient-to-br from-[#103D4B] via-[#0D474A] to-[#078F91] px-6 py-14 text-white shadow-2xl sm:px-12 lg:px-16">
            <Photo src={U('1531482615713-2afd69097998', 1200)} alt="Team collaborating on a technology project" className="absolute inset-0 h-full w-full object-cover opacity-[.12] mix-blend-luminosity" />
            <div className="lp-blob pointer-events-none absolute -right-10 -top-10 h-72 w-72 rounded-full bg-[#16B5AA]/30 blur-3xl" />
            <div className="relative grid items-center gap-10 lg:grid-cols-12">
              <div className="lg:col-span-7">
                <h2 className="font-display text-3xl font-extrabold leading-tight !text-white sm:text-4xl lg:text-5xl">Start learning today. <span className="text-[#FF704B]">Build your future</span> tomorrow.</h2>
                <p className="mt-4 max-w-xl text-white/75">Join thousands of learners building careers in technology with expert mentors and hands-on projects.</p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <button type="button" onClick={() => openEnquiry('signup')} className="lp-btn-coral">Get Started <ArrowRight className="h-4 w-4" /></button>
                  <a href={BRAND.whatsappHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-6 py-3 text-sm font-semibold text-white backdrop-blur transition-colors hover:bg-white/20"><MessageCircle className="h-4 w-4" />WhatsApp us</a>
                  <a href={BRAND.phoneHref} className="inline-flex items-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-white/85 hover:text-white"><Phone className="h-4 w-4" />{BRAND.phoneDisplay}</a>
                </div>
              </div>
              <div className="hidden items-center justify-center lg:col-span-5 lg:flex">
                <div className="lp-float w-40 drop-shadow-[0_18px_28px_rgba(0,0,0,0.28)]" style={{ '--d': '5s', '--a': '12px' }}>
                  <svg viewBox="0 0 64 64"><path d="M32 10 4 24l28 14 28-14z" fill="#fff" /><path d="M14 31v11c0 4 8 9 18 9s18-5 18-9V31L32 39z" fill="#9DD7D4" /><path d="M56 26v16" stroke="#FF704B" strokeWidth="3" /><circle cx="56" cy="44" r="3" fill="#FF704B" /></svg>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
