import { AppDatabase, ClassAccessAccount, TeacherAccount } from '../types';
import { toAsciiYearDigits } from './academicYear';

const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF]/g;

export function normalizeLoginPin(raw: string): string {
  return toAsciiYearDigits(raw || '')
    .replace(ZERO_WIDTH_RE, '')
    .replace(/\s+/g, '')
    .trim();
}

export function normalizeLoginIdentifier(raw: string): string {
  return toAsciiYearDigits(raw || '')
    .replace(ZERO_WIDTH_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function compactToken(raw: string): string {
  return normalizeLoginIdentifier(raw).replace(/[\s\-_]/g, '');
}

function matchesIdentifier(inputNorm: string, inputCompact: string, candidate?: string | null): boolean {
  if (!candidate) return false;
  const candNorm = normalizeLoginIdentifier(candidate);
  if (!candNorm) return false;
  if (candNorm === inputNorm) return true;
  const candCompact = compactToken(candidate);
  return Boolean(candCompact) && candCompact === inputCompact;
}

export type TeacherLoginResult =
  | { ok: true; teacher: TeacherAccount }
  | { ok: false; reason: 'invalid_credentials' | 'account_disabled' };

/**
 * Matches an active teacher account by code/username/scheduleCode/email/phone/name and normalized PIN
 * (accepts Khmer digits and trims stray spaces/zero-width characters).
 */
export function findTeacherByCredentials(
  teachers: TeacherAccount[],
  rawIdentifier: string,
  rawPin: string
): TeacherLoginResult {
  const inputNorm = normalizeLoginIdentifier(rawIdentifier);
  const inputCompact = compactToken(rawIdentifier);
  const pinNorm = normalizeLoginPin(rawPin);
  if (!inputNorm || !pinNorm) return { ok: false, reason: 'invalid_credentials' };

  const idMatched = teachers.filter(
    (t) =>
      t.active !== false &&
      (matchesIdentifier(inputNorm, inputCompact, t.accessCode) ||
        matchesIdentifier(inputNorm, inputCompact, t.scheduleCode) ||
        matchesIdentifier(inputNorm, inputCompact, t.email) ||
        matchesIdentifier(inputNorm, inputCompact, t.phone) ||
        matchesIdentifier(inputNorm, inputCompact, t.fullName))
  );

  if (idMatched.length === 0) return { ok: false, reason: 'invalid_credentials' };

  const enabledWithPin = idMatched.filter(
    (t) => t.hasAppAccount !== false && Boolean(normalizeLoginPin(t.pin))
  );
  if (enabledWithPin.length === 0) return { ok: false, reason: 'account_disabled' };

  const matched = enabledWithPin.find((t) => normalizeLoginPin(t.pin) === pinNorm);
  if (!matched) return { ok: false, reason: 'invalid_credentials' };

  return { ok: true, teacher: matched };
}

/**
 * Matches an active class leader (`ប្រធាន` / `អនុប្រធាន`) account by class accessCode,
 * classroom code/name, leader displayName, linked student name/code, or phone + normalized PIN.
 */
export function findClassLeaderByCredentials(
  db: Pick<AppDatabase, 'accessAccounts' | 'classes' | 'students'>,
  rawIdentifier: string,
  rawPin: string
): ClassAccessAccount | null {
  const inputNorm = normalizeLoginIdentifier(rawIdentifier);
  const inputCompact = compactToken(rawIdentifier);
  const pinNorm = normalizeLoginPin(rawPin);
  if (!inputNorm || !pinNorm) return null;

  const classById = new Map(db.classes.map((c) => [c.id, c]));
  const studentById = new Map(db.students.map((s) => [s.id, s]));

  return (
    db.accessAccounts.find((a) => {
      if (!a.active || a.role !== 'class_leader') return false;
      if (normalizeLoginPin(a.pin) !== pinNorm) return false;

      const cls = classById.get(a.classId);
      const stu = a.studentId ? studentById.get(a.studentId) : undefined;
      const baseDisplayName = (a.displayName || '').replace(/\s*\([^)]*\)\s*$/, '').trim();

      return (
        matchesIdentifier(inputNorm, inputCompact, a.accessCode) ||
        matchesIdentifier(inputNorm, inputCompact, cls?.classCode) ||
        matchesIdentifier(inputNorm, inputCompact, cls?.name) ||
        matchesIdentifier(inputNorm, inputCompact, a.displayName) ||
        matchesIdentifier(inputNorm, inputCompact, baseDisplayName) ||
        matchesIdentifier(inputNorm, inputCompact, a.phone) ||
        matchesIdentifier(inputNorm, inputCompact, stu?.fullNameKh) ||
        matchesIdentifier(inputNorm, inputCompact, stu?.fullNameEn) ||
        matchesIdentifier(inputNorm, inputCompact, stu?.studentCode)
      );
    }) || null
  );
}
