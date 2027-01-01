// The username+password migration in PGlite. auth is a stand-in, so this does not prove hosted
// Supabase behaviour (the hook also has to be switched on there).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role supabase_auth_admin;
  create schema auth; create schema realtime;
  create table auth.users (id uuid primary key, email text, email_change text default '');
  create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
  create function realtime.topic() returns text language sql stable as $$ select ''::text $$;
  create table realtime.messages (id bigint generated always as identity, topic text, event text, payload jsonb, private boolean);
  alter table realtime.messages enable row level security;
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql
    as $$ select $$;`);
for (const name of ["20261224000000_social_backend", "20261226000000_identity_claims_not_unique", "20261226010000_social_minimum_access", "20270101000000_username_password"])
  await db.exec(readFileSync(fileURLToPath(new URL(`../../../supabase/migrations/${name}.sql`, import.meta.url)), "utf8"));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const at = (name: string) => `${name}@users.everybodyiscool.netlify.app`;
const addUser = (n: number, email: string) => db.query("insert into auth.users (id, email) values ($1, $2)", [id(n), email]);
const addProfile = (n: number, name: string) =>
  db.query("insert into public.profiles (user_id, username, display_name, author_id, signing_key, key_proof) values ($1, $2, $2, $3, $4, $5)",
    [id(n), name, `author-${name}`, name.padEnd(44, "k"), "p".repeat(88)]);
const hook = async (email: string, provider = "email") => {
  const { rows } = await db.query<{ r: { error?: { message: string } } }>("select public.eic_before_user_created($1) r",
    [{ user: { email, app_metadata: { provider } } }]);
  return rows[0].r.error?.message ?? "ok";
};

await addUser(1, "gina@gmail.test");
await addProfile(1, "gina");

test("signup hook: only free login names, never a real address with a password", async () => {
  assert.equal(await hook(at("newperson")), "ok");
  assert.equal(await hook("victim@gmail.test"), "username_only");
  assert.equal(await hook(at("no-dashes")), "username_only");
  assert.equal(await hook(at("admin")), "username_reserved");
  assert.equal(await hook(at("gina")), "username_taken");
  assert.equal(await hook("victim@gmail.test", "google"), "ok");
  assert.equal(await hook(at("sneaky"), "google"), "username_only");
});

test("a password account keeps its login name, and no one else can take it", async () => {
  await addUser(2, at("pat"));
  await assert.rejects(addProfile(2, "other"), /username_taken/);
  await addUser(3, "sam@gmail.test");
  await assert.rejects(addProfile(3, "pat"), /username_taken/);
  await addProfile(2, "pat");
});

test("login addresses cannot be changed, in either direction", async () => {
  await assert.rejects(db.query("update auth.users set email = 'victim@gmail.test' where id = $1", [id(2)]), /login_email_fixed/);
  await assert.rejects(db.query("update auth.users set email_change = 'victim@gmail.test' where id = $1", [id(2)]), /login_email_fixed/);
  await assert.rejects(db.query("update auth.users set email = $1 where id = $2", [at("taken"), id(3)]), /login_email_fixed/);
  await db.query("update auth.users set email = 'sam2@gmail.test' where id = $1", [id(3)]);
});
