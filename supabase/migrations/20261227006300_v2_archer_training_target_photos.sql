begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('archer-training-target-photos','archer-training-target-photos',false,5242880,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp','image/gif'];
create policy "Training target photos owner read"
on storage.objects for select to authenticated
using(bucket_id='archer-training-target-photos' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "Training target photos owner insert"
on storage.objects for insert to authenticated
with check(bucket_id='archer-training-target-photos' and (storage.foldername(name))[1]=auth.uid()::text
 and exists(select 1 from public.user_accounts u where u.id=auth.uid() and u.status='active'));
create policy "Training target photos owner update"
on storage.objects for update to authenticated
using(bucket_id='archer-training-target-photos' and (storage.foldername(name))[1]=auth.uid()::text)
with check(bucket_id='archer-training-target-photos' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "Training target photos owner delete"
on storage.objects for delete to authenticated
using(bucket_id='archer-training-target-photos' and (storage.foldername(name))[1]=auth.uid()::text);
commit;
