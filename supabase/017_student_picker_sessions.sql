-- ==================== 017_student_picker_sessions.sql ====================
-- Per-teacher, per-class, per-year saved Student Picker sessions (Spin Wheel, Shuffle, Group Maker)
-- Idempotent migration; follows Supabase Postgres Best Practices (RLS + (select auth.uid()) + indexes).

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

notify pgrst, 'reload schema';
