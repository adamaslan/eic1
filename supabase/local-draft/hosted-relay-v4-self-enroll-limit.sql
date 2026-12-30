-- EIC relay v4: make the daily self-enrollment limit work (LOCAL DRAFT). Applies AFTER hosted-relay-v3-admission.sql.
-- NOT applied anywhere. Owner confirmation required before hosted installation.
-- Undo (manual): restore eic_relay_config() from hosted-relay.sql and eic_relay_claim_self_enroll() from
--   hosted-self-enroll.sql.
--
-- The Edge entry reads config.self_enroll_per_day, but eic_relay_config() never returned it, so the entry
-- passed a limit of 0. The claim function still granted the first insert of each day, so exactly one new
-- person could join Discover per day, and setting the limit to 0 did not switch joining off.
-- Both functions are replaced in place; existing grants are kept. No table or row is changed.
begin;

create or replace function public.eic_relay_config() returns jsonb
language sql security definer set search_path = pg_catalog as $$
  select jsonb_build_object('enabled', enabled, 'keys', public_keys, 'origins', origins,
    'self_enroll_per_day', self_enroll_per_day) from eic_relay.config where id = true
$$;

create or replace function public.eic_relay_claim_self_enroll(p_limit integer) returns boolean
language plpgsql security definer set search_path = pg_catalog as $$
declare ok boolean;
begin
  if p_limit is null or p_limit <= 0 then return false; end if;
  insert into eic_relay.self_enroll_daily (day, claimed) values (current_date, 1)
    on conflict (day) do update set claimed = eic_relay.self_enroll_daily.claimed + 1
    where eic_relay.self_enroll_daily.claimed < p_limit;
  ok := found;
  return ok;
end
$$;

commit;
