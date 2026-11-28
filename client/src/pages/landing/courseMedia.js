import dataAnalyticsPhoto from '../../assets/courses/data-analytics.jpg';
import dataSciencePhoto from '../../assets/courses/data-science.jpg';
import pythonFullStackPhoto from '../../assets/courses/python-full-stack.jpg';
import javaFullStackPhoto from '../../assets/courses/java-full-stack.jpg';
import uiUxDesignPhoto from '../../assets/courses/ui-ux-design.jpg';
import softwareTestingPhoto from '../../assets/courses/software-testing.jpg';
import digitalMarketingPhoto from '../../assets/courses/digital-marketing.jpg';
import medicalCodingPhoto from '../../assets/courses/medical-coding.jpg';
import mernStackPhoto from '../../assets/courses/mern-stack.jpg';
import meanStackPhoto from '../../assets/courses/mean-stack.jpg';
import cyberSecurityPhoto from '../../assets/courses/cyber-security.jpg';
import roboticAutomationPhoto from '../../assets/courses/robotic-automation.jpg';
import ethicalHackingPhoto from '../../assets/courses/ethical-hacking.jpg';

export const COURSE_PHOTOS = {
  'data-analytics': dataAnalyticsPhoto,
  'data-science': dataSciencePhoto,
  'python-full-stack': pythonFullStackPhoto,
  'java-full-stack': javaFullStackPhoto,
  'ui-ux-design': uiUxDesignPhoto,
  'software-testing': softwareTestingPhoto,
  'digital-marketing': digitalMarketingPhoto,
  'medical-coding': medicalCodingPhoto,
  'mern-stack': mernStackPhoto,
  'mean-stack': meanStackPhoto,
  'cyber-security': cyberSecurityPhoto,
  'robotic-automation': roboticAutomationPhoto,
  'ethical-hacking': ethicalHackingPhoto,
};

export const photoFor = (c) => COURSE_PHOTOS[c?.slug] || c?.image || dataAnalyticsPhoto;
