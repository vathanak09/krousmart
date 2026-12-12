-- Krou.Smart v5 Extended Student Intake Fields (POB Village/Commune/District, Current Address Village/Commune/District, Student/Father/Mother/Guardian details)
alter table public.students
  add column if not exists pob_province text not null default '',
  add column if not exists pob_village text not null default '',
  add column if not exists pob_commune text not null default '',
  add column if not exists pob_district text not null default '',
  add column if not exists addr_province text not null default '',
  add column if not exists addr_village text not null default '',
  add column if not exists addr_commune text not null default '',
  add column if not exists addr_district text not null default '',
  add column if not exists student_phone text not null default '',
  add column if not exists father_phone text not null default '',
  add column if not exists mother_phone text not null default '',
  add column if not exists has_guardian boolean not null default false,
  add column if not exists guardian_name text not null default '',
  add column if not exists guardian_gender text not null default 'ស្រី',
  add column if not exists guardian_job text not null default '',
  add column if not exists previous_grade text not null default '',
  add column if not exists other_notes text not null default '';
