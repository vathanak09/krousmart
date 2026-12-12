-- Migration 005: Multi-class management for Teachers (1 Homeroom class + multiple Teaching classes)
alter table public.school_teacher_accounts
  add column if not exists homeroom_class_id text not null default '',
  add column if not exists teaching_class_ids jsonb not null default '[]'::jsonb,
  add column if not exists teaching_subjects text not null default '';

alter table public.classrooms
  add column if not exists homeroom_teacher_id text not null default '',
  add column if not exists created_by_teacher_id text not null default '';
