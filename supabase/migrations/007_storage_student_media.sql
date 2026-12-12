-- Migration 007: Create public student-media storage bucket & owner-scoped upload/upsert policies
insert into storage.buckets (id, name, public)
values ('student-media', 'student-media', true)
on conflict (id) do update set public = true;

drop policy if exists "student_media_public_read" on storage.objects;
create policy "student_media_public_read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'student-media');

drop policy if exists "student_media_owner_insert" on storage.objects;
create policy "student_media_owner_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'student-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "student_media_owner_update" on storage.objects;
create policy "student_media_owner_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'student-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'student-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "student_media_owner_delete" on storage.objects;
create policy "student_media_owner_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'student-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
