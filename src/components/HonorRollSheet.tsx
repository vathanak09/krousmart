import React, { useId, useState } from 'react';
import { Student } from '../types';
import {
  DEFAULT_HONOR_ROLL_CONFIG,
  GlobalPrintConfig,
  HonorRollConfig,
  HonorRollThemeId,
  normalizeHonorRollConfig,
} from '../utils/printConfig';
import { resolveStudentAvatarUrl, sanitizeStoredPhotoUrl } from '../utils/constants';
import { toKhmerDigits } from '../utils/khmerDate';

export interface HonorRollItem {
  student: Student;
  rank: number;
  average: number;
  totalScore?: number;
  grade: {
    letter: string;
    khmerLabel: string;
    passed: boolean;
  };
}

export interface HonorRollThemeMeta {
  id: HonorRollThemeId;
  label: string;
  swatch: string;
  swatch2: string;
  outerBorder: string;
  innerBorder: string;
  titleColor: string;
  bannerBg: string;
  bannerBg2: string;
  bannerBorder: string;
  bannerText: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  frameBorder: string;
  frameBg: string;
  accentText: string;
  dividerColor: string;
  gradeColor: string;
  pageBg: string;
}

export const HONOR_ROLL_THEMES: Record<HonorRollThemeId, HonorRollThemeMeta> = {
  rumduol: {
    id: 'rumduol',
    label: 'ផ្ការំដួល',
    swatch: '#15803d',
    swatch2: '#facc15',
    outerBorder: '#166534',
    innerBorder: '#ca8a04',
    titleColor: '#166534',
    bannerBg: '#166534',
    bannerBg2: '#15803d',
    bannerBorder: '#facc15',
    bannerText: '#fef9c3',
    badgeBg: '#eab308',
    badgeText: '#422006',
    badgeBorder: '#166534',
    frameBorder: '#ca8a04',
    frameBg: '#f0fdf4',
    accentText: '#14532d',
    dividerColor: '#166534',
    gradeColor: '#15803d',
    pageBg: '#fffffb',
  },
  prasat: {
    id: 'prasat',
    label: 'ប្រាសាទ',
    swatch: '#92400e',
    swatch2: '#d97706',
    outerBorder: '#92400e',
    innerBorder: '#d97706',
    titleColor: '#78350f',
    bannerBg: '#78350f',
    bannerBg2: '#b45309',
    bannerBorder: '#fbbf24',
    bannerText: '#fef3c7',
    badgeBg: '#d97706',
    badgeText: '#fffbeb',
    badgeBorder: '#78350f',
    frameBorder: '#b45309',
    frameBg: '#fffbeb',
    accentText: '#78350f',
    dividerColor: '#b45309',
    gradeColor: '#92400e',
    pageBg: '#fffdf7',
  },
  victory_laurel: {
    id: 'victory_laurel',
    label: 'ផ្កាយជ័យលាភី',
    swatch: '#5b21b6',
    swatch2: '#eab308',
    outerBorder: '#a16207',
    innerBorder: '#3b82f6',
    titleColor: '#4c1d95',
    bannerBg: '#4c1d95',
    bannerBg2: '#6d28d9',
    bannerBorder: '#facc15',
    bannerText: '#fef08a',
    badgeBg: '#facc15',
    badgeText: '#3b0764',
    badgeBorder: '#6d28d9',
    frameBorder: '#7c3aed',
    frameBg: '#f5f3ff',
    accentText: '#4c1d95',
    dividerColor: '#a16207',
    gradeColor: '#6d28d9',
    pageBg: '#ffffff',
  },
  touk_ngo: {
    id: 'touk_ngo',
    label: 'ទូក ង',
    swatch: '#0f766e',
    swatch2: '#ec4899',
    outerBorder: '#0f766e',
    innerBorder: '#eab308',
    titleColor: '#115e59',
    bannerBg: '#0f766e',
    bannerBg2: '#0d9488',
    bannerBorder: '#facc15',
    bannerText: '#fef9c3',
    badgeBg: '#f59e0b',
    badgeText: '#134e4a',
    badgeBorder: '#0f766e',
    frameBorder: '#0d9488',
    frameBg: '#f0fdfa',
    accentText: '#115e59',
    dividerColor: '#0d9488',
    gradeColor: '#0f766e',
    pageBg: '#fcfffe',
  },
  lotus: {
    id: 'lotus',
    label: 'ផ្កាឈូក',
    swatch: '#be185d',
    swatch2: '#f472b6',
    outerBorder: '#be185d',
    innerBorder: '#d97706',
    titleColor: '#9d174d',
    bannerBg: '#9d174d',
    bannerBg2: '#db2777',
    bannerBorder: '#fde68a',
    bannerText: '#fffbeb',
    badgeBg: '#f59e0b',
    badgeText: '#4a044e',
    badgeBorder: '#9d174d',
    frameBorder: '#db2777',
    frameBg: '#fdf2f8',
    accentText: '#831843',
    dividerColor: '#be185d',
    gradeColor: '#be185d',
    pageBg: '#fffbfc',
  },
  krama: {
    id: 'krama',
    label: 'ក្រមា',
    swatch: '#991b1b',
    swatch2: '#eab308',
    outerBorder: '#7f1d1d',
    innerBorder: '#ca8a04',
    titleColor: '#991b1b',
    bannerBg: '#991b1b',
    bannerBg2: '#b91c1c',
    bannerBorder: '#facc15',
    bannerText: '#fef9c3',
    badgeBg: '#eab308',
    badgeText: '#450a0a',
    badgeBorder: '#7f1d1d',
    frameBorder: '#b91c1c',
    frameBg: '#fef2f2',
    accentText: '#7f1d1d',
    dividerColor: '#991b1b',
    gradeColor: '#991b1b',
    pageBg: '#fffdfb',
  },
  palm_tree: {
    id: 'palm_tree',
    label: 'ដើមត្នោត',
    swatch: '#047857',
    swatch2: '#c2410c',
    outerBorder: '#065f46',
    innerBorder: '#c2410c',
    titleColor: '#065f46',
    bannerBg: '#065f46',
    bannerBg2: '#047857',
    bannerBorder: '#fdba74',
    bannerText: '#ffedd5',
    badgeBg: '#ea580c',
    badgeText: '#fff7ed',
    badgeBorder: '#065f46',
    frameBorder: '#059669',
    frameBg: '#ecfdf5',
    accentText: '#064e3b',
    dividerColor: '#c2410c',
    gradeColor: '#047857',
    pageBg: '#fcfef9',
  },
};

