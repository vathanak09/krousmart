export interface CambodiaHolidayItem {
  date: string; // YYYY-MM-DD
  name: string;
  shortName: string;
  kind: 'fixed' | 'lunar';
  subDecreeRef?: string;
}

export interface AttendanceDayOffInfo {
  iso: string;
  isDayOff: boolean;
  isSunday: boolean;
  isPublicHoliday: boolean;
  holidays: CambodiaHolidayItem[];
  primaryLabel: string;
  badgeLabel: string;
  description: string;
  hasOfficialLunarTable: boolean;
}

export interface MonthHolidayEntry {
  iso: string;
  dayNum: number;
  holidays: CambodiaHolidayItem[];
  label: string;
  shortLabel: string;
  isSunday: boolean;
  hasOfficialLunarTable: boolean;
}

interface FixedHolidayDef {
  mmdd: string;
  name: string;
  shortName: string;
}

interface LunarHolidayDef {
  date: string;
  name: string;
  shortName: string;
}

const FIXED_HOLIDAYS: FixedHolidayDef[] = [
  { mmdd: '01-01', name: 'ទិវាចូលឆ្នាំសកល', shortName: 'ចូលឆ្នាំសកល' },
  { mmdd: '01-07', name: 'ទិវាជ័យជម្នះលើរបបប្រល័យពូជសាសន៍', shortName: '៧ មករា' },
  { mmdd: '03-08', name: 'ទិវាអន្តរជាតិនារី', shortName: 'ទិវានារី' },
  { mmdd: '04-14', name: 'ពិធីបុណ្យចូលឆ្នាំថ្មីប្រពៃណីជាតិ', shortName: 'ចូលឆ្នាំខ្មែរ' },
  { mmdd: '04-15', name: 'ពិធីបុណ្យចូលឆ្នាំថ្មីប្រពៃណីជាតិ', shortName: 'ចូលឆ្នាំខ្មែរ' },
  { mmdd: '04-16', name: 'ពិធីបុណ្យចូលឆ្នាំថ្មីប្រពៃណីជាតិ', shortName: 'ចូលឆ្នាំខ្មែរ' },
  { mmdd: '05-01', name: 'ទិវាពលកម្មអន្តរជាតិ', shortName: 'ពលកម្ម' },
  {
    mmdd: '05-14',
    name: 'ព្រះរាជពិធីបុណ្យចម្រើនព្រះជន្ម ព្រះមហាក្សត្រ',
    shortName: 'ចម្រើនព្រះជន្មព្រះមហាក្សត្រ',
  },
  {
    mmdd: '06-18',
    name: 'ព្រះរាជពិធីបុណ្យចម្រើនព្រះជន្ម ព្រះវររាជមាតាជាតិខ្មែរ',
    shortName: 'ចម្រើនព្រះជន្មព្រះមាតាជាតិ',
  },
  { mmdd: '09-24', name: 'ទិវាប្រកាសរដ្ឋធម្មនុញ្ញ', shortName: 'រដ្ឋធម្មនុញ្ញ' },
  {
    mmdd: '10-15',
    name: 'ទិវាគោរពព្រះវិញ្ញាណក្ខន្ធ ព្រះបរមរតនកោដ្ឋ',
    shortName: 'ព្រះបរមរតនកោដ្ឋ',
  },
  {
    mmdd: '10-29',
    name: 'ព្រះរាជពិធីគ្រងព្រះបរមរាជសម្បត្តិ',
    shortName: 'គ្រងរាជសម្បត្តិ',
  },
  { mmdd: '11-09', name: 'ពិធីបុណ្យឯករាជ្យជាតិ', shortName: 'ឯករាជ្យជាតិ' },
  { mmdd: '12-29', name: 'ទិវាសន្តិភាពនៅកម្ពុជា', shortName: 'ទិវាសន្តិភាព' },
];

const OFFICIAL_LUNAR_HOLIDAYS_BY_YEAR: Record<
  number,
  { subDecreeRef: string; items: LunarHolidayDef[] }
