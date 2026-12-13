-- Migration 013: Multi-Year Academic Year Packs (`2026-2027`, `2027-2028`, ...)
-- Separates shared school directory/settings/fonts from per-year classroom, student, attendance & gradebook packs.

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

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'school_academic_years'
     ) then
    alter publication supabase_realtime add table public.school_academic_years;
  end if;
end $$;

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

notify pgrst, 'reload schema';
