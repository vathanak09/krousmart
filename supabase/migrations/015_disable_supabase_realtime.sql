-- Migration 015: Stop Supabase Realtime publication completely (fixes 90%+ Realtime Egress spikes)
-- App syncs cleanly via lightweight version checks + incremental diff pushes + explicit pulls.

do $$
declare
  tbl text;
  rt_tables text[] := array[
    'teacher_profiles',
    'school_academic_years',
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
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach tbl in array rt_tables
    loop
      if exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = tbl
      ) then
        execute format('alter publication supabase_realtime drop table public.%I', tbl);
      end if;
    end loop;
  end if;
end $$;