> = {
  2025: {
    subDecreeRef: 'អនុក្រឹត្យលេខ ២០៤ អនក្រ.បក',
    items: [
      { date: '2025-05-11', name: 'ពិធីបុណ្យវិសាខបូជា', shortName: 'វិសាខបូជា' },
      { date: '2025-05-15', name: 'ព្រះរាជពិធីច្រត់ព្រះនង្គ័ល', shortName: 'ច្រត់ព្រះនង្គ័ល' },
      { date: '2025-09-21', name: 'ពិធីបុណ្យភ្ជុំបិណ្ឌ', shortName: 'ភ្ជុំបិណ្ឌ' },
      { date: '2025-09-22', name: 'ពិធីបុណ្យភ្ជុំបិណ្ឌ', shortName: 'ភ្ជុំបិណ្ឌ' },
      { date: '2025-09-23', name: 'ពិធីបុណ្យភ្ជុំបិណ្ឌ', shortName: 'ភ្ជុំបិណ្ឌ' },
      {
        date: '2025-11-04',
        name: 'ព្រះរាជពិធីបុណ្យអុំទូក បណ្ដែតប្រទីប សំពះព្រះខែ អកអំបុក',
        shortName: 'អុំទូក',
      },
      {
        date: '2025-11-05',
        name: 'ព្រះរាជពិធីបុណ្យអុំទូក បណ្ដែតប្រទីប សំពះព្រះខែ អកអំបុក',
        shortName: 'អុំទូក',
      },
      {
        date: '2025-11-06',
        name: 'ព្រះរាជពិធីបុណ្យអុំទូក បណ្ដែតប្រទីប សំពះព្រះខែ អកអំបុក',
        shortName: 'អុំទូក',
      },
    ],
  },
  2026: {
    subDecreeRef: 'អនុក្រឹត្យលេខ ១៦៧ អនក្រ.បក',
    items: [
      { date: '2026-05-01', name: 'ពិធីបុណ្យវិសាខបូជា', shortName: 'វិសាខបូជា' },
      { date: '2026-05-05', name: 'ព្រះរាជពិធីច្រត់ព្រះនង្គ័ល', shortName: 'ច្រត់ព្រះនង្គ័ល' },
      { date: '2026-10-10', name: 'ពិធីបុណ្យភ្ជុំបិណ្ឌ', shortName: 'ភ្ជុំបិណ្ឌ' },
      { date: '2026-10-11', name: 'ពិធីបុណ្យភ្ជុំបិណ្ឌ', shortName: 'ភ្ជុំបិណ្ឌ' },
      { date: '2026-10-12', name: 'ពិធីបុណ្យភ្ជុំបិណ្ឌ', shortName: 'ភ្ជុំបិណ្ឌ' },
      {
        date: '2026-11-23',
        name: 'ព្រះរាជពិធីបុណ្យអុំទូក បណ្ដែតប្រទីប សំពះព្រះខែ អកអំបុក',
        shortName: 'អុំទូក',
      },
      {
        date: '2026-11-24',
        name: 'ព្រះរាជពិធីបុណ្យអុំទូក បណ្ដែតប្រទីប សំពះព្រះខែ អកអំបុក',
        shortName: 'អុំទូក',
      },
      {
        date: '2026-11-25',
        name: 'ព្រះរាជពិធីបុណ្យអុំទូក បណ្ដែតប្រទីប សំពះព្រះខែ អកអំបុក',
        shortName: 'អុំទូក',
      },
    ],
  },
  2027: {
    subDecreeRef: 'អនុក្រឹត្យលេខ ១៩៨ អនក្រ.បក',
    items: [
      { date: '2027-05-20', name: 'ពិធីបុណ្យវិសាខបូជា', shortName: 'វិសាខបូជា' },
      { date: '2027-05-24', name: 'ព្រះរាជពិធីច្រត់ព្រះនង្គ័ល', shortName: 'ច្រត់ព្រះនង្គ័ល' },
      { date: '2027-09-29', name: 'ពិធីបុណ្យភ្ជុំបិណ្ឌ', shortName: 'ភ្ជុំបិណ្ឌ' },
      { date: '2027-09-30', name: 'ពិធីបុណ្យភ្ជុំបិណ្ឌ', shortName: 'ភ្ជុំបិណ្ឌ' },
      { date: '2027-10-01', name: 'ពិធីបុណ្យភ្ជុំបិណ្ឌ', shortName: 'ភ្ជុំបិណ្ឌ' },
      {
        date: '2027-11-12',
        name: 'ព្រះរាជពិធីបុណ្យអុំទូក បណ្ដែតប្រទីប សំពះព្រះខែ អកអំបុក',
        shortName: 'អុំទូក',
      },
      {
        date: '2027-11-13',
        name: 'ព្រះរាជពិធីបុណ្យអុំទូក បណ្ដែតប្រទីប សំពះព្រះខែ អកអំបុក',
        shortName: 'អុំទូក',
      },
      {
        date: '2027-11-14',
        name: 'ព្រះរាជពិធីបុណ្យអុំទូក បណ្ដែតប្រទីប សំពះព្រះខែ អកអំបុក',
        shortName: 'អុំទូក',
      },
    ],
  },
};

