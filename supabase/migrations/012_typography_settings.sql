-- Migration 012: Store PC & Mobile custom Khmer typography settings (H1, H2, Normal) on teacher_profiles
alter table public.teacher_profiles
  add column if not exists typography_settings jsonb;
