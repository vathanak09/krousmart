-- Migration 008: School Teacher Directory (optional app login) & Schedule metadata
alter table public.school_teacher_accounts
  add column if not exists has_app_account boolean not null default true,
  add column if not exists schedule_code text not null default '',
  add column if not exists extra_hours integer not null default 0;
