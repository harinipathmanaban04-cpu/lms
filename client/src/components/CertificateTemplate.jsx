import logoImg from '../assets/cert/logo.png';
import goldSealImg from '../assets/cert/gold-seal.png';
import msmeSealImg from '../assets/cert/msme-seal.png';
import sigCeoImg from '../assets/cert/sig-ceo.png';
import sigHrImg from '../assets/cert/sig-hr.png';
import waveImg from '../assets/cert/wave.png';

function fmtDisplayDate(d) {
  if (!d) return '';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' });
}

export default function CertificateTemplate({
  studentName = 'Student Name',
  courseName = 'Training Programme',
  trainingStartDate,
  completionDate,
  issueDate,
  certificateNo = 'ECO-PENDING',
  className = '',
}) {
  const startStr = fmtDisplayDate(trainingStartDate);
  const compStr = fmtDisplayDate(completionDate || issueDate || new Date());
  const issueStr = fmtDisplayDate(issueDate || new Date());

  const nameStr = String(studentName || 'Student Name').trim();
  const nameSize = nameStr.length > 32 ? 18 : nameStr.length > 24 ? 21 : 24;
  const courseStr = String(courseName || 'Training Programme').trim();
  const courseSize = courseStr.length > 42 ? 13 : courseStr.length > 32 ? 14.5 : 15.5;

  return (
    <div className={`certificate-preserve relative w-full aspect-[842/595] overflow-hidden border border-[#DFECEB] bg-white shadow-md select-none ${className}`}>
      <svg viewBox="0 0 842 595" className="h-full w-full" role="img" aria-label={`Certificate of Completion for ${nameStr}`}>
        <rect width="842" height="595" fill="#FFFFFF" />
        <image href={waveImg} x="0" y="0" width="842" height="595" preserveAspectRatio="xMidYMid slice" opacity="0.025" />

        {/* Four geometric corner brackets matching original reference (sharp corners, 45° ends, uniform gap) */}
        <polygon points="0,0 148,0 134,14 64,14 14,64 14,114 0,128" fill="#FF6B4A" />
        <polygon points="842,0 694,0 708,14 778,14 828,64 828,114 842,128" fill="#008B92" />
        <polygon points="0,595 148,595 134,581 64,581 14,531 14,481 0,467" fill="#008B92" />
        <polygon points="842,595 694,595 708,581 778,581 828,531 828,481 842,467" fill="#FF6B4A" />

        {/* Chamfered outer teal border */}
        <polygon
          points="68,22 774,22 820,68 820,527 774,573 68,573 22,527 22,68"
          fill="none"
          stroke="#008B92"
          strokeWidth="2.4"
        />
        {/* Chamfered inner coral border */}
        <polygon
          points="72,30 770,30 812,72 812,523 770,565 72,565 30,523 30,72"
          fill="none"
          stroke="#FF6B4A"
          strokeWidth="1.15"
        />

        {/* Subtle circuit-board lines */}
        <g stroke="#E2E8F0" strokeWidth="1.1" fill="none">
          <path d="M806 175 H764 L752 187 H716" />
          <path d="M806 193 H778 L766 205 H732" />
          <path d="M806 211 H754 L742 199" />
          <circle cx="713" cy="187" r="2.5" />
          <circle cx="729" cy="205" r="2.5" />
          <circle cx="739" cy="197" r="2.5" />

          <path d="M36 440 H78 L90 452 H126" />
          <path d="M36 458 H64 L76 470 H110" />
          <path d="M36 476 H88 L100 464" />
          <circle cx="129" cy="452" r="2.5" />
          <circle cx="113" cy="470" r="2.5" />
          <circle cx="103" cy="462" r="2.5" />
        </g>

        {/* Original Eco Friendly Tech Solutions logo */}
        <image href={logoImg} x="349" y="20" width="144" height="128" preserveAspectRatio="xMidYMid meet" />

        {/* CERTIFICATE heading */}
        <text x="421" y="176" textAnchor="middle" fontFamily="Georgia, 'Times New Roman', serif" fontSize="42" letterSpacing="2.5" fill="#008B92">
          CERTIFICATE
        </text>

        {/* OF COMPLETION with coral flanking lines & teal dots */}
        <line x1="255" y1="200" x2="340" y2="200" stroke="#FF6B4A" strokeWidth="1.1" />
        <line x1="502" y1="200" x2="587" y2="200" stroke="#FF6B4A" strokeWidth="1.1" />
        <circle cx="255" cy="200" r="2.6" fill="#008B92" />
        <circle cx="587" cy="200" r="2.6" fill="#008B92" />
        <text x="421" y="204.5" textAnchor="middle" fontFamily="system-ui, sans-serif" fontSize="13" letterSpacing="1.8" fill="#5C6B73">
          OF COMPLETION
        </text>

        {/* Original Left Gold Seal */}
        <image href={goldSealImg} x="68" y="224" width="104" height="104" preserveAspectRatio="xMidYMid meet" />
        <text x="120" y="256" textAnchor="middle" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="7.5" fill="#FFFFFF">Think</text>
        <text x="120" y="266" textAnchor="middle" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="7.5" fill="#FFFFFF">Learn</text>
        <text x="120" y="276" textAnchor="middle" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="7.5" fill="#FFFFFF">Transform</text>

        {/* Original Right MSME Seal */}
        <circle cx="724" cy="276" r="44" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="0.9" />
        <image href={msmeSealImg} x="688" y="240" width="72" height="72" preserveAspectRatio="xMidYMid meet" />

        {/* Body */}
        <text x="421" y="236" textAnchor="middle" fontFamily="system-ui, sans-serif" fontSize="11" letterSpacing="1.2" fill="#5C6B73">
          THIS IS TO CERTIFY THAT
        </text>

        <text x="421" y="280" textAnchor="middle" fontFamily="system-ui, sans-serif" fontWeight="800" fontSize={nameSize} fill="#103D4B">
          {nameStr}
        </text>
        <line x1="225" y1="292" x2="617" y2="292" stroke="#6BAEB2" strokeWidth="1" />

        <text x="421" y="314" textAnchor="middle" fontFamily="system-ui, sans-serif" fontSize="10.5" letterSpacing="0.8" fill="#5C6B73">
          HAS SUCCESSFULLY COMPLETED THE TRAINING PROGRAM IN
        </text>

        <text x="421" y="340" textAnchor="middle" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize={courseSize} fill="#008B92">
          {courseStr}
        </text>

        <line x1="210" y1="370" x2="632" y2="370" stroke="#6BAEB2" strokeWidth="0.9" />
        {startStr ? (
          <text x="421" y="363" textAnchor="middle" fontFamily="system-ui, sans-serif" fontSize="9.5" fill="#5C6B73">
            TRAINING PERIOD:{' '}
            <tspan fontWeight="700" fontSize="10.5" fill="#103D4B">{startStr}  –  {compStr}</tspan>
          </text>
        ) : (
          <text x="421" y="363" textAnchor="middle" fontFamily="system-ui, sans-serif" fontSize="9.5" fill="#5C6B73">
            COMPLETED ON:{' '}
            <tspan fontWeight="700" fontSize="10.5" fill="#103D4B">{compStr}</tspan>
          </text>
        )}

        <text x="421" y="394" textAnchor="middle" fontFamily="system-ui, sans-serif" fontSize="10.5" letterSpacing="0.6" fill="#5C6B73">
          WITH DEDICATION AND EXCELLENCE.
        </text>
        <text x="421" y="412" textAnchor="middle" fontFamily="system-ui, sans-serif" fontSize="10.5" letterSpacing="0.6" fill="#5C6B73">
          WE WISH THEM ALL THE BEST FOR THEIR FUTURE ENDEAVORS.
        </text>

        {/* Original CEO & HR Signatures */}
        <image href={sigCeoImg} x="178" y="424" width="124" height="58" preserveAspectRatio="xMidYMid meet" />
        <line x1="175" y1="486" x2="305" y2="486" stroke="#94A3B8" strokeWidth="0.8" />
        <text x="240" y="502" textAnchor="middle" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="10.5" fill="#0F172A">Chief Executive Officer</text>

        <image href={sigHrImg} x="540" y="428" width="124" height="52" preserveAspectRatio="xMidYMid meet" />
        <line x1="537" y1="486" x2="667" y2="486" stroke="#94A3B8" strokeWidth="0.8" />
        <text x="602" y="502" textAnchor="middle" fontFamily="system-ui, sans-serif" fontWeight="700" fontSize="10.5" fill="#0F172A">Human Resource Manager</text>

        {/* Footer */}
        <text x="421" y="553" textAnchor="middle" fontFamily="system-ui, sans-serif" fontSize="8.5" fill="#64748B">
          Certificate ID: {certificateNo || 'ECO-PENDING'}   •   Issued on: {issueStr}
        </text>
      </svg>
    </div>
  );
}
