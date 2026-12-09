create function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

alter table profiles enable row level security;
alter table buildings enable row level security;
alter table map_versions enable row level security;
alter table nav_nodes enable row level security;
alter table nav_edges enable row level security;
alter table rooms enable row level security;
alter table traversal_data enable row level security;

create policy "own profile" on profiles for select to authenticated
  using (id = auth.uid() or is_admin());

create policy "read buildings" on buildings for select to authenticated using (true);
create policy "write buildings" on buildings for all to authenticated using (is_admin()) with check (is_admin());

create policy "read maps" on map_versions for select to authenticated using (true);
create policy "write maps" on map_versions for all to authenticated using (is_admin()) with check (is_admin());

create policy "read nodes" on nav_nodes for select to authenticated using (true);
create policy "write nodes" on nav_nodes for all to authenticated using (is_admin()) with check (is_admin());

create policy "read edges" on nav_edges for select to authenticated using (true);
create policy "write edges" on nav_edges for all to authenticated using (is_admin()) with check (is_admin());

create policy "read rooms" on rooms for select to authenticated using (true);
create policy "write rooms" on rooms for all to authenticated using (is_admin()) with check (is_admin());

create policy "log trips" on traversal_data for insert to authenticated with check (true);
create policy "admin reads trips" on traversal_data for select to authenticated using (is_admin());

revoke update on profiles from authenticated;
revoke insert, delete on profiles from authenticated;
