import fs from 'fs';

const content = fs.readFileSync('client/src/layouts/PortalLayout.jsx', 'utf8');

const checks = [
  { name: 'Sidebar expanded width 260px', pass: content.includes("'w-[260px]'") },
  { name: 'Sidebar collapsed width 72px', pass: content.includes("'w-[72px]'") },
  { name: 'Main content padding 260px', pass: content.includes("'lg:pl-[260px]'") },
  { name: 'Main content padding collapsed 72px', pass: content.includes("'lg:pl-[72px]'") },
  { name: 'Nav item height 50px expanded', pass: content.includes("'h-[50px] px-3.5 gap-3.5 rounded-2xl'") },
  { name: 'Nav item 48x48 collapsed', pass: content.includes("'h-[48px] w-[48px] rounded-2xl justify-center mx-auto'") },
  { name: 'Icon size 22px', pass: content.includes("'h-[22px] w-[22px]") },
  { name: 'Icon strokeWidth 2', pass: content.includes('strokeWidth={2}') },
  { name: 'Keep sidebar open toggle button', pass: content.includes('Keep sidebar open') },
];

console.log('Sidebar size and icon checks:');
checks.forEach((c) => console.log(`  ${c.pass ? '✓' : '✗'} ${c.name}`));
const allPassed = checks.every((c) => c.pass);
console.log('Overall:', allPassed ? 'ALL PASSED' : 'SOME FAILED');
if (!allPassed) process.exit(1);
