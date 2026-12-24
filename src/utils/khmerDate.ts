const KHMER_DIGITS = ['០', '១', '២', '៣', '៤', '៥', '៦', '៧', '៨', '៩'];

const KHMER_WEEKDAYS = [
  'អាទិត្យ',
  'ចន្ទ',
  'អង្គារ',
  'ពុធ',
  'ព្រហស្បតិ៍',
  'សុក្រ',
  'សៅរ៍',
];

const KHMER_SOLAR_MONTHS = [
  'មករា',
  'កុម្ភៈ',
  'មីនា',
  'មេសា',
  'ឧសភា',
  'មិថុនា',
  'កក្កដា',
  'សីហា',
  'កញ្ញា',
  'តុលា',
  'វិច្ឆិកា',
  'ធ្នូ',
];

// Standard Khmer lunar months starting from Migasir (29/30 alternating length = 354-day base year).
const KHMER_LUNAR_MONTHS: Array<{ name: string; days: number }> = [
  { name: 'មិគសិរ', days: 29 },
  { name: 'បុស្ស', days: 30 },
  { name: 'មាឃ', days: 29 },
  { name: 'ផល្គុន', days: 30 },
  { name: 'ចេត្រ', days: 29 },
  { name: 'ពិសាខ', days: 30 },
  { name: 'ជេស្ឋ', days: 29 },
  { name: 'អាសាឍ', days: 30 },
  { name: 'ស្រាពណ៍', days: 29 },
  { name: 'ភទ្របទ', days: 30 },
  { name: 'អស្សុជ', days: 29 },
  { name: 'កត្តិក', days: 30 },
];

// Khmer zodiac animal cycle (index 0 = ជូត for CE 2020)
const KHMER_ANIMALS = [
  'ជូត',
  'ឆ្លូវ',
  'ខាល',
  'ថោះ',
  'រោង',
  'ម្សាញ់',
  'មមី',
  'មមែ',
  'វក',
  'រកា',
  'ច',
  'កុរ',
];

// Khmer Sak cycle (index 0 = សំរឹទ្ធិស័ក for Chula Sakarat year % 10 === 0)
const KHMER_SAKS = [
  'សំរឹទ្ធិស័ក',
  'ឯកស័ក',
  'ទោស័ក',
  'ត្រីស័ក',
  'ចត្វាស័ក',
  'បញ្ចស័ក',
  'ឆស័ក',
  'សប្តស័ក',
  'អដ្ឋស័ក',
  'នព្វស័ក',
];

export function toKhmerDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => KHMER_DIGITS[Number(d)] ?? d);
}

export function getLocalTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function parseIsoUtcDay(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.floor(Date.UTC(y || 2026, (m || 1) - 1, d || 1) / 86_400_000);
}

export function formatKhmerSolarDate(iso: string, place?: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return '';
  const monthName = KHMER_SOLAR_MONTHS[m - 1] || '';
  const datePart = `ថ្ងៃទី${toKhmerDigits(String(d).padStart(2, '0'))} ខែ${monthName} ឆ្នាំ${toKhmerDigits(y)}`;
  const cleanPlace = (place || '').trim();
  return cleanPlace ? `${cleanPlace} . ${datePart}` : datePart;
}

/**
 * Estimates the official Cambodian Chhankitek lunar date string anchored to the verified
 * date 2026-12-24 = ថ្ងៃព្រហស្បតិ៍ ១៥កើត ខែមិគសិរ ឆ្នាំមមី អដ្ឋស័ក ព.ស ២៥៧០.
 * Users can freely override/fine-tune the returned string in Print Settings if a leap month shifts a day.
 */
export function estimateKhmerLunarDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return '';
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekday = KHMER_WEEKDAYS[dt.getUTCDay()];

  // Verified anchor: 2026-12-24 -> monthIndex 0 (មិគសិរ), dayOfMonth 15 (១៥កើត)
  const ANCHOR_DAY = parseIsoUtcDay('2026-12-24');
  const targetDay = parseIsoUtcDay(iso);
  let delta = targetDay - ANCHOR_DAY;

  let monthIdx = 0; // មិគសិរ
  let lunarDay = 15; // 1..29 or 1..30 (1..15 = កើត, 16..30 = រោច)

  if (delta >= 0) {
    lunarDay += delta;
    while (lunarDay > KHMER_LUNAR_MONTHS[monthIdx].days) {
      lunarDay -= KHMER_LUNAR_MONTHS[monthIdx].days;
      monthIdx = (monthIdx + 1) % KHMER_LUNAR_MONTHS.length;
    }
  } else {
    while (delta < 0) {
      if (lunarDay + delta >= 1) {
        lunarDay += delta;
        delta = 0;
      } else {
        delta += lunarDay;
        monthIdx = (monthIdx + KHMER_LUNAR_MONTHS.length - 1) % KHMER_LUNAR_MONTHS.length;
        lunarDay = KHMER_LUNAR_MONTHS[monthIdx].days;
      }
    }
  }

  const phaseStr =
    lunarDay <= 15
      ? `${toKhmerDigits(lunarDay)}កើត`
      : `${toKhmerDigits(lunarDay - 15)}រោច`;
  const monthName = KHMER_LUNAR_MONTHS[monthIdx].name;

  // Approximate Khmer New Year boundary (~April 14) for animal/Sak year
  const isAfterNewYear = m > 4 || (m === 4 && d >= 14);
  const khYear = isAfterNewYear ? y : y - 1;
  const animal = KHMER_ANIMALS[((khYear - 2020) % 12 + 12) % 12];
  const chulaSakarat = khYear - 638;
  const sak = KHMER_SAKS[((chulaSakarat % 10) + 10) % 10];

  // Buddhist Era (ព.ស.) increments after Visak Bochea (15 កើត ខែពិសាខ, ~May)
  const isAfterVisak =
    m > 5 ||
    (m === 5 && (monthIdx > 5 || (monthIdx === 5 && lunarDay > 15)));
  const beYear = y + (isAfterVisak ? 544 : 543);

  return `ថ្ងៃ${weekday} ${phaseStr} ខែ${monthName} ឆ្នាំ${animal} ${sak} ព.ស ${toKhmerDigits(beYear)}`;
}
