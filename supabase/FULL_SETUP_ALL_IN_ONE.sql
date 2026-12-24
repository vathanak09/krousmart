-- Krou.Smart Full Idempotent Database + RLS + Realtime + Storage Setup (001-011)

-- ==================== 001_init_homeroom_schema.sql ====================
-- Supabase Schema Migration for Homeroom Teacher App (abmeskghlybntoioxtez)
-- Mirrors the migration applied via Supabase MCP (init_homeroom_schema)

create table if not exists public.teacher_profiles (
  teacher_id uuid primary key references auth.users(id) on delete cascade,
  school_name text not null default '',
  department_name text not null default '',
  teacher_name text not null default '',
  teacher_phone text not null default '',
  principal_name text not null default '',
  academic_year text not null default '',
  province_or_city text not null default '',
  active_class_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.classrooms (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  name text not null,
  grade_level text not null default '',
  academic_year text not null default '',
  room_number text not null default '',
  homeroom_teacher text not null default '',
  grading_scale text not null default 'scale_50' check (grading_scale in ('scale_50', 'scale_10', 'scale_100')),
  subjects jsonb not null default '[]'::jsonb,
  seating_cols integer not null default 4,
  seating_rows integer not null default 4,
  seating_map jsonb not null default '{}'::jsonb,
  schedule_summary text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (teacher_id, id)
);

create table if not exists public.students (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  class_id text not null,
  student_code text not null default '',
  full_name_kh text not null,
  full_name_en text not null default '',
  gender text not null default 'ស្រី' check (gender in ('ប្រុស', 'ស្រី')),
  dob text not null default '',
  pob text not null default '',
  address text not null default '',
  photo_url text not null default '',
  role text not null default 'សិស្សធម្មតា',
  father_name text not null default '',
  father_job text not null default '',
  mother_name text not null default '',
  mother_job text not null default '',
  guardian_phone text not null default '',
  telegram text not null default '',
  health_notes text not null default '',
  behavior_notes text not null default '',
  status text not null default 'កំពុងសិក្សា' check (status in ('កំពុងសិក្សា', 'ផ្ទេរចេញ', 'ឈប់រៀន')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (teacher_id, id),
  foreign key (teacher_id, class_id) references public.classrooms(teacher_id, id) on delete cascade
);

create index if not exists students_teacher_class_idx on public.students (teacher_id, class_id);

create table if not exists public.teaching_logs (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  class_id text not null,
  subject_id text not null default '',
  taught_date text not null,
  time_slot text not null default '',
  chapter text not null default '',
  lesson_title text not null,
  activities text not null default '',
  homework_given text not null default '',
  next_lesson_plan text not null default '',
  issues_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (teacher_id, id),
  foreign key (teacher_id, class_id) references public.classrooms(teacher_id, id) on delete cascade
);

create index if not exists teaching_logs_teacher_class_idx on public.teaching_logs (teacher_id, class_id);

create table if not exists public.attendance_records (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  class_id text not null,
  att_date text not null,
  session text not null default 'ព្រឹក',
  entries jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (teacher_id, id),
  foreign key (teacher_id, class_id) references public.classrooms(teacher_id, id) on delete cascade
);

create index if not exists attendance_records_teacher_class_idx on public.attendance_records (teacher_id, class_id);

create table if not exists public.assignments (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  class_id text not null,
  subject_id text not null default '',
  period_id text not null default 'm_nov',
  title text not null,
  category text not null default 'homework' check (category in ('homework', 'classwork', 'quiz', 'project')),
  description text not null default '',
  max_score numeric(8,2) not null default 20,
  assigned_date text not null default '',
  due_date text not null default '',
  attachment_url text,
  attachment_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (teacher_id, id),
  foreign key (teacher_id, class_id) references public.classrooms(teacher_id, id) on delete cascade
);

create index if not exists assignments_teacher_class_idx on public.assignments (teacher_id, class_id);

create table if not exists public.assignment_submissions (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  assignment_id text not null,
  student_id text not null,
  status text not null default 'missing' check (status in ('submitted', 'late', 'missing', 'excused')),
  score numeric(8,2),
  feedback text not null default '',
  updated_at timestamptz not null default now(),
  primary key (teacher_id, id),
  foreign key (teacher_id, assignment_id) references public.assignments(teacher_id, id) on delete cascade,
  foreign key (teacher_id, student_id) references public.students(teacher_id, id) on delete cascade
);

create index if not exists submissions_teacher_assignment_idx on public.assignment_submissions (teacher_id, assignment_id);
create index if not exists submissions_teacher_student_idx on public.assignment_submissions (teacher_id, student_id);

create table if not exists public.class_score_sheets (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  class_id text not null,
  period_id text not null,
  scores jsonb not null default '{}'::jsonb,
  comments jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (teacher_id, id),
  foreign key (teacher_id, class_id) references public.classrooms(teacher_id, id) on delete cascade
);

create index if not exists score_sheets_teacher_class_idx on public.class_score_sheets (teacher_id, class_id);


-- ==================== 002_krou_smart_multi_role.sql ====================
-- Krou.Smart v3 Schema Migration for វិទ្យាល័យហ៊ុនសែនសំពៅពូន (Grades 7-12, 3 Roles)
-- Roles: admin, teacher (homeroom teacher), class_leader (max 3 per class: ប្រធានថ្នាក់, អនុប្រធានទី១, អនុប្រធានទី២)
-- Follows Supabase Postgres Best Practices (RLS enabled, (select auth.uid()), TO authenticated, USING + WITH CHECK, FK indexes)

alter table public.classrooms
  add column if not exists track text not null default 'science',
  add column if not exists class_code text not null default '',
  add column if not exists attendance_mode text not null default 'both',
  add column if not exists locked_period_ids jsonb not null default '[]'::jsonb,
  add column if not exists timetable jsonb not null default '[]'::jsonb;

alter table public.students
  add column if not exists bemis_code text not null default '',
  add column if not exists nationality text not null default 'ខ្មែរ',
  add column if not exists ethnicity text not null default 'ខ្មែរ',
  add column if not exists social_status text not null default 'ធម្មតា',
  add column if not exists enrollment_type text not null default 'ឡើងថ្នាក់',
  add column if not exists previous_school text not null default '',
  add column if not exists status_date text not null default '',
  add column if not exists status_reason text not null default '',
  add column if not exists conduct_grade text not null default 'ល្អណាស់';

alter table public.attendance_records
  add column if not exists period_slot text not null default 'session',
  add column if not exists subject_id text not null default '',
  add column if not exists recorded_by_role text not null default 'teacher',
  add column if not exists recorded_by_name text not null default '',
  add column if not exists recorded_at timestamptz not null default now(),
  add column if not exists approval_status text not null default 'approved'
    check (approval_status in ('draft', 'submitted', 'approved')),
  add column if not exists approved_by text not null default '',
  add column if not exists approved_at timestamptz,
  add column if not exists class_note text not null default '';

alter table public.teaching_logs
  add column if not exists progress_pct integer not null default 0,
  add column if not exists teacher_name text not null default '',
  add column if not exists recorded_by_role text not null default 'class_leader',
  add column if not exists recorded_by_name text not null default '';

alter table public.class_score_sheets
  add column if not exists subject_meta jsonb not null default '{}'::jsonb,
  add column if not exists imported_file_name text not null default '',
  add column if not exists imported_by_name text not null default '';

-- Homeroom Teacher Accounts (managed by School Admin)
create table if not exists public.school_teacher_accounts (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  full_name text not null,
  phone text not null default '',
  email text not null default '',
  access_code text not null,
  pin_code text not null,
  assigned_class_ids jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (teacher_id, id)
);

create index if not exists school_teacher_accounts_owner_idx
  on public.school_teacher_accounts (teacher_id);

-- Class Leader Accounts (max 3 per class: ប្រធានថ្នាក់, អនុប្រធានទី១, អនុប្រធានទី២)
create table if not exists public.class_access_accounts (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  class_id text not null,
  role text not null default 'class_leader' check (role in ('class_leader')),
  leader_position text not null check (leader_position in ('ប្រធានថ្នាក់', 'អនុប្រធានទី១', 'អនុប្រធានទី២')),
  display_name text not null,
  phone text not null default '',
  student_id text not null default '',
  access_code text not null,
  pin_code text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (teacher_id, id),
  unique (teacher_id, class_id, leader_position),
  foreign key (teacher_id, class_id) references public.classrooms(teacher_id, id) on delete cascade
);

create index if not exists class_access_accounts_owner_class_idx
  on public.class_access_accounts (teacher_id, class_id);

create table if not exists public.behavior_logs (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  class_id text not null,
  student_id text not null,
  log_date text not null,
  log_type text not null check (log_type in ('praise', 'warning', 'parent_meeting', 'counseling')),
  title text not null,
  description text not null default '',
  recorded_by text not null default '',
  created_at timestamptz not null default now(),
  primary key (teacher_id, id),
  foreign key (teacher_id, class_id) references public.classrooms(teacher_id, id) on delete cascade,
  foreign key (teacher_id, student_id) references public.students(teacher_id, id) on delete cascade
);

create index if not exists behavior_logs_owner_student_idx
  on public.behavior_logs (teacher_id, student_id);

create table if not exists public.class_daily_logs (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  class_id text not null,
  log_date text not null,
  session text not null default 'ព្រឹក',
  cleanliness text not null default 'ល្អ',
  duty_group text not null default '',
  teacher_presence_note text not null default '',
  discipline_note text not null default '',
  recorded_by_role text not null default 'class_leader',
  recorded_by_name text not null default '',
  created_at timestamptz not null default now(),
  primary key (teacher_id, id),
  foreign key (teacher_id, class_id) references public.classrooms(teacher_id, id) on delete cascade
);

create index if not exists class_daily_logs_owner_class_idx
  on public.class_daily_logs (teacher_id, class_id);

create table if not exists public.student_prior_transcripts (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  student_id text not null,
  academic_year text not null,
  grade_level text not null,
  school_name text not null default '',
  track_label text not null default '',
  sem1_average numeric(6,2),
  sem2_average numeric(6,2),
  annual_average numeric(6,2),
  rank integer,
  grade_letter text not null default '',
  absent_permission integer not null default 0,
  absent_unexcused integer not null default 0,
  conduct text not null default 'ល្អណាស់',
  outcome text not null default 'ឡើងថ្នាក់',
  teacher_note text not null default '',
  updated_at timestamptz not null default now(),
  primary key (teacher_id, id),
  foreign key (teacher_id, student_id) references public.students(teacher_id, id) on delete cascade
);

create index if not exists prior_transcripts_owner_student_idx
  on public.student_prior_transcripts (teacher_id, student_id);

create table if not exists public.homeroom_narrative_reports (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  class_id text not null,
  period_label text not null,
  general_situation text not null default '',
  discipline_summary text not null default '',
  parent_meetings_count integer not null default 0,
  parent_meetings_note text not null default '',
  support_for_weak_students text not null default '',
  challenges text not null default '',
  recommendations text not null default '',
  updated_at timestamptz not null default now(),
  primary key (teacher_id, id),
  foreign key (teacher_id, class_id) references public.classrooms(teacher_id, id) on delete cascade
);

create index if not exists homeroom_reports_owner_class_idx
  on public.homeroom_narrative_reports (teacher_id, class_id);

-- Row Level Security on every new table
alter table public.school_teacher_accounts enable row level security;
alter table public.class_access_accounts enable row level security;
alter table public.behavior_logs enable row level security;
alter table public.class_daily_logs enable row level security;
alter table public.student_prior_transcripts enable row level security;
alter table public.homeroom_narrative_reports enable row level security;

drop policy if exists "owner_all_school_teachers" on public.school_teacher_accounts;
create policy "owner_all_school_teachers" on public.school_teacher_accounts
  for all to authenticated
  using ((select auth.uid()) = teacher_id)
  with check ((select auth.uid()) = teacher_id);

drop policy if exists "owner_all_class_leaders" on public.class_access_accounts;
create policy "owner_all_class_leaders" on public.class_access_accounts
  for all to authenticated
  using ((select auth.uid()) = teacher_id)
  with check ((select auth.uid()) = teacher_id);

drop policy if exists "owner_all_behavior_logs" on public.behavior_logs;
create policy "owner_all_behavior_logs" on public.behavior_logs
  for all to authenticated
  using ((select auth.uid()) = teacher_id)
  with check ((select auth.uid()) = teacher_id);

drop policy if exists "owner_all_class_daily_logs" on public.class_daily_logs;
create policy "owner_all_class_daily_logs" on public.class_daily_logs
  for all to authenticated
  using ((select auth.uid()) = teacher_id)
  with check ((select auth.uid()) = teacher_id);

drop policy if exists "owner_all_prior_transcripts" on public.student_prior_transcripts;
create policy "owner_all_prior_transcripts" on public.student_prior_transcripts
  for all to authenticated
  using ((select auth.uid()) = teacher_id)
  with check ((select auth.uid()) = teacher_id);

drop policy if exists "owner_all_homeroom_reports" on public.homeroom_narrative_reports;
create policy "owner_all_homeroom_reports" on public.homeroom_narrative_reports
  for all to authenticated
  using ((select auth.uid()) = teacher_id)
  with check ((select auth.uid()) = teacher_id);


-- ==================== 003_school_master_scores_config.sql ====================
-- Krou.Smart v4 Score Sheet Master Metadata & Per-Month Coefficient Config
alter table public.classrooms
  add column if not exists english_deduction integer not null default 0;

alter table public.class_score_sheets
  add column if not exists exam_meta jsonb not null default '{}'::jsonb,
  add column if not exists period_config jsonb,
  add column if not exists imported_at text;


-- ==================== 004_student_extended_fields.sql ====================
-- Krou.Smart v5 Extended Student Intake Fields (POB Village/Commune/District, Current Address Village/Commune/District, Student/Father/Mother/Guardian details)
alter table public.students
  add column if not exists pob_province text not null default '',
  add column if not exists pob_village text not null default '',
  add column if not exists pob_commune text not null default '',
  add column if not exists pob_district text not null default '',
  add column if not exists addr_province text not null default '',
  add column if not exists addr_village text not null default '',
  add column if not exists addr_commune text not null default '',
  add column if not exists addr_district text not null default '',
  add column if not exists student_phone text not null default '',
  add column if not exists father_phone text not null default '',
  add column if not exists mother_phone text not null default '',
  add column if not exists has_guardian boolean not null default false,
  add column if not exists guardian_name text not null default '',
  add column if not exists guardian_gender text not null default 'ស្រី',
  add column if not exists guardian_job text not null default '',
  add column if not exists previous_grade text not null default '',
  add column if not exists other_notes text not null default '';


-- ==================== 005_teacher_multi_class.sql ====================
-- Migration 005: Multi-class management for Teachers (1 Homeroom class + multiple Teaching classes)
alter table public.school_teacher_accounts
  add column if not exists homeroom_class_id text not null default '',
  add column if not exists teaching_class_ids jsonb not null default '[]'::jsonb,
  add column if not exists teaching_subjects text not null default '';

alter table public.classrooms
  add column if not exists homeroom_teacher_id text not null default '',
  add column if not exists created_by_teacher_id text not null default '';


-- ==================== 006_enable_supabase_realtime.sql ====================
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
    execute format('alter table public.%I replica identity default', tbl);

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


-- ==================== 007_storage_student_media.sql ====================
-- Migration 007: Create public student-media storage bucket & owner-scoped upload/upsert policies
insert into storage.buckets (id, name, public)
values ('student-media', 'student-media', true)
on conflict (id) do update set public = true;

drop policy if exists "student_media_public_read" on storage.objects;
create policy "student_media_public_read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'student-media');

drop policy if exists "student_media_owner_insert" on storage.objects;
create policy "student_media_owner_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'student-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "student_media_owner_update" on storage.objects;
create policy "student_media_owner_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'student-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'student-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "student_media_owner_delete" on storage.objects;
create policy "student_media_owner_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'student-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );


-- ==================== 008_teacher_directory_and_schedule.sql ====================
-- Migration 008: School Teacher Directory (optional app login) & Schedule metadata
alter table public.school_teacher_accounts
  add column if not exists has_app_account boolean not null default true,
  add column if not exists schedule_code text not null default '',
  add column if not exists extra_hours integer not null default 0;


-- ==================== 009_fix_grants_and_rls_policies.sql ====================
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


-- ==================== 010_teacher_profile_photo.sql ====================
-- Migration 010: Add profile photo URL column for school teachers
alter table public.school_teacher_accounts
  add column if not exists photo_url text not null default '';


-- ==================== 011_fix_khmer_check_constraints_and_defaults.sql ====================
-- Migration 011: Repair Khmer UTF-8 literals in CHECK constraints and column DEFAULTs
-- (Fixes mojibake constraints created from legacy SQL setup scripts, e.g. students_gender_check 23514)

update public.students
set
  gender = case
    when lower(trim(gender)) in ('ប្រុស', 'ប', 'm', 'male', 'boy', 'áž”áŸ’ážšáž»ážŸ') then 'ប្រុស'
    else 'ស្រី'
  end,
  status = case
    when trim(status) in ('ផ្ទេរចេញ', 'áž•áŸ’áž‘áŸ ážšáž…áŸ áž‰') then 'ផ្ទេរចេញ'
    when trim(status) in ('ឈប់រៀន', 'ážˆáž”áŸ‹ážšáŸ€áž“') then 'ឈប់រៀន'
    else 'កំពុងសិក្សា'
  end
where gender not in ('ប្រុស', 'ស្រី')
   or status not in ('កំពុងសិក្សា', 'ផ្ទេរចេញ', 'ឈប់រៀន');

update public.class_access_accounts
set leader_position = case
  when trim(leader_position) in ('អនុប្រធានទី១', 'áž¢áž“áž»áž”áŸ’ážšáž’áž¶áž“áž‘áž¸áŸ¡') then 'អនុប្រធានទី១'
  when trim(leader_position) in ('អនុប្រធានទី២', 'áž¢áž“áž»áž”áŸ’ážšáž’áž¶áž“áž‘áž¸áŸ¢') then 'អនុប្រធានទី២'
  else 'ប្រធានថ្នាក់'
end
where leader_position not in ('ប្រធានថ្នាក់', 'អនុប្រធានទី១', 'អនុប្រធានទី២');

alter table public.students drop constraint if exists students_gender_check;
alter table public.students
  add constraint students_gender_check check (gender in ('ប្រុស', 'ស្រី'));

alter table public.students drop constraint if exists students_status_check;
alter table public.students
  add constraint students_status_check check (status in ('កំពុងសិក្សា', 'ផ្ទេរចេញ', 'ឈប់រៀន'));

alter table public.class_access_accounts drop constraint if exists class_access_accounts_leader_position_check;
alter table public.class_access_accounts
  add constraint class_access_accounts_leader_position_check
  check (leader_position in ('ប្រធានថ្នាក់', 'អនុប្រធានទី១', 'អនុប្រធានទី២'));

alter table public.attendance_records
  alter column session set default 'ព្រឹក';

alter table public.class_daily_logs
  alter column session set default 'ព្រឹក',
  alter column cleanliness set default 'ល្អ';

alter table public.student_prior_transcripts
  alter column conduct set default 'ល្អណាស់',
  alter column outcome set default 'ឡើងថ្នាក់';

alter table public.students
  alter column gender set default 'ស្រី',
  alter column guardian_gender set default 'ស្រី',
  alter column role set default 'សិស្សធម្មតា',
  alter column status set default 'កំពុងសិក្សា',
  alter column nationality set default 'ខ្មែរ',
  alter column ethnicity set default 'ខ្មែរ',
  alter column social_status set default 'ធម្មតា',
  alter column enrollment_type set default 'ឡើងថ្នាក់',
  alter column conduct_grade set default 'ល្អណាស់';


-- ==================== 012_typography_settings.sql ====================
-- Migration 012: Store PC & Mobile custom Khmer typography settings (H1, H2, Normal) on teacher_profiles
alter table public.teacher_profiles
  add column if not exists typography_settings jsonb;


-- ==================== 013_academic_year_packs.sql ====================
-- Migration 013: Multi-Year Academic Year Packs (`2026-2027`, `2027-2028`, ...)
create table if not exists public.school_academic_years (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  id text not null,
  label text not null,
  locked boolean not null default false,
  active_class_id text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (teacher_id, id)
);

create index if not exists school_academic_years_owner_created_idx
  on public.school_academic_years (teacher_id, created_at);

grant select, insert, update, delete on table public.school_academic_years to authenticated;
grant all on table public.school_academic_years to service_role;

alter table public.school_academic_years enable row level security;
drop policy if exists "owner_all_school_academic_years" on public.school_academic_years;
create policy "owner_all_school_academic_years"
  on public.school_academic_years
  for all
  to authenticated
  using ((select auth.uid()) = teacher_id)
  with check ((select auth.uid()) = teacher_id);

alter table public.teacher_profiles
  add column if not exists active_academic_year_id text not null default '2026-2027';

alter table public.school_teacher_accounts
  add column if not exists year_class_assignments jsonb not null default '{}'::jsonb;

do $$
declare
  tbl text;
  year_tables text[] := array[
    'classrooms',
    'students',
    'teaching_logs',
    'attendance_records',
    'assignments',
    'assignment_submissions',
    'class_score_sheets',
    'class_access_accounts',
    'behavior_logs',
    'class_daily_logs',
    'student_prior_transcripts',
    'homeroom_narrative_reports'
  ];
begin
  foreach tbl in array year_tables
  loop
    execute format(
      'alter table public.%I add column if not exists academic_year_id text not null default ''2026-2027''',
      tbl
    );
    execute format(
      'create index if not exists %I on public.%I (teacher_id, academic_year_id)',
      tbl || '_owner_year_idx',
      tbl
    );
  end loop;
end $$;

-- Backfill existing owners into school_academic_years cleanly
insert into public.school_academic_years (teacher_id, id, label, locked, active_class_id)
select
  tp.teacher_id,
  coalesce(
    nullif(
      regexp_replace(
        translate(coalesce(tp.academic_year, ''), '០១២៣៤៥៦៧៨៩', '0123456789'),
        '[^0-9\-]',
        '',
        'g'
      ),
      ''
    ),
    '2026-2027'
  ) as yr_id,
  coalesce(nullif(trim(tp.academic_year), ''), '២០២៦-២០២៧') as yr_label,
  false,
  coalesce(tp.active_class_id, '')
from public.teacher_profiles tp
on conflict (teacher_id, id) do nothing;

update public.teacher_profiles tp
set active_academic_year_id = coalesce(
  nullif(
    regexp_replace(
      translate(coalesce(tp.academic_year, ''), '០១២៣៤៥៦៧៨៩', '0123456789'),
      '[^0-9\-]',
      '',
      'g'
    ),
    ''
  ),
  '2026-2027'
);

-- Seed per-year class assignments onto school_teacher_accounts for the initial year
update public.school_teacher_accounts t
set year_class_assignments = jsonb_build_object(
  coalesce(
    (select tp.active_academic_year_id from public.teacher_profiles tp where tp.teacher_id = t.teacher_id),
    '2026-2027'
  ),
  jsonb_build_object(
    'homeroomClassId', coalesce(t.homeroom_class_id, ''),
    'teachingClassIds', coalesce(t.teaching_class_ids, '[]'::jsonb),
    'assignedClassIds', coalesce(t.assigned_class_ids, '[]'::jsonb)
  )
)
where year_class_assignments = '{}'::jsonb;

-- Align existing per-year table rows if an owner's active_academic_year_id is not '2026-2027'
do $$
declare
  tbl text;
  year_tables text[] := array[
    'classrooms',
    'students',
    'teaching_logs',
    'attendance_records',
    'assignments',
    'assignment_submissions',
    'class_score_sheets',
    'class_access_accounts',
    'behavior_logs',
    'class_daily_logs',
    'student_prior_transcripts',
    'homeroom_narrative_reports'
  ];
begin
  foreach tbl in array year_tables
  loop
    execute format(
      'update public.%I row_tbl set academic_year_id = tp.active_academic_year_id from public.teacher_profiles tp where row_tbl.teacher_id = tp.teacher_id and row_tbl.academic_year_id = ''2026-2027'' and tp.active_academic_year_id <> ''2026-2027''',
      tbl
    );
  end loop;
end $$;

-- ==================== 014_reduce_egress_realtime_and_avatars.sql ====================
-- Switch Realtime tables to REPLICA IDENTITY DEFAULT & clean bloated inline SVG data URLs from photo_url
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
  foreach tbl in array rt_tables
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

-- ==================== 015_disable_supabase_realtime.sql ====================
-- Drop all tables from supabase_realtime publication to eliminate Realtime Egress
do $$
declare
  tbl text;
  drop_tables text[] := array[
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
    foreach tbl in array drop_tables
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

notify pgrst, 'reload schema';

-- ==================== 016_student_login_pin.sql ====================
-- Adds optional printable Student Access Card PIN column to public.students
alter table public.students
  add column if not exists login_pin text not null default '';

notify pgrst, 'reload schema';

-- ==================== 017_student_picker_sessions.sql ====================
-- Per-teacher, per-class, per-year saved Student Picker sessions (Spin Wheel, Shuffle, Group Maker)
create table if not exists public.student_picker_sessions (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  owner_account_id text not null default 'school_admin',
  class_id text not null,
  academic_year_id text not null default '2026-2027',
  id text not null,
  name text not null,
  mode text not null default 'wheel' check (mode in ('wheel', 'shuffle', 'group')),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (teacher_id, owner_account_id, class_id, id),
  foreign key (teacher_id, class_id) references public.classrooms(teacher_id, id) on delete cascade
);

create index if not exists student_picker_sessions_lookup_idx
  on public.student_picker_sessions (teacher_id, owner_account_id, class_id, academic_year_id, updated_at desc);

create index if not exists student_picker_sessions_fk_class_idx
  on public.student_picker_sessions (teacher_id, class_id);

alter table public.student_picker_sessions enable row level security;

drop policy if exists "picker_select_own" on public.student_picker_sessions;
create policy "picker_select_own"
  on public.student_picker_sessions
  for select
  to authenticated
  using ((select auth.uid()) = teacher_id);

drop policy if exists "picker_insert_own" on public.student_picker_sessions;
create policy "picker_insert_own"
  on public.student_picker_sessions
  for insert
  to authenticated
  with check ((select auth.uid()) = teacher_id);

drop policy if exists "picker_update_own" on public.student_picker_sessions;
create policy "picker_update_own"
  on public.student_picker_sessions
  for update
  to authenticated
  using ((select auth.uid()) = teacher_id)
  with check ((select auth.uid()) = teacher_id);

drop policy if exists "picker_delete_own" on public.student_picker_sessions;
create policy "picker_delete_own"
  on public.student_picker_sessions
  for delete
  to authenticated
  using ((select auth.uid()) = teacher_id);

grant select, insert, update, delete on public.student_picker_sessions to authenticated;
grant all on public.student_picker_sessions to service_role;

-- Delta Sync composite indexes for fast updated_at >= since queries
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
