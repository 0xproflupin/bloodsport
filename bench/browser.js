// Run the same local HTML a reader can open. No synthetic results, network,
// browser instrumentation inside the timed interval, or JS matching fallback.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { arch, cpus, release, platform } from 'node:os';
import assert from 'node:assert/strict';
import { root, sha } from './measure.js';
import { calculate, fields, engines, schedule, WARM_PAIRS, BATCH } from './stats.js';

const dest = process.argv[2];
if (!dest) throw Error('Provide a fresh results directory, or existing results and --verify');
const verifyOnly = process.argv[3] === '--verify';
const require = createRequire(import.meta.url);
const oracle = JSON.parse(readFileSync(join(root, 'qa/verified.json')));
const scenes = ['mixed', 'crash', 'churn', 'deep'];
const plan = scenes.map((scenario) => ({ scenario, n: 1e6, seed: 42, pairs: 24 }));
for (const [j, seed] of [104729, 982451653, 2309].entries()) {
  for (let i = 0; i < 4; i++)
    plan.push({ scenario: scenes[(j + i + 1) % 4], n: 5e6, seed, pairs: 24 });
}
const family = process.env.PW_BROWSER || 'chromium';
assert(['chromium', 'webkit', 'firefox'].includes(family));
const prefix = family === 'chromium' ? 'wasm' : 'wasm-' + family;
const dir = resolve(dest);
if (!verifyOnly) mkdirSync(dir, { recursive: true });
let browser;
try {
  let page;
  const errors = [];
  if (!verifyOnly) {
    browser = await require('playwright')[family].launch({
      channel: family === 'chromium' ? process.env.BROWSER_CHANNEL || 'chrome' : undefined,
      headless: true,
    });
    page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
      acceptDownloads: true,
    });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(pathToFileURL(join(root, 'Bloodsport.html')).href);
  }
  for (const config of plan) {
    const { scenario, n, seed, pairs } = config;
    const file = join(dir, prefix + '-' + scenario + '-' + n / 1e6 + 'm-' + seed + '.json');
    let r;
    if (!verifyOnly) {
      if (existsSync(file)) throw Error('Refusing to overwrite ' + file);
      await page.locator('#scenario').selectOption(scenario);
      await page.locator('#amount').selectOption(String(n));
      if (!(await page.locator('#pairs').isVisible())) await page.locator('#tune').click();
      await page.locator('#pairs').selectOption(String(pairs));
      await page.locator('#seed').fill(String(seed));
      await page.locator('#go').click();
      await page.locator('#context').filter({ hasText: 'Completed' }).waitFor({ timeout: 90000 });
      assert.equal(errors.length, 0, errors.join(','));
      await page.locator('#exportBtn').click();
      const downloadPromise = page.waitForEvent('download');
      await page.locator('#json').click();
      const download = await downloadPromise;
      r = JSON.parse(readFileSync(await download.path(), 'utf8'));
      Object.assign(r.host, {
        cpu: cpus()[0].model,
        arch: arch(),
        os: platform() + ' ' + release(),
        browser: browser.version(),
        ...(family === 'chromium' ? {} : { family }),
        automation: 'Playwright · headless · file URL',
      });
      for (const k of engines)
        assert.equal(r.host.binaries[k].sha256, sha(readFileSync(join(root, k, 'engine.wasm'))));
    } else r = JSON.parse(readFileSync(file));
    const ref = oracle.find((x) => x.scenario === scenario && x.n === n && x.seed === seed);
    assert.equal(r.background, false);
    assert.equal(r.runtime, 'wasm');
    assert.equal(r.host.family || 'chromium', family);
    assert.deepEqual(r.config, config);
    assert.equal(r.tape.sha256, ref.sha256);
    assert.deepEqual(r.tape.counts, ref.counts);
    for (const k of fields) assert.equal(ref.summary[k], r.summary[k]);
    assert.equal(r.samples.length, pairs);
    assert.equal(r.warmups.length, WARM_PAIRS);
    const order = schedule(pairs + WARM_PAIRS + 2, seed);
    [...r.warmups, ...r.samples].forEach((p, i) => {
      assert.equal(p.first, order[i][0]);
      for (const k of engines) assert(p[k] > 0 && Number.isSafeInteger(p[k]));
    });
    for (const k of engines) assert.equal(r.profile[k].length, Math.floor(n / BATCH));
    const { stats, ratio, ci } = calculate(r);
    console.log(
      scenario,
      n,
      seed,
      'Blood / Rust',
      stats.blood.rate.toFixed(3),
      stats.rust.rate.toFixed(3),
      ratio.toFixed(4),
      '[' + ci.map((x) => x.toFixed(4)).join(', ') + ']',
      r.at,
    );
    if (!verifyOnly) writeFileSync(file, JSON.stringify(r) + '\n', { flag: 'wx' });
  }
} finally {
  await browser?.close();
}
