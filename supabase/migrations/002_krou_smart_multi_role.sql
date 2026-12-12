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