function buildHolidaysForYear(year: number): CambodiaHolidayItem[] {
  const lunarMeta = OFFICIAL_LUNAR_HOLIDAYS_BY_YEAR[year];
  const fixed: CambodiaHolidayItem[] = FIXED_HOLIDAYS.map((h) => ({
    date: `${year}-${h.mmdd}`,
    name: h.name,
    shortName: h.shortName,
    kind: 'fixed',
    subDecreeRef: lunarMeta?.subDecreeRef,
  }));
  const lunar: CambodiaHolidayItem[] = lunarMeta
    ? lunarMeta.items.map((h) => ({
        date: h.date,
        name: h.name,
        shortName: h.shortName,
        kind: 'lunar',
        subDecreeRef: lunarMeta.subDecreeRef,
      }))
    : [];
  return [...fixed, ...lunar].sort(
    (a, b) => a.date.localeCompare(b.date) || (a.kind === 'fixed' ? -1 : 1)
  );
}

export const CAMBODIA_PUBLIC_HOLIDAYS_BY_YEAR: Record<number, CambodiaHolidayItem[]> = {
  2025: buildHolidaysForYear(2025),
  2026: buildHolidaysForYear(2026),
  2027: buildHolidaysForYear(2027),
};

const YEAR_HOLIDAY_MAP_CACHE = new Map<number, Map<string, CambodiaHolidayItem[]>>();

function getYearHolidayMap(year: number): {
  map: Map<string, CambodiaHolidayItem[]>;
  hasOfficialLunarTable: boolean;
} {
  const hasOfficialLunarTable = Boolean(OFFICIAL_LUNAR_HOLIDAYS_BY_YEAR[year]);
  let map = YEAR_HOLIDAY_MAP_CACHE.get(year);
  if (!map) {
    map = new Map<string, CambodiaHolidayItem[]>();
    const list = CAMBODIA_PUBLIC_HOLIDAYS_BY_YEAR[year] || buildHolidaysForYear(year);
    for (const item of list) {
      const arr = map.get(item.date);
      if (arr) arr.push(item);
      else map.set(item.date, [item]);
    }
    YEAR_HOLIDAY_MAP_CACHE.set(year, map);
  }
  return { map, hasOfficialLunarTable };
}

/** Returns today's date in Cambodia timezone (ICT / UTC+7) as `YYYY-MM-DD`. */
export function getCambodiaTodayIso(nowMs: number = Date.now()): string {
  return new Date(nowMs + 7 * 3600_000).toISOString().slice(0, 10);
}

