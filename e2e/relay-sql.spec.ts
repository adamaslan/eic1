import { test, expect, type Browser, type Page } from '@playwright/test';

// Discover -> request -> accept -> chat, against the real Edge entry on the real hosted SQL
// (e2e/support/sql-relay-server.mjs). Nothing intercepts the relay. Only Cloudflare's widget is stood in.
// Run with: npm run test:e2e:relay
test.skip(process.env.EIC_LOCAL_RELAY_TEST !== '1', 'Needs the relay build and server from playwright.relay.config.ts');

const RELAY = 'http://127.0.0.1:54321';
const PASS = 'local-test-only-vault-20261230';

// Tokens are single-use on the relay, which outlives a retry, so each run needs its own.
const RUN = Date.now().toString(36);
const turnstileStub = (tag: string) => `(() => { let n = 0; window.turnstile = {
  render(el, o) { window.__ts = o; setTimeout(() => o.callback('synthetic-token-${tag}-${RUN}-' + (++n)), 30); return 'w1'; },
  reset() { setTimeout(() => window.__ts.callback('synthetic-token-${tag}-${RUN}-' + (++n)), 30); },
  remove() {},
}; })();`;

/** Client-side navigation: a full page.goto would lock the vault (it lives in memory). */
async function goto(page: Page, path: string) {
  await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path);
}

async function person(browser: Browser, handle: string, sent: string[]) {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.on('request', (r) => { if (r.url().startsWith(RELAY)) sent.push(r.postData() ?? ''); });
  await context.route('https://challenges.cloudflare.com/**', (route) => route.fulfill({ contentType: 'application/javascript', body: turnstileStub(handle) }));
  await page.addInitScript(() => { Object.defineProperty(navigator, 'connection', { value: { type: 'wifi' }, configurable: true }); });
  await page.goto('/');
  await page.getByRole('link', { name: 'Create or open your vault' }).first().click();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await page.getByLabel('Confirm passphrase').fill(PASS);
  await page.getByRole('button', { name: 'Create vault' }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await goto(page, '/connections');
  await page.getByLabel('Handle').fill(handle);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Handle saved.')).toBeVisible();
  return { context, page, handle };
}
type Person = Awaited<ReturnType<typeof person>>;

async function joinAndList(p: Person, name: string) {
  await goto(p.page, '/discover');
  await p.page.getByRole('button', { name: 'Join with this vault' }).click();
  await p.page.getByRole('button', { name: 'Join', exact: true }).click();
  await expect(p.page.getByRole('region', { name: 'Join the encrypted relay' })).toHaveCount(0);
  await p.page.getByRole('button', { name: 'Show me in Discover' }).click();
  await p.page.getByLabel('Public name').fill(name);
  await p.page.getByLabel('Public handle').fill(p.handle);
  await p.page.getByRole('button', { name: 'List this card' }).click();
  await expect(p.page.getByText('Your chosen card is visible in this directory.')).toBeVisible();
}

async function revisit(p: Person, path: string) {
  await goto(p.page, '/connections');
  if (path !== '/connections') await goto(p.page, path);
}
async function openChat(p: Person) {
  await goto(p.page, '/connections');
  // A click in the same instant as the page change above was once lost on a slow runner.
  await expect(async () => {
    await p.page.getByRole('link', { name: 'Chat' }).first().click({ timeout: 2_000 });
    await expect(p.page).toHaveURL(/\/chat\//, { timeout: 2_000 });
  }).toPass();
  await expect(p.page.getByLabel('Message', { exact: true })).toBeVisible();
}
async function send(p: Person, text: string) {
  await p.page.getByLabel('Message', { exact: true }).fill(text);
  await p.page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(p.page.getByRole('status', { name: /Message status: .*(Sent to relay|Delivered)/ }).last()).toBeVisible();
}

test('three new people join Discover; two connect and message both ways through the real relay SQL', async ({ browser }, testInfo) => {
  const sent: string[] = [];
  // Cards from an earlier attempt stay listed on the relay, so each attempt needs its own names.
  const run = `${testInfo.retry}${testInfo.repeatEachIndex}`;
  const aliceName = `Synthetic Alice ${run}`;
  const alice = await person(browser, 'sql-alice', sent);
  const bob = await person(browser, 'sql-bob', sent);
  const carol = await person(browser, 'sql-carol', sent);

  // Every one of them must get in on the same day.
  await joinAndList(alice, aliceName);
  await joinAndList(bob, `Synthetic Bob ${run}`);
  await joinAndList(carol, `Synthetic Carol ${run}`);

  await test.step('Bob finds Alice and asks to connect', async () => {
    await revisit(bob, '/discover');
    await bob.page.getByLabel('Search people').fill(aliceName);
    await bob.page.getByRole('button', { name: `View ${aliceName}` }).click();
    await bob.page.getByRole('button', { name: `Add ${aliceName}` }).click();
    await expect(bob.page.getByText('Request sent. This does not open a chat or allow messages.')).toBeVisible();
  });

  await test.step('Alice accepts and writes first', async () => {
    await revisit(alice, '/discover');
    await alice.page.getByRole('button', { name: 'Accept', exact: true }).click();
    await expect(alice.page.getByText(/Accepted\./)).toBeVisible();
    await openChat(alice);
    await send(alice, 'synthetic hello from alice');
  });

  await test.step('Bob receives it and replies', async () => {
    await revisit(bob, '/discover');
    await expect(bob.page.getByText(aliceName).first()).toBeVisible();
    await openChat(bob);
    await expect(bob.page.getByText('synthetic hello from alice', { exact: true })).toBeVisible({ timeout: 60_000 });
    await send(bob, 'synthetic reply from bob');
  });

  await test.step('Alice receives the reply and sees her message delivered', async () => {
    await openChat(alice);
    await expect(alice.page.getByText('synthetic reply from bob', { exact: true })).toBeVisible({ timeout: 60_000 });
    await expect(alice.page.getByRole('status', { name: /Message status: .*Delivered/ })).toBeVisible({ timeout: 60_000 });
    expect(await alice.page.getByText('synthetic hello from alice', { exact: true }).count()).toBe(1);
  });

  // The relay only ever receives sealed material.
  expect(sent.length).toBeGreaterThan(0);
  for (const body of sent) {
    expect(body).not.toContain('synthetic hello from alice');
    expect(body).not.toContain('synthetic reply from bob');
    expect(body).not.toContain(PASS);
  }
  await Promise.all([alice, bob, carol].map((p) => p.context.close()));
});