export const HONOR_ROLL_THEME_LIST: HonorRollThemeMeta[] = [
  HONOR_ROLL_THEMES.rumduol,
  HONOR_ROLL_THEMES.prasat,
  HONOR_ROLL_THEMES.victory_laurel,
  HONOR_ROLL_THEMES.touk_ngo,
  HONOR_ROLL_THEMES.lotus,
  HONOR_ROLL_THEMES.krama,
  HONOR_ROLL_THEMES.palm_tree,
];

interface HonorRollSheetProps {
  items: HonorRollItem[];
  title: string;
  classNameLabel: string;
  academicYearLabel: string;
  scaleMax: number;
  cfg: GlobalPrintConfig;
  honorConfig?: Partial<HonorRollConfig>;
  homeroomTeacher?: string;
  teacherPhone?: string;
}

const CornerRumduol: React.FC<{ gid: string; flip?: boolean }> = ({ gid, flip }) => (
  <svg
    viewBox="0 0 110 95"
    className="w-24 h-20 pointer-events-none select-none"
    style={{ transform: flip ? 'scaleX(-1)' : undefined }}
    aria-hidden="true"
  >
    <defs>
      <radialGradient id={`${gid}-rd`} cx="50%" cy="50%" r="55%">
        <stop offset="0%" stopColor="#fef08a" />
        <stop offset="70%" stopColor="#eab308" />
        <stop offset="100%" stopColor="#a16207" />
      </radialGradient>
    </defs>
    {/* Leaves */}
    <path d="M12,18 C28,8 52,14 68,26 C46,28 24,26 12,18Z" fill="#15803d" opacity="0.92" />
    <path d="M8,36 C24,22 44,24 58,42 C36,44 18,46 8,36Z" fill="#166534" opacity="0.85" />
    <path d="M14,62 C18,42 30,28 42,16 C40,36 30,54 14,62Z" fill="#22c55e" opacity="0.72" />
    {/* Rumduol flower 1 */}
    <g transform="translate(34,28)">
      <ellipse cx="0" cy="-11" rx="5.5" ry="10" fill={`url(#${gid}-rd)`} transform="rotate(0)" />
      <ellipse cx="0" cy="-11" rx="5.5" ry="10" fill={`url(#${gid}-rd)`} transform="rotate(60)" />
      <ellipse cx="0" cy="-11" rx="5.5" ry="10" fill={`url(#${gid}-rd)`} transform="rotate(120)" />
      <ellipse cx="0" cy="-11" rx="5.5" ry="10" fill={`url(#${gid}-rd)`} transform="rotate(180)" />
      <ellipse cx="0" cy="-11" rx="5.5" ry="10" fill={`url(#${gid}-rd)`} transform="rotate(240)" />
      <ellipse cx="0" cy="-11" rx="5.5" ry="10" fill={`url(#${gid}-rd)`} transform="rotate(300)" />
      <circle r="4.5" fill="#78350f" />
      <circle r="2.2" fill="#fef08a" />
    </g>
    {/* Rumduol flower 2 */}
    <g transform="translate(64,18) scale(0.72)">
      <ellipse cx="0" cy="-10" rx="5" ry="9" fill={`url(#${gid}-rd)`} transform="rotate(20)" />
      <ellipse cx="0" cy="-10" rx="5" ry="9" fill={`url(#${gid}-rd)`} transform="rotate(140)" />
      <ellipse cx="0" cy="-10" rx="5" ry="9" fill={`url(#${gid}-rd)`} transform="rotate(260)" />
      <circle r="3.5" fill="#854d0e" />
    </g>
    {/* Vine */}
    <path d="M2,82 Q8,32 76,6" fill="none" stroke="#ca8a04" strokeWidth="1.6" opacity="0.8" />
  </svg>
);

