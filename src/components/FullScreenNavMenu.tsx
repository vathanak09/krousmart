import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Eye,
  EyeOff,
  GraduationCap,
  Lock,
  LogOut,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { ActiveTab, NavMenuConfig } from '../types';
import {
  getDefaultNavMenuConfig,
  MOBILE_BOTTOM_TAB_SLOTS,
  normalizeNavMenuConfig,
} from '../utils/navMenuConfig';

export interface NavMenuItemDef {
  id: ActiveTab;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
}

interface FullScreenNavMenuProps {
  open: boolean;
  onClose: () => void;
  schoolName: string;
  academicYearLabel: string;
  isYearLocked: boolean;
  isStaffMode: boolean;
  roleDisplayName: string;
  roleLabel: string;
  roleBadgeClass: string;
  roleIcon: React.ReactNode;
  activeTab: ActiveTab;
  visibleItems: NavMenuItemDef[];
  hiddenItems: NavMenuItemDef[];
  orderedAllItems: NavMenuItemDef[];
  isPureAdmin: boolean;
  navMenuConfig?: NavMenuConfig;
  pendingAttendanceCount: number;
  isManager: boolean;
  hasCloudSession: boolean;
  accountLabel: string;
  onSelectTab: (tab: ActiveTab) => void;
  onUpdateNavMenu: (next: NavMenuConfig) => void;
  onOpenYearModal: () => void;
  onOpenRoleModal: () => void;
  onSignOut: () => void;
}

const TILE_ACCENTS: Record<ActiveTab, { iconBg: string; iconText: string; activeRing: string }> = {
  dashboard: {
    iconBg: 'bg-indigo-100',
    iconText: 'text-indigo-700',
    activeRing: 'ring-indigo-500 border-indigo-400 bg-indigo-50/70',
  },
  attendance: {
    iconBg: 'bg-emerald-100',
    iconText: 'text-emerald-700',
    activeRing: 'ring-emerald-500 border-emerald-400 bg-emerald-50/70',
  },
  students: {
    iconBg: 'bg-sky-100',
    iconText: 'text-sky-700',
    activeRing: 'ring-sky-500 border-sky-400 bg-sky-50/70',
  },
  seating: {
    iconBg: 'bg-violet-100',
    iconText: 'text-violet-700',
    activeRing: 'ring-violet-500 border-violet-400 bg-violet-50/70',
  },
  picker: {
    iconBg: 'bg-amber-100',
    iconText: 'text-amber-700',
    activeRing: 'ring-amber-500 border-amber-400 bg-amber-50/70',
  },
  teaching: {
    iconBg: 'bg-cyan-100',
    iconText: 'text-cyan-700',
    activeRing: 'ring-cyan-500 border-cyan-400 bg-cyan-50/70',
  },
  gradebook: {
    iconBg: 'bg-blue-100',
    iconText: 'text-blue-700',
    activeRing: 'ring-blue-500 border-blue-400 bg-blue-50/70',
  },
  reports: {
    iconBg: 'bg-rose-100',
    iconText: 'text-rose-700',
    activeRing: 'ring-rose-500 border-rose-400 bg-rose-50/70',
  },
  settings: {
    iconBg: 'bg-slate-200',
    iconText: 'text-slate-700',
    activeRing: 'ring-slate-500 border-slate-400 bg-slate-100',
  },
};

