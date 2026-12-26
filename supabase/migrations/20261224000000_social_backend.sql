-- EIC social backend: accounts, friends, Discover, chat, vault sync.
-- DRAFT for docs/eic-social-backend/plan.md. Not applied to any hosted project.
-- Clients get no direct access to connections or blocks: only the functions at the end.
begin;
create schema if not exists private;
revoke all on schema private from public, anon;

create table private.reserved_usernames (name text primary key);

create table public.profiles (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  username     text not null unique check (username ~ '^[a-z0-9_]{3,30}$'),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  bio          text not null default '' check (char_length(bio) <= 160),
  avatar_id    text check (avatar_id ~ '^[a-z0-9-]{1,40}$'),
  listed       boolean not null default false,
  -- The vault's public identity. Clients verify key_proof before pinning signing_key.
  author_id    text not null unique check (author_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  signing_key  text not null unique check (char_length(signing_key) = 44),
  key_proof    text not null check (char_length(key_proof) = 88),
  created_at   timestamptz not null default now()
);
create index profiles_listed on public.profiles (created_at desc, user_id) where listed;

-- One row per pair, so two people requesting each other cannot create two friendships.
create table public.connections (
  user_a       uuid not null references auth.users(id) on delete cascade,
  user_b       uuid not null references auth.users(id) on delete cascade,
  requested_by uuid not null,
  status       text not null check (status in ('pending','accepted','withdrawn')),
  declined     boolean not null default false,  -- never shown to the requester
  requested_at timestamptz not null default now(),
  accepted_at  timestamptz,
  primary key (user_a, user_b),
  check (user_a < user_b), check (requested_by in (user_a, user_b))
);
create index connections_b on public.connections (user_b);
create index connections_requested on public.connections (requested_by, requested_at);

-- Mutable connection rows cannot serve as request-rate history: withdrawals and removals must not
-- restore a caller's quota. Keep only admitted request timestamps for the rolling daily limit.
create table private.connection_request_events (
  requester uuid not null references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now()
);
create index connection_request_events_window on private.connection_request_events (requester, requested_at);

create table public.blocks (
  blocker uuid not null references auth.users(id) on delete cascade,
  blocked uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked), check (blocker <> blocked)
);
create index blocks_blocked on public.blocks (blocked);

create table public.messages (
  id           uuid primary key,  -- chosen by the sender, so a retry cannot duplicate
  sender       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  recipient    uuid not null references auth.users(id) on delete cascade,
  envelope     jsonb not null check (octet_length(envelope::text) <= 16384),
  created_at   timestamptz not null default now(),
  delivered_at timestamptz,
  check (sender <> recipient)
);
create index messages_recipient on public.messages (recipient, created_at, id);
create index messages_sender on public.messages (sender, created_at, id);

create table public.conversation_state (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  peer_id uuid not null references auth.users(id) on delete cascade,
  last_read_at timestamptz, muted boolean not null default false, hidden boolean not null default false,
  primary key (user_id, peer_id)
);

create table public.vault_headers (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  meta jsonb not null check (octet_length(meta::text) <= 4096),
  created_at timestamptz not null default now()
);
-- record_key is a keyed hash and blob wraps the id and kind: raw vault ids contain names.
create table public.vault_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  record_key text not null check (record_key ~ '^[A-Za-z0-9_-]{43}$'),
  blob text check (octet_length(blob) <= 262144),  -- null means deleted
  version bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, record_key)
);
create index vault_records_changed on public.vault_records (user_id, updated_at, record_key);

-- Helpers -------------------------------------------------------------------
create function private.is_blocked(x uuid, y uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.blocks
    where (blocker = x and blocked = y) or (blocker = y and blocked = x)) $$;

create function private.are_friends(x uuid, y uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.connections
    where user_a = least(x, y) and user_b = greatest(x, y) and status = 'accepted')
  and not private.is_blocked(x, y) $$;

