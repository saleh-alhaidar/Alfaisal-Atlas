insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('maps', 'maps', false, 5242880, array['image/svg+xml'])
on conflict (id) do nothing;

create policy "read map files" on storage.objects for select to authenticated
  using (bucket_id = 'maps');

create policy "upload map files" on storage.objects for insert to authenticated
  with check (bucket_id = 'maps' and public.is_admin());

create policy "replace map files" on storage.objects for update to authenticated
  using (bucket_id = 'maps' and public.is_admin());

create policy "delete map files" on storage.objects for delete to authenticated
  using (bucket_id = 'maps' and public.is_admin());

alter publication supabase_realtime add table traversal_data;
alter publication supabase_realtime add table map_versions;
