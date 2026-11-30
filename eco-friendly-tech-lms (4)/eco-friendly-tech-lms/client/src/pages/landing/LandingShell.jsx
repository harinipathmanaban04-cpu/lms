import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import LandingNavbar from './LandingNavbar.jsx';
import LandingFooter from './LandingFooter.jsx';
import CourseInquiryModal from './CourseInquiryModal.jsx';

const EnquiryContext = createContext({ openEnquiry: () => {} });
export const useEnquiry = () => useContext(EnquiryContext);

/** Shared chrome (sticky navbar, footer, enquiry dialog) for the landing page and every course page. */
export default function LandingShell({ children }) {
  const location = useLocation();
  const [modalState, setModalState] = useState(null);

  const openEnquiry = useCallback((mode = 'enquiry', courseSlug) => {
    setModalState({ mode, courseSlug });
  }, []);
  const ctx = useMemo(() => ({ openEnquiry }), [openEnquiry]);

  // Scroll to a hash target (arriving from a course page) or reset to top on a new page.
  useEffect(() => {
    if (location.hash) {
      const id = location.hash.slice(1);
      const t = setTimeout(() => {
        const el = document.getElementById(id);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
      return () => clearTimeout(t);
    }
    window.scrollTo(0, 0);
    return undefined;
  }, [location.pathname, location.hash]);


  return (
    <EnquiryContext.Provider value={ctx}>
      <div className="landing-cream min-h-screen bg-[#F5F9F8] text-[#0F3B44] antialiased selection:bg-[#0E7C86]/25">
        <LandingNavbar />
        <main className={location.pathname.startsWith('/courses/') ? 'pt-[72px]' : ''}>{children}</main>
        <LandingFooter />
        <CourseInquiryModal modalState={modalState} onClose={() => setModalState(null)} />
      </div>
    </EnquiryContext.Provider>
  );
}
