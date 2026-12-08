create extension if not exists pgcrypto;

create type user_role as enum ('student', 'admin');

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role user_role not null default 'student',
  created_at timestamptz not null default now()
);

create table buildings (
  id text primary key,
  name text not null,
  meters_per_unit numeric not null default 0.12,
  width int not null default 480,
  height int not null default 800
);

create table map_versions (
  id uuid primary key default gen_random_uuid(),
  building_id text not null references buildings(id) on delete cascade,
  floor int not null,
  version int not null,
  storage_path text not null,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  unique (building_id, floor, version)
);

create unique index one_active_map on map_versions (building_id, floor) where is_active;

create table nav_nodes (
  id uuid primary key default gen_random_uuid(),
  building_id text not null references buildings(id) on delete cascade,
  floor int not null,
  x numeric not null,
  y numeric not null,
  kind text not null default 'hall' check (kind in ('hall', 'stairs', 'lift', 'entrance')),
  link_key text
);

create table nav_edges (
  id uuid primary key default gen_random_uuid(),
  a uuid not null references nav_nodes(id) on delete cascade,
  b uuid not null references nav_nodes(id) on delete cascade,
  check (a <> b),
  unique (a, b)
);

create table rooms (
  code text primary key,
  building_id text not null references buildings(id) on delete cascade,
  floor int not null,
  name text not null,
  svg_element_id text,
  door_x numeric not null,
  door_y numeric not null,
  node_id uuid references nav_nodes(id) on delete set null,
  is_entrance boolean not null default false
);

create table traversal_data (
  id uuid primary key default gen_random_uuid(),
  from_code text not null,
  to_code text not null,
  seconds int not null check (seconds >= 0),
  step_free boolean not null default false,
  created_at timestamptz not null default now()
);

create function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email) values (new.id, new.email);
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function handle_new_user();
