-- The database cannot verify key_proof, so an unverified claim must not reserve anything.
-- With these unique constraints, anyone holding another person's share file could claim their
-- author id or public key first and lock them out. Clients must verify key_proof, which names
-- the account it belongs to, before trusting a profile's signing_key.
begin;
alter table public.profiles drop constraint if exists profiles_author_id_key;
alter table public.profiles drop constraint if exists profiles_signing_key_key;
commit;
