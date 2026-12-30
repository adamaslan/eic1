// Three throwaway test accounts on the local stack, each in its own browser window, already listed in Discover.
//   npm run testers            opens the windows; Ctrl+C closes everything
//   npm run testers -- --check sets them up headless, prints the result and exits
// Local only: the relay is e2e/support/sql-relay-server.mjs and its data is gone when this stops.
import { spawn } from 'node:child_process';
import { chromium } from '@playwright/test';

const APP_PORT = Number(process.env.EIC_TESTERS_PORT ?? 5373);
const APP = `http://localhost:${APP_PORT}`;
const RELAY = 'http://127.0.0.1:54321';
const PASSPHRASE = 'local-test-only-passphrase';
const PEOPLE = [['test-alice', 'Test Alice'], ['test-bob', 'Test Bob'], ['test-carol', 'Test Carol']];
const check = process.argv.includes('--check');

const children = [];
function start(command, args, env) {
  const child = spawn(command, args, { env: { ...process.env, ...env }, stdio: 'ignore', detached: true });
  children.push(child);
}
function stopAll() {
  for (const child of children) { try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already gone */ } }
}
// The servers run in their own process groups, so stop them on Ctrl+C at any point, including during setup.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { stopAll(); process.exit(0); });
async function waitFor(url) {
  for (let i = 0; i < 120; i += 1) {
    try { if ((await fetch(url)).ok) return; } catch { /* not up yet */ }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`Nothing answered at ${url}`);
}
async function mustBeFree(url) {
  try { await fetch(url); } catch { return; }
  throw new Error(`${url} is already in use. Stop what is running there first.`);
}

async function setUp(browser, [handle, name]) {
  const context = await browser.newContext({ baseURL: APP, viewport: null });
  let count = 0;
  await context.route('https://challenges.cloudflare.com/**', (route) => route.fulfill({
    contentType: 'application/javascript',
    body: `(() => { window.turnstile = { render(el, o) { window.__ts = o; setTimeout(() => o.callback('synthetic-token-${handle}-' + Date.now() + '-${count += 1}'), 30); return 'w1'; }, reset() { setTimeout(() => window.__ts.callback('synthetic-token-${handle}-' + Date.now()), 30); }, remove() {} }; })();`,
  }));
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  const goto = (path) => page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path);
  await page.goto('/');
  await page.getByRole('link', { name: 'Create or open your vault' }).first().click();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASSPHRASE);
  await page.getByLabel('Confirm passphrase').fill(PASSPHRASE);
  await page.getByRole('button', { name: 'Create vault' }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).waitFor();
  await goto('/connections');
  await page.getByLabel('Handle').fill(handle);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByText('Handle saved.').waitFor();
  await goto('/discover');
  await page.getByRole('button', { name: 'Join with this vault' }).click();
  await page.getByRole('button', { name: 'Join', exact: true }).click();
  await page.getByRole('button', { name: 'Show me in Discover' }).click();
  await page.getByLabel('Public name').fill(name);
  await page.getByLabel('Public handle').fill(handle);
  await page.getByRole('button', { name: 'List this card' }).click();
  await page.getByText('Your chosen card is visible in this directory.').waitFor();
  console.log(`ready: ${name} (@${handle})`);
}

let browser;
async function main() {
  await mustBeFree(APP);
  await mustBeFree(`${RELAY}/healthz`);
  start('node', ['e2e/support/sql-relay-server.mjs'], { APP_ORIGIN: APP });
  start('npm', ['run', 'dev', '--workspace', 'web', '--', '--port', String(APP_PORT), '--strictPort'], { VITE_EIC_RELAY_ENDPOINT: RELAY, VITE_EIC_TURNSTILE_SITE_KEY: 'synthetic-site-key' });
  await waitFor(`${RELAY}/healthz`);
  await waitFor(APP);
  browser = await chromium.launch({ headless: check, handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false });
  for (const person of PEOPLE) await setUp(browser, person);
  console.log(`\nAll three are listed in Discover at ${APP}.`);
  console.log(`Passphrase for each window (only needed if you reload): ${PASSPHRASE}`);
  console.log('Move between pages with the app\'s own menu. Ctrl+C here closes everything.');
  if (check) return;
  await new Promise((resolve) => browser.once('disconnected', resolve));
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(async () => { await browser?.close().catch(() => undefined); stopAll(); });
