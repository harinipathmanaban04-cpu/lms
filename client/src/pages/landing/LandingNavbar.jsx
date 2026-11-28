import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ArrowRight, ChevronDown, LogIn, Menu, X } from 'lucide-react';
import logoImg from '../../assets/logo.png';
import { BRAND, PRIMARY_NAV_ITEMS } from './landingData.js';
import { COURSES_CATALOG } from './coursesData.js';
import { photoFor } from './courseMedia.js';
import { getLandingIcon } from './iconMap.js';
import ThemeToggle from '../../components/ThemeToggle.jsx';

const short = (s, n = 70) => (s.length > n ? `${s.slice(0, n).replace(/[\s,.;:]+\S*$/, '')}…` : s);

export default function LandingNavbar() {
  const location = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileCoursesOpen, setMobileCoursesOpen] = useState(false);
  const dropdownRef = useRef(null);
  const closeTimerRef = useRef(null);
  const pointerTypeRef = useRef('mouse');

  const path = location.pathname;
  const isHome = path === '/';
  const transparent = (isHome || ['/about', '/why-choose-us', '/bootcamp'].includes(path) || path.startsWith('/courses')) && !scrolled && !mobileOpen;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => { setDropdownOpen(false); setMobileOpen(false); }, [path]);

  useEffect(() => {
    const onDoc = (e) => { if (dropdownRef.current && !dropdownRef.current.contains(e.target)) setDropdownOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') { setDropdownOpen(false); setMobileOpen(false); } };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); clearTimeout(closeTimerRef.current); };
  }, []);

  const onEnter = (e) => { pointerTypeRef.current = e.pointerType; if (e.pointerType !== 'mouse') return; clearTimeout(closeTimerRef.current); setDropdownOpen(true); };
  const onLeave = (e) => { if (e.pointerType !== 'mouse') return; clearTimeout(closeTimerRef.current); closeTimerRef.current = setTimeout(() => setDropdownOpen(false), 160); };
  const onCoursesClick = () => { if (pointerTypeRef.current === 'mouse' && dropdownOpen) return; setDropdownOpen((o) => !o); };

  const linkCls = (active) => `lp-underline relative whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition-colors ${active ? 'font-semibold text-[#078F91]' : 'text-[#103D4B] hover:text-[#078F91]'}`;
  const isActive = (item) => (item.to === '/' ? path === '/' : path === item.to || path.startsWith(`${item.to}/`));

  return (
    <header className={`fixed inset-x-0 top-0 z-50 w-full transition-all duration-300 ${transparent ? 'border-b border-transparent bg-transparent' : 'border-b border-[#D9E6E4] bg-[#F1FAF9]/92 shadow-[0_8px_28px_-18px_rgba(16,61,75,0.25)] backdrop-blur-xl md:bg-white/90'}`}>
      <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex shrink-0 items-center gap-2.5 rounded-lg py-1" aria-label={BRAND.companyName}>
          <img src={logoImg} alt={BRAND.companyName} className="h-12 w-auto object-contain sm:h-14" />
          <div className="hidden sm:block">
            <span className="block whitespace-nowrap font-display text-[15px] font-bold tracking-tight text-[#103D4B]">{BRAND.shortBrand}</span>
            <span className="block whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider text-[#087B80]">LearningHub LMS</span>
          </div>
        </Link>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary navigation">
          {PRIMARY_NAV_ITEMS.map((item) => {
            if (!item.hasDropdown) return <NavLink key={item.to} to={item.to} end={item.to === '/'} className={linkCls(isActive(item))}>{item.label}</NavLink>;
            return (
              <div key={item.to} ref={dropdownRef} className="relative" onPointerEnter={onEnter} onPointerLeave={onLeave}>
                <button type="button" onClick={onCoursesClick} onPointerDown={(e) => { pointerTypeRef.current = e.pointerType; }} aria-expanded={dropdownOpen} aria-haspopup="true" className={`${linkCls(path.startsWith('/courses') || dropdownOpen)} inline-flex items-center gap-1`}>
                  {item.label}<ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${dropdownOpen ? 'rotate-180' : ''}`} />
                </button>
                <div role="menu" aria-label="Courses" className={`absolute left-1/2 top-full z-50 w-[720px] max-w-[92vw] -translate-x-1/2 pt-3 transition-all duration-200 ease-out ${dropdownOpen ? 'visible translate-y-0 opacity-100' : 'invisible -translate-y-2 opacity-0 pointer-events-none'}`}>
                  <div className="rounded-3xl border border-[#D3E2E0] bg-white p-4 shadow-[0_30px_60px_-20px_rgba(16,61,75,0.3)]">
                    <div className="mb-3 flex items-center justify-between border-b border-[#E8F2F1] px-2 pb-3">
                      <div><p className="font-display text-sm font-bold text-[#103D4B]">Our courses</p><p className="text-xs text-[#667984]">Choose a course to see its overview, tools and outcomes</p></div>
                      <Link to="/courses" className="inline-flex items-center gap-1 text-xs font-semibold text-[#078F91] hover:gap-2">View all <ArrowRight className="h-3.5 w-3.5" /></Link>
                    </div>
                    <div className="grid max-h-[62vh] grid-cols-2 gap-1.5 overflow-y-auto pr-1">
                      {COURSES_CATALOG.map((c) => {
                        const current = path === `/courses/${c.slug}`;
                        return (
                          <Link key={c.slug} role="menuitem" to={`/courses/${c.slug}`} className={`group flex items-center gap-3 rounded-2xl p-2.5 transition-colors ${current ? 'bg-[#E6F5F4]' : 'hover:bg-[#F1FAF9]'}`}>
                            <img src={photoFor(c)} alt="" loading="lazy" onError={(e) => { if (e.currentTarget.dataset.fb) return; e.currentTarget.dataset.fb = '1'; e.currentTarget.src = c.image; }} className="h-12 w-16 shrink-0 rounded-lg object-cover" />
                            <span className="min-w-0"><span className="block truncate text-sm font-semibold text-[#103D4B] group-hover:text-[#078F91]">{c.title}</span><span className="block text-[11px] leading-snug text-[#667984]">{short(c.tagline)}</span></span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </nav>

        <div className="hidden shrink-0 items-center gap-2.5 lg:flex">
          <ThemeToggle />
          <Link to="/login" className="lp-btn-coral !px-6 !py-2.5"><LogIn className="h-4 w-4" />Login</Link>
        </div>

        <div className="flex items-center gap-2 lg:hidden">
          <ThemeToggle />
          <Link to="/login" className="rounded-full bg-gradient-to-r from-[#FF704B] to-[#F15B35] px-4 py-1.5 text-xs font-semibold text-white">Login</Link>
          <button type="button" onClick={() => setMobileOpen((o) => !o)} aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={mobileOpen} className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#D3E2E0] bg-white text-[#103D4B]">
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="max-h-[calc(100vh-72px)] overflow-y-auto border-t border-[#D9E6E4] bg-white px-4 pb-6 pt-3 shadow-xl lg:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            {PRIMARY_NAV_ITEMS.map((item) => {
              if (!item.hasDropdown) return <Link key={item.to} to={item.to} className={`rounded-xl px-4 py-3 text-sm font-semibold ${isActive(item) ? 'bg-[#E6F5F4] text-[#078F91]' : 'text-[#103D4B]'}`}>{item.label}</Link>;
              return (
                <div key={item.to} className="rounded-xl border border-[#E3EEEC] bg-[#F5F9F8]/60">
                  <button type="button" onClick={() => setMobileCoursesOpen((o) => !o)} aria-expanded={mobileCoursesOpen} className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold text-[#103D4B]">
                    {item.label}<ChevronDown className={`h-4 w-4 transition-transform ${mobileCoursesOpen ? 'rotate-180 text-[#078F91]' : ''}`} />
                  </button>
                  {mobileCoursesOpen && (
                    <div className="space-y-1 border-t border-[#E3EEEC] px-2.5 py-2">
                      <Link to="/courses" className="flex items-center justify-between rounded-lg px-2.5 py-2 text-sm font-semibold text-[#078F91]">All courses <ArrowRight className="h-4 w-4" /></Link>
                      {COURSES_CATALOG.map((c) => {
                        const Icon = getLandingIcon(c.iconKey);
                        return (
                          <Link key={c.slug} to={`/courses/${c.slug}`} className="flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium text-[#103D4B] hover:bg-white">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E6F5F4] text-[#078F91]"><Icon className="h-4 w-4" /></span>{c.title}
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        </div>
      )}
    </header>
  );
}
