-- Username + password accounts. Supabase Auth needs an email, so each one gets a synthetic address
-- <username>@users.everybodyiscool.netlify.app that receives no mail. "Confirm email" must be off,
-- so these rules stop that from being used to claim a real address or someone else's username.
begin;

create function private.password_email(name text) returns text
language sql immutable set search_path = '' as $$ select name || '@users.everybodyiscool.netlify.app' $$;

create function private.is_password_email(email text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(lower(email) like '%@users.everybodyiscool.netlify.app', false) $$;

-- Auth hook "Before User Created". Must be switched on in the dashboard.
-- Refusing real addresses for email signups matters: an unverified password account on a real
-- address would later be linked to that person's Google sign-in.
create function public.eic_before_user_created(event jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  address text := lower(coalesce(event->'user'->>'email', ''));
  name text := split_part(lower(coalesce(event->'user'->>'email', '')), '@', 1);
  refusal text;
begin
  if coalesce(event->'user'->'app_metadata'->>'provider', '') <> 'email' then
    if private.is_password_email(address) then refusal := 'username_only'; end if;
  elsif address <> private.password_email(name) or name !~ '^[a-z0-9_]{3,30}$' then
    refusal := 'username_only';
  elsif exists (select 1 from private.reserved_usernames r where r.name = split_part(address, '@', 1)) then
    refusal := 'username_reserved';
  elsif exists (select 1 from public.profiles p where p.username = split_part(address, '@', 1)) then
    refusal := 'username_taken';
  end if;
  if refusal is null then return '{}'::jsonb; end if;
  return jsonb_build_object('error', jsonb_build_object('http_code', 400, 'message', refusal));
end $$;
revoke execute on function public.eic_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.eic_before_user_created(jsonb) to supabase_auth_admin;

-- A password account's profile name is its login name, and nobody else may take it.
create function private.match_login_name() returns trigger
language plpgsql security definer set search_path = '' as $$
declare address text;
begin
  select lower(u.email) into address from auth.users u where u.id = new.user_id;
  if private.is_password_email(address) then
    if address <> private.password_email(new.username) then
      raise exception 'username_taken' using errcode = 'P0001';
    end if;
  elsif exists (select 1 from auth.users u where lower(u.email) = private.password_email(new.username)) then
    raise exception 'username_taken' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger profiles_login_name before insert or update of username on public.profiles
  for each row execute function private.match_login_name();

-- The login name cannot be swapped for a real address later.
create function private.keep_login_email() returns trigger
language plpgsql security definer set search_path = '' as $$ begin
  if (private.is_password_email(old.email)
        and (new.email is distinct from old.email or coalesce(new.email_change, '') <> ''))
     or (not private.is_password_email(old.email)
        and (private.is_password_email(new.email) or private.is_password_email(new.email_change))) then
    raise exception 'login_email_fixed' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger eic_keep_login_email before update of email, email_change on auth.users
  for each row execute function private.keep_login_email();
commit;
