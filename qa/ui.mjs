// Full interaction smoke test on both the downloaded file and local service.
// No developer API in the page. All actions go through visible controls.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { root } from '../bench/measure.js';
const require = createRequire(import.meta.url);
const port = Number(process.env.QA_PORT || 43991);
const origin = 'http://127.0.0.1:' + port;
const family = process.env.PW_BROWSER || 'chromium';
const browser = await require('playwright')[family].launch({
  channel: family === 'chromium' ? process.env.BROWSER_CHANNEL || 'chrome' : undefined,
  headless: true,
});
const errors = [];
let service;
try {
  const tab = await browser.newPage({ viewport: { width: 1360, height: 940 } });
  tab.setDefaultTimeout(12000);
  tab.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e);
  });
  const el = (id) => tab.locator('#' + id);
  const txt = (id) => el(id).innerText();
  const click = (id) => el(id).click();
  const nav = async (key) => {
    await tab.locator('nav [data-page="' + key + '"]').click();
    await el(key).waitFor({ state: 'visible' });
    await tab.evaluate(() => document.fonts.ready);
    assert.equal(
      await tab.evaluate(() => window.scrollY),
      0,
      'Header scrolled out of view on ' + key,
    );
  };
  const completed = async (runtime) => {
    await el('context')
      .filter({ hasText: 'Completed · ' + runtime })
      .waitFor({ timeout: 90000 });
    assert.match(await txt('audit'), /Outputs matched/);
    assert.equal(await el('go').isEnabled(), true);
  };
  const showSettings = async () => {
    if (!(await el('advanced').isVisible())) await click('tune');
    assert.equal(await el('tune').getAttribute('aria-expanded'), 'true');
  };
  const collect = async (type) => {
    await click('exportBtn');
    const pending = tab.waitForEvent('download');
    await click(type);
    return readFileSync(await (await pending).path());
  };
  await tab.goto(pathToFileURL(join(root, 'Bloodsport.html')).href);
  assert.match(await txt('context'), /Recorded/);
  assert.equal(await el('advanced').isVisible(), false);
  assert.equal(await el('more').isVisible(), false);
  await click('detailBtn');
  assert.match(await txt('more'), /Batch p99/);
  assert.match(await txt('more'), /95% interval/);
  assert.match(await txt('more'), /Event mix/);
  await click('detailBtn');
  await click('verify');
  assert.match(await txt('dialog'), /Book digest/);
  await tab.keyboard.press('Escape');
  for (const metric of ['ms', 'ratio', 'rate']) {
    await el('metric')
      .locator('[data-value="' + metric + '"]')
      .click();
    assert.match(
      await txt('cards'),
      metric === 'ms' ? /median time per trial/ : /events per second/,
    );
    await el('plot').focus();
    await tab.keyboard.press('ArrowRight');
    assert.match(await txt('chartTip'), /Pair 1/);
    await click('scaleBtn');
  }
  await nav('results');
  assert.match(await txt('binary'), /48.3% smaller/);
  await tab.locator('.result-note summary').click();
  for (const runtime of ['webkit', 'firefox', 'wasm']) {
    await el('showRuntime')
      .locator('[data-value="' + runtime + '"]')
      .click();
    assert.equal(await tab.locator('.result-row').count(), 4);
    assert.equal(await tab.locator('.result-row tbody tr').count(), 12);
  }
  assert.match(await txt('caption'), /Chrome/);
  assert.match(await txt('binary'), /WebAssembly/);
  await tab.locator('.result-row summary').first().click();
  await tab.locator('.result-row [data-run]').first().click();
  await el('benchmark').waitFor({ state: 'visible' });
  assert.match(await txt('context'), /Recorded · WebAssembly/);
  await nav('results');
  await tab.locator('#stress button').click();
  assert.match(await txt('context'), /100M events/);
  assert.equal(await el('pairs').inputValue(), '12');
  await el('scenario').selectOption('churn');
  await showSettings();
  await el('pairs').selectOption('8');
  await el('seed').fill('29391');
  await click('go');
  await completed('WebAssembly');
  const record = JSON.parse(await collect('json'));
  assert.deepEqual(record.config, { scenario: 'churn', n: 1000000, pairs: 8, seed: 29391 });
  assert.equal(record.samples.length, 8);
  assert.equal((await collect('csv')).toString().trim().split('\n').length, 9);
  if (await el('exportBtn').isEnabled()) {
    await click('exportBtn');
    if (await el('png').count()) {
      const pending = tab.waitForEvent('download');
      await click('png');
      const bytes = readFileSync(await (await pending).path());
      assert.equal(bytes.readUInt32BE(0), 0x89504e47);
    } else await tab.keyboard.press('Escape');
  }
  await click('historyBtn');
  await tab.locator('#filters [data-key="mine"]').click();
  assert.equal(await tab.locator('.history .choice:visible').count(), 1);
  await tab.locator('#filters [data-key="firefox"]').click();
  assert.equal(await tab.locator('.history .choice:visible').count(), 16);
  await tab.locator('#filters [data-key="all"]').click();
  await tab.locator('.history .choice').nth(1).click();
  await el('amount').selectOption('5000000');
  await click('go');
  await click('go');
  await el('status').filter({ hasText: 'Stopped' }).waitFor();
  await nav('book');
  await el('bookStatus').filter({ hasText: 'Matched' }).waitFor();
  assert.equal(await el('books').isVisible(), false);
  await tab.locator('.parity summary').click();
  assert.match(await txt('books'), /Blood/);
  await tab.locator('.parity summary').click();
  await click('place');
  assert.match(await txt('openCount'), /\(17\)/);
  await tab.locator('[data-edit="17"]').click();
  await el('size').fill('15');
  await click('place');
  assert.match(await txt('activity'), /Priority kept/);
  await tab.locator('[data-cancel="17"]').click();
  await click('sweep');
  assert.match(await txt('bookStatus'), /4 fills/);
  assert.match(await txt('activity'), /96 traded/);
  await tab.locator('#side [data-value=sell]').click();
  await tab.locator('#kind [data-value=market]').click();
  await el('size').fill('65535');
  await click('place');
  assert.match(await txt('activity'), /expired/);
  assert.match(await txt('bookStatus'), /Matched/);
  await click('resetBook');
  await tab.locator('[data-edit="1"]').click();
  await el('price').fill('2051');
  await el('size').fill('65');
  await click('place');
  assert.match(await txt('bookStatus'), /4 fills/);
  await click('resetBook');
  await nav('method');
  await el('wSteps').locator('button').last().click();
  assert.match(await txt('explain'), /fills #2/);
  const logging = tab.locator('.method-fold details').filter({ hasText: 'terminal' });
  await logging.locator('summary').click();
  assert.match(await logging.innerText(), /Build rejected/);
  assert.match(await logging.innerText(), /5 lines/);
  for (const size of [320, 375, 390, 540, 640, 768, 815, 830, 970, 1024, 1280, 1440]) {
    await tab.setViewportSize({ width: size, height: 900 });
    for (const k of ['benchmark', 'book', 'method', 'results']) {
      await nav(k);
      const w = await tab.evaluate(() => document.documentElement.scrollWidth);
      assert(w <= size + 1, k + ' overflowing at ' + size + 'px (' + w + ')');
    }
  }
  console.log(
    family,
    'PASS offline, charts, history, exports, browser engine, order book, proof and 48 responsive layouts',
  );
  service = spawn(process.execPath, [join(root, 'serve.js')], {
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await Promise.race([
    once(service.stdout, 'data'),
    once(service, 'exit').then(() => {
      throw Error('Server exited');
    }),
  ]);
  const post = (originHeader, config) =>
    fetch(origin + '/benchmark', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: originHeader },
      body: JSON.stringify(config),
    });
  assert.equal((await post('https://example.com', record.config)).status, 403);
  assert.equal((await post(origin, { ...record.config, n: 1e12 })).status, 400);
  await tab.goto(origin);
  await el('scenario').selectOption('churn');
  assert.match(await txt('context'), /Quote churn/);
  assert.match(await txt('chartNote'), /Blood leads/);
  await el('runtimeSelect').selectOption('wasm');
  assert.match(await txt('context'), /Recorded · WebAssembly/);
  await el('runtimeSelect').selectOption('native');
  await el('amount').selectOption('100000000');
  assert.equal(await el('pairs').inputValue(), '12');
  await el('amount').selectOption('1000000');
  assert.equal(await el('pairs').inputValue(), '24');
  await showSettings();
  await el('seed').focus();
  await tab.keyboard.press('Escape');
  assert.equal(await el('advanced').isVisible(), false);
  await tab.keyboard.press('Enter');
  assert.equal(await el('advanced').isVisible(), true);
  await el('pairs').selectOption('8');
  await el('scenario').selectOption('churn');
  await el('seed').fill('29391');
  await click('go');
  await completed('Native');
  const native = JSON.parse(await collect('json'));
  assert.deepEqual(native.summary, record.summary);
  assert.equal(native.tape.sha256, record.tape.sha256);
  await el('amount').selectOption('100000000');
  assert.equal(await el('pairs').inputValue(), '12');
  assert.match(await txt('status'), /1.6 GB/);
  assert.match(await txt('context'), /Completed · Native/);
  assert.match(await txt('context'), /1M events/);
  await click('go');
  await click('go');
  await el('status').filter({ hasText: 'Stopped' }).waitFor();
  await el('runtimeSelect').selectOption('wasm');
  await el('amount').selectOption('1000000');
  await click('go');
  await completed('WebAssembly');
  assert.deepEqual(JSON.parse(await collect('json')).summary, native.summary);
  if (process.env.QA_STRESS === '1') {
    await el('runtimeSelect').selectOption('native');
    await el('amount').selectOption('100000000');
    await showSettings();
    await el('pairs').selectOption('8');
    await el('scenario').selectOption('mixed');
    await el('seed').fill('42');
    await click('go');
    await completed('Native');
    const stress = JSON.parse(await collect('json'));
    const expected = JSON.parse(readFileSync(join(root, 'results/mixed-100m-42.json')));
    assert.deepEqual(stress.summary, expected.summary);
    assert.deepEqual(stress.tape, expected.tape);
    console.log('PASS native 100M rerun through local UI');
  }
  assert.deepEqual(errors, []);
  console.log(
    family,
    'PASS native local service, cancellation, request validation and cross-runtime parity',
  );
} finally {
  service?.kill();
  await browser.close();
}
