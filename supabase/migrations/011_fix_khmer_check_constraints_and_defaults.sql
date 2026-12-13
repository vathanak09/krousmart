-- Migration 011: Repair Khmer UTF-8 literals in CHECK constraints and column DEFAULTs
-- (Fixes mojibake constraints created from legacy SQL setup scripts, e.g. students_gender_check 23514)

update public.students
set
  gender = case
    when lower(trim(gender)) in ('ប្រុស', 'ប', 'm', 'male', 'boy', 'áž”áŸ’ážšáž»ážŸ') then 'ប្រុស'
    else 'ស្រី'
  end,
  status = case
    when trim(status) in ('ផ្ទេរចេញ', 'áž•áŸ’áž‘áŸ ážšáž…áŸ áž‰') then 'ផ្ទេរចេញ'
    when trim(status) in ('ឈប់រៀន', 'ážˆáž”áŸ‹ážšáŸ€áž“') then 'ឈប់រៀន'
    else 'កំពុងសិក្សា'
  end
where gender not in ('ប្រុស', 'ស្រី')
   or status not in ('កំពុងសិក្សា', 'ផ្ទេរចេញ', 'ឈប់រៀន');

update public.class_access_accounts
set leader_position = case
  when trim(leader_position) in ('អនុប្រធានទី១', 'áž¢áž“áž»áž”áŸ’ážšáž’áž¶áž“áž‘áž¸áŸ¡') then 'អនុប្រធានទី១'
  when trim(leader_position) in ('អនុប្រធានទី២', 'áž¢áž“áž»áž”áŸ’ážšáž’áž¶áž“áž‘áž¸áŸ¢') then 'អនុប្រធានទី២'
  else 'ប្រធានថ្នាក់'
end
where leader_position not in ('ប្រធានថ្នាក់', 'អនុប្រធានទី១', 'អនុប្រធានទី២');

alter table public.students drop constraint if exists students_gender_check;
alter table public.students
  add constraint students_gender_check check (gender in ('ប្រុស', 'ស្រី'));

alter table public.students drop constraint if exists students_status_check;
alter table public.students
  add constraint students_status_check check (status in ('កំពុងសិក្សា', 'ផ្ទេរចេញ', 'ឈប់រៀន'));

alter table public.class_access_accounts drop constraint if exists class_access_accounts_leader_position_check;
alter table public.class_access_accounts
  add constraint class_access_accounts_leader_position_check
  check (leader_position in ('ប្រធានថ្នាក់', 'អនុប្រធានទី១', 'អនុប្រធានទី២'));

alter table public.attendance_records
  alter column session set default 'ព្រឹក';

alter table public.class_daily_logs
  alter column session set default 'ព្រឹក',
  alter column cleanliness set default 'ល្អ';

alter table public.student_prior_transcripts
  alter column conduct set default 'ល្អណាស់',
  alter column outcome set default 'ឡើងថ្នាក់';

alter table public.students
  alter column gender set default 'ស្រី',
  alter column guardian_gender set default 'ស្រី',
  alter column role set default 'សិស្សធម្មតា',
  alter column status set default 'កំពុងសិក្សា',
  alter column nationality set default 'ខ្មែរ',
  alter column ethnicity set default 'ខ្មែរ',
  alter column social_status set default 'ធម្មតា',
  alter column enrollment_type set default 'ឡើងថ្នាក់',
  alter column conduct_grade set default 'ល្អណាស់';
