import {issueToken} from '../../server/src/auth/tokens.js';
// Run after npm run build with Chrome and playwright-core available via NODE_PATH.
import { createRequire } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { isolatedPool } from '../database.js';
import { migrate, seed } from '../../server/src/db/migrate.js';
import { createAppServer } from '../../server/src/app.js';
import { deliver } from '../../server/src/simulation/deliver.js';

const { chromium } = createRequire(import.meta.url)('playwright-core');

test('Chrome: reset answers across real transitions, recover history, cache scorecard', async (t) => {
  delete process.env.AI_URL;
  delete process.env.LOCAL_MODEL;
  const pool = await isolatedPool(t);
  await migrate(pool);
  await seed(pool);
  const dot = () => deliver(pool, 'demo', { random: () => 0 });
  for (let n = 0; n < 119; n++) await dot();
  const server = createAppServer({ pool, jwtSecret: 'b'.repeat(40) }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.hub.close();
    server.close();
  });
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const stalled = await browser.newPage();
  let connections = 0;
  await stalled.routeWebSocket('**/ws?*', socket => {
    if (++connections > 1) socket.connectToServer();
  });
  await stalled.goto('http://127.0.0.1:' + server.address().port+'/#Match');
  await stalled.getByText(/Catching up/i).first().waitFor({timeout:5000});
  await stalled.locator('.heading .live').waitFor({timeout:16000});
  assert.ok(connections >= 2);
  await stalled.close();
  const page = await browser.newPage();
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on('pageerror', (e) => {
    console.log(e.message);
    errors.push(e.message);
  });
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  const wait = (text) => page.getByText(text).first().waitFor();
  // Exercise browser wiring without contacting a speech service or push provider.
  const cdp = await page.context().newCDPSession(page);
  let registration;
  cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
    registration = registrations.find((r) => !r.isDeleted)?.registrationId ?? registration;
  });
  await cdp.send('ServiceWorker.enable');
  await page.context().grantPermissions(['notifications']);
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        this.onresult({ results: [[{ transcript: 'How many sixes?' }]] });
      }
    };
  });
  await page.goto('http://127.0.0.1:'+server.address().port+'/api/health');
  await page.evaluate(()=>caches.open('krikbuzz-live-3').then(c=>c.put('/old',new Response('stale'))));
  await page.goto('http://127.0.0.1:' + server.address().port+'/#Match');
  await page.waitForSelector('.score');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  assert.equal(await page.evaluate(()=>caches.has('krikbuzz-live-3')),false);
  const origin = new URL(page.url()).origin;
  await cdp.send('ServiceWorker.deliverPushMessage', {
    origin,
    registrationId: registration,
    data: JSON.stringify({ score: '12/1', seq: 99 }),
  });
  await page.waitForFunction(async () =>
    (await (await navigator.serviceWorker.ready).getNotifications()).some(
      (n) => n.title === 'Wicket! 12/1',
    ),
  );
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 850 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  }
  await page.setViewportSize({ width: 390, height: 850 });
  await wait('Dot ball.');
  const scoreMotion = () => page.locator('.score-tick').first().evaluate(el => getComputedStyle(el).animationName);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  assert.equal(await scoreMotion(), 'score-tick');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await scoreMotion(), 'none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await click('Use dark theme');
  await page.locator('.player-name').first().click();
  await page.getByRole('dialog').waitFor();
  await page.keyboard.press('Escape');
  await click('Use light theme');
  await click('Analysis');
  await page.waitForSelector('.analysis .plot');
  for (const width of [320, 360, 390, 430, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 840 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  }
  await page.setViewportSize({ width: 390, height: 850 });
  await click('Worm');
  await click('Run rates');
  await click('Live feed');
  await click('Commentary style: Professional');
  await click('Analytical');
  await page.getByRole('button',{name:'Commentary style: Analytical'}).waitFor();
  await click('Ask AI');
  await page.getByLabel('Question', { exact: true }).waitFor();
  await click('Dictate question');
  assert.equal(await page.getByLabel('Question', { exact: true }).inputValue(), 'How many sixes?');
  await click('Who is the top scorer?');
  await wait(/Current innings/);
  assert.match(await page.locator('.question-bubble').innerText(), /Who is the top scorer/);
  assert.equal(await page.getByLabel('Question', {exact:true}).inputValue(), '');
  await page.getByLabel('Question', {exact:true}).fill('How many balls are left?');
  await click('Send');
  await page.locator('.answer-bubble').nth(1).filter({hasText:/balls? left/}).waitFor();
  assert.equal(await page.locator('.question-bubble').count(), 2);
  const last = await dot();
  await wait(/2nd innings/);
  await page.locator('.question-bubble').first().waitFor({ state: 'hidden' });
  await pool.query(
    "INSERT INTO innings_summaries SELECT id,'First complete','[]'::jsonb,false FROM innings WHERE number=1",
  );
  await click('Highlights');
  await wait('Innings 1 · First complete');
  const pending = Promise.withResolvers();
  await page.route('**/demo/ask', (route) => pending.resolve(route), {times:1});
  await click('How many sixes?');
  const route = await pending.promise;
  const winning = await deliver(pool, 'demo', { random: () => 0.5 });
  assert.equal(winning.innings, 2);
  await wait(/1st innings/);
  await wait(/Highlights arrive/);
  await route.fulfill({ json: { answer: 'STALE ANSWER' } }).catch(() => {});
  await page.waitForTimeout(250);
  assert.equal(await page.getByText('STALE ANSWER').count(), 0);
  await click('History');
  await page.locator('button.row').first().waitFor();
  await page
    .context()
    .route(/scorecard[?]cycleId=/, (r) => r.fulfill({ status: 503 }), { times: 1 });
  await page.locator('button.row').first().click();
  await wait('Scorecard unavailable.');
  await page.locator('button.row').first().click();
  await page.waitForSelector('table');
  assert.equal(await page.locator('.card > table').count(), 4);
  await click('Analysis');
  await page.locator('#archive-detail .plot').waitFor();
  await click('Worm');
  for (const strip of await page.locator('#archive-detail .view-strip').all()) {
    assert.equal(await strip.locator('[aria-pressed=true]').count(),1);
  }
  await click('Commentary');
  await page.locator('.archive-lines article').first().waitFor();
  await click('Innings 2');
  await page.locator('.archive-lines article').first().waitFor();
  await click('Scorecard');
  await click('Create result card');
  await wait('Save result image');
  await click('Replay match');
  await page.locator('.timeline h3').filter({hasText:/Replay · Innings 1 · .*\(0\.1\)/}).waitFor();
  await click('Next');
  await page.locator('.timeline h3').filter({hasText:/Replay · Innings 1 · .*\(0\.2\)/}).waitFor();
  await click('Previous');
  await page.getByLabel('Replay question').fill('How many balls are left?');
  await click('Ask replay');
  await wait('Replay · 119 balls left');
  await click('10×');
  await click('Play');
  await page.locator('.timeline h3').filter({hasText:/Replay · Innings 1 · .*\(0\.2\)/}).waitFor();
  await click('Pause');
  await page.locator('.replay-settings summary').click();
  await click('Innings 2 Over 1');
  await page.locator('.timeline h3').filter({hasText:/Replay · Innings 2 · .*\(0\.1\)/}).waitFor();
  await click('Return to live');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.context().setOffline(true);
  await page.reload();
  await page.waitForSelector('.score');
  await click('Scorecard');
  await page.waitForSelector('table');
  await click('History');
  await page.locator('button.row').first().click();
  await page.waitForSelector('table');
  assert.equal(await page.evaluate(async()=>!!await caches.match('/api/matches/demo/profile')),false);
  await page.context().setOffline(false);
  const {rows:[user]}=await pool.query("INSERT INTO users(email,name,password_hash,role) VALUES('operator@example.com','Operator','fixture','admin') RETURNING id,name,email,role");
  await page.evaluate(f=>localStorage.setItem('fan',JSON.stringify(f)),{user,token:issueToken(user.id,'b'.repeat(40)),expires:Date.now()+60000});
  await page.reload();
  assert.equal(await page.locator('header').getByText('Operator').count(),0);
  await click('Open profile');
  await click('Admin controls');
  await click('Create sandbox');
  await click('Bowl one delivery');
  await page.locator('article').filter({hasText:/Innings 1 .*Sandbox/}).waitFor();
  assert.equal(await page.evaluate(async()=>!!await caches.match('/api/admin')),false);
  assert.deepEqual(errors, []);
  t.diagnostic(
    'First innings closed at ' +
      last.seq +
      ', chase ended at ' +
      winning.seq +
      ', historical and offline tables rendered',
  );
});

