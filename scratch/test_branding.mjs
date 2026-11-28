import assert from 'node:assert';
import fs from 'node:fs';

console.log('Testing LearningHub Portal Branding Mapping...');

const logoJsx = fs.readFileSync('client/src/components/Logo.jsx', 'utf8');

// Ensure getPortalSubtitle function exists with the exact requested mapping
assert(logoJsx.includes("if (r === 'admin') return 'ADMIN PORTAL';"), "Must map admin to ADMIN PORTAL");
assert(logoJsx.includes("if (r === 'trainer') return 'TRAINER PORTAL';"), "Must map trainer to TRAINER PORTAL");
assert(logoJsx.includes("if (r === 'student') return 'STUDENT PORTAL';"), "Must map student to STUDENT PORTAL");
assert(!logoJsx.includes('SUPER ADMIN PORTAL'), "Must NOT contain SUPER ADMIN PORTAL");
assert(logoJsx.includes('LearningHub'), "Logo.jsx must display LearningHub");

// Verify PortalLayout.jsx uses getPortalSubtitle and LearningHub
const portalLayout = fs.readFileSync('client/src/layouts/PortalLayout.jsx', 'utf8');
assert(portalLayout.includes('getPortalSubtitle'), "PortalLayout must use getPortalSubtitle");
assert(portalLayout.includes('LearningHub'), "PortalLayout must display LearningHub");
assert(!portalLayout.includes('ECO FRIENDLY'), "PortalLayout must NOT display old ECO FRIENDLY");
assert(!portalLayout.includes('TECH SOLUTIONS'), "PortalLayout must NOT display old TECH SOLUTIONS");
assert(!portalLayout.includes('SUPER ADMIN PORTAL'), "PortalLayout must NOT display SUPER ADMIN PORTAL");

// Verify nav.js has admin: { label: 'Admin' }
const navJs = fs.readFileSync('client/src/layouts/nav.js', 'utf8');
assert(navJs.includes("label: 'Admin'"), "nav.js must use Admin label");
assert(!navJs.includes("label: 'Super Admin'"), "nav.js must NOT use Super Admin label");

// Verify Login.jsx has LearningHub
const loginJsx = fs.readFileSync('client/src/pages/auth/Login.jsx', 'utf8');
assert(loginJsx.includes('LearningHub!'), "Login.jsx must display LearningHub!");

// Verify index.html has LearningHub
const indexHtml = fs.readFileSync('client/index.html', 'utf8');
assert(indexHtml.includes('LearningHub'), "index.html must display LearningHub");

console.log('ALL LEARNINGHUB CODEBASE BRANDING INTEGRITY CHECKS PASSED!');