const CornerPrasat: React.FC<{ flip?: boolean }> = ({ flip }) => (
  <svg
    viewBox="0 0 110 95"
    className="w-24 h-20 pointer-events-none select-none"
    style={{ transform: flip ? 'scaleX(-1)' : undefined }}
    aria-hidden="true"
  >
    {/* Outer ornate angle */}
    <path d="M4,86 L4,6 L96,6" fill="none" stroke="#92400e" strokeWidth="2.5" />
    <path d="M10,74 L10,12 L84,12" fill="none" stroke="#d97706" strokeWidth="1.2" />
    {/* Angkor silhouette */}
    <g fill="#b45309" opacity="0.82" transform="translate(12,18)">
      <rect x="0" y="34" width="66" height="6" rx="1" />
      <rect x="4" y="28" width="58" height="6" rx="1" fill="#92400e" />
      <path d="M26,28 L28,12 L33,2 L38,12 L40,28 Z" />
      <path d="M11,28 L13,18 L17,11 L21,18 L23,28 Z" fill="#d97706" />
      <path d="M43,28 L45,18 L49,11 L53,18 L55,28 Z" fill="#d97706" />
      <path d="M29,28 L31,20 L35,20 L37,28 Z" fill="#fef3c7" opacity="0.8" />
    </g>
    {/* Khmer corner triangle */}
    <path d="M4,6 L22,6 L4,24 Z" fill="#d97706" opacity="0.7" />
  </svg>
);

const CornerVictory: React.FC<{ flip?: boolean }> = ({ flip }) => (
  <svg
    viewBox="0 0 110 95"
    className="w-24 h-20 pointer-events-none select-none"
    style={{ transform: flip ? 'scaleX(-1)' : undefined }}
    aria-hidden="true"
  >
    {/* Blue/gold regal flourish */}
    <path d="M4,86 C6,42 20,14 96,6" fill="none" stroke="#a16207" strokeWidth="2.4" />
    <path d="M12,72 C14,42 26,20 78,12" fill="none" stroke="#4c1d95" strokeWidth="1.3" opacity="0.75" />
    {/* Laurel arc */}
    <g fill="#eab308" opacity="0.92">
      <ellipse cx="22" cy="40" rx="4" ry="8.5" transform="rotate(-35 22 40)" />
      <ellipse cx="29" cy="28" rx="4" ry="8.5" transform="rotate(-18 29 28)" />
      <ellipse cx="40" cy="20" rx="4" ry="8.5" transform="rotate(8 40 20)" />
      <ellipse cx="54" cy="15" rx="3.8" ry="8" transform="rotate(32 54 15)" />
    </g>
    {/* Stars */}
    <polygon points="34,42 36,47 41,47 37,50 38,55 34,52 30,55 31,50 27,47 32,47" fill="#4c1d95" opacity="0.75" />
    <polygon points="18,18 19.5,21.5 23,21.5 20.2,23.8 21.2,27 18,25 14.8,27 15.8,23.8 13,21.5 16.5,21.5" fill="#facc15" />
  </svg>
);

