-- ==================== 019_student_notes.sql ====================
-- Shared teacher/admin student notes & quick assessment tags per class & academic year.
-- Visibility: Admin + Homeroom + Subject teachers assigned to the class.
-- Edit/Delete: Author (author_account_id) or Admin (enforced in API & client).
-- Idempotent migration; follows Supabase Postgres Best Practices (RLS + (select auth.uid()) + indexes).

create table if not exists public.student_notes (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  class_id text not null,
  student_id text not null,
  academic_year_id text not null default '2026-2027',
  id text not null,
  tag_key text not null default 'average'
    check (tag_key in ('no_idea', 'basic', 'average', 'good', 'excellent', 'other')),
  custom_tag text not null default '',
  subject_id text not null default '',
  content text not null default '',
  source text not null default 'students'
    check (source in ('students', 'seating', 'picker', 'attendance')),
  author_role text not null default 'teacher'
    check (author_role in ('admin', 'teacher')),
  author_account_id text not null default 'school_admin',
  author_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (teacher_id, id),
  foreign key (teacher_id, class_id) references public.classrooms(teacher_id, id) on delete cascade,
  foreign key (teacher_id, student_id) references public.students(teacher_id, id) on delete cascade
);

create index if not exists student_notes_class_year_updated_idx
  on public.student_notes (teacher_id, class_id, academic_year_id, updated_at desc);

create index if not exists student_notes_student_year_created_idx
  on public.student_notes (teacher_id, student_id, academic_year_id, created_at desc);

create or replace function public.set_student_notes_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists trg_student_notes_updated_at on public.student_notes;
create trigger trg_student_notes_updated_at
  before update on public.student_notes
  for each row
  execute function public.set_student_notes_updated_at();

alter table public.student_notes enable row level security;

drop policy if exists "student_notes_select_own" on public.student_notes;
create policy "student_notes_select_own"
  on public.student_notes
  for select
  to authenticated
  using ((select auth.uid()) = teacher_id);

drop policy if exists "student_notes_insert_own" on public.student_notes;
create policy "student_notes_insert_own"
  on public.student_notes
  for insert
  to authenticated
  with check ((select auth.uid()) = teacher_id);

drop policy if exists "student_notes_update_own" on public.student_notes;
create policy "student_notes_update_own"
  on public.student_notes
  for update
  to authenticated
  using ((select auth.uid()) = teacher_id)
  with check ((select auth.uid()) = teacher_id);

drop policy if exists "student_notes_delete_own" on public.student_notes;
create policy "student_notes_delete_own"
  on public.student_notes
  for delete
  to authenticated
  using ((select auth.uid()) = teacher_id);

grant select, insert, update, delete on table public.student_notes to authenticated;
grant all on table public.student_notes to service_role;

notify pgrst, 'reload schema';
