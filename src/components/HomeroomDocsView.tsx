import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Plus,
  Printer,
  Save,
  Shuffle,
  SlidersHorizontal,
  Trash2,
  Users,
} from 'lucide-react';
import {
  AppDatabase,
  Classroom,
  HomeroomNarrativeReport,
  Student,
} from '../types';
import { composeKhmerLocation } from '../utils/constants';
import { OfficialSchoolHeader, OfficialSignatureFooter } from './OfficialSchoolHeader';
import {
  OfficialPrintFooter,
  OfficialPrintHeader,
  resolveTeacherContact,
} from './OfficialPrintFrame';
import { GlobalPrintModal } from './GlobalPrintModal';
import { PrintLiveDataField } from '../utils/printConfig';

export type HomeroomDocKey =
  | 'student_list'
  | 'cleaning_roster'
  | 'class_structure'
  | 'inventory'
  | 'ssc_committee'
  | 'teacher_plan';

interface CleaningDayRow {
  day: string;
  leader: string;
  members: string;
  note: string;
}

interface StructureExtraRole {
  id: string;
  title: string;
  personName: string;
  note: string;
}

interface InventoryRow {
  id: string;
  name: string;
  qty: number;
  unit: string;
  good: number;
  broken: number;
  note: string;
}

interface SscMemberRow {
  id: string;
  name: string;
  gender: string;
  role: string;
  phone: string;
  note: string;
}

interface TeacherPlanRow {
  id: string;
  timeframe: string;
  activity: string;
  target: string;
  responsible: string;
  note: string;
}

const CLEANING_DAYS = ['ថ្ងៃចន្ទ', 'ថ្ងៃអង្គារ', 'ថ្ងៃពុធ', 'ថ្ងៃព្រហស្បតិ៍', 'ថ្ងៃសុក្រ', 'ថ្ងៃសៅរ៍'];

const DEFAULT_INVENTORY_ROWS: InventoryRow[] = [
  { id: 'inv_1', name: 'តុសិស្ស', qty: 0, unit: 'តុ', good: 0, broken: 0, note: '' },
  { id: 'inv_2', name: 'កៅអីសិស្ស', qty: 0, unit: 'កៅអី', good: 0, broken: 0, note: '' },
  { id: 'inv_3', name: 'តុគ្រូ', qty: 1, unit: 'តុ', good: 1, broken: 0, note: '' },
  { id: 'inv_4', name: 'កៅអីគ្រូ', qty: 1, unit: 'កៅអី', good: 1, broken: 0, note: '' },
  { id: 'inv_5', name: 'ក្ដារខៀន', qty: 1, unit: 'ផ្ទាំង', good: 1, broken: 0, note: '' },
  { id: 'inv_6', name: 'កង្ហារ', qty: 0, unit: 'គ្រឿង', good: 0, broken: 0, note: '' },
  { id: 'inv_7', name: 'អំពូលភ្លើង', qty: 0, unit: 'អំពូល', good: 0, broken: 0, note: '' },
  { id: 'inv_8', name: 'ធុងសំរាម', qty: 1, unit: 'ធុង', good: 1, broken: 0, note: '' },
];

const DEFAULT_STRUCTURE_ROLES: StructureExtraRole[] = [
  { id: 'sr_1', title: 'លេខាធិការ', personName: '', note: '' },
  { id: 'sr_2', title: 'ហិរញ្ញិក', personName: '', note: '' },
  { id: 'sr_3', title: 'ប្រធានក្រុមវិន័យ', personName: '', note: '' },
  { id: 'sr_4', title: 'ប្រធានក្រុមសិក្សា', personName: '', note: '' },
  { id: 'sr_5', title: 'ប្រធានក្រុមអនាម័យ', personName: '', note: '' },
];

const DEFAULT_SSC_ROWS: SscMemberRow[] = [
  { id: 'ssc_1', name: '', gender: 'ប្រុស', role: 'ប្រធាន គគស', phone: '', note: '' },
  { id: 'ssc_2', name: '', gender: 'ស្រី', role: 'អនុប្រធាន គគស', phone: '', note: '' },
  { id: 'ssc_3', name: '', gender: 'ប្រុស', role: 'សមាជិក / តំណាងអាណាព្យាបាល', phone: '', note: '' },
];

const DEFAULT_TEACHER_PLAN_ROWS: TeacherPlanRow[] = [
  {
    id: 'tp_1',
    timeframe: 'ដើមឆ្នាំ (តុលា)',
    activity: 'រៀបចំបញ្ជីរាយនាម រចនាសម្ព័ន្ធ ប្លង់តុ និងវេនសម្អាតថ្នាក់',
    target: 'រួចរាល់ 100% ក្នុងសប្ដាហ៍ទី ១',
    responsible: 'គ្រូបន្ទុកថ្នាក់ & ប្រធានថ្នាក់',
    note: '',
  },
  {
    id: 'tp_2',
    timeframe: 'ប្រចាំខែ',
    activity: 'ស្រង់វត្តមាន តាមដានសិស្សខ្សោយ និងចេញសៀវភៅតាមដាន',
    target: 'កាត់បន្ថយអវត្តមាន និងលើកកម្ពស់លទ្ធផល',
    responsible: 'គ្រូបន្ទុកថ្នាក់',
    note: '',
  },
  {
    id: 'tp_3',
    timeframe: 'ឆមាសទី ១',
    activity: 'ប្រជុំអាណាព្យាបាល និងបូកសរុបលទ្ធផលប្រឡងឆមាសទី ១',
    target: 'អាណាព្យាបាលចូលរួម > 80%',
    responsible: 'គ្រូបន្ទុកថ្នាក់ & គគស',
    note: '',
  },
  {
    id: 'tp_4',
    timeframe: 'ដំណាច់ឆ្នាំ',
    activity: 'បូកសរុបលទ្ធផលប្រចាំឆ្នាំ សៀវភៅសិក្ខាគារិក និងប្រគល់សារពើភ័ណ្ឌ',
    target: 'បិទបញ្ចប់ឆ្នាំសិក្សាបានរៀបរយ',
    responsible: 'គ្រូបន្ទុកថ្នាក់',
    note: '',
  },
];

export function getHomeroomDocId(classId: string, docKey: HomeroomDocKey): string {
  return `__doc_${classId}_${docKey}`;
}

export function isInternalHomeroomDocRecord(r: HomeroomNarrativeReport): boolean {
  return r.id.startsWith('__doc_');
}

