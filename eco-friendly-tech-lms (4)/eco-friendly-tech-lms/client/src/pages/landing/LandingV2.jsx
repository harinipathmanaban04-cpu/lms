import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Award, BarChart3, BookOpen, Briefcase, CheckCircle2, Clock, Compass, Gauge,
  GraduationCap, Layers, Lock, MessageCircle, Phone, PlayCircle, Rocket, ShieldCheck, Star,
  Target, Users, Video, Sparkles, Code2, Trophy,
} from 'lucide-react';
import logoImg from '../../assets/logo.png';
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
  return (
    <Link to={`/courses/${c.slug}`} className="lp-card group flex h-full flex-col overflow-hidden">
      <div className="relative overflow-hidden">
        <Photo src={photoFor(c)} fallbackSrc={c.image} alt={c.imageAlt} className="aspect-[16/10] w-full object-cover transition-transform duration-700 group-hover:scale-105" />
        <span className="absolute left-3 top-3 rounded-full bg-white/90 px-3 py-1 text-[11px] font-semibold text-[#087B80] backdrop-blur">{c.category}</span>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="font-display text-lg font-bold text-[#103D4B] group-hover:text-[#087B80]">{c.title}</h3>
        <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-[#667984]">{c.tagline}</p>
        <div className="mt-3 flex flex-wrap gap-1.5">{c.tools.slice(0, 3).map((t) => <span key={t} className="rounded-md bg-[#F1FAF9] px-2 py-0.5 text-[11px] font-medium text-[#087B80]">{t}</span>)}</div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-[#667984]">
          <span className="inline-flex items-center gap-1.5"><Clock className="h-3.5 w-3.5 text-[#078F91]" />{c.durationLabel.split('·')[0].trim()}</span>
          <span className="inline-flex items-center gap-1.5"><Gauge className="h-3.5 w-3.5 text-[#078F91]" />{c.levelNote}</span>
        </div>
        <span className="mt-auto inline-flex items-center gap-1.5 pt-5 text-sm font-semibold text-[#078F91] transition-all group-hover:gap-2.5">Explore course <ArrowRight className="h-4 w-4" /></span>
      </div>
    </Link>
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
    <div className="lp-scene relative mx-auto h-[400px] w-full max-w-[620px] sm:h-[520px]" aria-hidden="false">
      <div ref={ref} className="lp-stage absolute inset-0">
        <Layer z={-90} className="inset-0"><div className="lp-blob absolute left-[12%] top-[14%] h-[70%] w-[70%] rounded-full bg-[#16B5AA]/30 blur-3xl" /><div className="lp-blob absolute bottom-[6%] right-[4%] h-[40%] w-[40%] rounded-full bg-[#FF704B]/20 blur-3xl" style={{ animationDelay: '-4s' }} /></Layer>

        {PARTICLES.map((p, i) => (
          <Layer key={i} z={p.z} style={{ left: `${p.l}%`, top: `${p.t}%` }}>
            <span className="lp-float block rounded-full bg-[#16B5AA]" style={{ width: p.s, height: p.s, opacity: 0.55, '--d': `${p.d}s`, '--a': '10px', boxShadow: '0 0 12px #16B5AA' }} />
          </Layer>
        ))}

        {/* Laptop */}
        <Layer z={20} className="left-[6%] top-[20%] w-[68%]">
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

        {/* Course preview card */}
        <Layer z={110} className="right-0 top-[2%] w-[46%] sm:w-[40%]">
          <Link to="/courses/full-stack-development" className="lp-float lp-glass block overflow-hidden p-2 transition-shadow hover:shadow-2xl" style={{ '--d': '6.5s', '--a': '12px' }}>
            <img src={COURSES_CATALOG[0].image} alt="" className="aspect-[16/9] w-full rounded-xl object-cover" />
            <div className="px-1.5 pb-1 pt-2">
              <p className="truncate text-[11px] font-bold text-[#103D4B] sm:text-xs">Full Stack Development</p>
              <div className="mt-1 flex items-center justify-between text-[10px] text-[#667984]"><span className="inline-flex items-center gap-0.5"><Star className="h-3 w-3 fill-[#FF704B] text-[#FF704B]" />4.6</span><span>72% done</span></div>
              <div className="mt-1.5 h-1.5 rounded-full bg-[#DFECEB]"><div className="h-full w-[72%] rounded-full bg-gradient-to-r from-[#078F91] to-[#16B5AA]" /></div>
            </div>
          </Link>
        </Layer>

        {/* Progress ring card */}
        <Layer z={140} className="bottom-[8%] left-0">
          <div className="lp-float lp-glass flex items-center gap-3 p-3" style={{ '--d': '7s', '--a': '10px' }}>
            <Ring value={72} size={64} stroke={7} />
            <div><p className="text-[11px] font-bold text-[#103D4B]">Learning progress</p><p className="text-[10px] text-[#667984]">18 done · 7 remaining</p></div>
          </div>
        </Layer>

        {/* Analytics card */}
        <Layer z={80} className="left-0 top-[2%] hidden sm:block">
          <div className="lp-float lp-glass w-36 p-3" style={{ '--d': '9s', '--a': '9px' }}>
            <p className="text-[10px] font-semibold text-[#667984]">Course completion</p>
            <p className="font-display text-xl font-extrabold text-[#103D4B]">86%</p>
            <div className="mt-1 flex h-8 items-end gap-1">{[30, 55, 40, 70, 60, 90].map((h, i) => <span key={i} className="lp-bar flex-1 rounded-sm bg-[#16B5AA]" style={{ height: `${h}%`, animationDelay: `${i * 150}ms` }} />)}</div>
          </div>
        </Layer>

        {/* Live class card */}
        <Layer z={120} className="bottom-[10%] right-[1%] hidden sm:block">
          <div className="lp-float lp-glass w-[190px] p-3" style={{ '--d': '7.5s', '--a': '11px' }}>
            <div className="flex items-center gap-2"><Avatar src={U('1507003211169-0a1dd7228f2d', 120)} name="Trainer" size={30} /><div className="min-w-0"><p className="truncate text-[11px] font-bold text-[#103D4B]">Live class · Full Stack</p><p className="flex items-center gap-1 text-[10px] text-[#667984]"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#FF704B]" />Today, 6:30 PM</p></div></div>
            <Link to="/login" className="mt-2 block rounded-lg bg-[#078F91] py-1.5 text-center text-[11px] font-semibold text-white transition-colors hover:bg-[#087B80]">Join class</Link>
          </div>
        </Layer>

        {/* Books */}
        <Layer z={60} className="bottom-[0%] left-[36%] w-[30%]">
          <div className="lp-float" style={{ '--d': '9s', '--a': '7px' }}>
            <div className="lp-book" style={{ '--c1': '#078F91', '--c2': '#0A5C60', width: '100%' }} />
            <div className="lp-book" style={{ '--c1': '#FF704B', '--c2': '#F15B35', width: '88%', marginLeft: '8%' }} />
            <div className="lp-book" style={{ '--c1': '#103D4B', '--c2': '#0D474A', width: '96%', marginLeft: '-2%' }} />
          </div>
        </Layer>

        {/* Graduation cap */}
        <Layer z={160} className="right-[34%] top-[-1%] w-16 sm:w-20">
          <div className="lp-float" style={{ '--d': '5.5s', '--a': '14px' }}>
            <svg viewBox="0 0 64 64" className="drop-shadow-[0_14px_14px_rgba(16,61,75,.35)]"><path d="M32 10 4 24l28 14 28-14z" fill="#103D4B" /><path d="M14 31v11c0 4 8 9 18 9s18-5 18-9V31L32 39z" fill="#087B80" /><path d="M56 26v16" stroke="#FF704B" strokeWidth="3" /><circle cx="56" cy="44" r="3" fill="#FF704B" /></svg>
          </div>
        </Layer>
      </div>
    </div>
  );
}

const PLACED_AT = ['Wipro', 'Accenture', 'TCS', 'IBM', 'HCL', 'Zoho', 'Freshworks', 'Baker Hughes', 'SurveySparrow', 'DatAvail', 'Freston Analytics', 'YoungMinds'];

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
function HeroVisual() {
  const [use3d, setUse3d] = useState(false);
  useEffect(() => { setUse3d(!reduced() && window.matchMedia('(min-width: 768px)').matches && webgl()); }, []);
  const fb = <HeroScene />;
  if (!use3d) return fb;
  return <Boundary fallback={fb}><Suspense fallback={fb}><Scene3D /></Suspense></Boundary>;
}

export function HeroV2() {
  const { openEnquiry } = useEnquiry();
  return (
    <section id="home" className="lp-hero relative overflow-hidden pb-14 pt-28 sm:pt-32 lg:pb-20 lg:pt-36">
      <div className="lp-grid-bg pointer-events-none absolute inset-0" aria-hidden="true" />
      <div className={`${WRAP} relative grid items-center gap-10 lg:grid-cols-12`}>
        <div className="lg:col-span-6">
          <span className="lp-reveal in inline-flex items-center gap-2 rounded-full border border-[#CEEBE9] bg-white/80 px-3.5 py-1.5 text-xs font-semibold text-[#087B80] shadow-sm backdrop-blur">
            <span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#FF704B] opacity-70" /><span className="relative inline-flex h-2 w-2 rounded-full bg-[#FF704B]" /></span>
            NEXT GENERATION LEARNING PLATFORM
          </span>
          <h1 className="mt-5 font-display text-[2.6rem] font-extrabold leading-[1.05] tracking-tight text-[#103D4B] sm:text-6xl lg:text-[4.1rem]">
            <span className="lp-grad-text">Learn</span> Today.<br />Build <span className="lp-grad-text">Tomorrow.</span>
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-[#667984] sm:text-lg">
            Transform your future with industry-focused technology training, expert mentorship and practical learning experiences.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link to="/courses" className="lp-btn-primary">Explore Courses <ArrowRight className="h-4 w-4" /></Link>
            <button type="button" onClick={() => openEnquiry('signup')} className="lp-btn-ghost">Join Our Learning Community</button>
          </div>
          <div className="mt-9 flex flex-wrap items-center gap-x-8 gap-y-5">
            <div className="flex items-center gap-3">
              <div className="flex -space-x-2.5">{TESTIMONIALS.slice(0, 4).map((t) => <Avatar key={t.name} src={t.img} name={t.name} size={36} />)}</div>
              <div><div className="flex items-center gap-0.5">{[0, 1, 2, 3, 4].map((i) => <Star key={i} className="h-3.5 w-3.5 fill-[#FF704B] text-[#FF704B]" />)}</div><p className="text-xs font-medium text-[#667984]">4.6 Google rating</p></div>
            </div>
            <dl className="flex gap-7">
              {[['3000+', 'Students trained'], ['8+', 'Years of expertise'], [`${COURSES_CATALOG.length}`, 'Career tracks']].map(([n, l]) => (
                <div key={l}><dt className="sr-only">{l}</dt><dd className="font-display text-2xl font-extrabold text-[#103D4B]">{n}</dd><p className="text-xs text-[#667984]">{l}</p></div>
              ))}
            </dl>
          </div>
        </div>
        <div className="lg:col-span-6"><HeroVisual /></div>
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
    <section className="relative z-10 -mt-4 pb-6">
      <div className={WRAP}>
        <Reveal>
          <div className="lp-glass grid grid-cols-2 gap-px overflow-hidden !rounded-3xl bg-[#DFECEB] p-0 lg:grid-cols-4">
            {stats.map(({ icon: I, to, suffix, decimals, label }) => (
              <div key={label} className="flex items-center gap-4 bg-white/90 px-5 py-6 sm:px-7">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#078F91] to-[#16B5AA] text-white shadow-lg shadow-[#078F91]/25"><I className="h-5 w-5" /></span>
                <div><p className="font-display text-2xl font-extrabold text-[#103D4B] sm:text-3xl"><CountUp to={to} decimals={decimals || 0} suffix={suffix || ''} /></p><p className="text-xs text-[#667984] sm:text-sm">{label}</p></div>
              </div>
            ))}
          </div>
        </Reveal>
        <div className="mt-10 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#667984]">Our students are placed at</p>
          <div className="lp-marquee mt-5 overflow-hidden" aria-label="Companies where our students are placed">
            <div className="lp-marquee-track flex w-max gap-3">
              {[...PLACED_AT, ...PLACED_AT].map((n, i) => <span key={i} className="rounded-full border border-[#DFECEB] bg-white px-5 py-2 font-display text-sm font-bold text-[#103D4B]/70">{n}</span>)}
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
        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {COURSES_CATALOG.slice(0, 5).map((c, i) => (
            <Reveal key={c.slug} delay={(i % 3) * 80}><CourseCard c={c} /></Reveal>
          ))}
          <Reveal delay={160}>
            <div className="flex h-full min-h-[280px] flex-col justify-center rounded-[20px] bg-gradient-to-br from-[#103D4B] to-[#087B80] p-7 text-white shadow-xl">
              <Rocket className="h-8 w-8 text-[#FF704B]" />
              <h3 className="mt-4 font-display text-xl font-bold">Not sure where to start?</h3>
              <p className="mt-2 text-sm text-white/75">Talk to our counsellors and get a track recommended for your background and goals.</p>
              <button type="button" onClick={() => openEnquiry('enquiry')} className="lp-btn-coral mt-6 self-start">Enquire now <ArrowRight className="h-4 w-4" /></button>
            </div>
          </Reveal>
        </div>
        <div className="mt-10 text-center"><Link to="/courses" className="lp-btn-primary">View all {COURSES_CATALOG.length} courses <ArrowRight className="h-4 w-4" /></Link></div>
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
    <section id="why-choose-us" className="scroll-mt-20 bg-white py-16 lg:py-24">
      <div className={`${WRAP} grid items-center gap-12 lg:grid-cols-12`}>
        <Reveal className="lg:col-span-5">
          <div className="relative mx-auto max-w-md lg:max-w-none">
            <Photo src={U('1522202176988-66273c2fd55f', 900)} alt="Students learning together on laptops" className="aspect-[4/5] w-[78%] rounded-[28px] object-cover shadow-2xl" />
            <Photo src={U('1517694712202-14dd9538aa97', 700)} alt="Developer coding on a laptop" className="absolute -bottom-6 right-0 aspect-square w-[48%] rounded-3xl border-4 border-white object-cover shadow-2xl" />
            <div className="lp-glass lp-float absolute left-[-6px] top-8 flex items-center gap-3 p-3 sm:left-[-18px]" style={{ '--d': '7s', '--a': '8px' }}>
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF704B] text-white"><GraduationCap className="h-5 w-5" /></span>
              <div><p className="font-display text-lg font-extrabold leading-none text-[#103D4B]">3000+</p><p className="text-[11px] text-[#667984]">learners trained</p></div>
            </div>
          </div>
        </Reveal>
        <div className="lg:col-span-7">
          <Reveal><Heading center={false} eyebrow="Why Choose Us" icon={Award} title={<>Why choose <span className="lp-grad-text">Eco Friendly Tech Solutions?</span></>} desc="We help learners from every background overcome challenges and grow their careers through comprehensive training, hands-on experience and continuous mentorship." /></Reveal>
          <div className="mt-9 grid gap-4 sm:grid-cols-2">
            {WHY.map(({ icon: I, t, d }, i) => (
              <Reveal key={t} delay={(i % 2) * 90}>
                <div className="lp-card group h-full p-5">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E6F5F4] text-[#078F91] transition-colors group-hover:bg-[#078F91] group-hover:text-white"><I className="h-5 w-5" /></span>
                  <h3 className="mt-4 font-display text-base font-bold text-[#103D4B]">{t}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-[#667984]">{d}</p>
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
  { id: 'dash', label: 'Student dashboard', icon: BarChart3, d: 'Courses, progress and performance in one clear view.' },
  { id: 'video', label: 'Video lessons', icon: PlayCircle, d: 'Sequential chapters that unlock as you complete them.' },
  { id: 'quiz', label: 'Quizzes', icon: CheckCircle2, d: 'Topic checkpoints with instant feedback scores.' },
  { id: 'cert', label: 'Certificates', icon: Award, d: 'Earn a certificate when you complete your course.' },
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
      <div className="mt-4 grid grid-cols-3 gap-3">{[['Courses', '3'], ['Lessons', '18'], ['Quiz avg', '86%']].map(([l, v]) => <div key={l} className="rounded-xl bg-[#F1FAF9] p-3"><p className="text-[11px] text-[#667984]">{l}</p><p className="font-display text-xl font-extrabold text-[#103D4B]">{v}</p></div>)}</div>
      <div className="mt-4 flex h-28 items-end gap-2 rounded-xl bg-[#F1FAF9] p-3">{[35, 55, 45, 70, 60, 85, 75, 95].map((h, i) => <span key={i} className="lp-bar flex-1 rounded-t bg-gradient-to-t from-[#078F91] to-[#52BAB5]" style={{ height: `${h}%`, animationDelay: `${i * 90}ms` }} />)}</div>
      {['Full Stack Development', 'UI/UX Design'].map((n, i) => <div key={n} className="mt-3"><div className="flex justify-between text-xs"><span className="font-medium text-[#103D4B]">{n}</span><span className="text-[#667984]">{i ? 45 : 72}%</span></div><div className="mt-1 h-1.5 rounded-full bg-[#DFECEB]"><div className="h-full rounded-full bg-gradient-to-r from-[#078F91] to-[#16B5AA]" style={{ width: `${i ? 45 : 72}%` }} /></div></div>)}
    </div>
  );
  if (tab === 'video') return (
    <div>
      <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-[#103D4B] via-[#0D474A] to-[#087B80]">
        <Code2 className="absolute right-4 top-4 h-10 w-10 text-white/15" />
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/95 text-[#078F91] shadow-xl"><PlayCircle className="h-8 w-8" /></span>
        <div className="absolute inset-x-3 bottom-3 h-1.5 rounded-full bg-white/25"><div className="h-full w-[42%] rounded-full bg-[#FF704B]" /></div>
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
    <section id="benefits" className="lp-dark scroll-mt-20 overflow-hidden bg-[#103D4B] py-16 text-white lg:py-24">
      <div className={`${WRAP} grid items-center gap-12 lg:grid-cols-12`}>
        <div className="lg:col-span-5">
          <Reveal>
            <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider text-[#5FD3C6]"><Video className="h-3.5 w-3.5" />Interactive Learning Experience</p>
            <h2 className="mt-4 font-display text-3xl font-extrabold leading-tight sm:text-4xl">Everything you need, <span className="text-[#5FD3C6]">inside LearningHub</span></h2>
            <p className="mt-4 text-white/70">A single workspace for live classes, video lessons, assessments, materials and certificates. Tap a feature to preview it.</p>
          </Reveal>
          <div className="mt-8 space-y-3">
            {TABS.map(({ id, label, icon: I, d }) => (
              <button key={id} type="button" onClick={() => setTab(id)} className={`flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition-all ${tab === id ? 'border-[#16B5AA] bg-white/10 shadow-lg' : 'border-white/10 bg-white/[.03] hover:bg-white/[.07]'}`}>
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tab === id ? 'bg-[#16B5AA] text-[#103D4B]' : 'bg-white/10 text-[#5FD3C6]'}`}><I className="h-5 w-5" /></span>
                <span><span className="block font-display text-sm font-bold">{label}</span><span className="block text-xs text-white/60">{d}</span></span>
              </button>
            ))}
          </div>
        </div>
        <div className="relative lg:col-span-7">
          <div className="lp-float absolute -left-2 top-10 z-10 hidden sm:block" style={{ '--d': '7s', '--a': '10px' }}><div className="lp-glass flex items-center gap-3 p-3 text-[#103D4B]"><Ring value={72} size={56} stroke={6} /><div><p className="text-xs font-bold">Course progress</p><p className="text-[11px] text-[#667984]">18 of 25 lessons</p></div></div></div>
          <div className="lp-float absolute -right-2 bottom-8 z-10 hidden sm:block" style={{ '--d': '8s', '--a': '12px' }}><div className="lp-glass flex items-center gap-2 p-3 text-[#103D4B]"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FF704B] text-white"><Trophy className="h-4 w-4" /></span><div><p className="text-xs font-bold">Quiz passed</p><p className="text-[11px] text-[#667984]">Score 86%</p></div></div></div>
          <div className="lp-window mx-auto max-w-xl rounded-3xl bg-white p-5 text-[#103D4B] shadow-[0_40px_80px_-30px_rgba(0,0,0,.6)] sm:p-6">
            <div className="mb-4 flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#FF704B]" /><span className="h-2.5 w-2.5 rounded-full bg-[#F5C242]" /><span className="h-2.5 w-2.5 rounded-full bg-[#16B5AA]" /><span className="ml-3 truncate rounded-md bg-[#F1FAF9] px-3 py-1 text-[11px] text-[#667984]">learninghub / {TABS.find((t) => t.id === tab).label.toLowerCase()}</span></div>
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
  return (
    <section id="bootcamp" className="scroll-mt-20 py-16 lg:py-24">
      <div className={WRAP}>
        <Reveal><Heading eyebrow="Bootcamp · Learning Journey" icon={Rocket} title={<>Your path from <span className="lp-grad-text">beginner to professional</span></>} desc="A clear, guided bootcamp journey — six steps that take you from choosing a course to building your career." /></Reveal>
        <ol className="lp-steps relative mt-14 grid gap-x-8 gap-y-10 md:grid-cols-2 lg:grid-cols-3">
          {STEPS.map(({ icon: I, t, d }, i) => (
            <li key={t}>
              <Reveal delay={(i % 3) * 100}>
                <div className="lp-card relative h-full p-6 pt-9">
                  <span className="absolute -top-5 left-6 flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#078F91] to-[#16B5AA] font-display text-lg font-extrabold text-white shadow-lg shadow-[#078F91]/30">{i + 1}</span>
                  <I className="absolute right-5 top-5 h-6 w-6 text-[#9DD7D4]" />
                  <h3 className="font-display text-lg font-bold text-[#103D4B]">{t}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#667984]">{d}</p>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>
        <Reveal>
          <div className="mt-12 flex flex-col items-center justify-between gap-5 rounded-3xl border border-[#CEEBE9] bg-gradient-to-r from-[#E6F5F4] to-white p-6 sm:flex-row sm:p-8">
            <div><h3 className="font-display text-xl font-bold text-[#103D4B]">Ready to join the next bootcamp batch?</h3><p className="mt-1 text-sm text-[#667984]">Share your details and our team will contact you with batch dates and fees.</p></div>
            <div className="flex shrink-0 flex-wrap gap-3"><Link to="/bootcamp" className="lp-btn-ghost">Bootcamp details</Link><button type="button" onClick={() => openEnquiry('enquiry')} className="lp-btn-primary">Join the bootcamp <ArrowRight className="h-4 w-4" /></button></div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ───────────── TESTIMONIALS ───────────── */
export function TestimonialsSection() {
  return (
    <section id="success" className="scroll-mt-20 bg-white py-16 lg:py-24">
      <div className={WRAP}>
        <Reveal><Heading eyebrow="Student Success" icon={Star} title={<>Stories from our <span className="lp-grad-text">learners</span></>} desc="Real feedback from students who trained with Eco Friendly Tech Solutions." /></Reveal>
        <Reveal><div className="mx-auto mt-6 flex w-fit items-center gap-3 rounded-full border border-[#DFECEB] bg-[#F1FAF9] px-5 py-2.5"><div className="flex">{[0, 1, 2, 3, 4].map((i) => <Star key={i} className="h-4 w-4 fill-[#FF704B] text-[#FF704B]" />)}</div><span className="font-display text-sm font-bold text-[#103D4B]">4.6</span><span className="text-xs text-[#667984]">Google rating</span></div></Reveal>
        <div className="mt-12 columns-1 gap-6 md:columns-2 lg:columns-3 [&>*]:mb-6">
          {TESTIMONIALS.map((t, i) => (
            <Reveal key={t.name} delay={(i % 3) * 90} className="break-inside-avoid">
              <figure className="lp-card p-6">
                <div className="flex gap-0.5">{[0, 1, 2, 3, 4].map((k) => <Star key={k} className="h-4 w-4 fill-[#FF704B] text-[#FF704B]" />)}</div>
                <blockquote className="mt-4 text-sm leading-relaxed text-[#142B38]">“{t.text}”</blockquote>
                <figcaption className="mt-5 flex items-center gap-3 border-t border-[#E8F2F1] pt-4"><Avatar src={t.img} name={t.name} size={44} /><div><p className="font-display text-sm font-bold text-[#103D4B]">{t.name}</p><p className="text-xs text-[#078F91]">{t.course}</p></div></figcaption>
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
                <h2 className="font-display text-3xl font-extrabold leading-tight sm:text-4xl lg:text-5xl">Start learning today. <span className="text-[#FF704B]">Build your future</span> tomorrow.</h2>
                <p className="mt-4 max-w-xl text-white/75">Join thousands of learners building careers in technology with expert mentors and hands-on projects.</p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <button type="button" onClick={() => openEnquiry('signup')} className="lp-btn-coral">Get Started <ArrowRight className="h-4 w-4" /></button>
                  <a href={BRAND.whatsappHref} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-white/10 px-6 py-3 text-sm font-semibold text-white backdrop-blur transition-colors hover:bg-white/20"><MessageCircle className="h-4 w-4" />WhatsApp us</a>
                  <a href={BRAND.phoneHref} className="inline-flex items-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-white/85 hover:text-white"><Phone className="h-4 w-4" />{BRAND.phoneDisplay}</a>
                </div>
              </div>
              <div className="relative mx-auto hidden h-56 w-full max-w-sm lg:col-span-5 lg:block">
                <div className="lp-float lp-glass absolute left-0 top-4 flex items-center gap-3 p-3 text-[#103D4B]" style={{ '--d': '6s', '--a': '10px' }}><Ring value={86} size={56} stroke={6} /><div><p className="text-xs font-bold">Course completion</p><p className="text-[11px] text-[#667984]">Keep going!</p></div></div>
                <div className="lp-float absolute right-6 top-0 w-20" style={{ '--d': '5s', '--a': '12px' }}><svg viewBox="0 0 64 64"><path d="M32 10 4 24l28 14 28-14z" fill="#fff" /><path d="M14 31v11c0 4 8 9 18 9s18-5 18-9V31L32 39z" fill="#9DD7D4" /><path d="M56 26v16" stroke="#FF704B" strokeWidth="3" /><circle cx="56" cy="44" r="3" fill="#FF704B" /></svg></div>
                <div className="lp-float absolute bottom-2 right-0 w-44" style={{ '--d': '8s', '--a': '8px' }}>
                  <div className="lp-book" style={{ '--c1': '#16B5AA', '--c2': '#078F91' }} /><div className="lp-book" style={{ '--c1': '#FF704B', '--c2': '#F15B35', marginLeft: '12%' }} /><div className="lp-book" style={{ '--c1': '#fff', '--c2': '#CEEBE9' }} />
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
