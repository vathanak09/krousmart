-- Migration 006: Enable Supabase Realtime (postgres_changes) & verify RLS for all Krou.Smart tables
-- Note: Uses only public schema policies and supabase_realtime publication (no edits to internal realtime.* schema).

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
    -- 1. Ensure RLS is enabled on every public table
    execute format('alter table public.%I enable row level security', tbl);

    -- 2. Ensure at least an owner policy exists for authenticated users so Realtime SELECT checks pass
    if not exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = tbl
    ) then
      execute format(
        'create policy %I on public.%I for all to authenticated using ((select auth.uid()) = teacher_id) with check ((select auth.uid()) = teacher_id)',
        'owner_all_' || tbl,
        tbl
      );
    end if;

    -- 3. Set REPLICA IDENTITY FULL for complete Realtime INSERT/UPDATE/DELETE payloads
    execute format('alter table public.%I replica identity full', tbl);

    -- 4. Add table to supabase_realtime publication idempotently
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end $$;