const CornerLotus: React.FC<{ flip?: boolean; tealAccent?: boolean }> = ({ flip, tealAccent }) => (
  <svg
    viewBox="0 0 110 95"
    className="w-24 h-20 pointer-events-none select-none"
    style={{ transform: flip ? 'scaleX(-1)' : undefined }}
    aria-hidden="true"
  >
    {/* Leaves */}
    <path
      d="M6,52 C14,22 36,12 72,14 C50,28 28,44 6,52Z"
      fill={tealAccent ? '#0f766e' : '#059669'}
      opacity="0.75"
    />
    {/* Pink lotus petals */}
    <g transform="translate(36,30)">
      <path d="M0,-20 C8,-8 9,4 0,10 C-9,4 -8,-8 0,-20Z" fill="#ec4899" />
      <path d="M-2,-16 C-16,-10 -20,2 -6,10 C-10,-2 -6,-10 -2,-16Z" fill="#f472b6" />
      <path d="M2,-16 C16,-10 20,2 6,10 C10,-2 6,-10 2,-16Z" fill="#f472b6" />
      <path d="M-4,-8 C-22,-4 -22,10 -6,14 C-12,6 -10,-2 -4,-8Z" fill="#fbcfe8" />
      <path d="M4,-8 C22,-4 22,10 6,14 C12,6 10,-2 4,-8Z" fill="#fbcfe8" />
      <ellipse cx="0" cy="8" rx="6" ry="3" fill="#facc15" />
    </g>
    <path
      d="M4,80 Q10,20 88,6"
      fill="none"
      stroke={tealAccent ? '#eab308' : '#be185d'}
      strokeWidth="1.8"
      opacity="0.85"
    />
  </svg>
);

const CornerKrama: React.FC<{ flip?: boolean }> = ({ flip }) => (
  <svg
    viewBox="0 0 110 95"
    className="w-24 h-20 pointer-events-none select-none"
    style={{ transform: flip ? 'scaleX(-1)' : undefined }}
    aria-hidden="true"
  >
    {/* Classic woven krama checker corner */}
    <g opacity="0.9">
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={`h-${i}`} x={4 + i * 16} y="4" width="14" height="10" fill={i % 2 === 0 ? '#991b1b' : '#eab308'} />
      ))}
      {[1, 2, 3, 4].map((i) => (
        <rect key={`v-${i}`} x="4" y={4 + i * 14} width="12" height="12" fill={i % 2 === 0 ? '#991b1b' : '#eab308'} />
      ))}
      <rect x="20" y="18" width="10" height="10" fill="#7f1d1d" opacity="0.85" />
      <rect x="34" y="18" width="10" height="10" fill="#facc15" opacity="0.8" />
      <rect x="20" y="32" width="10" height="10" fill="#facc15" opacity="0.8" />
      <path d="M4,84 L4,4 L94,4" fill="none" stroke="#7f1d1d" strokeWidth="2.2" />
    </g>
  </svg>
);

const CornerPalm: React.FC<{ flip?: boolean }> = ({ flip }) => (
  <svg
    viewBox="0 0 110 95"
    className="w-24 h-20 pointer-events-none select-none"
    style={{ transform: flip ? 'scaleX(-1)' : undefined }}
    aria-hidden="true"
  >
    <path d="M6,82 C8,34 22,12 90,6" fill="none" stroke="#065f46" strokeWidth="2" />
    <g transform="translate(26,34)">
      {/* Trunk */}
      <path d="M-2,44 Q0,18 6,0" fill="none" stroke="#9a3412" strokeWidth="3.5" strokeLinecap="round" />
      {/* Fronds */}
      <path d="M6,0 C-10,-12 -22,-8 -28,2 C-16,-2 -4,-2 6,0Z" fill="#047857" />
      <path d="M6,0 C0,-18 14,-24 24,-18 C14,-14 8,-8 6,0Z" fill="#059669" />
      <path d="M6,0 C20,-8 32,-2 38,8 C26,4 16,2 6,0Z" fill="#047857" />
      <path d="M6,0 C-8,-2 -18,8 -20,20 C-10,12 -2,6 6,0Z" fill="#10b981" opacity="0.85" />
      <path d="M6,0 C16,2 24,14 22,26 C14,16 10,8 6,0Z" fill="#065f46" opacity="0.85" />
      {/* Coconuts / sugar palm fruits */}
      <circle cx="4" cy="4" r="2.6" fill="#c2410c" />
      <circle cx="9" cy="4" r="2.4" fill="#ea580c" />
    </g>
  </svg>
);

const ThemeCornerOrnament: React.FC<{ theme: HonorRollThemeId; gid: string; flip?: boolean }> = ({
  theme,
  gid,
  flip,
}) => {
  switch (theme) {
    case 'prasat':
      return <CornerPrasat flip={flip} />;
    case 'victory_laurel':
      return <CornerVictory flip={flip} />;
    case 'touk_ngo':
      return <CornerLotus tealAccent flip={flip} />;
    case 'lotus':
      return <CornerLotus flip={flip} />;
    case 'krama':
      return <CornerKrama flip={flip} />;
    case 'palm_tree':
      return <CornerPalm flip={flip} />;
    case 'rumduol':
    default:
      return <CornerRumduol gid={gid} flip={flip} />;
  }
};

