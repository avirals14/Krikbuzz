// Explicit opt-in. Creates a fan, prediction and chat attempts on a local test stack.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
const { chromium } = createRequire(import.meta.url)('playwright-core');

test('local production stack: signup, predict, moderate chat and ask', async (t) => {
  const base = process.env.SMOKE_ORIGIN;
  assert.match(base ?? '', /^http:\/\/(?:localhost|127\.0\.0\.1):\d+$/);
  const browser = await chromium.launch({ channel: 'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 840 } });
  page.setDefaultTimeout(8000);
  const click = (text) => page.getByText(text, { exact: true }).click();
  async function submit(path, status, send) {
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith(path)),
      send(),
    ]);
    assert.equal(response.status(), status, path);
    t.diagnostic(path + ' ' + response.status());
  }
  const send = () => page.getByLabel('Send', { exact: true }).click();
  await page.goto(base);
  await page.locator('.feature').first().click();
  await click('Sign in');
  await click('New fan? Create an account');
  await page.getByLabel('Display name').fill('Smoke test fan');
  await page.getByLabel('Email').fill(randomUUID() + '@example.com');
  await page.getByLabel('Password').fill(randomUUID());
  await submit('/signup', 201, () => click('Create account'));
  await click('6-10');
  await submit('/predictions', 201, () => click('Lock prediction'));
  await submit('/community', 201, () => page.getByRole('button', { name: /^Fire reaction/ }).click());
  await page.getByText('Reaction sent').waitFor();
  await submit('/community', 201, () => page.getByRole('button', { name: /^Tie,/ }).click());
  await page.getByText('Vote counted').waitFor();
  const cheer = 'Great shot! ' + String(Date.now()).slice(-3);
  await page.getByLabel('Chat message').fill(cheer);
  await submit('/chat', 201, send);
  await page.getByText(cheer).first().waitFor();
  await page.getByLabel('Chat message').fill('you idiot');
  await submit('/chat', 422, send);
  await page.getByText(/blocked/).waitFor();
  await click('Ask the match');
  await submit('/ask', 200, () => click('Who is the top scorer?'));
  await page.getByText(/Current innings/).waitFor();
});

