import crypto from 'node:crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

export type StaffRole = 'teacher' | 'class_leader' | 'student' | 'guest';

export interface StaffTokenPayload {
  role: StaffRole;
  ownerTeacherId: string;
  accountId: string;
  classId?: string;
  displayName: string;
  leaderPosition?: string;
  pinHash: string;
  iat: number;
  exp: number;
}

export interface StaffPublicSession {
  role: StaffRole;
  ownerTeacherId: string;
  accountId: string;
  classId?: string;
  displayName: string;
  leaderPosition?: string;
  homeroomClassId?: string;
  teachingClassIds: string[];
  assignedClassIds: string[];
  schoolName: string;
}

export interface VerifiedStaffContext {
  payload: StaffTokenPayload;
  session: StaffPublicSession;
  supabase: SupabaseClient;
  allowedClassIds: Set<string>;
  homeroomClassId: string;
  activeYearId: string;
}

const COOKIE_NAME = 'ks_staff_session';
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const ZERO_WIDTH_RE = /[\u200B-\u200D\uFEFF]/g;

const KH_TO_ASCII: Record<string, string> = {
  '០': '0', '១': '1', '២': '2', '៣': '3', '៤': '4',
  '៥': '5', '៦': '6', '៧': '7', '៨': '8', '៩': '9',
};

// Best-effort in-memory sliding window limiter (per warm serverless instance)
const failedAttempts = new Map<string, { count: number; resetAt: number }>();

export function normalizeDigits(raw: unknown): string {
  return String(raw ?? '').replace(/[០-៩]/g, (ch) => KH_TO_ASCII[ch] ?? ch);
}

export function normalizeAcademicYearId(raw: unknown): string {
  const ascii = normalizeDigits(raw).trim();
  const match = ascii.match(/(\d{4})\D+(\d{4})/);
  if (match) return `${match[1]}-${match[2]}`;
  const cleaned = ascii.replace(/[^0-9-]/g, '');
  return cleaned || '2026-2027';
}

export function normalizePin(raw: unknown): string {
  return normalizeDigits(raw)
    .replace(ZERO_WIDTH_RE, '')
    .replace(/\s+/g, '')
    .trim();
}

