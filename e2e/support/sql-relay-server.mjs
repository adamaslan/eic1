// The deployed relay, run locally: the real Edge entry (supabase/functions/eic-relay/entry.ts) on the real
// hosted SQL inside PGlite. Only two things are stood in: the Deno listener and Cloudflare's siteverify call.
// Not proven here: hosted Supabase itself, PostgREST, concurrent database sessions.
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { PGlite } from '@electric-sql/pglite';

const PORT = Number(process.env.EIC_SQL_RELAY_PORT ?? 54321);
const ORIGIN = process.env.APP_ORIGIN ?? 'http://localhost:5173';
const PROJECT_URL = 'http://supabase.local';
// Same order the hosted project applies them.
const MIGRATIONS = ['hosted-relay', 'hosted-relay-v2-members', 'hosted-self-enroll', 'hosted-relay-v3-admission', 'hosted-directory', 'hosted-relay-v4-self-enroll-limit'];

const db = new PGlite();
await db.exec('create role anon; create role authenticated; create role service_role;');
for (const name of MIGRATIONS) await db.exec(await readFile(`supabase/local-draft/${name}.sql`, 'utf8'));
await db.query('update eic_relay.config set enabled = true, origins = $1', [[ORIGIN]]);
const signatures = new Map((await db.query(
  "select proname, prorettype = 'void'::regtype as returns_void from pg_proc where proname like 'eic\\_relay\\_%' and pronamespace = 'public'::regnamespace",
)).rows.map((row) => [row.proname, row.returns_void]));
// From here on the database sees what PostgREST would: the service role only, so a missing grant fails.
await db.exec('set role service_role');

const usedTokens = new Set();
globalThis.fetch = async (input, init) => {
  const url = String(input);
  if (url === 'https://challenges.cloudflare.com/turnstile/v0/siteverify') {
    const token = new URLSearchParams(init.body).get('response') ?? '';
    const success = /^synthetic-token-[a-z0-9-]+$/.test(token) && !usedTokens.has(token);
    usedTokens.add(token);
    return Response.json({ success });
  }
  const name = url.startsWith(`${PROJECT_URL}/rest/v1/rpc/`) ? url.slice(url.lastIndexOf('/') + 1) : null;
  if (!name || !signatures.has(name)) return new Response('unknown', { status: 404 });
  const args = JSON.parse(init.body);
  const keys = Object.keys(args);
  if (keys.some((key) => !/^p_[a-z_]+$/.test(key))) return new Response('bad argument', { status: 400 });
  try {
    const values = keys.map((key) => (args[key] !== null && typeof args[key] === 'object' && !Array.isArray(args[key]) ? JSON.stringify(args[key]) : args[key]));
    const { rows } = await db.query(`select public.${name}(${keys.map((key, i) => `${key} => $${i + 1}`).join(', ')}) as value`, values);
    return signatures.get(name) ? new Response(null, { status: 204 }) : Response.json(rows[0].value);
  } catch (error) {
    console.error(`rpc ${name} failed: ${error.message}`);
    return new Response(JSON.stringify({ message: error.message }), { status: 400 });
  }
};

let handler;
const env = { SUPABASE_URL: PROJECT_URL, SUPABASE_SERVICE_ROLE_KEY: 'local-only', TURNSTILE_SECRET_KEY: 'local-only' };
globalThis.Deno = { env: { get: (key) => env[key] }, serve: (fn) => { handler = fn; } };
// Bundled inside the repo tree so bare imports resolve, then removed.
const directory = await mkdtemp(join(tmpdir(), 'eic-sql-relay-'));
try {
  const bundled = await build({ entryPoints: ['supabase/functions/eic-relay/entry.ts'], bundle: true, format: 'esm', platform: 'node', target: 'node22', write: false });
  const file = join(directory, 'entry.mjs');
  await writeFile(file, bundled.outputFiles[0].text);
  await import(pathToFileURL(file).href);
} finally {
  await rm(directory, { recursive: true, force: true });
}

createServer(async (req, res) => {
  if (req.url === '/healthz') { res.writeHead(200).end('ok'); return; }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const request = new Request(`http://127.0.0.1:${PORT}${req.url}`, {
    method: req.method, headers: req.headers,
    body: req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS' ? undefined : Buffer.concat(chunks),
  });
  const response = await handler(request);
  if (response.status >= 400) console.log(`${req.method} ${req.url} -> ${response.status}`);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(PORT, '127.0.0.1', () => console.log(`sql relay on ${PORT} for ${ORIGIN}`));