function parseDocJson<T>(record: HomeroomNarrativeReport | undefined, fallback: T): T {
  if (!record?.generalSituation) return fallback;
  try {
    const parsed = JSON.parse(record.generalSituation);
    return parsed as T;
  } catch {
    return fallback;
  }
}

interface HomeroomDocsViewProps {
  docKey: HomeroomDocKey;
  db: AppDatabase;
  activeClass: Classroom;
  activeStudents: Student[];
  isReadOnlyViewer: boolean;
  canEdit?: boolean;
  directOpen?: boolean;
  onBackToHub?: () => void;
  onSaveHomeroomReport: (report: HomeroomNarrativeReport) => void;
  onNotify: (msg: string) => void;
}

export const HomeroomDocsView: React.FC<HomeroomDocsViewProps> = ({
  docKey,
  db,
  activeClass,
  activeStudents,
  isReadOnlyViewer,
  canEdit = true,
  directOpen = false,
  onBackToHub,
  onSaveHomeroomReport,
  onNotify,
}) => {
  const [showPhone, setShowPhone] = useState(true);
  const [showAddress, setShowAddress] = useState(false);
  const [printModalOpen, setPrintModalOpen] = useState(directOpen);

  useEffect(() => {
    if (directOpen) setPrintModalOpen(true);
  }, [directOpen, docKey]);

  const { teacherName: resolvedTeacherName, teacherPhone: resolvedTeacherPhone } = useMemo(
    () => resolveTeacherContact(db, activeClass),
    [db, activeClass]
  );

  const findRecord = (key: HomeroomDocKey) =>
    db.homeroomReports.find((r) => r.id === getHomeroomDocId(activeClass.id, key));

  const saveJsonDoc = (key: HomeroomDocKey, label: string, payload: unknown) => {
    onSaveHomeroomReport({
      id: getHomeroomDocId(activeClass.id, key),
      classId: activeClass.id,
      periodLabel: label,
      generalSituation: JSON.stringify(payload),
      disciplineSummary: '',
      parentMeetingsCount: 0,
      parentMeetingsNote: '',
      supportForWeakStudents: '',
      challenges: '',
      recommendations: '',
      updatedAt: new Date().toISOString(),
    });
    onNotify(`បានរក្សាទុក${label}រួចរាល់!`);
  };

  // Editable states synced with Cloud record per (classId, docKey)
  const cleaningRecord = findRecord('cleaning_roster');
  const [cleaningRows, setCleaningRows] = useState<CleaningDayRow[]>(() =>
    parseDocJson<CleaningDayRow[]>(
      cleaningRecord,
      CLEANING_DAYS.map((day) => ({ day, leader: '', members: '', note: '' }))
    )
  );
  useEffect(() => {
    setCleaningRows(
      parseDocJson<CleaningDayRow[]>(
        cleaningRecord,
        CLEANING_DAYS.map((day) => ({ day, leader: '', members: '', note: '' }))
      )
    );
  }, [activeClass.id, cleaningRecord?.updatedAt]);

  const structureRecord = findRecord('class_structure');
  const [structureRoles, setStructureRoles] = useState<StructureExtraRole[]>(() =>
    parseDocJson<StructureExtraRole[]>(structureRecord, DEFAULT_STRUCTURE_ROLES)
  );
  useEffect(() => {
    setStructureRoles(parseDocJson<StructureExtraRole[]>(structureRecord, DEFAULT_STRUCTURE_ROLES));
  }, [activeClass.id, structureRecord?.updatedAt]);

  const inventoryRecord = findRecord('inventory');
  const [inventoryRows, setInventoryRows] = useState<InventoryRow[]>(() =>
    parseDocJson<InventoryRow[]>(inventoryRecord, DEFAULT_INVENTORY_ROWS)
  );
  useEffect(() => {
    setInventoryRows(parseDocJson<InventoryRow[]>(inventoryRecord, DEFAULT_INVENTORY_ROWS));
  }, [activeClass.id, inventoryRecord?.updatedAt]);

  const sscRecord = findRecord('ssc_committee');
  const [sscRows, setSscRows] = useState<SscMemberRow[]>(() =>
    parseDocJson<SscMemberRow[]>(sscRecord, DEFAULT_SSC_ROWS)
  );
  useEffect(() => {
    setSscRows(parseDocJson<SscMemberRow[]>(sscRecord, DEFAULT_SSC_ROWS));
  }, [activeClass.id, sscRecord?.updatedAt]);

  const planRecord = findRecord('teacher_plan');
  const [planRows, setPlanRows] = useState<TeacherPlanRow[]>(() =>
    parseDocJson<TeacherPlanRow[]>(planRecord, DEFAULT_TEACHER_PLAN_ROWS)
  );
  useEffect(() => {
    setPlanRows(parseDocJson<TeacherPlanRow[]>(planRecord, DEFAULT_TEACHER_PLAN_ROWS));
  }, [activeClass.id, planRecord?.updatedAt]);

  const femaleCount = useMemo(
    () => activeStudents.filter((s) => s.gender === 'ស្រី').length,
    [activeStudents]
  );

  const leaderByPosition = useMemo(() => {
    const map = new Map<string, Student | undefined>();
    map.set(
      'ប្រធានថ្នាក់',
      activeStudents.find((s) => s.role === 'ប្រធានថ្នាក់')
    );
    map.set(
      'អនុប្រធានទី១',
      activeStudents.find((s) => s.role === 'អនុប្រធានទី១')
    );
    map.set(
      'អនុប្រធានទី២',
      activeStudents.find((s) => s.role === 'អនុប្រធានទី២')
    );
    return map;
  }, [activeStudents]);

  const handleAutoAssignCleaning = () => {
    if (activeStudents.length === 0) return;
    const buckets: Student[][] = CLEANING_DAYS.map(() => []);
    activeStudents.forEach((stu, idx) => {
      buckets[idx % CLEANING_DAYS.length].push(stu);
    });
    setCleaningRows(
      CLEANING_DAYS.map((day, idx) => {
        const list = buckets[idx];
        return {
          day,
          leader: list[0]?.fullNameKh || '',
          members: list.map((s) => s.fullNameKh).join(', '),
          note: `${list.length} នាក់`,
        };
      })
    );
    onNotify('បានចែកវេនសម្អាតស្វ័យប្រវត្តិ (សូមចុចរក្សាទុក)');
  };

  const renderToolbar = (title: string, onSave?: () => void, extra?: React.ReactNode) => (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-xs no-print">
      <div className="min-w-0">
        <p className="text-xs sm:text-sm font-extrabold text-slate-900 truncate">{title}</p>
        <p className="text-[11px] text-slate-500 truncate">
          ថ្នាក់ {activeClass.name} • ឆ្នាំសិក្សា {db.settings.academicYear}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {extra}
        {!isReadOnlyViewer && onSave && (
          <button
            type="button"
            onClick={onSave}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-emerald-700"
          >
            <Save className="h-3.5 w-3.5" />
            រក្សាទុក
          </button>
        )}
        <button
          type="button"
          onClick={() => setPrintModalOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-indigo-700"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <Printer className="h-3.5 w-3.5" />
          <span>កំណត់ & Print A4</span>
        </button>
      </div>
    </div>
  );

  const homeroomLiveData: PrintLiveDataField[] = useMemo(
    () => [
      { key: 'class_name', label: 'ឈ្មោះថ្នាក់', group: 'សាលា & ថ្នាក់', value: activeClass.name },
      { key: 'grade_level', label: 'កម្រិតថ្នាក់', group: 'សាលា & ថ្នាក់', value: activeClass.gradeLevel },
      { key: 'room_number', label: 'លេខបន្ទប់', group: 'សាលា & ថ្នាក់', value: activeClass.roomNumber || '—' },
      { key: 'total_students', label: 'សិស្សសរុប', group: 'ស្ថិតិ & លទ្ធផល', value: String(activeStudents.length) },
      { key: 'female_students', label: 'សិស្សស្រី', group: 'ស្ថិតិ & លទ្ធផល', value: String(femaleCount) },
      { key: 'male_students', label: 'សិស្សប្រុស', group: 'ស្ថិតិ & លទ្ធផល', value: String(Math.max(0, activeStudents.length - femaleCount)) },
    ],
    [activeClass, activeStudents.length, femaleCount]
  );

  const renderDocPrintModal = (spec: {
    title: string;
    subtitle: string;
    rowCount: number;
    defaultOrientation?: 'portrait' | 'landscape';
    renderBody: () => React.ReactNode;
  }) => (
    <GlobalPrintModal
      open={printModalOpen}
      onClose={() => {
        setPrintModalOpen(false);
        if (directOpen && onBackToHub) onBackToHub();
      }}
      settings={db.settings}
      scope={`homeroom_doc_${docKey}_${activeClass.id}`}
      docType={`homeroom_${docKey}`}
      canEdit={canEdit}
      backLabel={directOpen ? 'កាត' : undefined}
      headerExtra={
        !isReadOnlyViewer && docKey !== 'student_list' ? (
          <button
            type="button"
            onClick={() => setPrintModalOpen(false)}
            className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 h-7 text-[10.5px] font-extrabold text-indigo-800 hover:bg-indigo-100 whitespace-nowrap"
          >
            ✎ កែទិន្នន័យ
          </button>
        ) : undefined
      }
      rowCount={spec.rowCount}
      defaultTitle={spec.title}
      defaultSubtitle={spec.subtitle}
      defaultOrientation={spec.defaultOrientation || 'portrait'}
      defaultColumnMode="single"
      defaultVerticalHeaders={false}
      hideColumnMode
      liveData={homeroomLiveData}
      homeroomTeacher={resolvedTeacherName}
      teacherPhone={resolvedTeacherPhone}
      exportFileName={`${activeClass.name}-${docKey}`}
      renderContent={(cfg) => (
        <div className="ks-print-body-styled">
          <OfficialPrintHeader
            cfg={cfg}
            fallbackTitle={spec.title}
            fallbackSubtitle={spec.subtitle}
          />
          {spec.renderBody()}
          <OfficialPrintFooter
            cfg={cfg}
            fallbackTeacherName={resolvedTeacherName}
            fallbackTeacherPhone={resolvedTeacherPhone}
          />
        </div>
      )}
    />
  );

  // 1. បញ្ជីរាយនាមសិស្ស
  if (docKey === 'student_list') {
    const docTitle = `បញ្ជីរាយនាមសិស្ស ថ្នាក់ ${activeClass.name}`;
    const docSubtitle = `សិស្សសរុប ${activeStudents.length} នាក់ • ស្រី ${femaleCount} នាក់ • ប្រុស ${activeStudents.length - femaleCount} នាក់ • បន្ទប់ ${activeClass.roomNumber || '—'}`;
    const renderBody = (isPrintPreview: boolean) => (
      <div className={isPrintPreview ? '' : 'overflow-x-auto'}>
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-indigo-50 text-indigo-950">
              <th className="border border-slate-300 px-2 py-2 text-center w-10">ល.រ</th>
              <th className="border border-slate-300 px-2 py-2 text-center whitespace-nowrap">អត្តលេខ</th>
              <th className="border border-slate-300 px-2.5 py-2 text-left">គោត្តនាម និងនាម</th>
              <th className="border border-slate-300 px-2.5 py-2 text-left">អក្សរឡាតាំង</th>
              <th className="border border-slate-300 px-2 py-2 text-center">ភេទ</th>
              <th className="border border-slate-300 px-2 py-2 text-center whitespace-nowrap">ថ្ងៃខែឆ្នាំកំណើត</th>
              <th className="border border-slate-300 px-2 py-2 text-center">តួនាទី</th>
              {showPhone && (
                <th className="border border-slate-300 px-2 py-2 text-center whitespace-nowrap">
                  លេខទូរស័ព្ទ
                </th>
              )}
              {showAddress && (
                <th className="border border-slate-300 px-2.5 py-2 text-left min-w-[160px]">
                  អាសយដ្ឋានបច្ចុប្បន្ន
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {activeStudents.length === 0 ? (
              <tr>
                <td
                  colSpan={7 + (showPhone ? 1 : 0) + (showAddress ? 1 : 0)}
                  className="border border-slate-200 py-8 text-center text-slate-400"
                >
                  មិនទាន់មានសិស្សក្នុងថ្នាក់នេះទេ។
                </td>
              </tr>
            ) : (
              activeStudents.map((stu, idx) => (
                <tr key={stu.id} className={idx % 2 === 1 ? 'bg-slate-50/60' : ''}>
                  <td className="border border-slate-200 px-2 py-1.5 text-center">{idx + 1}</td>
                  <td className="border border-slate-200 px-2 py-1.5 text-center font-mono text-[11px]">
                    {stu.studentCode || '—'}
                  </td>
                  <td className="border border-slate-200 px-2.5 py-1.5 font-bold whitespace-nowrap">
                    {stu.fullNameKh}
                  </td>
                  <td className="border border-slate-200 px-2.5 py-1.5 text-slate-600 uppercase whitespace-nowrap text-[11px]">
                    {stu.fullNameEn || '—'}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-center">{stu.gender}</td>
                  <td className="border border-slate-200 px-2 py-1.5 text-center whitespace-nowrap">
                    {stu.dob || '—'}
                  </td>
                  <td className="border border-slate-200 px-2 py-1.5 text-center whitespace-nowrap text-[11px]">
                    {stu.role === 'សិស្សធម្មតា' ? 'សិស្ស' : stu.role}
                  </td>
                  {showPhone && (
                    <td className="border border-slate-200 px-2 py-1.5 text-center whitespace-nowrap">
                      {stu.studentPhone || stu.guardianPhone || '—'}
                    </td>
                  )}
                  {showAddress && (
                    <td className="border border-slate-200 px-2.5 py-1.5 text-[11px]">
                      {composeKhmerLocation(
                        stu.addrVillage,
                        stu.addrCommune,
                        stu.addrDistrict,
                        stu.addrProvince
                      ) ||
                        stu.address ||
                        '—'}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    );

    return (
      <div className="space-y-3">
        {renderToolbar(
          'បញ្ជីរាយនាមសិស្ស',
          undefined,
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showPhone}
                onChange={(e) => setShowPhone(e.target.checked)}
                className="accent-indigo-600 h-3.5 w-3.5"
              />
              ទូរស័ព្ទ
            </label>
            <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={showAddress}
                onChange={(e) => setShowAddress(e.target.checked)}
                className="accent-indigo-600 h-3.5 w-3.5"
              />
              ទីលំនៅ
            </label>
          </div>
        )}

        <div className="print-sheet rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-4">
          <OfficialSchoolHeader
            settings={db.settings}
            title={docTitle}
            subtitle={docSubtitle}
          />
          {renderBody(false)}
          <OfficialSignatureFooter
            settings={db.settings}
            homeroomTeacher={activeClass.homeroomTeacher}
          />
        </div>

        {renderDocPrintModal({
          title: docTitle,
          subtitle: docSubtitle,
          rowCount: activeStudents.length,
          defaultOrientation: showAddress ? 'landscape' : 'portrait',
          renderBody: () => renderBody(true),
        })}
      </div>
    );
  }

  // 2. វេនសម្អាត
  if (docKey === 'cleaning_roster') {
    const docTitle = `តារាងវេនសម្អាតថ្នាក់ ${activeClass.name}`;
    const docSubtitle = `សិស្សសរុប ${activeStudents.length} នាក់ • បន្ទប់ ${activeClass.roomNumber || '—'}`;
    const renderBody = (isPrintPreview: boolean) => {
      const readOnly = isReadOnlyViewer || isPrintPreview;
      return (
        <div className={isPrintPreview ? '' : 'overflow-x-auto'}>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-emerald-50 text-emerald-950">
                <th className="border border-slate-300 px-2.5 py-2 text-center w-28">ថ្ងៃ</th>
                <th className="border border-slate-300 px-2.5 py-2 text-left min-w-[140px]">ប្រធានវេន</th>
                <th className="border border-slate-300 px-2.5 py-2 text-left min-w-[240px]">សមាជិកក្រុមវេន</th>
                <th className="border border-slate-300 px-2.5 py-2 text-left w-28">សម្គាល់</th>
              </tr>
            </thead>
            <tbody>
              {cleaningRows.map((row, idx) => (
                <tr key={row.day}>
                  <td className="border border-slate-200 px-2.5 py-2 font-extrabold text-center bg-slate-50">
                    {row.day}
                  </td>
                  <td className="border border-slate-200 p-1.5">
                    {readOnly ? (
                      <span className="font-bold">{row.leader || '—'}</span>
                    ) : (
                      <input
                        type="text"
                        value={row.leader}
                        onChange={(e) =>
                          setCleaningRows((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, leader: e.target.value } : item
                            )
                          )
                        }
                        placeholder="ឈ្មោះប្រធានវេន"
                        className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-bold focus:border-indigo-400 focus:outline-none print:border-0 print:p-0"
                      />
                    )}
                  </td>
                  <td className="border border-slate-200 p-1.5">
                    {readOnly ? (
                      <p className="leading-relaxed whitespace-pre-wrap">{row.members || '—'}</p>
                    ) : (
                      <textarea
                        rows={2}
                        value={row.members}
                        onChange={(e) =>
                          setCleaningRows((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, members: e.target.value } : item
                            )
                          )
                        }
                        placeholder="សរសេរឈ្មោះសិស្ស (បំបែកដោយក្បៀស)"
                        className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs leading-relaxed focus:border-indigo-400 focus:outline-none print:border-0 print:p-0"
                      />
                    )}
                  </td>
                  <td className="border border-slate-200 p-1.5">
                    {readOnly ? (
                      <span>{row.note || '—'}</span>
                    ) : (
                      <input
                        type="text"
                        value={row.note}
                        onChange={(e) =>
                          setCleaningRows((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, note: e.target.value } : item
                            )
                          )
                        }
                        placeholder="សម្គាល់"
                        className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs focus:border-indigo-400 focus:outline-none print:border-0 print:p-0"
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    };

    return (
      <div className="space-y-3">
        {renderToolbar(
          'តារាងវេនសម្អាតប្រចាំសប្ដាហ៍',
          () => saveJsonDoc('cleaning_roster', 'វេនសម្អាត', cleaningRows),
          !isReadOnlyViewer && (
            <button
              type="button"
              onClick={handleAutoAssignCleaning}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-extrabold text-amber-900 hover:bg-amber-100"
            >
              <Shuffle className="h-3.5 w-3.5" />
              ចែកវេនស្វ័យប្រវត្តិ
            </button>
          )
        )}

        <div className="print-sheet rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-4">
          <OfficialSchoolHeader
            settings={db.settings}
            title={docTitle}
            subtitle={docSubtitle}
          />
          {renderBody(false)}
          <OfficialSignatureFooter
            settings={db.settings}
            homeroomTeacher={activeClass.homeroomTeacher}
          />
        </div>

        {renderDocPrintModal({
          title: docTitle,
          subtitle: docSubtitle,
          rowCount: cleaningRows.length,
          defaultOrientation: 'portrait',
          renderBody: () => renderBody(true),
        })}
      </div>
    );
  }

  // 3. រចនាសម្ព័ន្ធ
  if (docKey === 'class_structure') {
    const classLeader = leaderByPosition.get('ប្រធានថ្នាក់');
    const vice1 = leaderByPosition.get('អនុប្រធានទី១');
    const vice2 = leaderByPosition.get('អនុប្រធានទី២');
    const docTitle = `រចនាសម្ព័ន្ធគ្រប់គ្រងថ្នាក់ ${activeClass.name}`;
    const docSubtitle = `ឆ្នាំសិក្សា ${db.settings.academicYear} • សិស្សសរុប ${activeStudents.length} នាក់ (ស្រី ${femaleCount} នាក់)`;

    const renderBody = (isPrintPreview: boolean) => {
      const readOnly = isReadOnlyViewer || isPrintPreview;
      return (
        <div className="space-y-5">
          {/* Top Level: Homeroom Teacher */}
          <div className="flex flex-col items-center space-y-3">
            <div className="w-full max-w-xs rounded-2xl border-2 border-indigo-600 bg-indigo-50 p-3.5 text-center shadow-xs">
              <p className="text-[11px] font-bold text-indigo-700">គ្រូទទួលបន្ទុកថ្នាក់</p>
              <p className="text-sm sm:text-base font-extrabold text-indigo-950 mt-0.5">
                {activeClass.homeroomTeacher || '— មិនទាន់កំណត់ —'}
              </p>
            </div>

            <div data-ks-keep-bg="true" className="h-5 w-0.5 bg-indigo-300" />

            {/* Second Level: Class Leader */}
            <div className="w-full max-w-xs rounded-2xl border-2 border-amber-500 bg-amber-50 p-3 text-center">
              <p className="text-[11px] font-bold text-amber-800">ប្រធានថ្នាក់</p>
              <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                {classLeader?.fullNameKh || '— មិនទាន់ចាត់តាំង —'}
              </p>
            </div>

            <div data-ks-keep-bg="true" className="h-4 w-0.5 bg-amber-300" />

            {/* Third Level: Vice Leaders */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-xl">
              <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-3 text-center">
                <p className="text-[11px] font-bold text-emerald-800">អនុប្រធានទី ១</p>
                <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                  {vice1?.fullNameKh || '— មិនទាន់ចាត់តាំង —'}
                </p>
              </div>
              <div className="rounded-2xl border border-sky-300 bg-sky-50 p-3 text-center">
                <p className="text-[11px] font-bold text-sky-800">អនុប្រធានទី ២</p>
                <p className="text-sm font-extrabold text-slate-900 mt-0.5">
                  {vice2?.fullNameKh || '— មិនទាន់ចាត់តាំង —'}
                </p>
              </div>
            </div>
          </div>

          {/* Extra editable roles */}
          <div className="space-y-2 pt-2 border-t border-slate-200">
            <h4 className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
              <Users className="h-4 w-4 text-indigo-600" />
              តួនាទីគាំទ្រ និងក្រុមការងារក្នុងថ្នាក់
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {structureRoles.map((role, idx) => (
                <div
                  key={role.id}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    {readOnly ? (
                      <p className="text-[11px] font-extrabold text-indigo-800">{role.title}</p>
                    ) : (
                      <input
                        type="text"
                        value={role.title}
                        onChange={(e) =>
                          setStructureRoles((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, title: e.target.value } : item
                            )
                          )
                        }
                        placeholder="តួនាទី"
                        className="flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-extrabold text-indigo-900 print:border-0 print:bg-transparent print:p-0"
                      />
                    )}
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() =>
                          setStructureRoles((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-slate-400 hover:text-rose-600 p-0.5 no-print"
                        aria-label="លុបតួនាទី"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {readOnly ? (
                    <p className="text-xs font-bold text-slate-900">{role.personName || '—'}</p>
                  ) : (
                    <input
                      type="text"
                      value={role.personName}
                      onChange={(e) =>
                        setStructureRoles((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, personName: e.target.value } : item
                          )
                        )
                      }
                      placeholder="ឈ្មោះសិស្សទទួលបន្ទុក"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold print:border-0 print:bg-transparent print:p-0"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    };

    return (
      <div className="space-y-3">
        {renderToolbar(
          'រចនាសម្ព័ន្ធថ្នាក់រៀន',
          () => saveJsonDoc('class_structure', 'រចនាសម្ព័ន្ធ', structureRoles),
          !isReadOnlyViewer && (
            <button
              type="button"
              onClick={() =>
                setStructureRoles((prev) => [
                  ...prev,
                  { id: `sr_${Date.now()}`, title: '', personName: '', note: '' },
                ])
              }
              className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-extrabold text-indigo-800 hover:bg-indigo-100"
            >
              <Plus className="h-3.5 w-3.5" />
              បន្ថែមតួនាទី
            </button>
          )
        )}

        <div className="print-sheet rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-5">
          <OfficialSchoolHeader
            settings={db.settings}
            title={docTitle}
            subtitle={docSubtitle}
          />
          {renderBody(false)}
          <OfficialSignatureFooter
            settings={db.settings}
            homeroomTeacher={activeClass.homeroomTeacher}
          />
        </div>

        {renderDocPrintModal({
          title: docTitle,
          subtitle: docSubtitle,
          rowCount: structureRoles.length + 4,
          defaultOrientation: 'portrait',
          renderBody: () => renderBody(true),
        })}
      </div>
    );
  }

  // 4. បញ្ជីសារពើភ័ណ្ឌ
  if (docKey === 'inventory') {
    const totalQty = inventoryRows.reduce((s, r) => s + (Number(r.qty) || 0), 0);
    const totalGood = inventoryRows.reduce((s, r) => s + (Number(r.good) || 0), 0);
    const totalBroken = inventoryRows.reduce((s, r) => s + (Number(r.broken) || 0), 0);
    const docTitle = `បញ្ជីសារពើភ័ណ្ឌ ថ្នាក់ ${activeClass.name}`;
    const docSubtitle = `បន្ទប់ ${activeClass.roomNumber || '—'} • ឆ្នាំសិក្សា ${db.settings.academicYear}`;

    const renderBody = (isPrintPreview: boolean) => {
      const readOnly = isReadOnlyViewer || isPrintPreview;
      return (
        <div className={isPrintPreview ? '' : 'overflow-x-auto'}>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-900">
                <th className="border border-slate-300 px-2 py-2 text-center w-10">ល.រ</th>
                <th className="border border-slate-300 px-2.5 py-2 text-left min-w-[150px]">
                  ឈ្មោះសម្ភារៈ
                </th>
                <th className="border border-slate-300 px-2 py-2 text-center w-16">ចំនួន</th>
                <th className="border border-slate-300 px-2 py-2 text-center w-20">ឯកតា</th>
                <th className="border border-slate-300 px-2 py-2 text-center w-16">ល្អ</th>
                <th className="border border-slate-300 px-2 py-2 text-center w-16">ខូច</th>
                <th className="border border-slate-300 px-2.5 py-2 text-left min-w-[120px]">
                  សម្គាល់
                </th>
                {!readOnly && (
                  <th className="border border-slate-300 px-2 py-2 text-center w-10 no-print" />
                )}
              </tr>
            </thead>
            <tbody>
              {inventoryRows.map((row, idx) => (
                <tr key={row.id}>
                  <td className="border border-slate-200 px-2 py-1.5 text-center">{idx + 1}</td>
                  <td className="border border-slate-200 p-1">
                    {readOnly ? (
                      <span className="font-bold px-1">{row.name || '—'}</span>
                    ) : (
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) =>
                          setInventoryRows((prev) =>
                            prev.map((it, i) =>
                              i === idx ? { ...it, name: e.target.value } : it
                            )
                          )
                        }
                        className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold print:border-0 print:p-0"
                      />
                    )}
                  </td>
                  <td className="border border-slate-200 p-1 text-center">
                    {readOnly ? (
                      <span>{row.qty}</span>
                    ) : (
                      <input
                        type="number"
                        min={0}
                        value={row.qty}
                        onChange={(e) =>
                          setInventoryRows((prev) =>
                            prev.map((it, i) =>
                              i === idx
                                ? { ...it, qty: Math.max(0, Number(e.target.value) || 0) }
                                : it
                            )
                          )
                        }
                        className="w-14 rounded-lg border border-slate-200 px-1 py-1 text-center text-xs font-bold print:border-0 print:p-0"
                      />
                    )}
                  </td>
                  <td className="border border-slate-200 p-1 text-center">
                    {readOnly ? (
                      <span>{row.unit || '—'}</span>
                    ) : (
                      <input
                        type="text"
                        value={row.unit}
                        onChange={(e) =>
                          setInventoryRows((prev) =>
                            prev.map((it, i) =>
                              i === idx ? { ...it, unit: e.target.value } : it
                            )
                          )
                        }
                        className="w-16 rounded-lg border border-slate-200 px-1 py-1 text-center text-xs print:border-0 print:p-0"
                      />
                    )}
                  </td>
                  <td className="border border-slate-200 p-1 text-center">
                    {readOnly ? (
                      <span className="text-emerald-700 font-bold">{row.good}</span>
                    ) : (
                      <input
                        type="number"
                        min={0}
                        value={row.good}
                        onChange={(e) =>
                          setInventoryRows((prev) =>
                            prev.map((it, i) =>
                              i === idx
                                ? { ...it, good: Math.max(0, Number(e.target.value) || 0) }
                                : it
                            )
                          )
                        }
                        className="w-14 rounded-lg border border-slate-200 px-1 py-1 text-center text-xs font-bold text-emerald-700 print:border-0 print:p-0"
                      />
                    )}
                  </td>
                  <td className="border border-slate-200 p-1 text-center">
                    {readOnly ? (
                      <span className="text-rose-700 font-bold">{row.broken}</span>
                    ) : (
                      <input
                        type="number"
                        min={0}
                        value={row.broken}
                        onChange={(e) =>
                          setInventoryRows((prev) =>
                            prev.map((it, i) =>
                              i === idx
                                ? { ...it, broken: Math.max(0, Number(e.target.value) || 0) }
                                : it
                            )
                          )
                        }
                        className="w-14 rounded-lg border border-slate-200 px-1 py-1 text-center text-xs font-bold text-rose-700 print:border-0 print:p-0"
                      />
                    )}
                  </td>
                  <td className="border border-slate-200 p-1">
                    {readOnly ? (
                      <span>{row.note || '—'}</span>
                    ) : (
                      <input
                        type="text"
                        value={row.note}
                        onChange={(e) =>
                          setInventoryRows((prev) =>
                            prev.map((it, i) =>
                              i === idx ? { ...it, note: e.target.value } : it
                            )
                          )
                        }
                        className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs print:border-0 print:p-0"
                      />
                    )}
                  </td>
                  {!readOnly && (
                    <td className="border border-slate-200 p-1 text-center no-print">
                      <button
                        type="button"
                        onClick={() =>
                          setInventoryRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-slate-400 hover:text-rose-600 p-1"
                        aria-label="លុបជួរ"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              <tr className="bg-slate-50 font-extrabold">
                <td colSpan={2} className="border border-slate-300 px-2.5 py-2 text-right">
                  សរុប
                </td>
                <td className="border border-slate-300 px-2 py-2 text-center">{totalQty}</td>
                <td className="border border-slate-300 px-2 py-2 text-center">—</td>
                <td className="border border-slate-300 px-2 py-2 text-center text-emerald-700">
                  {totalGood}
                </td>
                <td className="border border-slate-300 px-2 py-2 text-center text-rose-700">
                  {totalBroken}
                </td>
                <td
                  colSpan={readOnly ? 1 : 2}
                  className="border border-slate-300 px-2 py-2"
                />
              </tr>
            </tbody>
          </table>
        </div>
      );
    };

    return (
      <div className="space-y-3">
        {renderToolbar(
          'បញ្ជីសារពើភ័ណ្ឌសម្ភារៈក្នុងថ្នាក់',
          () => saveJsonDoc('inventory', 'បញ្ជីសារពើភ័ណ្ឌ', inventoryRows),
          !isReadOnlyViewer && (
            <button
              type="button"
              onClick={() =>
                setInventoryRows((prev) => [
                  ...prev,
                  {
                    id: `inv_${Date.now()}`,
                    name: '',
                    qty: 1,
                    unit: 'គ្រឿង',
                    good: 1,
                    broken: 0,
                    note: '',
                  },
                ])
              }
              className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-extrabold text-indigo-800 hover:bg-indigo-100"
            >
              <Plus className="h-3.5 w-3.5" />
              បន្ថែមសម្ភារៈ
            </button>
          )
        )}

        <div className="print-sheet rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-4">
          <OfficialSchoolHeader
            settings={db.settings}
            title={docTitle}
            subtitle={docSubtitle}
          />
          {renderBody(false)}
          <OfficialSignatureFooter
            settings={db.settings}
            homeroomTeacher={activeClass.homeroomTeacher}
          />
        </div>

        {renderDocPrintModal({
          title: docTitle,
          subtitle: docSubtitle,
          rowCount: inventoryRows.length,
          defaultOrientation: 'portrait',
          renderBody: () => renderBody(true),
        })}
      </div>
    );
  }

  // 5. គគស
  if (docKey === 'ssc_committee') {
    const docTitle = `បញ្ជីសមាជិក គគស ថ្នាក់ ${activeClass.name}`;
    const docSubtitle = `ឆ្នាំសិក្សា ${db.settings.academicYear}`;

    const renderBody = (isPrintPreview: boolean) => {
      const readOnly = isReadOnlyViewer || isPrintPreview;
      return (
        <div className={isPrintPreview ? '' : 'overflow-x-auto'}>
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-indigo-50 text-indigo-950">
                <th className="border border-slate-300 px-2 py-2 text-center w-10">ល.រ</th>
                <th className="border border-slate-300 px-2.5 py-2 text-left min-w-[150px]">
                  គោត្តនាម និងនាម
                </th>
                <th className="border border-slate-300 px-2 py-2 text-center w-20">ភេទ</th>
                <th className="border border-slate-300 px-2.5 py-2 text-left min-w-[160px]">
                  តួនាទី / ភារកិច្ច
                </th>
                <th className="border border-slate-300 px-2 py-2 text-center min-w-[110px]">
                  លេខទូរស័ព្ទ
                </th>
                <th className="border border-slate-300 px-2.5 py-2 text-left min-w-[120px]">
                  សម្គាល់
                </th>
                {!readOnly && (
                  <th className="border border-slate-300 px-2 py-2 w-10 no-print" />
                )}
              </tr>
            </thead>
            <tbody>
              {sscRows.map((row, idx) => (
                <tr key={row.id}>
                  <td className="border border-slate-200 px-2 py-1.5 text-center">{idx + 1}</td>
                  <td className="border border-slate-200 p-1">
                    {readOnly ? (
                      <span className="font-bold px-1">{row.name || '—'}</span>
                    ) : (
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) =>
                          setSscRows((prev) =>
                            prev.map((it, i) =>
                              i === idx ? { ...it, name: e.target.value } : it
                            )
                          )
                        }
                        placeholder="ឈ្មោះសមាជិក"
                        className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold print:border-0 print:p-0"
                      />
                    )}
                  </td>
                  <td className="border border-slate-200 p-1 text-center">
                    {readOnly ? (
                      <span>{row.gender}</span>
                    ) : (
                      <select
                        value={row.gender}
                        onChange={(e) =>
                          setSscRows((prev) =>
                            prev.map((it, i) =>
                              i === idx ? { ...it, gender: e.target.value } : it
                            )
                          )
                        }
                        className="w-full rounded-lg border border-slate-200 px-1 py-1 text-xs print:border-0 print:p-0"
                      >
                        <option value="ប្រុស">ប្រុស</option>
                        <option value="ស្រី">ស្រី</option>
                      </select>
                    )}
                  </td>
                  <td className="border border-slate-200 p-1">
                    {readOnly ? (
                      <span>{row.role || '—'}</span>
                    ) : (
                      <input
                        type="text"
                        value={row.role}
                        onChange={(e) =>
                          setSscRows((prev) =>
                            prev.map((it, i) =>
                              i === idx ? { ...it, role: e.target.value } : it
                            )
                          )
                        }
                        className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs print:border-0 print:p-0"
                      />
                    )}
                  </td>
                  <td className="border border-slate-200 p-1">
                    {readOnly ? (
                      <span className="block text-center">{row.phone || '—'}</span>
                    ) : (
                      <input
                        type="text"
                        value={row.phone}
                        onChange={(e) =>
                          setSscRows((prev) =>
                            prev.map((it, i) =>
                              i === idx ? { ...it, phone: e.target.value } : it
                            )
                          )
                        }
                        placeholder="0xx xxx xxx"
                        className="w-full rounded-lg border border-slate-200 px-2 py-1 text-center text-xs print:border-0 print:p-0"
                      />
                    )}
                  </td>
                  <td className="border border-slate-200 p-1">
                    {readOnly ? (
                      <span>{row.note || '—'}</span>
                    ) : (
                      <input
                        type="text"
                        value={row.note}
                        onChange={(e) =>
                          setSscRows((prev) =>
                            prev.map((it, i) =>
                              i === idx ? { ...it, note: e.target.value } : it
                            )
                          )
                        }
                        className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs print:border-0 print:p-0"
                      />
                    )}
                  </td>
                  {!readOnly && (
                    <td className="border border-slate-200 p-1 text-center no-print">
                      <button
                        type="button"
                        onClick={() => setSscRows((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-slate-400 hover:text-rose-600 p-1"
                        aria-label="លុបជួរ"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    };

    return (
      <div className="space-y-3">
        {renderToolbar(
          'គណៈកម្មការគ្រប់គ្រងសាលារៀន / គគស',
          () => saveJsonDoc('ssc_committee', 'គគស', sscRows),
          !isReadOnlyViewer && (
            <button
              type="button"
              onClick={() =>
                setSscRows((prev) => [
                  ...prev,
                  {
                    id: `ssc_${Date.now()}`,
                    name: '',
                    gender: 'ប្រុស',
                    role: 'សមាជិក គគស',
                    phone: '',
                    note: '',
                  },
                ])
              }
              className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-extrabold text-indigo-800 hover:bg-indigo-100"
            >
              <Plus className="h-3.5 w-3.5" />
              បន្ថែមសមាជិក
            </button>
          )
        )}

        <div className="print-sheet rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-4">
          <OfficialSchoolHeader
            settings={db.settings}
            title={docTitle}
            subtitle={docSubtitle}
          />
          {renderBody(false)}
          <OfficialSignatureFooter
            settings={db.settings}
            homeroomTeacher={activeClass.homeroomTeacher}
          />
        </div>

        {renderDocPrintModal({
          title: docTitle,
          subtitle: docSubtitle,
          rowCount: sscRows.length,
          defaultOrientation: 'portrait',
          renderBody: () => renderBody(true),
        })}
      </div>
    );
  }

  // 6. ផែនការគ្រូ
  const planTitle = `ផែនការការងារគ្រូបន្ទុកថ្នាក់ ${activeClass.name}`;
  const planSubtitle = `គ្រូបន្ទុកថ្នាក់៖ ${activeClass.homeroomTeacher || '—'} • ឆ្នាំសិក្សា ${db.settings.academicYear}`;

  const renderPlanBody = (isPrintPreview: boolean) => {
    const readOnly = isReadOnlyViewer || isPrintPreview;
    return (
      <div className={isPrintPreview ? '' : 'overflow-x-auto'}>
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-amber-50 text-amber-950">
              <th className="border border-slate-300 px-2 py-2 text-center w-10">ល.រ</th>
              <th className="border border-slate-300 px-2 py-2 text-left w-28">ពេលវេលា</th>
              <th className="border border-slate-300 px-2.5 py-2 text-left min-w-[200px]">
                សកម្មភាព / ការងារសំខាន់
              </th>
              <th className="border border-slate-300 px-2.5 py-2 text-left min-w-[150px]">
                លទ្ធផលរំពឹងទុក
              </th>
              <th className="border border-slate-300 px-2 py-2 text-left min-w-[120px]">
                អ្នកទទួលខុសត្រូវ
              </th>
              <th className="border border-slate-300 px-2 py-2 text-left w-24">សម្គាល់</th>
              {!readOnly && (
                <th className="border border-slate-300 px-2 py-2 w-10 no-print" />
              )}
            </tr>
          </thead>
          <tbody>
            {planRows.map((row, idx) => (
              <tr key={row.id}>
                <td className="border border-slate-200 px-2 py-1.5 text-center">{idx + 1}</td>
                <td className="border border-slate-200 p-1 align-top">
                  {readOnly ? (
                    <span className="font-bold">{row.timeframe || '—'}</span>
                  ) : (
                    <input
                      type="text"
                      value={row.timeframe}
                      onChange={(e) =>
                        setPlanRows((prev) =>
                          prev.map((it, i) =>
                            i === idx ? { ...it, timeframe: e.target.value } : it
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold print:border-0 print:p-0"
                    />
                  )}
                </td>
                <td className="border border-slate-200 p-1 align-top">
                  {readOnly ? (
                    <p className="leading-relaxed whitespace-pre-wrap">{row.activity || '—'}</p>
                  ) : (
                    <textarea
                      rows={2}
                      value={row.activity}
                      onChange={(e) =>
                        setPlanRows((prev) =>
                          prev.map((it, i) =>
                            i === idx ? { ...it, activity: e.target.value } : it
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs leading-relaxed print:border-0 print:p-0"
                    />
                  )}
                </td>
                <td className="border border-slate-200 p-1 align-top">
                  {readOnly ? (
                    <p className="leading-relaxed whitespace-pre-wrap">{row.target || '—'}</p>
                  ) : (
                    <textarea
                      rows={2}
                      value={row.target}
                      onChange={(e) =>
                        setPlanRows((prev) =>
                          prev.map((it, i) =>
                            i === idx ? { ...it, target: e.target.value } : it
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs leading-relaxed print:border-0 print:p-0"
                    />
                  )}
                </td>
                <td className="border border-slate-200 p-1 align-top">
                  {readOnly ? (
                    <span>{row.responsible || '—'}</span>
                  ) : (
                    <input
                      type="text"
                      value={row.responsible}
                      onChange={(e) =>
                        setPlanRows((prev) =>
                          prev.map((it, i) =>
                            i === idx ? { ...it, responsible: e.target.value } : it
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs print:border-0 print:p-0"
                    />
                  )}
                </td>
                <td className="border border-slate-200 p-1 align-top">
                  {readOnly ? (
                    <span>{row.note || '—'}</span>
                  ) : (
                    <input
                      type="text"
                      value={row.note}
                      onChange={(e) =>
                        setPlanRows((prev) =>
                          prev.map((it, i) =>
                            i === idx ? { ...it, note: e.target.value } : it
                          )
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs print:border-0 print:p-0"
                    />
                  )}
                </td>
                {!readOnly && (
                  <td className="border border-slate-200 p-1 text-center align-top no-print">
                    <button
                      type="button"
                      onClick={() => setPlanRows((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-rose-600 p-1"
                      aria-label="លុបជួរ"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {renderToolbar(
        'ផែនការការងារគ្រូបន្ទុកថ្នាក់ប្រចាំឆ្នាំ',
        () => saveJsonDoc('teacher_plan', 'ផែនការគ្រូ', planRows),
        !isReadOnlyViewer && (
          <button
            type="button"
            onClick={() =>
              setPlanRows((prev) => [
                ...prev,
                {
                  id: `tp_${Date.now()}`,
                  timeframe: '',
                  activity: '',
                  target: '',
                  responsible: 'គ្រូបន្ទុកថ្នាក់',
                  note: '',
                },
              ])
            }
            className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-extrabold text-indigo-800 hover:bg-indigo-100"
          >
            <Plus className="h-3.5 w-3.5" />
            បន្ថែមផែនការ
          </button>
        )
      )}

      <div className="print-sheet rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs space-y-4">
        <OfficialSchoolHeader
          settings={db.settings}
          title={planTitle}
          subtitle={planSubtitle}
        />
        {renderPlanBody(false)}
        <OfficialSignatureFooter
          settings={db.settings}
          homeroomTeacher={activeClass.homeroomTeacher}
        />
      </div>

      {!isReadOnlyViewer && (
        <div className="flex items-center gap-1.5 text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 no-print">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          <span>ចុច «រក្សាទុក» ដើម្បីរក្សាទុកចូល Supabase Cloud ប្រើរួមគ្នាលើកុំព្យូទ័រ និងទូរស័ព្ទ។</span>
        </div>
      )}

      {renderDocPrintModal({
        title: planTitle,
        subtitle: planSubtitle,
        rowCount: planRows.length,
        defaultOrientation: 'landscape',
        renderBody: () => renderPlanBody(true),
      })}
    </div>
  );
};
