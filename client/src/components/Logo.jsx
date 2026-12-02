import React from 'react';
import logo from '../assets/logo.png';

/**
 * Dynamic role-based portal subtitle mapping
 * Only three portals supported: Admin, Trainer, Student
 */
export function getPortalSubtitle(role) {
  const r = (role || '').toLowerCase();
  if (r === 'admin') return 'ADMIN PORTAL';
  if (r === 'trainer') return 'TRAINER PORTAL';
  if (r === 'student') return 'STUDENT PORTAL';
  if (r === 'special_upload_trainer') return 'SPECIAL UPLOAD PORTAL';
  return 'ADMIN PORTAL';
}

/**
 * LearningHub Brand Icon Component (Logo symbol only)
 */
export function LearningHubIcon({ size = 38, className = '' }) {
  return (
    <img
      src={logo}
      alt="LearningHub"
      style={{ width: size, height: size }}
      className={`object-contain shrink-0 drop-shadow-xs ${className}`}
    />
  );
}

/**
 * LearningHub Role-Based Brand Logo Component
 * - Small Eco Friendly logo symbol on the left
 * - LearningHub brand name beside logo (dark navy/teal)
 * - Dynamic portal subtitle underneath (purple uppercase)
 */
export function LearningHubLogo({
  role = 'admin',
  collapsed = false,
  size = 38,
  className = '',
}) {
  const subtitle = getPortalSubtitle(role);

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <img
        src={logo}
        alt="LearningHub"
        style={{ width: size, height: size }}
        className="object-contain shrink-0 drop-shadow-xs"
      />
      {!collapsed && (
        <div className="min-w-0 flex flex-col justify-center text-left">
          <span className="font-display font-extrabold text-[16px] sm:text-[17px] leading-tight tracking-tight text-[#142B38] truncate block">
            LearningHub
          </span>
          <span className="text-[9.5px] sm:text-[10px] font-bold text-[#704181] tracking-[0.14em] uppercase truncate block mt-1">
            {subtitle}
          </span>
        </div>
      )}
    </div>
  );
}

// Backward-compatible aliases
export const LearnHubLogo = LearningHubLogo;
export const LearnHubIcon = LearningHubIcon;

export default LearningHubLogo;