const LaurelWreathSvg: React.FC<{ color: string; className?: string }> = ({ color, className }) => (
  <svg viewBox="0 0 220 44" className={className} aria-hidden="true">
    <g fill={color} opacity="0.92">
      {/* Left arc leaves */}
      <ellipse cx="42" cy="18" rx="4" ry="8" transform="rotate(-55 42 18)" />
      <ellipse cx="52" cy="24" rx="4" ry="8" transform="rotate(-40 52 24)" />
      <ellipse cx="64" cy="29" rx="4" ry="8" transform="rotate(-24 64 29)" />
      <ellipse cx="78" cy="32" rx="4" ry="8" transform="rotate(-10 78 32)" />
      <ellipse cx="92" cy="34" rx="3.8" ry="7.5" transform="rotate(0 92 34)" />
      {/* Right arc leaves */}
      <ellipse cx="178" cy="18" rx="4" ry="8" transform="rotate(55 178 18)" />
      <ellipse cx="168" cy="24" rx="4" ry="8" transform="rotate(40 168 24)" />
      <ellipse cx="156" cy="29" rx="4" ry="8" transform="rotate(24 156 29)" />
      <ellipse cx="142" cy="32" rx="4" ry="8" transform="rotate(10 142 32)" />
      <ellipse cx="128" cy="34" rx="3.8" ry="7.5" transform="rotate(0 128 34)" />
    </g>
    {/* Center star */}
    <polygon points="110,27 112.5,33 119,33 113.8,36.8 115.6,42.5 110,38.8 104.4,42.5 106.2,36.8 101,33 107.5,33" fill={color} />
  </svg>
);

const WaveBoatCrestSvg: React.FC<{ color: string; accent: string; className?: string }> = ({
  color,
  accent,
  className,
}) => (
  <svg viewBox="0 0 220 26" className={className} aria-hidden="true">
    <path d="M18,16 Q50,6 110,16 T202,16" fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
    <path d="M36,21 Q70,13 110,21 T184,21" fill="none" stroke={accent} strokeWidth="1.6" strokeLinecap="round" />
    {/* Mini traditional boat silhouette */}
    <path d="M84,12 Q110,18 136,12 L143,6 Q135,11 110,13 Q85,11 77,6 Z" fill={color} />
  </svg>
);

const StudentPhotoBox: React.FC<{
  student: Student;
  rank: number;
  emptyPhotoStyle: 'placeholder' | 'avatar';
  theme: HonorRollThemeMeta;
  large?: boolean;
}> = ({ student, rank, emptyPhotoStyle, theme, large }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const safeUrl = sanitizeStoredPhotoUrl(student.photoUrl);
  const showAvatarFallback = emptyPhotoStyle === 'avatar';
  const finalSrc =
    !imgFailed && safeUrl
      ? safeUrl
      : showAvatarFallback
      ? resolveStudentAvatarUrl(undefined, student.fullNameKh, student.gender, rank)
      : '';

  return (
    <div
      data-ks-keep-bg="true"
      className={`relative mx-auto overflow-hidden flex items-center justify-center ${
        large ? 'w-28 h-32 rounded-xl border-[3px]' : 'w-full max-w-[92px] h-24 rounded-lg border-2'
      }`}
      style={{
        borderColor: theme.frameBorder,
        backgroundColor: theme.frameBg,
      }}
    >
      {finalSrc ? (
        <img
          src={finalSrc}
          alt={student.fullNameKh}
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover object-top"
        />
      ) : (
        <span
          className={`font-semibold select-none ${large ? 'text-xs' : 'text-[10px]'}`}
          style={{ color: '#94a3b8' }}
        >
          រូបថត
        </span>
      )}
    </div>
  );
};

const RankBadge: React.FC<{
  rank: number;
  theme: HonorRollThemeMeta;
  large?: boolean;
}> = ({ rank, theme, large }) => (
  <div
    data-ks-keep-bg="true"
    className={`inline-flex items-center justify-center font-moul shadow-sm ${
      large
        ? 'h-9 w-9 rounded-full border-2 text-sm -mb-2 z-10 relative'
        : 'h-6 w-6 rounded-full border-[1.5px] text-[10px] -mb-1.5 z-10 relative'
    }`}
    style={{
      backgroundColor: theme.badgeBg,
      borderColor: theme.badgeBorder,
      color: theme.badgeText,
    }}
  >
    {toKhmerDigits(rank)}
  </div>
);

