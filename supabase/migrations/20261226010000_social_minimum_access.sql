-- Open only what the shipped screens need: sign in, a username, and friends.
-- Readable profiles, chat and vault sync are not built yet, so the server refuses them.
-- Each later feature grants back what it needs in its own migration.
begin;

-- Profiles: other people can read a user id and a username, nothing else.
revoke select on public.profiles from authenticated;
grant select (user_id, username) on public.profiles to authenticated;
revoke insert (bio, avatar_id) on public.profiles from authenticated;
revoke update (display_name, bio, avatar_id, listed) on public.profiles from authenticated;
create function private.minimal_profile() returns trigger
language plpgsql set search_path = '' as $$ begin
  new.display_name := new.username; return new; end $$;
revoke execute on function private.minimal_profile() from public, anon;
create trigger profiles_minimal before insert or update on public.profiles
  for each row execute function private.minimal_profile();
alter table public.profiles add constraint profiles_not_readable_yet
  check (not listed and bio = '' and avatar_id is null);

-- Messages and the vault: no client writes until a client that encrypts ships.
revoke insert (id, recipient, envelope) on public.messages from authenticated;
revoke insert (meta) on public.vault_headers from authenticated;
revoke insert, update, delete on public.conversation_state from authenticated;
revoke execute on function public.put_vault_record(text, text, bigint), private.put_vault_record(text, text, bigint),
  public.mark_delivered(uuid[]), private.mark_delivered(uuid[]) from authenticated;

-- Add-by-username needs the person's id and nothing more.
drop function public.find_username(text);
drop function private.find_username(text);
create function private.find_username(name text) returns table (user_id uuid)
language sql stable security definer set search_path = '' as $$
  select p.user_id from public.profiles p where p.username = lower(btrim(name)) and auth.uid() is not null
    and not private.is_blocked(auth.uid(), p.user_id) $$;
create function public.find_username(name text) returns table (user_id uuid)
language sql stable set search_path = '' as $$ select * from private.find_username(name) $$;
revoke execute on function private.find_username(text), public.find_username(text) from public, anon;
grant execute on function private.find_username(text), public.find_username(text) to authenticated;
commit;
