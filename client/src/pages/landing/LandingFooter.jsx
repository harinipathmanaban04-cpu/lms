import { Link } from 'react-router-dom';
import { ArrowUp, ExternalLink, Facebook, Globe, Instagram, Linkedin, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import logoImg from '../../assets/logo.png';
import { BRAND, FOOTER_QUICK_LINKS } from './landingData.js';
import { COURSES_CATALOG } from './coursesData.js';

const linkCls = 'text-[#BFDAD8] transition-colors hover:text-[#5FD3C6]';
const headCls = 'font-display text-base font-semibold text-white';
const iconBtn =
  'inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-[#E3F1EF] transition-colors hover:border-[#0E7C86] hover:bg-[#0E7C86] hover:text-white';

export default function LandingFooter() {
  
  return (
    <footer className="bg-[#103D4B] text-white"><div className="h-1.5 bg-gradient-to-r from-[#078F91] via-[#16B5AA] to-[#FF704B]" />
      <div className="mx-auto max-w-7xl px-4 pb-12 pt-20 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-12 sm:grid-cols-2 lg:grid-cols-12">
          <div className="lg:col-span-3">
            <div className="inline-flex items-center rounded-xl bg-white px-4 py-2.5">
              <img src={logoImg} alt={BRAND.companyName} className="h-14 w-auto object-contain" />
            </div>
            <h3 className="mt-5 font-display text-lg font-semibold text-white">{BRAND.companyName}</h3>
            <p className="mt-3 text-[15px] leading-relaxed text-[#BFDAD8]">
              Software training and practical project mentorship through our integrated {BRAND.platformName}.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <a href={BRAND.whatsappHref} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp" className={iconBtn}>
                <MessageCircle className="h-4 w-4" />
              </a>
              <a href={BRAND.instagramHref} target="_blank" rel="noopener noreferrer" aria-label="Instagram" className={iconBtn}><Instagram className="h-4 w-4" /></a>
              <a href={BRAND.linkedinHref} target="_blank" rel="noopener noreferrer" aria-label="LinkedIn" className={iconBtn}><Linkedin className="h-4 w-4" /></a>
              <a href={BRAND.facebookHref} target="_blank" rel="noopener noreferrer" aria-label="Facebook" className={iconBtn}><Facebook className="h-4 w-4" /></a>
              <a href={BRAND.phoneHref} aria-label="Call us" className={iconBtn}>
                <Phone className="h-4 w-4" />
              </a>
              <a href={BRAND.emailHref} aria-label="Email us" className={iconBtn}>
                <Mail className="h-4 w-4" />
              </a>
              <a href={BRAND.websiteUrl} target="_blank" rel="noopener noreferrer" aria-label="Official website" className={iconBtn}>
                <Globe className="h-4 w-4" />
              </a>
            </div>
          </div>

          <div className="lg:col-span-2">
            <h4 className={headCls}>Quick links</h4>
            <ul className="mt-5 space-y-3 text-[15px]">
              {FOOTER_QUICK_LINKS.map((item) => (
                <li key={item.to}>
                  <Link to={item.to} className={linkCls}>
                    {item.label}
                  </Link>
                </li>
              ))}
              <li><a href="https://eco-friendly.tech/placement/" target="_blank" rel="noopener noreferrer" className={linkCls}>Placements</a></li>
              <li><a href="https://eco-friendly.tech/contactus/" target="_blank" rel="noopener noreferrer" className={linkCls}>Contact us</a></li>
            </ul>
          </div>

          <div className="lg:col-span-3">
            <h4 className={headCls}>Courses</h4>
            <ul className="mt-5 columns-1 sm:columns-2 gap-x-5 space-y-2.5 text-[14.5px]">
              {COURSES_CATALOG.map((c) => (
                <li key={c.slug} className="break-inside-avoid">
                  <Link to={`/courses/${c.slug}`} className={`${linkCls} block leading-snug`}>
                    {c.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div className="lg:col-span-4">
            <h4 className={headCls}>Contact</h4>
            <ul className="mt-5 space-y-3.5 text-[15px] text-[#BFDAD8]">
              <li>
                <a href={BRAND.phoneHref} className="flex items-start gap-2.5 transition-colors hover:text-white">
                  <Phone className="mt-1 h-4 w-4 shrink-0 text-[#0E7C86]" />
                  <span>{BRAND.phoneDisplay}</span>
                </a>
              </li>
              <li>
                <a href={BRAND.emailHref} className="flex items-start gap-2.5 break-all transition-colors hover:text-white">
                  <Mail className="mt-1 h-4 w-4 shrink-0 text-[#0E7C86]" />
                  <span>{BRAND.email}</span>
                </a>
              </li>
              <li className="flex items-start gap-2.5">
                <MapPin className="mt-1 h-4 w-4 shrink-0 text-[#0E7C86]" />
                <span className="leading-relaxed">{BRAND.address}</span>
              </li>
              <li>
                <a href={BRAND.websiteUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 transition-colors hover:text-white">
                  <Globe className="h-4 w-4 shrink-0 text-[#0E7C86]" />
                  <span>eco-friendly.tech</span>
                  <ExternalLink className="h-3.5 w-3.5 text-[#0E7C86]" />
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-16 flex flex-col items-center justify-between gap-4 border-t border-white/10 pt-8 sm:flex-row">
          <p className="text-center text-sm text-[#9CBDBB] sm:text-left">
            &copy; {new Date().getFullYear()} {BRAND.companyName}. All rights reserved.
          </p>
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:border-[#0E7C86] hover:bg-[#0E7C86]"
          >
            <span>Back to top</span>
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </footer>
  );
}
