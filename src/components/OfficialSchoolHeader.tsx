import React from 'react';
import { SchoolSettings } from '../types';

interface HeaderProps {
  settings: SchoolSettings;
  title: string;
  subtitle?: string;
}

export const OfficialSchoolHeader: React.FC<HeaderProps> = ({
  settings,
  title,
  subtitle,
}) => {
  return (
    <div className="mb-5 text-slate-900">
      <div className="grid grid-cols-2 items-start gap-4">
        <div className="text-left text-xs sm:text-sm leading-relaxed">
          <p className="font-semibold">{settings.departmentName || 'មន្ទីរអប់រំ យុវជន និងកីឡា'}</p>
          {settings.departmentLine2?.trim() && (
            <p className="font-semibold">{settings.departmentLine2.trim()}</p>
          )}
          <p className="font-bold text-indigo-950">{settings.schoolName || 'ឈ្មោះសាលារៀន'}</p>
          <p className="text-slate-600">ឆ្នាំសិក្សា៖ {settings.academicYear || '—'}</p>
        </div>
        <div className="text-center">
          <p className="font-moul text-sm sm:text-base text-indigo-950">
            ព្រះរាជាណាចក្រកម្ពុជា
          </p>
          <p className="font-moul text-xs sm:text-sm text-indigo-900 mt-0.5">
            ជាតិ សាសនា ព្រះមហាក្សត្រ
          </p>
          <div className="mx-auto mt-1 flex items-center justify-center gap-1 text-amber-600">
            <span data-ks-keep-bg="true" className="h-[1.5px] w-10 bg-amber-500 inline-block" />
            <span className="text-xs">❖</span>
            <span data-ks-keep-bg="true" className="h-[1.5px] w-10 bg-amber-500 inline-block" />
          </div>
        </div>
      </div>

      <div className="mt-4 text-center">
        <h2 className="font-moul text-base sm:text-lg text-slate-900">{title}</h2>
        {subtitle && (
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5 font-medium">{subtitle}</p>
        )}
      </div>
    </div>
  );
};

interface FooterProps {
  settings: SchoolSettings;
  homeroomTeacher?: string;
}

export const OfficialSignatureFooter: React.FC<FooterProps> = ({
  settings,
  homeroomTeacher,
}) => {
  const todayStr = new Date().toLocaleDateString('km-KH', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="mt-8 grid grid-cols-2 gap-6 text-xs sm:text-sm text-slate-800 break-inside-avoid">
      <div className="text-center">
        <p className="font-medium">បានឃើញ និងឯកភាព</p>
        <p className="font-moul text-xs sm:text-sm mt-1">នាយកសាលា</p>
        <div className="h-16" />
        <p className="font-bold">{settings.principalName || '........................'}</p>
      </div>
      <div className="text-center">
        <p className="text-slate-600">
          ធ្វើនៅ {settings.provinceOrCity || '................'}, ថ្ងៃទី {todayStr}
        </p>
        <p className="font-moul text-xs sm:text-sm mt-1">គ្រូបន្ទុកថ្នាក់</p>
        <div className="h-16" />
        <p className="font-bold">{homeroomTeacher || settings.teacherName || '........................'}</p>
      </div>
    </div>
  );
};
