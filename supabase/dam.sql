-- DAM Good Coffee: points, customer + staff logins, events calendar. Used only by api/_dam.js (service role).
-- Every table is locked (RLS on, no policies), so nothing here is readable from a browser.
-- All names start with dam_, so this moves to DAM's own Supabase project by running this file there.

create table if not exists public.dam_members (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,                       -- 6 digits, on the customer's card
  name text not null,
  email text not null unique,
  phone text,
  role text not null default 'customer' check (role in ('customer','staff','owner')),
  pass text,                                       -- scrypt salt:hash, null until they set one
  points integer not null default 0 check (points >= 0),
  created_at timestamptz not null default now()
);
create table if not exists public.dam_sessions (
  hash text primary key,
  member_id uuid references public.dam_members(id) on delete cascade,  -- null = DesiWeb owner
  expires timestamptz not null
);
create index if not exists dam_sessions_member on public.dam_sessions(member_id);
create table if not exists public.dam_links (       -- "set your password" links
  hash text primary key,
  member_id uuid not null references public.dam_members(id) on delete cascade,
  expires timestamptz not null
);
create table if not exists public.dam_attempts (    -- slows down password guessing and form spam
  id bigint generated always as identity primary key,
  key text not null,
  at timestamptz not null default now()
);
create index if not exists dam_attempts_key on public.dam_attempts(key, at);
create table if not exists public.dam_points (      -- every change, never edited
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.dam_members(id) on delete cascade,
  delta integer not null,
  kind text not null check (kind in ('welcome','earn','redeem','adjust','undo')),
  note text,
  by_name text,
  key text not null unique,                        -- stops a double tap from counting twice
  reverses uuid unique references public.dam_points(id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists dam_points_member on public.dam_points(member_id, at desc);
create table if not exists public.dam_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'event' check (kind in ('event','booking','blocked')),
  status text not null default 'draft' check (status in ('draft','live','pending','confirmed','declined','canceled')),
  title text not null,
  date date not null,
  start_time text,
  end_time text,
  location text,
  details text,
  image text,
  rsvp boolean not null default true,
  capacity integer check (capacity > 0),
  contact_name text,
  contact_phone text,
  guests text,
  created_at timestamptz not null default now()
);
create index if not exists dam_events_date on public.dam_events(date);
create table if not exists public.dam_rsvps (
  event_id uuid not null references public.dam_events(id) on delete cascade,
  member_id uuid not null references public.dam_members(id) on delete cascade,
  party integer not null default 1 check (party between 1 and 10),
  at timestamptz not null default now(),
  primary key (event_id, member_id)
);
create table if not exists public.dam_settings (
  id integer primary key default 1 check (id = 1),
  per_dollar integer not null default 1 check (per_dollar between 0 and 100),
  welcome integer not null default 10 check (welcome between 0 and 10000),
  rewards jsonb not null default '[]'
);
insert into public.dam_settings (id, rewards) values (1, '[{"id":"pastry","name":"Free pastry","cost":50},{"id":"drink","name":"Any drink on us","cost":75},{"id":"socks","name":"DAM crew socks","cost":250}]')
  on conflict (id) do nothing;

alter table public.dam_members enable row level security;
alter table public.dam_sessions enable row level security;
alter table public.dam_links enable row level security;
alter table public.dam_attempts enable row level security;
alter table public.dam_points enable row level security;
alter table public.dam_events enable row level security;
alter table public.dam_rsvps enable row level security;
alter table public.dam_settings enable row level security;

-- Adds or takes points in one step: no double taps, never below zero.
create or replace function public.dam_move_points(p_member uuid, p_delta integer, p_kind text, p_note text, p_by text, p_key text, p_reverses uuid default null)
returns integer language plpgsql security definer set search_path = public as $$
declare bal integer;
begin
  select points into bal from dam_members where id = p_member for update;
  if not found then raise exception 'DAM_NO_MEMBER'; end if;
  if exists (select 1 from dam_points where key = p_key) then return bal; end if;
  if p_reverses is not null and exists (select 1 from dam_points where reverses = p_reverses) then raise exception 'DAM_UNDONE'; end if;
  if bal + p_delta < 0 then raise exception 'DAM_SHORT'; end if;
  insert into dam_points (member_id, delta, kind, note, by_name, key, reverses) values (p_member, p_delta, p_kind, p_note, p_by, p_key, p_reverses);
  update dam_members set points = bal + p_delta where id = p_member;
  return bal + p_delta;
end $$;

-- "I'm going": checks the event is open and there's room, in one step.
create or replace function public.dam_rsvp(p_event uuid, p_member uuid, p_party integer, p_today date)
returns integer language plpgsql security definer set search_path = public as $$
declare e dam_events; taken integer;
begin
  select * into e from dam_events where id = p_event for update;
  if not found or e.kind <> 'event' or e.status <> 'live' or not e.rsvp or e.date < p_today then raise exception 'DAM_CLOSED'; end if;
  if p_party < 1 then delete from dam_rsvps where event_id = p_event and member_id = p_member;
  else
    select coalesce(sum(party), 0) into taken from dam_rsvps where event_id = p_event and member_id <> p_member;
    if e.capacity is not null and taken + p_party > e.capacity then raise exception 'DAM_FULL'; end if;
    insert into dam_rsvps (event_id, member_id, party) values (p_event, p_member, p_party)
      on conflict (event_id, member_id) do update set party = excluded.party;
  end if;
  return (select coalesce(sum(party), 0)::int from dam_rsvps where event_id = p_event);
end $$;
revoke execute on function public.dam_move_points(uuid, integer, text, text, text, text, uuid) from public;
revoke execute on function public.dam_rsvp(uuid, uuid, integer, date) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function public.dam_move_points(uuid, integer, text, text, text, text, uuid) from anon, authenticated;
    revoke execute on function public.dam_rsvp(uuid, uuid, integer, date) from anon, authenticated;
    grant execute on function public.dam_move_points(uuid, integer, text, text, text, text, uuid) to service_role;
    grant execute on function public.dam_rsvp(uuid, uuid, integer, date) to service_role;
  end if;
end $$;