export const FullScreenNavMenu: React.FC<FullScreenNavMenuProps> = ({
  open,
  onClose,
  schoolName,
  academicYearLabel,
  isYearLocked,
  isStaffMode,
  roleDisplayName,
  roleLabel,
  roleBadgeClass,
  roleIcon,
  activeTab,
  visibleItems,
  hiddenItems,
  orderedAllItems,
  isPureAdmin,
  navMenuConfig,
  pendingAttendanceCount,
  isManager,
  hasCloudSession,
  accountLabel,
  onSelectTab,
  onUpdateNavMenu,
  onOpenYearModal,
  onOpenRoleModal,
  onSignOut,
}) => {
  const [editing, setEditing] = useState(false);

  if (!open) return null;

  const normalized = normalizeNavMenuConfig(navMenuConfig);
  const hiddenSet = new Set(normalized.hidden);
  const visibleOrderIds = normalized.order.filter((id) => !hiddenSet.has(id));
  const bottomNavIdSet = new Set(visibleOrderIds.slice(0, MOBILE_BOTTOM_TAB_SLOTS));

  const moveItem = (itemId: ActiveTab, delta: -1 | 1) => {
    const order = [...normalized.order];
    const currentIdx = order.indexOf(itemId);
    const targetIdx = currentIdx + delta;
    if (currentIdx === -1 || targetIdx < 0 || targetIdx >= order.length) return;
    [order[currentIdx], order[targetIdx]] = [order[targetIdx], order[currentIdx]];
    onUpdateNavMenu({ order, hidden: normalized.hidden });
  };

  const toggleHidden = (itemId: ActiveTab) => {
    if (itemId === 'settings') return;
    const nextHidden = new Set(normalized.hidden);
    if (nextHidden.has(itemId)) {
      nextHidden.delete(itemId);
    } else {
      const remainingVisible = orderedAllItems.filter(
        (item) => item.id !== itemId && !nextHidden.has(item.id)
      );
      if (remainingVisible.length === 0) return;
      nextHidden.add(itemId);
    }
    onUpdateNavMenu({ order: normalized.order, hidden: Array.from(nextHidden) });
  };

  const handleClose = () => {
    setEditing(false);
    onClose();
  };

  const renderTile = (item: NavMenuItemDef, dimmed = false) => {
    const active = activeTab === item.id;
    const accent = TILE_ACCENTS[item.id];
    const showBadge = item.id === 'attendance' && isManager && pendingAttendanceCount > 0;
    const onBottomBar = bottomNavIdSet.has(item.id) && !dimmed;

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          onSelectTab(item.id);
          handleClose();
        }}
        className={`relative flex min-h-[92px] sm:min-h-[104px] flex-col items-center justify-center gap-2 rounded-2xl border p-2.5 sm:p-3 text-center transition active:scale-[0.97] min-w-0 ${
          active
            ? `ring-2 ${accent.activeRing} shadow-sm`
            : dimmed
            ? 'border-dashed border-slate-300 bg-slate-50/70 opacity-75 hover:opacity-100'
            : 'border-slate-200/90 bg-white shadow-2xs hover:border-indigo-300 hover:bg-indigo-50/30'
        }`}
      >
        {showBadge && (
          <span className="absolute right-2 top-2 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-extrabold text-white shadow-2xs">
            {pendingAttendanceCount}
          </span>
        )}
        {onBottomBar && !dimmed && (
          <span
            className="absolute left-2 top-2 h-1.5 w-1.5 rounded-full bg-indigo-500/70"
            title="បង្ហាញលើរបារខាងក្រោម"
          />
        )}
        <div
          className={`flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-2xl shrink-0 [&>svg]:h-5 [&>svg]:w-5 sm:[&>svg]:h-6 sm:[&>svg]:w-6 ${accent.iconBg} ${accent.iconText}`}
        >
          {item.icon}
        </div>
        <span
          className={`text-[11.5px] sm:text-xs leading-tight max-w-full truncate px-0.5 ${
            active ? 'font-extrabold text-indigo-950' : 'font-bold text-slate-800'
          }`}
        >
          {item.label}
        </span>
      </button>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex flex-col overflow-hidden bg-slate-50/98 backdrop-blur-md no-print"
      role="dialog"
      aria-modal="true"
      aria-label="ម៉ឺនុយពេញអេក្រង់"
    >
      {/* Top Safe Header */}
      <div className="shrink-0 border-b border-slate-200/80 bg-white/95 px-4 pb-3 ks-safe-top-overlay">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-900 to-blue-700 text-amber-300 shadow-2xs shrink-0">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-indigo-950 truncate leading-tight">
                {editing ? 'រៀបចំម៉ឺនុយ (Admin)' : 'ម៉ឺនុយកម្មវិធី'}
              </p>
              <p className="text-[10.5px] text-slate-500 truncate leading-tight mt-0.5">
                {schoolName || 'Krou.Smart'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isPureAdmin && editing && (
              <button
                type="button"
                onClick={() => onUpdateNavMenu(getDefaultNavMenuConfig())}
                title="ត្រឡប់លំដាប់លំនាំដើម"
                className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">លំនាំដើម</span>
              </button>
            )}
            {isPureAdmin && (
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-extrabold transition ${
                  editing
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'border border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
                <span>{editing ? 'រួចរាល់' : 'កែម៉ឺនុយ'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              aria-label="បិទម៉ឺនុយ"
              className="hidden sm:flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Context strip (Year + Role) */}
        <div className="mx-auto mt-2.5 grid w-full max-w-4xl grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            disabled={isStaffMode}
            onClick={() => {
              if (isStaffMode) return;
              handleClose();
              onOpenYearModal();
            }}
            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-extrabold min-w-0 ${
              isYearLocked
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-indigo-200 bg-indigo-50 text-indigo-900'
            }`}
          >
            <span className="flex items-center gap-1.5 min-w-0 truncate">
              {isYearLocked ? (
                <Lock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              ) : (
                <Calendar className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
              )}
              <span className="truncate">ឆ្នាំសិក្សា {academicYearLabel}</span>
            </span>
            {!isStaffMode && <span className="text-[10px] underline shrink-0">ប្ដូរ</span>}
          </button>

          {isStaffMode ? (
            <div
              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold min-w-0 ${roleBadgeClass}`}
            >
              <span className="flex items-center gap-1.5 min-w-0 truncate">
                {roleIcon}
                <span className="truncate">{roleDisplayName}</span>
              </span>
              <span className="text-[10px] opacity-80 shrink-0">{roleLabel}</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                handleClose();
                onOpenRoleModal();
              }}
              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold min-w-0 ${roleBadgeClass}`}
            >
              <span className="flex items-center gap-1.5 min-w-0 truncate">
                {roleIcon}
                <span className="truncate">{roleDisplayName}</span>
              </span>
              <span className="text-[10px] underline shrink-0">ប្ដូរគណនី</span>
            </button>
          )}
        </div>
      </div>

      {/* Scrollable App Grid or Admin Reorder/Hide List */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        {isPureAdmin && editing ? (
          <div className="mx-auto w-full max-w-xl space-y-2.5">
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5 text-[11px] font-semibold text-indigo-950 leading-relaxed">
              <strong>5 មុខងារដំបូង</strong> ដែលបើកបង្ហាញ នឹងរត់ទៅនៅលើ <strong>Bottom Nav</strong>{' '}
              (រួមជាមួយប៊ូតុង «ម៉ឺនុយ» = 6 ប៊ូតុង)។ ការកែប្រែនឹង <strong>Sync ដោយស្វ័យប្រវត្តិ</strong>{' '}
              ទៅគ្រប់ឧបករណ៍ និងគ្រប់ Role។
            </div>

            {orderedAllItems.map((item, idx) => {
              const isHidden = hiddenSet.has(item.id);
              const visiblePos = visibleOrderIds.indexOf(item.id);
              const isOnBottomNav = !isHidden && visiblePos >= 0 && visiblePos < MOBILE_BOTTOM_TAB_SLOTS;
              const isLockedVisible = item.id === 'settings';
              const accent = TILE_ACCENTS[item.id];

              return (
                <div
                  key={item.id}
                  className={`flex items-center justify-between gap-2 rounded-2xl border p-2.5 sm:p-3 transition min-w-0 ${
                    isHidden
                      ? 'border-dashed border-slate-300 bg-slate-100/70 opacity-75'
                      : 'border-slate-200 bg-white shadow-2xs'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div
                      className={`flex h-9 w-9 items-center justify-center rounded-xl shrink-0 [&>svg]:h-4 [&>svg]:w-4 ${accent.iconBg} ${accent.iconText}`}
                    >
                      {item.icon}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-slate-900 truncate">{item.label}</p>
                      <span
                        className={`inline-block mt-0.5 rounded-md px-1.5 py-0.5 text-[9.5px] font-bold ${
                          isHidden
                            ? 'bg-rose-100 text-rose-700'
                            : isOnBottomNav
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {isHidden
                          ? 'បានលាក់'
                          : isOnBottomNav
                          ? `Bottom Nav #${visiblePos + 1}`
                          : 'ក្នុងម៉ឺនុយ'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItem(item.id, -1)}
                      aria-label={`រំកិល ${item.label} ឡើងលើ`}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-30"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === orderedAllItems.length - 1}
                      onClick={() => moveItem(item.id, 1)}
                      aria-label={`រំកិល ${item.label} ចុះក្រោម`}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 disabled:opacity-30"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={isLockedVisible}
                      onClick={() => toggleHidden(item.id)}
                      title={
                        isLockedVisible
                          ? 'ការកំណត់មិនអាចលាក់បានទេ'
                          : isHidden
                          ? 'ចុចដើម្បីបង្ហាញវិញ'
                          : 'ចុចដើម្បីលាក់'
                      }
                      aria-label={isHidden ? `បង្ហាញ ${item.label}` : `លាក់ ${item.label}`}
                      className={`flex h-9 w-9 items-center justify-center rounded-xl border transition disabled:opacity-35 disabled:cursor-not-allowed ${
                        isHidden
                          ? 'border-rose-200 bg-rose-50 text-rose-600'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {isHidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="mx-auto w-full max-w-4xl space-y-5">
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5 sm:gap-3.5">
              {visibleItems.map((item) => renderTile(item))}
            </div>

            {isPureAdmin && hiddenItems.length > 0 && (
              <div className="space-y-2.5 pt-2 border-t border-dashed border-slate-300">
                <p className="text-[11px] font-bold text-slate-500">
                  មុខងារបានលាក់ពីរបារ (ឃើញតែ Admin • ចុច «កែម៉ឺនុយ» ដើម្បីបង្ហាញវិញ)
                </p>
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5 sm:gap-3.5">
                  {hiddenItems.map((item) => renderTile(item, true))}
                </div>
              </div>
            )}

            <p className="text-center text-[10.5px] text-slate-400">
              ចំណុចពណ៌ខៀវតូច • បញ្ជាក់ថាមុខងារនោះបង្ហាញលើ Bottom Nav (សរុប 6 ប៊ូតុង)
            </p>
          </div>
        )}
      </div>

      {/* Bottom Safe Action Bar (thumb-friendly Close button on mobile) */}
      <div className="shrink-0 border-t border-slate-200 bg-white/95 px-4 pt-3 safe-bottom">
        <div className="mx-auto flex w-full max-w-4xl items-center gap-2 pb-1">
          {hasCloudSession && (
            <button
              type="button"
              onClick={onSignOut}
              className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-2xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 min-w-0"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              <span className="truncate">ចាកចេញ ({accountLabel})</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleClose}
            className="flex min-h-[44px] flex-1 sm:flex-none sm:min-w-[140px] items-center justify-center gap-1.5 rounded-2xl bg-slate-900 px-5 py-2 text-xs font-extrabold text-white shadow-sm active:scale-[0.98]"
          >
            <X className="h-4 w-4 shrink-0" />
            <span>បិទម៉ឺនុយ</span>
          </button>
        </div>
      </div>
    </div>
  );
};
