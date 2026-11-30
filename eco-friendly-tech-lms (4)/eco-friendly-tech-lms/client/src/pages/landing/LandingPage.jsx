import { useEffect } from 'react';
import LandingShell from './LandingShell.jsx';
import { BRAND } from './landingData.js';
import {
  CoursesV2, CtaSection, ExperienceSection, HeroV2, JourneySection, TestimonialsSection, TrustSection, WhySection,
} from './LandingV2.jsx';

export default function LandingPage() {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${BRAND.companyName} – ${BRAND.platformName}`;
    return () => { document.title = previousTitle; };
  }, []);

  return (
    <LandingShell>
      <HeroV2 />
      <TrustSection />
      <CoursesV2 />
      <WhySection />
      <ExperienceSection />
      <JourneySection />
      <TestimonialsSection />
      <CtaSection />
    </LandingShell>
  );
}
