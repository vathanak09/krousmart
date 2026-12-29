-- ==================== 018_print_templates.sql ====================
-- School-shared reusable Print Studio templates (Admin & Teacher share via owner_scope = 'school').
-- Idempotent migration; follows Supabase Postgres Best Practices:
--   - RLS enabled with (select auth.uid()) = teacher_id
--   - Partial unique index enforcing at most 1 active default per (teacher_id, owner_scope, doc_type)
--   - REPLICA IDENTITY DEFAULT (no Realtime publication, matching migration 014)
--   - Trigger function with immutable empty search_path

create table if not exists public.print_templates (
  teacher_id uuid not null references auth.users(id) on delete cascade,
  owner_scope text not null default 'school',
  id text not null,
  name text not null,
  doc_type text not null,
  snapshot jsonb not null default '{}'::jsonb
    check (jsonb_typeof(snapshot) = 'object' and octet_length(snapshot::text) <= 262144),
  is_default boolean not null default false,
  created_by text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (teacher_id, owner_scope, id),
  check (not (is_default and deleted_at is not null))
);

create unique index if not exists print_templates_one_default_idx
  on public.print_templates (teacher_id, owner_scope, doc_type)
  where is_default = true and deleted_at is null;

create index if not exists print_templates_sync_idx
  on public.print_templates (teacher_id, owner_scope, updated_at desc);

create index if not exists print_templates_active_doc_idx
  on public.print_templates (teacher_id, owner_scope, doc_type)
  where deleted_at is null;

create or replace function public.set_print_templates_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

drop trigger if exists trg_print_templates_updated_at on public.print_templates;
create trigger trg_print_templates_updated_at
  before update on public.print_templates
  for each row
  execute function public.set_print_templates_updated_at();

alter table public.print_templates replica identity default;

alter table public.print_templates enable row level security;

drop policy if exists "print_templates_select_own" on public.print_templates;
create policy "print_templates_select_own"
  on public.print_templates
  for select
  to authenticated
  using ((select auth.uid()) = teacher_id);

drop policy if exists "print_templates_insert_own" on public.print_templates;
create policy "print_templates_insert_own"
  on public.print_templates
  for insert
  to authenticated
  with check ((select auth.uid()) = teacher_id);

drop policy if exists "print_templates_update_own" on public.print_templates;
create policy "print_templates_update_own"
  on public.print_templates
  for update
  to authenticated
  using ((select auth.uid()) = teacher_id)
  with check ((select auth.uid()) = teacher_id);

drop policy if exists "print_templates_delete_own" on public.print_templates;
create policy "print_templates_delete_own"
  on public.print_templates
  for delete
  to authenticated
  using ((select auth.uid()) = teacher_id);

grant select, insert, update, delete on table public.print_templates to authenticated;
grant all on table public.print_templates to service_role;

notify pgrst, 'reload schema';
