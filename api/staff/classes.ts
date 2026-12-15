import {
  getSupabaseAdmin,
  isStaffApiConfigured,
  jsonError,
  normalizeAcademicYearId,
} from '../_lib/staffServer.js';

export interface PublicClassItem {
  id: string;
  ownerTeacherId: string;
  schoolName: string;
  name: string;
  gradeLevel: string;
  academicYear: string;
  roomNumber: string;
}

/**
 * Public class picker directory for `/login` (class_leader, student, guest).
 * Returns ONLY non-sensitive class labels — zero students, teachers, phones, scores, or PINs.
 */
export async function GET(): Promise<Response> {
  try {
    if (!isStaffApiConfigured()) {
      return jsonError(
        'មិនទាន់បានកំណត់ SUPABASE_SERVICE_ROLE_KEY នៅលើ Server ទេ។',
        503,
        { 'Cache-Control': 'no-store' }
      );
    }

    const supabase = getSupabaseAdmin()!;
    const [profRes, clsRes] = await Promise.all([
      supabase
        .from('teacher_profiles')
        .select('teacher_id, school_name, active_academic_year_id, academic_year'),
      supabase
        .from('classrooms')
        .select('teacher_id, id, name, grade_level, academic_year, academic_year_id, room_number'),
    ]);

    if (clsRes.error) {
      return jsonError('មិនអាចទាញបញ្ជីថ្នាក់រៀនបានទេ។', 500, { 'Cache-Control': 'no-store' });
    }

    const profByOwner = new Map<
      string,
      { schoolName: string; activeYearId: string; academicYear: string }
    >();
    for (const p of (profRes.data || []) as Record<string, unknown>[]) {
      const ownerId = String(p.teacher_id || '');
      if (!ownerId) continue;
      profByOwner.set(ownerId, {
        schoolName: String(p.school_name || ''),
        activeYearId: normalizeAcademicYearId(p.active_academic_year_id || p.academic_year || '2026-2027'),
        academicYear: String(p.academic_year || ''),
      });
    }

    const items: PublicClassItem[] = [];
    for (const c of (clsRes.data || []) as Record<string, unknown>[]) {
      const ownerId = String(c.teacher_id || '');
      const prof = profByOwner.get(ownerId);
      if (
        prof &&
        c.academic_year_id &&
        normalizeAcademicYearId(c.academic_year_id) !== prof.activeYearId
      ) {
        continue;
      }
      items.push({
        id: String(c.id || ''),
        ownerTeacherId: ownerId,
        schoolName: prof?.schoolName || '',
        name: String(c.name || ''),
        gradeLevel: String(c.grade_level || ''),
        academicYear: String(c.academic_year || prof?.academicYear || ''),
        roomNumber: String(c.room_number || ''),
      });
    }

    items.sort((a, b) => {
      if (a.schoolName !== b.schoolName) return a.schoolName.localeCompare(b.schoolName, 'km');
      const gradeNum = (s: string) => {
        const m = s.match(/\d+/);
        return m ? parseInt(m[0], 10) : 99;
      };
      const ga = gradeNum(a.name || a.gradeLevel);
      const gb = gradeNum(b.name || b.gradeLevel);
      if (ga !== gb) return ga - gb;
      return a.name.localeCompare(b.name, 'km');
    });

    return Response.json(
      { ok: true, classes: items },
      {
        status: 200,
        headers: {
          'Cache-Control': 'public, max-age=60, s-maxage=60',
        },
      }
    );
  } catch (err) {
    console.error('/api/staff/classes error:', err);
    return jsonError(
      err instanceof Error ? err.message : 'Internal server error',
      500,
      { 'Cache-Control': 'no-store' }
    );
  }
}
