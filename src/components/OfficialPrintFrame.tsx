import React from 'react';
import { AppDatabase, Classroom } from '../types';
import { GlobalPrintConfig } from '../utils/printConfig';

export function resolveTeacherContact(
  db: AppDatabase,
  activeClass: Classroom
): { teacherName: string; teacherPhone: string } {
  const matched =
    db.teachers.find((t) => activeClass.homeroomTeacherId && t.id === activeClass.homeroomTeacherId) ||
    db.teachers.find((t) => activeClass.homeroomTeacher && t.fullName === activeClass.homeroomTeacher);
  return {
    teacherName: activeClass.homeroomTeacher || matched?.fullName || db.settings.teacherName || '',
    teacherPhone: matched?.phone || db.settings.teacherPhone || '',
  };
}

export const OfficialPrintHeader: React.FC<{
  cfg: GlobalPrintConfig;
  fallbackTitle: string;
  fallbackSubtitle?: string;
}> = ({ cfg, fallbackTitle, fallbackSubtitle }) => {
  const title = cfg.customTitle || fallbackTitle;
  const subtitle = cfg.customSubtitle || fallbackSubtitle || '';

  return (
    <div className="space-y-1.5 mb-3">
      <div className="flex flex-col-reverse sm:flex-row sm:items-start sm:justify-between gap-2">
        <div
          data-ks-region="dept"
          data-ks-region-label="ក្បាលស្ថាប័ន (ឆ្វេង)"
          className="text-left leading-relaxed"
          style={{
            fontFamily: `"Moul", "Battambang", serif`,
            fontSize: `max(8pt, calc(var(--kp-body-size, 9pt) * 0.95))`,
            color: '#000000',
          }}
        >
          {cfg.deptLine1 && <p>{cfg.deptLine1}</p>}
          {cfg.deptLine2 && <p>{cfg.deptLine2}</p>}
          {cfg.schoolLine3 && <p>{cfg.schoolLine3}</p>}
        </div>

        <div
          data-ks-region="motto"
          data-ks-region-label="បាវចនាជាតិ (ស្ដាំ)"
          className="text-center sm:min-w-[200px] leading-relaxed"
          style={{
            fontFamily: `"Moul", serif`,
            fontSize: `max(8.5pt, calc(var(--kp-body-size, 9pt) * 1.08))`,
            color: '#000000',
          }}
        >
          <p>{cfg.mottoLine1}</p>
          <p>{cfg.mottoLine2}</p>
        </div>
      </div>

      <div className="text-center pt-1">
        <p data-ks-region="title" data-ks-region-label="ចំណងជើង" className="ks-official-title">
          {title}
        </p>
        {subtitle && (
          <p
            data-ks-region="subtitle"
            data-ks-region-label="ចំណងជើងរង"
            className="font-bold mt-0.5"
            style={{
              fontFamily: `"Moul", "Kantumruy Pro", serif`,
              fontSize: `max(8.5pt, calc(var(--kp-body-size, 9pt) * 1.02))`,
              color: '#000000',
            }}
          >
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
};

export const OfficialPrintFooter: React.FC<{
  cfg: GlobalPrintConfig;
  fallbackTeacherName?: string;
  fallbackTeacherPhone?: string;
}> = ({ cfg, fallbackTeacherName = '', fallbackTeacherPhone = '' }) => {
  const bw = cfg.colorMode === 'bw';
  const teacherName = cfg.teacherNameOverride || fallbackTeacherName;
  const teacherPhone = cfg.teacherPhoneOverride || fallbackTeacherPhone;

  return (
    <div className="mt-4 pt-2 grid grid-cols-1 sm:grid-cols-2 gap-4 items-start break-inside-avoid">
      <div
        data-ks-region="footer_principal"
        data-ks-region-label="ហត្ថលេខានាយក"
        className="text-center space-y-0.5"
      >
        {cfg.showPrincipalDate && cfg.principalLunarDate && (
          <p className="text-slate-900 leading-snug">{cfg.principalLunarDate}</p>
        )}
        {cfg.showPrincipalDate && cfg.principalSolarDate && (
          <p className="text-slate-900 leading-snug">{cfg.principalSolarDate}</p>
        )}
        <p className="font-extrabold text-slate-900 pt-0.5" style={{ fontFamily: `"Moul", serif` }}>
          {cfg.principalApprovalLine || 'បានឃើញ និងឯកភាព'}
        </p>
        <p className="font-extrabold text-slate-900" style={{ fontFamily: `"Moul", serif` }}>
          {cfg.principalRoleLabel || 'នាយក'}
        </p>
        <div className="h-11" />
        {cfg.principalNameOverride && (
          <p className="font-bold text-slate-900">{cfg.principalNameOverride}</p>
        )}
      </div>

      <div
        data-ks-region="footer_teacher"
        data-ks-region-label="ហត្ថលេខាគ្រូបន្ទុក"
        className="text-center space-y-0.5"
      >
        {cfg.teacherLunarDate && (
          <p className="text-slate-900 leading-snug">{cfg.teacherLunarDate}</p>
        )}
        {cfg.teacherSolarDate && (
          <p className="text-slate-900 leading-snug">{cfg.teacherSolarDate}</p>
        )}
        <p
          className="font-bold pt-0.5"
          style={{
            fontFamily: `"Moul", serif`,
            color: bw ? '#000000' : '#b91c1c',
          }}
        >
          {cfg.teacherRoleLabel || 'គ្រូទទួលបន្ទុកថ្នាក់'}
        </p>
        <div className="h-11" />
        <p className="font-extrabold" style={{ color: bw ? '#000000' : '#1d4ed8' }}>
          {teacherName || '........................'}
        </p>
        {cfg.showTeacherPhone && teacherPhone && (
          <p className="font-extrabold" style={{ color: bw ? '#000000' : '#d97706' }}>
            លេខទូរស័ព្ទ ៖ {teacherPhone}
          </p>
        )}
      </div>
    </div>
  );
};
