-- Migration 014: Reduce Supabase Realtime & Database Egress
-- 1. Switch all Realtime-enabled tables from REPLICA IDENTITY FULL to DEFAULT so UPDATE payloads
--    do not duplicate large JSONB columns (scores, seating_map, timetable, entries) inside old_record.
--    Because every table's Primary Key includes teacher_id, teacher_id=eq.<uid> DELETE filters & old.id still work.
-- 2. Remove bloated inline SVG data URLs stored in students/teachers photo_url (rendered lazily in UI instead).

do $$
declare
  tbl text;
  all_tables text[] := array[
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
  foreach tbl in array all_tables
  loop
    if to_regclass('public.' || tbl) is not null then
      execute format('alter table public.%I replica identity default', tbl);
    end if;
  end loop;

  if to_regclass('public.students') is not null then
    update public.students
       set photo_url = ''
     where photo_url like 'data:image/svg+xml%';
  end if;

  if to_regclass('public.school_teacher_accounts') is not null then
    update public.school_teacher_accounts
       set photo_url = ''
     where photo_url like 'data:image/svg+xml%';
  end if;
end $$;
