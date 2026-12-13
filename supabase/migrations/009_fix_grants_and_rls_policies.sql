-- Migration 009: Grant table privileges to authenticated role & ensure complete owner RLS policies
-- Fixes PostgreSQL error 42501 ("permission denied for table teacher_profiles" / other tables)

grant usage on schema public to anon, authenticated;

do $$
declare
  tbl text;
  all_tables text[] := array[
    'teacher_profiles',
    'classrooms',
    'students',
    'teaching_logs',
    'attendance_records',
    'assignments',
    'assignment_submissions',
    'class_score_sheets',
    'school_teacher_accounts',
    'class_access_accounts',
    'behavior_logs',
    'class_daily_logs',
    'student_prior_transcripts',
    'homeroom_narrative_reports'
  ];
begin
  foreach tbl in array all_tables
  loop
    execute format('grant select, insert, update, delete on table public.%I to authenticated', tbl);
    execute format('grant all on table public.%I to service_role', tbl);
    execute format('alter table public.%I enable row level security', tbl);
    execute format('drop policy if exists %I on public.%I', 'owner_all_' || tbl, tbl);
    execute format(
      'create policy %I on public.%I for all to authenticated using ((select auth.uid()) = teacher_id) with check ((select auth.uid()) = teacher_id)',
      'owner_all_' || tbl,
      tbl
    );
  end loop;
end $$;
