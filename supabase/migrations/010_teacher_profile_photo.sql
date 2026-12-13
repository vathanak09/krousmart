-- Migration 010: Add profile photo URL column for school teachers
alter table public.school_teacher_accounts
  add column if not exists photo_url text not null default '';
