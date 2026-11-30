import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';

// This fixture needs a local endpoint-enabled app and intercepted transport. It
// must not run against the ordinary endpoint-unset production/deploy preview.
test.skip(process.env.EIC_HOSTED_RELAY_SCRATCH !== '1', 'scratch: hosted relay proof');
test.setTimeout(240000);
async function opts(page: Page) {
 const d=page.locator('details:has(summary:text("Relay options"))');
 if(!(await d.evaluate(el=>(el as HTMLDetailsElement).open))) await d.locator('summary').click();
}
async function create(page: Page, handle: string) {
 await page.addInitScript(() => {
  const shared: string[]=[]; (window as unknown as {__shared:string[]}).__shared=shared;
  Object.defineProperty(navigator,'share',{value:async ({text}:{text:string})=>{shared.push(text)},configurable:true});
  Object.defineProperty(navigator,'connection',{value:{type:'wifi'},configurable:true});
 });
 await page.goto('/'); await page.getByRole('link',{name:'Create or open your vault'}).first().click();
 await page.getByLabel('Passphrase',{exact:true}).fill('local-test-only-vault-20261108');
 await page.getByLabel('Confirm passphrase').fill('local-test-only-vault-20261108');
 await page.getByRole('button',{name:'Create vault'}).click();
 await expect(page.getByRole('navigation',{name:'Main navigation'})).toBeVisible();
 await page.goto('/connections'); await page.getByLabel('Handle').fill(handle); await page.getByRole('button',{name:'Save',exact:true}).click();
 await expect(page.getByText('Handle saved.')).toBeVisible();
}
async function connectLink(page: Page) {
 await page.goto('/connections'); await page.getByRole('button',{name:'Text my connect link'}).click();
 await expect(page.getByText(/Connect link shared/)).toBeVisible();
 return await page.evaluate(()=>(window as unknown as {__shared:string[]}).__shared.at(-1)!.match(/https?:\/\/\S+/)![0]);
}
async function accept(page: Page,link:string) {
 await page.goto(link); await page.getByRole('button',{name:'Add and open chat'}).click(); await expect(page).toHaveURL(/\/chat\//);
}

const REF='ggofnvlccqjuqemjsmas';
const sql=(q:string)=>execFileSync('npx',['--yes','supabase@2','db','query','--linked','--project-ref',REF,q],{encoding:'utf8'});
const keyShape=(k:string)=>{if(!/^[A-Za-z0-9+/=_-]{43,44}$/.test(k))throw Error('unexpected key shape');return k;};
function linkAuthorKey(link:string){const b=link.split('#connect=')[1].replace(/-/g,'+').replace(/_/g,'/');return keyShape(JSON.parse(Buffer.from(b,'base64').toString('utf8')).author.pubkey);}
// Requires hosted-relay-v2-members.sql + eic-relay v2 deployed (owner-approved).
// Alice stands in for an existing member (temporary root via config.public_keys).
// Bob is NEVER admitted by hand: he must arrive through Alice's connect-link invite.
test('HOSTED relay: vouched enrollment, two fresh vaults exchange messages both ways',async({browser})=>{
 const aContext=await browser.newContext({viewport:{width:1280,height:900}}),bContext=await browser.newContext({viewport:{width:390,height:844}});
 const a=await aContext.newPage(),b=await bContext.newPage();
 let alice='',bob='';
 try{
 await create(a,'scratch-alice');await create(b,'scratch-bob');
 const firstA=await connectLink(a),firstB=await connectLink(b);alice=linkAuthorKey(firstA);bob=linkAuthorKey(firstB);
 sql(`update eic_relay.config set public_keys = array_append(public_keys,'${alice}') where id and not ('${alice}' = any(public_keys))`);
 await accept(a,firstB);await accept(b,firstA);
 expect(sql(`select inviter = '${alice}' as vouched from eic_relay.members where pubkey = '${bob}'`)).toMatch(/true/);
 await a.getByLabel('Message',{exact:true}).fill('scratch a to b');await a.getByRole('button',{name:'Send',exact:true}).click();
 await expect(a.getByText(/Encrypted snapshot committed/)).toBeVisible();
 await opts(b);await b.getByRole('button',{name:'Check for messages'}).click();await expect(b.getByText('scratch a to b',{exact:true})).toBeVisible();
 await b.getByLabel('Message',{exact:true}).fill('scratch b to a');await b.getByRole('button',{name:'Send',exact:true}).click();
 await expect(b.getByText(/Encrypted snapshot committed/)).toBeVisible();
 await opts(a);await a.getByRole('button',{name:'Check for messages'}).click();await expect(a.getByText('scratch b to a',{exact:true})).toBeVisible();
 }finally{
  if(alice){sql(`update eic_relay.config set public_keys = array_remove(public_keys,'${alice}') where id`);sql(`delete from eic_relay.members where pubkey in ('${alice}','${bob}') and (inviter is not null or pubkey='${alice}')`);}
  await aContext.close();await bContext.close();
 }
});