/** Safely parses a `YYYY-MM-DD` string into a local Date without UTC shifting. */
export function parseLocalIsoDate(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((iso || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(year, month - 1, day);
  if (
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return dt;
}

export function isSundayIsoDate(iso: string): boolean {
  const dt = parseLocalIsoDate(iso);
  return dt ? dt.getDay() === 0 : false;
}

export function hasOfficialLunarHolidaysForYear(year: number): boolean {
  return Boolean(OFFICIAL_LUNAR_HOLIDAYS_BY_YEAR[year]);
}

export function getLunarMissingNotice(year: number): string {
  return `មិនទាន់មានអនុក្រឹត្យថ្ងៃបុណ្យចន្ទគតិសម្រាប់ឆ្នាំ ${year}`;
}

export function getAttendanceDayOffInfo(iso: string): AttendanceDayOffInfo {
  const cleanIso = (iso || '').trim();
  const dt = parseLocalIsoDate(cleanIso);
  if (!dt) {
    return {
      iso: cleanIso,
      isDayOff: false,
      isSunday: false,
      isPublicHoliday: false,
      holidays: [],
      primaryLabel: '',
      badgeLabel: '',
      description: '',
      hasOfficialLunarTable: true,
    };
  }

  const year = dt.getFullYear();
  const isSunday = dt.getDay() === 0;
  const { map, hasOfficialLunarTable } = getYearHolidayMap(year);
  const holidays = map.get(cleanIso) ? [...map.get(cleanIso)!] : [];
  const isPublicHoliday = holidays.length > 0;
  const isDayOff = isSunday || isPublicHoliday;

  const holidayLabel = holidays.map((h) => h.name).join(' • ');

  let primaryLabel = '';
  let badgeLabel = '';
  if (isSunday && isPublicHoliday) {
    primaryLabel = `ថ្ងៃអាទិត្យ • ${holidayLabel}`;
    badgeLabel = 'អាទិត្យ + បុណ្យ';
  } else if (isPublicHoliday) {
    primaryLabel = holidayLabel;
    badgeLabel = holidays.length > 1 ? `បុណ្យជាតិ (${holidays.length})` : 'បុណ្យជាតិ';
  } else if (isSunday) {
    primaryLabel = 'ថ្ងៃអាទិត្យ (សម្រាកប្រចាំសប្តាហ៍)';
    badgeLabel = 'ថ្ងៃអាទិត្យ';
  }

  let description = '';
  if (isDayOff) {
    description = 'ថ្ងៃឈប់សម្រាក — មិនចាំបាច់ចុះវត្តមានទេ';
    if (!hasOfficialLunarTable) {
      description += ` • ${getLunarMissingNotice(year)}`;
    }
  } else if (!hasOfficialLunarTable) {
    description = getLunarMissingNotice(year);
  }

  return {
    iso: cleanIso,
    isDayOff,
    isSunday,
    isPublicHoliday,
    holidays,
    primaryLabel,
    badgeLabel,
    description,
    hasOfficialLunarTable,
  };
}

/** Returns all official public holiday dates inside a `YYYY-MM` month, sorted ascending. */
export function getHolidaysInMonth(yearMonth: string): MonthHolidayEntry[] {
  const match = /^(\d{4})-(\d{2})$/.exec((yearMonth || '').trim());
  if (!match) return [];
  const year = Number(match[1]);
  const monthPrefix = `${match[1]}-${match[2]}-`;
  const { map, hasOfficialLunarTable } = getYearHolidayMap(year);
  const entries: MonthHolidayEntry[] = [];
  for (const [iso, holidays] of map.entries()) {
    if (!iso.startsWith(monthPrefix)) continue;
    const dayNum = Number(iso.slice(8, 10));
    entries.push({
      iso,
      dayNum,
      holidays: [...holidays],
      label: holidays.map((h) => h.name).join(' • '),
      shortLabel: holidays.map((h) => h.shortName).join(' • '),
      isSunday: isSundayIsoDate(iso),
      hasOfficialLunarTable,
    });
  }
  return entries.sort((a, b) => a.iso.localeCompare(b.iso));
}

/** Returns upcoming public holiday dates starting from `fromIso` (inclusive). */
export function getUpcomingHolidays(
  fromIso: string,
  limit = 5
): MonthHolidayEntry[] {
  const dt = parseLocalIsoDate(fromIso);
  if (!dt || limit <= 0) return [];
  const startYear = dt.getFullYear();
  const collected: MonthHolidayEntry[] = [];
  for (let y = startYear; y <= startYear + 1; y++) {
    const { map, hasOfficialLunarTable } = getYearHolidayMap(y);
    const dates = Array.from(map.keys()).sort();
    for (const iso of dates) {
      if (iso < fromIso) continue;
      const holidays = map.get(iso) || [];
      collected.push({
        iso,
        dayNum: Number(iso.slice(8, 10)),
        holidays: [...holidays],
        label: holidays.map((h) => h.name).join(' • '),
        shortLabel: holidays.map((h) => h.shortName).join(' • '),
        isSunday: isSundayIsoDate(iso),
        hasOfficialLunarTable,
      });
      if (collected.length >= limit) return collected;
    }
  }
  return collected;
}
