-- Krou.Smart v4 Score Sheet Master Metadata & Per-Month Coefficient Config
alter table public.classrooms
  add column if not exists english_deduction integer not null default 0;

alter table public.class_score_sheets
  add column if not exists exam_meta jsonb not null default '{}'::jsonb,
  add column if not exists period_config jsonb,
  add column if not exists imported_at text;