export const HonorRollSheet: React.FC<HonorRollSheetProps> = ({
  items,
  title,
  classNameLabel,
  academicYearLabel,
  scaleMax,
  cfg,
  honorConfig,
  homeroomTeacher,
  teacherPhone,
}) => {
  const uid = useId().replace(/:/g, '');
  const hCfg = normalizeHonorRollConfig(honorConfig || cfg.honorRollConfig || DEFAULT_HONOR_ROLL_CONFIG);
  const theme = HONOR_ROLL_THEMES[hCfg.theme];
  const isBw = cfg.colorMode === 'bw';
  const showBuiltinFrame = hCfg.frameMode === 'builtin';
  const isR2Only = hCfg.frameMode === 'r2_only';

  const topOne = items[0] || null;
  const rest = items.slice(1);
  const isCompactTop10 = hCfg.showPhoto && items.length > 5 && items.length <= 10;
  const row2Items = isCompactTop10 ? rest.slice(0, 4) : hCfg.showPhoto ? rest.slice(0, 4) : rest;
  const row3Items = hCfg.showPhoto ? rest.slice(4) : [];

  const titleText = cfg.customTitle?.trim() || title;
  const dept1 = cfg.deptLine1 || 'មន្ទីរអប់រំ យុវជន និងកីឡា';
  const dept2 = cfg.deptLine2 || '';
  const school3 = cfg.schoolLine3 || 'ឈ្មោះសាលារៀន';
  const motto1 = cfg.mottoLine1 || 'ព្រះរាជាណាចក្រកម្ពុជា';
  const motto2 = cfg.mottoLine2 || 'ជាតិ សាសនា ព្រះមហាក្សត្រ';
  const teacherName = cfg.teacherNameOverride || homeroomTeacher || '........................';
  const resolvedPhone = cfg.teacherPhoneOverride || teacherPhone || '';
  const principalName = cfg.principalNameOverride || '........................';

  const renderPhotoCard = (item: HonorRollItem, size: 'lg' | 'md' | 'sm') => {
    const isLg = size === 'lg';
    const isSm = size === 'sm';
    return (
      <div
        key={item.student.id}
        className={`flex flex-col items-center text-center break-inside-avoid ${
          isLg ? 'mx-auto w-full max-w-[240px]' : 'w-full'
        }`}
      >
        <RankBadge rank={item.rank} theme={theme} large={isLg} />
        <StudentPhotoBox
          student={item.student}
          rank={item.rank}
          emptyPhotoStyle={hCfg.emptyPhotoStyle}
          theme={theme}
          large={isLg}
        />
        {/* Name plaque */}
        <div
          data-ks-keep-bg="true"
          className={`w-full rounded-full border-2 px-2 shadow-xs -mt-2 relative z-10 ${
            isLg ? 'py-1.5 max-w-[235px]' : isSm ? 'py-0.5' : 'py-1'
          }`}
          style={{
            background: `linear-gradient(135deg, ${theme.bannerBg} 0%, ${theme.bannerBg2} 100%)`,
            borderColor: theme.bannerBorder,
            color: theme.bannerText,
          }}
        >
          <p
            className={`font-moul leading-snug truncate ${
              isLg ? 'text-[12.5px]' : isSm ? 'text-[8.5px]' : 'text-[9.5px]'
            }`}
          >
            {item.student.fullNameKh}
          </p>
        </div>
        {/* Rank & Grade meta */}
        <div className={`mt-1 leading-tight ${isLg ? 'text-[10.5px]' : isSm ? 'text-[8px]' : 'text-[9px]'}`}>
          <p className="font-bold text-slate-800">
            ចំណាត់ថ្នាក់លេខ {toKhmerDigits(item.rank)}
          </p>
          <p className="font-extrabold" style={{ color: theme.gradeColor }}>
            និទ្ទេស {item.grade.letter} {item.grade.khmerLabel}
          </p>
          {(hCfg.showAverage || hCfg.showScore) && (
            <p className="text-slate-600 font-semibold mt-0.5">
              {hCfg.showAverage ? `មធ្យម ${item.average.toFixed(2)}/${scaleMax}` : ''}
              {hCfg.showAverage && hCfg.showScore && item.totalScore !== undefined ? ' • ' : ''}
              {hCfg.showScore && item.totalScore !== undefined
                ? `ពិន្ទុ ${item.totalScore.toFixed(2)}`
                : ''}
            </p>
          )}
        </div>
      </div>
    );
  };

  const renderBannerCard = (item: HonorRollItem, isTop1: boolean) => {
    const isVictory = hCfg.theme === 'victory_laurel';
    const isBoat = hCfg.theme === 'touk_ngo';
    return (
      <div
        key={item.student.id}
        className={`flex flex-col items-center text-center break-inside-avoid ${
          isTop1 ? 'mx-auto w-full max-w-[330px]' : 'w-full'
        }`}
      >
        <RankBadge rank={item.rank} theme={theme} large={isTop1} />
        <div
          data-ks-keep-bg="true"
          className={`w-full border-2 shadow-sm relative z-10 flex items-center justify-center ${
            isBoat ? 'rounded-full' : 'rounded-xl'
          } ${isTop1 ? 'px-5 py-2.5' : 'px-3.5 py-2'}`}
          style={{
            background: `linear-gradient(135deg, ${theme.bannerBg} 0%, ${theme.bannerBg2} 100%)`,
            borderColor: theme.bannerBorder,
            color: theme.bannerText,
          }}
        >
          <p className={`font-moul leading-snug ${isTop1 ? 'text-sm sm:text-[15px]' : 'text-xs'}`}>
            {item.student.fullNameKh}
          </p>
        </div>

        {isVictory && (
          <LaurelWreathSvg
            color={theme.badgeBg}
            className={isTop1 ? 'w-52 h-8 -mt-1.5' : 'w-40 h-6 -mt-1'}
          />
        )}
        {isBoat && (
          <WaveBoatCrestSvg
            color={theme.outerBorder}
            accent={theme.innerBorder}
            className={isTop1 ? 'w-48 h-6 mt-0.5' : 'w-36 h-4.5 mt-0.5'}
          />
        )}

        <div className={`${isVictory || isBoat ? 'mt-0.5' : 'mt-1.5'} leading-snug ${isTop1 ? 'text-[11px]' : 'text-[9.5px]'}`}>
          <p className="font-bold text-slate-800">
            ចំណាត់ថ្នាក់លេខ {toKhmerDigits(item.rank)}
          </p>
          <p className="font-extrabold" style={{ color: theme.gradeColor }}>
            និទ្ទេស {item.grade.letter} {item.grade.khmerLabel}
          </p>
          {(hCfg.showAverage || hCfg.showScore) && (
            <p className="text-slate-600 font-semibold">
              {hCfg.showAverage ? `មធ្យម ${item.average.toFixed(2)}/${scaleMax}` : ''}
              {hCfg.showAverage && hCfg.showScore && item.totalScore !== undefined ? ' • ' : ''}
              {hCfg.showScore && item.totalScore !== undefined
                ? `ពិន្ទុ ${item.totalScore.toFixed(2)}`
                : ''}
            </p>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      className={`relative w-full text-slate-900 select-text ${
        isBw ? 'grayscale contrast-110' : ''
      }`}
      style={{
        backgroundColor: isR2Only ? 'transparent' : showBuiltinFrame ? theme.pageBg : '#ffffff',
        fontFamily: `'${cfg.bodyFont || 'Battambang'}', 'Kantumruy Pro', sans-serif`,
        minHeight: '268mm',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: showBuiltinFrame ? '10mm 11mm 8mm' : '6mm 8mm 6mm',
        boxSizing: 'border-box',
      }}
    >
      {/* Built-in SVG double border + corner ornaments */}
      {showBuiltinFrame && (
        <>
          <div
            data-ks-keep-bg="true"
            className="pointer-events-none absolute inset-1.5 rounded-sm"
            style={{
              border: `2.5px solid ${theme.outerBorder}`,
            }}
          />
          <div
            data-ks-keep-bg="true"
            className="pointer-events-none absolute inset-3 rounded-sm"
            style={{
              border: `1.2px solid ${theme.innerBorder}`,
            }}
          />
          <div className="pointer-events-none absolute top-1.5 left-1.5">
            <ThemeCornerOrnament theme={hCfg.theme} gid={`${uid}-tl`} />
          </div>
          <div className="pointer-events-none absolute top-1.5 right-1.5">
            <ThemeCornerOrnament theme={hCfg.theme} gid={`${uid}-tr`} flip />
          </div>
        </>
      )}

      {/* Content */}
      <div className="relative z-10 flex flex-col flex-1">
        {/* Top Motto */}
        <div data-ks-region="motto" className="text-center mb-2">
          <p className="font-moul text-[12px] sm:text-[13px]" style={{ color: theme.accentText }}>
            {motto1}
          </p>
          <p className="font-moul text-[10.5px] sm:text-[11.5px] mt-0.5" style={{ color: theme.accentText }}>
            {motto2}
          </p>
          <div className="mx-auto mt-1 flex items-center justify-center gap-1.5">
            <span
              data-ks-keep-bg="true"
              className="h-[1.5px] w-10 inline-block"
              style={{ backgroundColor: theme.dividerColor }}
            />
            <span className="text-[10px]" style={{ color: theme.innerBorder }}>❖</span>
            <span
              data-ks-keep-bg="true"
              className="h-[1.5px] w-10 inline-block"
              style={{ backgroundColor: theme.dividerColor }}
            />
          </div>
        </div>

        {/* Left School Dept + Right Class/Year */}
        <div className="grid grid-cols-12 gap-2 items-start text-[10px] leading-relaxed mb-3 px-2">
          <div data-ks-region="dept" className="col-span-7 text-left space-y-0.5">
            <p className="font-semibold text-slate-800">{dept1}</p>
            {dept2 && <p className="font-semibold text-slate-800">{dept2}</p>}
            <p className="font-bold" style={{ color: theme.accentText }}>{school3}</p>
          </div>
          <div data-ks-region="subtitle" className="col-span-5 text-right space-y-0.5 font-semibold text-slate-700">
            <p>ថ្នាក់ទី {classNameLabel}</p>
            <p>ឆ្នាំសិក្សា {academicYearLabel}</p>
          </div>
        </div>

        {/* Main Title */}
        <div data-ks-region="title" className="text-center mb-4">
          <h2
            className="font-moul text-lg sm:text-[21px] tracking-wide"
            style={{ color: cfg.titleColor && cfg.titleColor !== '#1d4ed8' ? cfg.titleColor : theme.titleColor }}
          >
            តារាងកិត្តិយស {titleText}
          </h2>
        </div>

        {/* Students Grid */}
        {items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-14 px-4">
            <p className="font-moul text-sm text-slate-400">មិនទាន់មានទិន្នន័យសិស្សជាប់</p>
            <p className="text-xs text-slate-400 mt-1">
              សូមបញ្ចូលពិន្ទុ ឬជ្រើសរើសខែ/ឆមាសដែលមានទិន្នន័យ។
            </p>
          </div>
        ) : hCfg.showPhoto ? (
          <div className="flex-1 flex flex-col justify-center gap-4 px-1">
            {topOne && renderPhotoCard(topOne, 'lg')}
            {row2Items.length > 0 && (
              <div
                className={`grid gap-2.5 items-start ${
                  row2Items.length === 1
                    ? 'grid-cols-1 max-w-[160px] mx-auto'
                    : row2Items.length === 2
                    ? 'grid-cols-2 max-w-[340px] mx-auto'
                    : row2Items.length === 3
                    ? 'grid-cols-3 max-w-[490px] mx-auto'
                    : 'grid-cols-4'
                }`}
              >
                {row2Items.map((it) => renderPhotoCard(it, 'md'))}
              </div>
            )}
            {row3Items.length > 0 && (
              <div className="grid grid-cols-5 gap-2 items-start">
                {row3Items.map((it) => renderPhotoCard(it, 'sm'))}
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 flex flex-col justify-center gap-5 px-2">
            {topOne && renderBannerCard(topOne, true)}
            {row2Items.length > 0 && (
              <div
                className={`grid gap-x-5 gap-y-4 items-start ${
                  row2Items.length <= 4 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'
                }`}
              >
                {row2Items.map((it) => renderBannerCard(it, false))}
              </div>
            )}
          </div>
        )}

        {/* Official Signatures Footer */}
        <div className="mt-5 pt-2 grid grid-cols-2 gap-4 items-start text-[10px] text-slate-800 px-3">
          <div data-ks-region="footer_principal" className="text-center">
            <p className="font-medium">{cfg.principalApprovalLine || 'បានឃើញ និងឯកភាព'}</p>
            <p className="font-moul text-[10.5px] mt-0.5">{cfg.principalRoleLabel || 'នាយក'}</p>
            <div className="h-14" />
            <p className="font-bold">{principalName}</p>
          </div>
          <div data-ks-region="footer_teacher" className="text-center">
            {cfg.showPrincipalDate !== false && (
              <>
                <p className="text-[9px] text-slate-600">{cfg.teacherLunarDate}</p>
                <p className="text-[9px] text-slate-600">{cfg.teacherSolarDate}</p>
              </>
            )}
            <p className="font-moul text-[10.5px] mt-0.5">{cfg.teacherRoleLabel || 'គ្រូបន្ទុកថ្នាក់'}</p>
            <div className="h-12" />
            <p className="font-bold">{teacherName}</p>
            {cfg.showTeacherPhone && resolvedPhone && (
              <p className="text-[9px] text-slate-500">{resolvedPhone}</p>
            )}
          </div>
        </div>
      </div>

      {/* Bottom page indicator */}
      <div className="relative z-10 text-center text-[9px] text-slate-500 pt-2">
        ទំព័រទី ១ នៃ ១
      </div>
    </div>
  );
};