export function normalizeIdentifier(raw: unknown): string {
  return normalizeDigits(raw)
    .replace(ZERO_WIDTH_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function compactToken(raw: unknown): string {
  return normalizeIdentifier(raw).replace(/[\s\-_]/g, '');
}

export function matchesIdentifier(
  inputNorm: string,
  inputCompact: string,
  candidate?: unknown
): boolean {
  if (candidate === null || candidate === undefined) return false;
  const candNorm = normalizeIdentifier(candidate);
  if (!candNorm) return false;
  if (candNorm === inputNorm) return true;
  const candCompact = compactToken(candidate);
  return Boolean(candCompact) && candCompact === inputCompact;
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(sha256Hex(a), 'hex');
  const bufB = Buffer.from(sha256Hex(b), 'hex');
  return crypto.timingSafeEqual(bufA, bufB);
}

function getEnv(name: string): string {
  return (process.env[name] || '').trim();
}

export function getSupabaseAdmin(): SupabaseClient | null {
  const url = getEnv('SUPABASE_URL') || getEnv('VITE_SUPABASE_URL');
  const serviceKey = getEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function getSessionSecret(): string | null {
  const explicit = getEnv('STAFF_SESSION_SECRET');
  if (explicit.length >= 16) return explicit;
  const serviceKey = getEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!serviceKey) return null;
  return crypto.createHmac('sha256', serviceKey).update('krou-smart-staff-session-v1').digest('hex');
}

export function isStaffApiConfigured(): boolean {
  return Boolean(getSupabaseAdmin() && getSessionSecret());
}

export function signStaffToken(payload: Omit<StaffTokenPayload, 'iat' | 'exp'>): string {
  const secret = getSessionSecret();
  if (!secret) throw new Error('Staff session secret is not configured');
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: StaffTokenPayload = {
    ...payload,
    iat: now,
    exp: now + TOKEN_TTL_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyStaffToken(token: string): StaffTokenPayload | null {
  const secret = getSessionSecret();
  if (!secret || !token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as StaffTokenPayload;
    if (!parsed?.ownerTeacherId || !parsed?.accountId || !parsed?.role || !parsed?.pinHash) {
      return null;
    }
    if (
      parsed.role !== 'teacher' &&
      parsed.role !== 'class_leader' &&
      parsed.role !== 'student' &&
      parsed.role !== 'guest'
    ) {
      return null;
    }
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('cookie') || '';
  const pairs = header.split(';');
  for (const part of pairs) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

function isSecureRequest(request: Request): boolean {
  const proto = request.headers.get('x-forwarded-proto') || new URL(request.url).protocol;
  return proto.replace(/:$/, '') === 'https';
}

export function buildStaffSessionCookie(request: Request, token: string): string {
  const secure = isSecureRequest(request) ? '; Secure' : '';
  return `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${TOKEN_TTL_SECONDS}${secure}`;
}

export function buildClearStaffCookie(request: Request): string {
  const secure = isSecureRequest(request) ? '; Secure' : '';
  return `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`;
}

export function assertSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const reqHost = request.headers.get('x-forwarded-host') || new URL(request.url).host;
    return originHost === reqHost;
  } catch {
    return false;
  }
}

export function getClientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for') || '';
  return xff.split(',')[0].trim() || request.headers.get('x-real-ip') || 'unknown';
}

export function checkLoginRateLimit(key: string): boolean {
  const now = Date.now();
  const entry = failedAttempts.get(key);
  if (!entry || now > entry.resetAt) return true;
  return entry.count < 10;
}

export function recordLoginFailure(key: string): void {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const entry = failedAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    failedAttempts.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  entry.count += 1;
}

export function clearLoginFailures(key: string): void {
  failedAttempts.delete(key);
}

export function resolveTeacherClassAssignments(
  row: Record<string, unknown>,
  yearId: string,
  validClassIds: Set<string>
): { homeroomClassId: string; teachingClassIds: string[]; assignedClassIds: string[] } {
  const yearMap =
    row.year_class_assignments && typeof row.year_class_assignments === 'object'
      ? (row.year_class_assignments as Record<string, Record<string, unknown>>)
      : undefined;
  const scoped = yearMap?.[yearId];
  const rawHomeroom = String(scoped?.homeroomClassId ?? row.homeroom_class_id ?? '');
  const rawTeaching = Array.isArray(scoped?.teachingClassIds)
    ? scoped!.teachingClassIds.map(String)
    : Array.isArray(row.teaching_class_ids)
    ? (row.teaching_class_ids as unknown[]).map(String)
    : [];
  const rawAssigned = Array.isArray(scoped?.assignedClassIds)
    ? scoped!.assignedClassIds.map(String)
    : Array.isArray(row.assigned_class_ids)
    ? (row.assigned_class_ids as unknown[]).map(String)
    : [];

  const filterValid = (id: string) => validClassIds.size === 0 || validClassIds.has(id);
  const homeroomClassId = rawHomeroom && filterValid(rawHomeroom) ? rawHomeroom : '';
  const teachingClassIds = Array.from(
    new Set([...rawTeaching, ...rawAssigned].filter((id) => id && id !== homeroomClassId && filterValid(id)))
  );
  const assignedClassIds = [...(homeroomClassId ? [homeroomClassId] : []), ...teachingClassIds];

  return { homeroomClassId, teachingClassIds, assignedClassIds };
}

export async function verifyLiveStaffSession(
  request: Request
): Promise<VerifiedStaffContext | null> {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;

  const token = readCookie(request, COOKIE_NAME);
  if (!token) return null;
  const payload = verifyStaffToken(token);
  if (!payload) return null;

  const [profRes, classesRes] = await Promise.all([
    supabase
      .from('teacher_profiles')
      .select('school_name, active_academic_year_id, academic_year')
      .eq('teacher_id', payload.ownerTeacherId)
      .maybeSingle(),
    supabase
      .from('classrooms')
      .select('id, academic_year_id')
      .eq('teacher_id', payload.ownerTeacherId),
  ]);

  const prof = profRes.data as Record<string, unknown> | null;
  const activeYearId = normalizeAcademicYearId(
    String(prof?.active_academic_year_id || prof?.academic_year || '2026-2027')
  );
  const validClassIds = new Set(
    ((classesRes.data || []) as Record<string, unknown>[])
      .filter((c) => !c.academic_year_id || normalizeAcademicYearId(c.academic_year_id) === activeYearId)
      .map((c) => String(c.id))
  );
  const schoolName = String(prof?.school_name || '');

  if (payload.role === 'teacher') {
    const { data: tchRow, error } = await supabase
      .from('school_teacher_accounts')
      .select('*')
      .eq('teacher_id', payload.ownerTeacherId)
      .eq('id', payload.accountId)
      .maybeSingle();
    if (error || !tchRow) return null;
    const row = tchRow as Record<string, unknown>;
    if (row.active === false || row.has_app_account === false) return null;
    const livePin = normalizePin(row.pin_code);
    if (!livePin || !timingSafeStringEqual(sha256Hex(livePin), payload.pinHash)) return null;

    const assigned = resolveTeacherClassAssignments(row, activeYearId, validClassIds);
    return {
      payload,
      supabase,
      activeYearId,
      homeroomClassId: assigned.homeroomClassId,
      allowedClassIds: new Set(assigned.assignedClassIds),
      session: {
        role: 'teacher',
        ownerTeacherId: payload.ownerTeacherId,
        accountId: String(row.id),
        displayName: String(row.full_name || payload.displayName),
        homeroomClassId: assigned.homeroomClassId || undefined,
        teachingClassIds: assigned.teachingClassIds,
        assignedClassIds: assigned.assignedClassIds,
        schoolName,
      },
    };
  }

  if (payload.role === 'class_leader') {
    const { data: accRow, error } = await supabase
      .from('class_access_accounts')
      .select('*')
      .eq('teacher_id', payload.ownerTeacherId)
      .eq('id', payload.accountId)
      .maybeSingle();
    if (error || !accRow) return null;
    const row = accRow as Record<string, unknown>;
    if (row.active === false) return null;
    const livePin = normalizePin(row.pin_code);
    if (!livePin || !timingSafeStringEqual(sha256Hex(livePin), payload.pinHash)) return null;

    const classId = String(row.class_id || '');
    if (!classId) return null;

    return {
      payload,
      supabase,
      activeYearId,
      homeroomClassId: '',
      allowedClassIds: new Set([classId]),
      session: {
        role: 'class_leader',
        ownerTeacherId: payload.ownerTeacherId,
        accountId: String(row.id),
        classId,
        displayName: String(row.display_name || payload.displayName),
        leaderPosition: String(row.leader_position || payload.leaderPosition || 'ប្រធានថ្នាក់'),
        teachingClassIds: [],
        assignedClassIds: [classId],
        schoolName,
      },
    };
  }

  if (payload.role === 'student') {
    const classId = String(payload.classId || '');
    if (!classId) return null;
    const { data: stuRow, error } = await supabase
      .from('students')
      .select('id, class_id, full_name_kh, status, login_pin')
      .eq('teacher_id', payload.ownerTeacherId)
      .eq('id', payload.accountId)
      .eq('class_id', classId)
      .maybeSingle();
    if (error || !stuRow) return null;
    const row = stuRow as Record<string, unknown>;
    if (String(row.status || 'កំពុងសិក្សា') !== 'កំពុងសិក្សា') return null;
    const livePin = normalizePin(row.login_pin);
    if (!livePin || !timingSafeStringEqual(sha256Hex(livePin), payload.pinHash)) return null;

    return {
      payload,
      supabase,
      activeYearId,
      homeroomClassId: '',
      allowedClassIds: new Set([classId]),
      session: {
        role: 'student',
        ownerTeacherId: payload.ownerTeacherId,
        accountId: String(row.id),
        classId,
        displayName: String(row.full_name_kh || payload.displayName),
        teachingClassIds: [],
        assignedClassIds: [classId],
        schoolName,
      },
    };
  }

  // Guest (read-only per selected class, no PIN required)
  const guestClassId = String(payload.classId || payload.accountId || '');
  if (!guestClassId || !validClassIds.has(guestClassId)) return null;
  const { data: clsRow, error: clsErr } = await supabase
    .from('classrooms')
    .select('id, name')
    .eq('teacher_id', payload.ownerTeacherId)
    .eq('id', guestClassId)
    .maybeSingle();
  if (clsErr || !clsRow) return null;

  return {
    payload,
    supabase,
    activeYearId,
    homeroomClassId: '',
    allowedClassIds: new Set([guestClassId]),
    session: {
      role: 'guest',
      ownerTeacherId: payload.ownerTeacherId,
      accountId: `guest_${guestClassId}`,
      classId: guestClassId,
      displayName: `ភ្ញៀវ • ${String((clsRow as Record<string, unknown>).name || '')}`,
      teachingClassIds: [],
      assignedClassIds: [guestClassId],
      schoolName,
    },
  };
}

export function jsonError(message: string, status: number, extraHeaders?: Record<string, string>): Response {
  return Response.json({ error: message }, { status, headers: extraHeaders });
}