-- A declined request stays 'pending' to the requester but no longer shows them to the recipient.
create function private.can_see_profile(viewer uuid, owner uuid, is_listed boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select viewer = owner or (not private.is_blocked(viewer, owner) and (is_listed or exists (
    select 1 from public.connections where user_a = least(viewer, owner) and user_b = greatest(viewer, owner)
      and status in ('pending','accepted') and (requested_by = viewer or not declined)))) $$;

create function private.check_username() returns trigger
language plpgsql security definer set search_path = '' as $$ begin
  if exists (select 1 from private.reserved_usernames r where r.name = new.username) then
    raise exception 'username_reserved' using errcode = 'P0001';
  end if; return new; end $$;
create trigger profiles_username before insert or update of username on public.profiles
  for each row execute function private.check_username();

create function private.limit_messages() returns trigger
language plpgsql security definer set search_path = '' as $$ begin
  perform pg_advisory_xact_lock(hashtextextended(new.sender::text, 2));
  if (select count(*) from public.messages where sender = new.sender and created_at > now() - interval '1 minute') >= 60
  then raise exception 'rate_limited' using errcode = 'P0001'; end if; return new; end $$;
create trigger messages_limit before insert on public.messages
  for each row execute function private.limit_messages();

-- Live hints carry an id only. Clients then read the row under the normal access rules.
create function private.announce_message() returns trigger
language plpgsql security definer set search_path = '' as $$ begin
  if tg_op = 'INSERT' then
    perform realtime.send(jsonb_build_object('id', new.id), 'message', 'user:' || new.recipient, true);
    perform realtime.send(jsonb_build_object('id', new.id), 'message', 'user:' || new.sender, true);
  elsif old.delivered_at is null and new.delivered_at is not null then
    perform realtime.send(jsonb_build_object('id', new.id), 'delivered', 'user:' || new.sender, true);
  end if; return null; end $$;
create trigger messages_announce after insert or update on public.messages
  for each row execute function private.announce_message();

-- Friend actions. auth.uid() is always the actor; no function takes "who am I" as input.
create function private.request_connection(target uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); a uuid := least(me, target); b uuid := greatest(me, target); row_ public.connections; created_ boolean; n integer;
begin
  if me is null or target is null or me = target then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.profiles where user_id = me) then raise exception 'profile_required' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.profiles where user_id = target) then
    raise exception 'unavailable' using errcode = 'P0001'; end if;
  -- Pair lock orders requests and blocks. Re-check only after acquiring it so a committed block
  -- cannot race with a pending request inserted after the blocker deleted the old row.
  perform pg_advisory_xact_lock(hashtextextended(a::text || ':' || b::text, 3));
  -- Same answer for a missing person and a block, so a block is not disclosed.
  if private.is_blocked(me, target) then raise exception 'unavailable' using errcode = 'P0001'; end if;
  insert into public.connections (user_a, user_b, requested_by, status) values (a, b, me, 'pending') on conflict do nothing;
  get diagnostics n = row_count;
  created_ := n = 1;
  select * into row_ from public.connections where user_a = a and user_b = b for update;
  if row_.status = 'accepted' then return 'accepted'; end if;
  -- A retry of an unchanged pending request does not consume quota or re-notify its recipient.
  if not created_ and row_.requested_by = me and row_.status = 'pending' then return 'pending'; end if;
  if row_.requested_by <> me and row_.status = 'pending' then
    update public.connections set status = 'accepted', declined = false, accepted_at = now() where user_a = a and user_b = b;
    perform realtime.send('{}'::jsonb, 'connections', 'user:' || target, true);
    return 'accepted';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));
  delete from private.connection_request_events where requester = me and requested_at <= now() - interval '1 day';
  if (select count(*) from private.connection_request_events where requester = me) >= 30 then
    raise exception 'rate_limited' using errcode = 'P0001'; end if;
  insert into private.connection_request_events (requester) values (me);
  if row_.requested_by <> me then  -- they withdrew earlier; this is a fresh request from me
    update public.connections set requested_by = me, status = 'pending', declined = false, requested_at = now() where user_a = a and user_b = b;
  elsif row_.status = 'withdrawn' then
    update public.connections set status = 'pending', requested_at = now() where user_a = a and user_b = b;
  end if;
  if not row_.declined or row_.requested_by <> me then perform realtime.send('{}'::jsonb, 'connections', 'user:' || target, true); end if;
  return 'pending';
end $$;

