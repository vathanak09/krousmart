-- Composite indexes to accelerate Delta Sync (updated_at >= since) across Krou.Smart tables.
-- Safe to run multiple times (IF NOT EXISTS).

create index if not exists students_teacher_year_updated_idx
  on public.students (teacher_id, academic_year_id, updated_at desc);

create index if not exists attendance_records_teacher_year_updated_idx
  on public.attendance_records (teacher_id, academic_year_id, updated_at desc);

create index if not exists class_score_sheets_teacher_year_updated_idx
  on public.class_score_sheets (teacher_id, academic_year_id, updated_at desc);

create index if not exists teaching_logs_teacher_year_updated_idx
  on public.teaching_logs (teacher_id, academic_year_id, updated_at desc);

create index if not exists assignments_teacher_year_updated_idx
  on public.assignments (teacher_id, academic_year_id, updated_at desc);

create index if not exists assignment_submissions_teacher_year_updated_idx
  on public.assignment_submissions (teacher_id, academic_year_id, updated_at desc);

create index if not exists prior_transcripts_teacher_year_updated_idx
  on public.student_prior_transcripts (teacher_id, academic_year_id, updated_at desc);

create index if not exists homeroom_reports_teacher_year_updated_idx
  on public.homeroom_narrative_reports (teacher_id, academic_year_id, updated_at desc);

notify pgrst, 'reload schema';
