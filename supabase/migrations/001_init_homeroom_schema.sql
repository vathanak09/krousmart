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
