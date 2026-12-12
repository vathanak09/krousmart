import React, { useEffect, useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import {
  getCommunes,
  getDistricts,
  getProvinces,
  loadVillages,
  Village,
} from '@sothikhorn/cambodia-gazetteer';
import { AppSelect, AppSelectOption } from './SystemControls';

interface CambodiaAddressValue {
  province: string;
  district: string;
  commune: string;
  village: string;
}

interface CambodiaAddressSelectorProps {
  title: string;
  variant?: 'indigo' | 'emerald';
  value: CambodiaAddressValue;
  onChange: (next: CambodiaAddressValue) => void;
  rightAction?: React.ReactNode;
}

function cleanKhPrefix(s: string): string {
  return (s || '')
    .replace(/^(រាជធានី|ខេត្ត|ក្រុង|ស្រុក|ខណ្ឌ|ឃុំ|សង្កាត់|ភូមិ)\s*/g, '')
    .trim();
}

function findMatchingByName<T extends { name: string; en_name: string }>(
  list: T[],
  inputName: string
): T | undefined {
  if (!inputName?.trim()) return undefined;
  const cleaned = cleanKhPrefix(inputName).toLowerCase();
  const raw = inputName.trim().toLowerCase();
  return list.find(
    (item) =>
      item.name.toLowerCase() === raw ||
      item.name.toLowerCase() === cleaned ||
      item.en_name.toLowerCase() === raw ||
      (cleaned.length >= 2 && item.name.toLowerCase().includes(cleaned))
  );
}

/**
 * Cascading Cambodia Administrative Location Picker:
 * Province (ខេត្ត/រាជធានី) -> District (ស្រុក/ក្រុង/ខណ្ឌ) -> Commune (ឃុំ/សង្កាត់) -> Village (ភូមិ)
 * Uses official NCDD Cambodia Gazetteer dataset (25 provinces, 210 districts, 1,652 communes, 14,570 villages)
 * rendered via our unified searchable AppSelect UI.
 */
export const CambodiaAddressSelector: React.FC<CambodiaAddressSelectorProps> = ({
  title,
  variant = 'indigo',
  value,
  onChange,
  rightAction,
}) => {
  const allProvinces = useMemo(() => getProvinces(), []);
  const selectedProvinceObj = useMemo(
    () => findMatchingByName(allProvinces, value.province),
    [allProvinces, value.province]
  );

  const districts = useMemo(
    () => (selectedProvinceObj ? getDistricts(selectedProvinceObj.code) : []),
    [selectedProvinceObj]
  );
  const selectedDistrictObj = useMemo(
    () => findMatchingByName(districts, value.district),
    [districts, value.district]
  );

  const communes = useMemo(
    () => (selectedDistrictObj ? getCommunes(selectedDistrictObj.code) : []),
    [selectedDistrictObj]
  );
  const selectedCommuneObj = useMemo(
    () => findMatchingByName(communes, value.commune),
    [communes, value.commune]
  );

  const [villages, setVillages] = useState<Village[]>([]);
  const [loadingVillages, setLoadingVillages] = useState(false);

  useEffect(() => {
    let active = true;
    if (!selectedCommuneObj) {
      setVillages([]);
      return;
    }
    setLoadingVillages(true);
    loadVillages(selectedCommuneObj.code)
      .then((list) => {
        if (active) setVillages(list);
      })
      .catch(() => {
        if (active) setVillages([]);
      })
      .finally(() => {
        if (active) setLoadingVillages(false);
      });
    return () => {
      active = false;
    };
  }, [selectedCommuneObj]);

  const provinceOptions: AppSelectOption[] = useMemo(
    () =>
      allProvinces.map((p) => ({
        value: p.name,
        label: p.name,
        subLabel: p.en_name,
      })),
    [allProvinces]
  );

  const districtOptions: AppSelectOption[] = useMemo(
    () =>
      districts.map((d) => ({
        value: d.name,
        label: d.name,
        subLabel: d.en_name,
      })),
    [districts]
  );

  const communeOptions: AppSelectOption[] = useMemo(
    () =>
      communes.map((c) => ({
        value: c.name,
        label: c.name,
        subLabel: c.en_name,
      })),
    [communes]
  );

  const villageOptions: AppSelectOption[] = useMemo(
    () =>
      villages.map((v) => ({
        value: v.name,
        label: v.name,
        subLabel: v.en_name,
      })),
    [villages]
  );

  const containerCls =
    variant === 'emerald'
      ? 'border-emerald-200/80 bg-emerald-50/35'
      : 'border-slate-200 bg-slate-50/60';
  const iconCls = variant === 'emerald' ? 'text-emerald-600' : 'text-indigo-600';

  return (
    <div className={`rounded-2xl border p-3 space-y-2 ${containerCls}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-extrabold text-slate-800 flex items-center gap-1.5">
          <MapPin className={`h-3.5 w-3.5 shrink-0 ${iconCls}`} />
          {title}
        </p>
        {rightAction}
      </div>

      {/* Cascading 4 Separate Fields: ខេត្ត -> ស្រុក/ក្រុង/ខណ្ឌ -> ឃុំ/សង្កាត់ -> ភូមិ */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
        <div className="min-w-0">
          <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
            ១. ខេត្ត / រាជធានី
          </label>
          <AppSelect
            value={selectedProvinceObj?.name || value.province}
            onChange={(prov) =>
              onChange({
                province: prov,
                district: '',
                commune: '',
                village: '',
              })
            }
            options={provinceOptions}
            title="ជ្រើសរើសខេត្ត / រាជធានី"
            placeholder="ជ្រើសខេត្ត..."
            searchable
            allowClear
            allowCustom
            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-900"
          />
        </div>

        <div className="min-w-0">
          <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
            ២. ស្រុក / ក្រុង / ខណ្ឌ
          </label>
          <AppSelect
            value={selectedDistrictObj?.name || value.district}
            onChange={(dist) =>
              onChange({
                ...value,
                province: selectedProvinceObj?.name || value.province,
                district: dist,
                commune: '',
                village: '',
              })
            }
            options={districtOptions}
            disabled={!value.province}
            title={`ជ្រើសស្រុក/ក្រុង/ខណ្ឌ (${value.province || ''})`}
            placeholder={value.province ? 'ជ្រើសស្រុក/ក្រុង...' : 'ជ្រើសខេត្តមុន'}
            searchable
            allowClear
            allowCustom
            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-900"
          />
        </div>

        <div className="min-w-0">
          <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
            ៣. ឃុំ / សង្កាត់
          </label>
          <AppSelect
            value={selectedCommuneObj?.name || value.commune}
            onChange={(comm) =>
              onChange({
                ...value,
                province: selectedProvinceObj?.name || value.province,
                district: selectedDistrictObj?.name || value.district,
                commune: comm,
                village: '',
              })
            }
            options={communeOptions}
            disabled={!value.district}
            title={`ជ្រើសឃុំ/សង្កាត់ (${value.district || ''})`}
            placeholder={value.district ? 'ជ្រើសឃុំ/សង្កាត់...' : 'ជ្រើសស្រុកមុន'}
            searchable
            allowClear
            allowCustom
            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-900"
          />
        </div>

        <div className="min-w-0">
          <label className="block text-[10px] font-bold text-slate-600 mb-0.5">
            ៤. ភូមិ {loadingVillages ? '(កំពុងទាញ...)' : ''}
          </label>
          <AppSelect
            value={value.village}
            onChange={(vill) =>
              onChange({
                ...value,
                province: selectedProvinceObj?.name || value.province,
                district: selectedDistrictObj?.name || value.district,
                commune: selectedCommuneObj?.name || value.commune,
                village: vill,
              })
            }
            options={villageOptions}
            disabled={!value.commune}
            title={`ជ្រើសភូមិ (${value.commune || ''})`}
            placeholder={
              !value.commune
                ? 'ជ្រើសឃុំមុន'
                : loadingVillages
                ? 'កំពុងផ្ទុកភូមិ...'
                : 'ជ្រើសភូមិ...'
            }
            searchable
            allowClear
            allowCustom
            className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-bold text-slate-900"
          />
        </div>
      </div>
    </div>
  );
};
