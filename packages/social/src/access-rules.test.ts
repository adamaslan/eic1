// Access-rule checks for the social migration, in PGlite (in-process Postgres). auth and realtime are
// stand-ins, so this does not prove hosted Supabase behaviour. Runs in npm test on every PR.
// so this does not prove hosted Supabase behaviour. Run: see plan.md, "Check the schema yourself".
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create schema auth; create schema realtime;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create function realtime.topic() returns text language sql stable as $$ select current_setting('test.topic', true) $$;
  create table realtime.messages (id bigint generated always as identity, topic text, event text, payload jsonb, private boolean);
  alter table realtime.messages enable row level security;
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql security definer
    as $$ insert into realtime.messages (topic, event, payload, private) values (topic, event, payload, private) $$;
  grant usage on schema auth, realtime, public to anon, authenticated; grant select, insert on realtime.messages to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;`);
await db.exec(readFileSync(fileURLToPath(new URL("../../../supabase/migrations/20261224000000_social_backend.sql", import.meta.url)), "utf8"));
await db.exec(readFileSync(fileURLToPath(new URL("../../../supabase/migrations/20261226000000_identity_claims_not_unique.sql", import.meta.url)), "utf8"));
await db.exec(readFileSync(fileURLToPath(new URL("../../../supabase/migrations/20261226010000_social_minimum_access.sql", import.meta.url)), "utf8"));
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [A, B, C, D] = [1, 2, 3, 4].map(id);
const as = (uid, sql, params = [], topic = "") => db.transaction(async (tx) => {
  await tx.query("select set_config('test.uid', $1, true), set_config('test.topic', $2, true)", [uid ?? "", topic]);
  await tx.exec(`set local role ${uid ? "authenticated" : "anon"}`);
  return (await tx.query(sql, params)).rows;
});
const denied = (p, why = /permission denied|row-level security/) => assert.rejects(p, why);
const addProfile = (u, name, extra = "") => as(u, `insert into public.profiles (user_id, username, display_name, author_id, signing_key, key_proof)
  values ($1, $2, $2, $3, $4, $5) ${extra}`, [u, name, `author-${name}`, name.padEnd(44, "k"), "p".repeat(88)]);
const request = (u, t) => as(u, "select public.request_connection($1) r", [t]).then((r) => r[0].r);
const respond = (u, t, ok) => as(u, "select public.respond_connection($1, $2) r", [t, ok]);
const mine = (u) => as(u, "select peer_id, state from public.my_connections()");
const send = (u, t, m) => as(u, "insert into public.messages (id, recipient, envelope) values ($1, $2, '{\"c\":1}')", [m, t]);
await db.query("insert into auth.users select unnest($1::uuid[])", [[A, B, C, D]]);
for (const [u, n] of [[A, "alice"], [B, "bob"], [C, "carol"], [D, "dave"]]) await addProfile(u, n);

test("signed-out visitors can read and call nothing", async () => {
  for (const t of ["profiles", "connections", "blocks", "messages", "conversation_state", "vault_headers", "vault_records"]) await denied(as(null, `select * from public.${t}`));
  await denied(as(null, "select * from public.find_username('alice')")); await denied(as(null, "select public.request_connection($1)", [A]));
});
test("profiles give up only an id and a username; no readable profile, message or vault writes", async () => {
  assert.deepEqual(Object.keys((await as(B, "select * from public.find_username('alice')"))[0]), ["user_id"]);
  for (const c of ["author_id", "signing_key", "key_proof", "bio", "avatar_id", "listed", "display_name", "*"])
    await denied(as(A, `select ${c} from public.profiles`));
  for (const set of ["listed = true", "bio = 'x'", "avatar_id = 'x'", "display_name = 'x'"])
    await denied(as(A, `update public.profiles set ${set} where user_id = $1`, [A]));
  await denied(send(A, B, id(90)));
  await denied(as(A, "insert into public.vault_headers (meta) values ('{}')"));
  await denied(as(A, "select public.put_vault_record($1,'x',0)", ["r".repeat(43)]));
  await denied(as(A, "select public.mark_delivered($1)", [[id(90)]]));
  await denied(as(A, "insert into public.conversation_state (peer_id) values ($1)", [B]));
});
test("profiles: hidden by default, exact lookup works, no impersonation or key change", async () => {
  // Test-only: grant back the closed writes so the row rules behind them stay covered.
  await db.exec(`grant insert (id, recipient, envelope) on public.messages to authenticated;
  grant insert (meta) on public.vault_headers to authenticated;
  grant execute on function public.put_vault_record(text, text, bigint), private.put_vault_record(text, text, bigint),
    public.mark_delivered(uuid[]), private.mark_delivered(uuid[]) to authenticated;`);
  assert.equal((await as(B, "select user_id from public.profiles where user_id = $1", [A])).length, 0);
  assert.equal((await as(B, "select * from public.find_username(' ALICE ')")).length, 1);
  assert.equal((await as(B, "update public.profiles set username = 'mallory' where user_id = $1 returning user_id", [A])).length, 0);
  await denied(as(A, "update public.profiles set signing_key = $1", ["z".repeat(44)]));
  await assert.rejects(as(A, "update public.profiles set username = 'discover' where user_id = $1", [A]), /username_reserved/);
  await assert.rejects(as(A, "update public.profiles set username = 'bob' where user_id = $1", [A]), /unique/);
});
test("connections: no direct access, only the recipient accepts, strangers cannot message", async () => {
  await denied(as(B, "select * from public.connections"));
  await denied(as(B, "insert into public.connections values ($1,$2,$2,'accepted')", [A, B]));
  await denied(send(B, A, id(100)));
  assert.equal(await request(B, A), "pending"); assert.equal(await request(B, A), "pending");
  await denied(send(B, A, id(100)));
  await assert.rejects(respond(B, A, true), /unavailable/);
  assert.deepEqual(await mine(A), [{ peer_id: B, state: "incoming" }]);
  await respond(A, B, true);
  assert.deepEqual(await mine(B), [{ peer_id: A, state: "accepted" }]);
});
test("messages: private to the pair, no forged sender or time, retry does not duplicate, only recipient confirms", async () => {
  await send(B, A, id(101)); await assert.rejects(send(B, A, id(101)), /duplicate key/);
  assert.equal((await as(A, "select sender from public.messages"))[0].sender, B);
  assert.equal((await as(C, "select * from public.messages")).length, 0);
  await denied(as(C, "insert into public.messages (id, sender, recipient, envelope) values ($1,$2,$3,'{}')", [id(102), B, A]));
  await denied(as(B, "insert into public.messages (id, recipient, envelope, created_at) values ($1,$2,'{}', now())", [id(103), A]));
  await denied(as(A, "update public.messages set envelope = '{}'"));
  const mark = (u) => as(u, "select public.mark_delivered($1) n", [[id(101)]]).then((r) => r[0].n);
  assert.equal(await mark(C), 0); assert.equal(await mark(B), 0); assert.equal(await mark(A), 1); assert.equal(await mark(A), 0);
});
test("live channel: only my own, and clients cannot broadcast", async () => {
  assert.ok((await as(A, "select * from realtime.messages", [], `user:${A}`)).length > 0);
  assert.equal((await as(C, "select * from realtime.messages", [], `user:${A}`)).length, 0);
  await denied(as(C, "insert into realtime.messages (topic) values ($1)", [`user:${A}`], `user:${A}`));
  const rows = (await db.query("select payload, private from realtime.messages where event = 'message'")).rows;
  assert.ok(rows.every((r) => r.private && Object.keys(r.payload).join() === "id"));
});
test("a decline is not disclosed and cannot be reset by withdrawing", async () => {
  assert.equal(await request(C, A), "pending"); await respond(A, C, false);
  assert.deepEqual(await mine(C), [{ peer_id: A, state: "requested" }]);
  await as(C, "select public.remove_connection($1)", [A]); assert.equal((await mine(C)).length, 0);
  assert.equal(await request(C, A), "pending"); assert.ok(!(await mine(A)).some((r) => r.peer_id === C));
  assert.equal(await request(A, C), "accepted");
});
test("two people requesting each other become friends once", async () => {
  await request(C, D); assert.equal(await request(D, C), "accepted");
  assert.equal((await db.query("select count(*)::int n from public.connections where user_a = $1 and user_b = $2", [C, D])).rows[0].n, 1);
});
test("unfriend and block both stop messages; a block hides each from the other", async () => {
  await as(D, "select public.remove_connection($1)", [C]); await denied(send(C, D, id(110)));
  await as(A, "select public.block_person($1)", [B]); await denied(send(B, A, id(111))); await denied(send(A, B, id(112)));
  assert.equal((await as(B, "select * from public.find_username('alice')")).length, 0);
  assert.equal((await as(B, "select user_id from public.profiles where user_id = $1", [A])).length, 0);
  assert.equal((await as(B, "select * from public.blocks")).length, 0);
  const errs = await Promise.all([A, id(99)].map((t) => request(B, t).catch((e) => e.message)));
  assert.equal(errs[0], errs[1]);
  await as(A, "select public.unblock_person($1)", [B]); await denied(send(B, A, id(113)));
});
test("vault: one per account, never replaced, stale writes refused, invisible to others", async () => {
  const put = (u, k, b, v) => as(u, "select public.put_vault_record($1,$2,$3) v", [k, b, v]).then((r) => r[0].v);
  const k = "r".repeat(43);
  await assert.rejects(put(A, k, "x", 0), /no_vault/);
  await as(A, "insert into public.vault_headers (meta) values ('{\"v\":1}')");
  await assert.rejects(as(A, "insert into public.vault_headers (meta) values ('{\"v\":2}')"), /duplicate key/);
  await denied(as(A, "update public.vault_headers set meta = '{}'"));
  assert.equal(Number(await put(A, k, "one", 0)), 1); assert.equal(Number(await put(A, k, "two", 1)), 2);
  assert.equal(await put(A, k, "stale", 1), null); assert.equal(await put(A, k, "stale", 0), null);
  assert.equal((await as(A, "select blob from public.vault_records"))[0].blob, "two");
  assert.equal((await as(B, "select * from public.vault_records")).length, 0);
  await denied(as(A, "update public.vault_records set blob = 'x'")); await assert.rejects(put(A, "playlist:secret name", "x", 0), /check constraint/);
});
test("limits: 60 messages a minute, 30 requests a day, oversize refused", async () => {
  await assert.rejects(as(A, "insert into public.messages (id, recipient, envelope) values ($1,$2, jsonb_build_object('c', repeat('x', 17000)))", [id(300), C]), /check constraint/);
  for (let i = 0; i < 60; i++) await send(A, C, id(400 + i)); await assert.rejects(send(A, C, id(499)), /rate_limited/);
  const many = Array.from({ length: 31 }, (_, i) => id(600 + i)); await db.query("insert into auth.users select unnest($1::uuid[])", [many]);
  for (const [i, u] of many.entries()) await addProfile(u, `person_${i}`);
  let ok = 0; for (const u of many) { try { await request(B, u); ok++; } catch (e) { assert.match(e.message, /rate_limited/); } }
  assert.ok(ok >= 29 && ok <= 30, `allowed ${ok}`);
});
test("deleting an account removes its rows", async () => {
  await db.query("delete from auth.users where id = $1", [A]);
  for (const [t, c] of [["profiles", "user_id"], ["messages", "sender"], ["messages", "recipient"], ["vault_records", "user_id"], ["connections", "user_a"]])
    assert.equal((await db.query(`select count(*)::int n from public.${t} where ${c} = $1`, [A])).rows[0].n, 0, t);
});

test("copying someone's public identity first cannot lock them out", async () => {
  const [E, F] = [5, 6].map(id);
  await db.query("insert into auth.users select unnest($1::uuid[])", [[E, F]]);
  const claim = (u, name) => as(u, `insert into public.profiles (user_id, username, display_name, author_id, signing_key, key_proof)
    values ($1, $2, $2, 'author-victim', $3, $4)`, [u, name, "v".repeat(44), "p".repeat(88)]);
  await claim(E, "squatter");
  await claim(F, "victim");
});