create function private.respond_connection(requester uuid, accept boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if accept then
    update public.connections set status = 'accepted', declined = false, accepted_at = now()
      where user_a = least(me, requester) and user_b = greatest(me, requester)
        and requested_by = requester and requester <> me and status = 'pending' and not private.is_blocked(me, requester);
    if not found then raise exception 'unavailable' using errcode = 'P0001'; end if;
    perform realtime.send('{}'::jsonb, 'connections', 'user:' || requester, true);
    return 'accepted';
  end if;
  update public.connections set declined = true
    where user_a = least(me, requester) and user_b = greatest(me, requester)
      and requested_by = requester and requester <> me and status = 'pending';
  if not found then raise exception 'unavailable' using errcode = 'P0001'; end if;
  return 'declined';
end $$;

-- Unfriend, or take back my own request. A withdrawn request remembers a decline.
create function private.remove_connection(other uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  delete from public.connections where user_a = least(me, other) and user_b = greatest(me, other) and status = 'accepted';
  if found then perform realtime.send('{}'::jsonb, 'connections', 'user:' || other, true); return; end if;
  update public.connections set status = 'withdrawn'
    where user_a = least(me, other) and user_b = greatest(me, other) and requested_by = me and status = 'pending';
end $$;

create function private.block_person(other uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null or other = me then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtextextended(least(me, other)::text || ':' || greatest(me, other)::text, 3));
  insert into public.blocks (blocker, blocked) values (me, other) on conflict do nothing;
  delete from public.connections where user_a = least(me, other) and user_b = greatest(me, other);
end $$;

create function private.unblock_person(other uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  perform pg_advisory_xact_lock(hashtextextended(least(me, other)::text || ':' || greatest(me, other)::text, 3));
  delete from public.blocks where blocker = me and blocked = other;
end $$;

create function private.my_connections() returns table (peer_id uuid, state text, since timestamptz)
language sql stable security definer set search_path = '' as $$
  select case when user_a = auth.uid() then user_b else user_a end,
    case when status = 'accepted' then 'accepted' when requested_by = auth.uid() then 'requested' else 'incoming' end,
    coalesce(accepted_at, requested_at)
  from public.connections where auth.uid() in (user_a, user_b)
    and (status = 'accepted' or (status = 'pending' and (requested_by = auth.uid() or not declined))) $$;

-- Exact match only: this is what /<username> and "add by username" use.
create function private.find_username(name text) returns setof public.profiles
language sql stable security definer set search_path = '' as $$
  select p.* from public.profiles p where p.username = lower(btrim(name)) and auth.uid() is not null
    and not private.is_blocked(auth.uid(), p.user_id) $$;

create function private.mark_delivered(ids uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if cardinality(ids) > 200 then raise exception 'too_many' using errcode = 'P0001'; end if;
  update public.messages set delivered_at = now() where id = any(ids) and recipient = auth.uid() and delivered_at is null;
  get diagnostics n = row_count; return n;
end $$;

-- Compare-and-swap. expected = 0 creates. Returns null when another device won: reread, merge, retry.
create function private.put_vault_record(k text, b text, expected bigint) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v bigint; me uuid := auth.uid();
begin
  if not exists (select 1 from public.vault_headers where user_id = me) then raise exception 'no_vault' using errcode = 'P0001'; end if;
  if expected = 0 then
    perform pg_advisory_xact_lock(hashtextextended(me::text, 1));
    if exists (select 1 from public.vault_records where user_id = me and record_key = k) then return null; end if;
    if (select count(*) from public.vault_records where user_id = me) >= 5000 then raise exception 'vault_full' using errcode = 'P0001'; end if;
    insert into public.vault_records (user_id, record_key, blob) values (me, k, b) on conflict do nothing returning version into v;
  else
    update public.vault_records set blob = b, version = version + 1, updated_at = now()
      where user_id = me and record_key = k and version = expected returning version into v;
  end if;
  return v;
end $$;

-- Public entry points run as the caller and only forward to private. -------------
create function public.request_connection(target uuid) returns text language sql set search_path = '' as $$ select private.request_connection(target) $$;
create function public.respond_connection(requester uuid, accept boolean) returns text language sql set search_path = '' as $$ select private.respond_connection(requester, accept) $$;
create function public.remove_connection(other uuid) returns void language sql set search_path = '' as $$ select private.remove_connection(other) $$;
create function public.block_person(other uuid) returns void language sql set search_path = '' as $$ select private.block_person(other) $$;
create function public.unblock_person(other uuid) returns void language sql set search_path = '' as $$ select private.unblock_person(other) $$;
create function public.my_connections() returns table (peer_id uuid, state text, since timestamptz) language sql stable set search_path = '' as $$ select * from private.my_connections() $$;
create function public.find_username(name text) returns setof public.profiles language sql stable set search_path = '' as $$ select * from private.find_username(name) $$;
create function public.mark_delivered(ids uuid[]) returns integer language sql set search_path = '' as $$ select private.mark_delivered(ids) $$;
create function public.put_vault_record(k text, b text, expected bigint) returns bigint language sql set search_path = '' as $$ select private.put_vault_record(k, b, expected) $$;

-- Access rules ----------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.connections enable row level security;
alter table public.blocks enable row level security;
alter table public.messages enable row level security;
alter table public.conversation_state enable row level security;
alter table public.vault_headers enable row level security;
alter table public.vault_records enable row level security;
revoke all on public.profiles, public.connections, public.blocks, public.messages, public.conversation_state,
  public.vault_headers, public.vault_records from public, anon, authenticated;

create policy see on public.profiles for select to authenticated using (private.can_see_profile((select auth.uid()), user_id, listed));
create policy create_own on public.profiles for insert to authenticated with check (user_id = (select auth.uid()));
create policy edit_own on public.profiles for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select on public.profiles to authenticated;
grant insert (user_id, username, display_name, bio, avatar_id, author_id, signing_key, key_proof) on public.profiles to authenticated;
grant update (username, display_name, bio, avatar_id, listed) on public.profiles to authenticated;

create policy own on public.blocks for select to authenticated using (blocker = (select auth.uid()));
grant select on public.blocks to authenticated;

create policy mine on public.messages for select to authenticated using ((select auth.uid()) in (sender, recipient));
create policy send on public.messages for insert to authenticated
  with check (sender = (select auth.uid()) and private.are_friends(sender, recipient));
grant select on public.messages to authenticated;
grant insert (id, recipient, envelope) on public.messages to authenticated;

create policy own on public.conversation_state for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.conversation_state to authenticated;

create policy own on public.vault_headers for select to authenticated using (user_id = (select auth.uid()));
create policy create_own on public.vault_headers for insert to authenticated with check (user_id = (select auth.uid()));
grant select on public.vault_headers to authenticated;
grant insert (meta) on public.vault_headers to authenticated;  -- no update: a second device cannot replace the vault
create policy own on public.vault_records for select to authenticated using (user_id = (select auth.uid()));
grant select on public.vault_records to authenticated;

-- Each person may listen to their own channel. No insert policy, so clients cannot broadcast.
create policy own_channel on realtime.messages for select to authenticated
  using ((select realtime.topic()) = 'user:' || (select auth.uid())::text);

revoke execute on all functions in schema private from public, anon;
revoke all on private.connection_request_events from public, anon, authenticated;
revoke execute on function public.request_connection(uuid), public.respond_connection(uuid, boolean), public.remove_connection(uuid),
  public.block_person(uuid), public.unblock_person(uuid), public.my_connections(), public.find_username(text),
  public.mark_delivered(uuid[]), public.put_vault_record(text, text, bigint) from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.can_see_profile(uuid, uuid, boolean), private.are_friends(uuid, uuid),
  private.request_connection(uuid), private.respond_connection(uuid, boolean), private.remove_connection(uuid),
  private.block_person(uuid), private.unblock_person(uuid), private.my_connections(), private.find_username(text),
  private.mark_delivered(uuid[]), private.put_vault_record(text, text, bigint),
  public.request_connection(uuid), public.respond_connection(uuid, boolean), public.remove_connection(uuid),
  public.block_person(uuid), public.unblock_person(uuid), public.my_connections(), public.find_username(text),
  public.mark_delivered(uuid[]), public.put_vault_record(text, text, bigint) to authenticated;
-- Seed: reserved usernames. Generated from packages/social/src/reserved-usernames.ts;
-- the test in that folder fails if the two lists differ.
insert into private.reserved_usernames (name) values
  ('about'),
  ('admin'),
  ('api'),
  ('auth'),
  ('billing'),
  ('block'),
  ('blocks'),
  ('chat'),
  ('compose'),
  ('connections'),
  ('cookie-jar'),
  ('discover'),
  ('draw'),
  ('edit'),
  ('feed'),
  ('friends'),
  ('graph'),
  ('help'),
  ('home'),
  ('inbox'),
  ('item'),
  ('landing'),
  ('learn-piano'),
  ('login'),
  ('logout'),
  ('market'),
  ('me'),
  ('messages'),
  ('music-library'),
  ('new'),
  ('not-found'),
  ('notifications'),
  ('null'),
  ('onboarding'),
  ('privacy'),
  ('profile'),
  ('root'),
  ('search'),
  ('settings'),
  ('shared'),
  ('showcase'),
  ('sign-in'),
  ('sign-out'),
  ('sign-up'),
  ('signup'),
  ('stickers'),
  ('support'),
  ('system'),
  ('terms'),
  ('tools'),
  ('undefined'),
  ('unlock'),
  ('user'),
  ('users'),
  ('vault'),
  ('well-known'),
  ('word-graphs');
commit;
