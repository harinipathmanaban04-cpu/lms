// Subject-specific photography per course (Unsplash). Each <Photo> falls back to the course's bundled SVG artwork if a URL fails.
const u = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=900&q=70`;
export const COURSE_PHOTOS = {
  'full-stack-development': u('1461749280684-dccba630e2f6'),
  'frontend-development': u('1498050108023-c5249f4df085'),
  'backend-development': u('1555949963-ff9fe0c870eb'),
  'python-programming': u('1526379095098-d400fd0bf935'),
  'java-programming': u('1517694712202-14dd9538aa97'),
  'react-development': u('1633356122544-f134324a6cee'),
  'flutter-development': u('1512941937669-90a1b58e7e9c'),
  'mobile-app-development': u('1551650975-87deedd944c3'),
  'ui-ux-design': u('1561070791-2526d30994b5'),
  'digital-marketing': u('1460925895917-afdab827c52f'),
  'ethical-hacking': u('1550751827-4bd374c3f58b'),
};
export const photoFor = (c) => COURSE_PHOTOS[c.slug] || c.image;
