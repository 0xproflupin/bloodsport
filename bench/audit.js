// Verify every saved reference record without rerunning any benchmarks.
// This uses only Node built-ins, including on an architecture other than the test Mac.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { calculate, engines, median } from './stats.js';
import { scenarios } from './tape.js';
import { root, sha } from './measure.js';
import assert from 'node:assert/strict';

process.chdir(root);
const read = (p) => JSON.parse(readFileSync(p));
const qa = read('receipts/qa.json');
const inputs = read('qa/verified.json');
const controls = readdirSync('controls')
  .filter((f) => f.endsWith('.json'))
  .map((f) => read('controls/' + f));
const all = readdirSync('results')
  .filter((f) => f.endsWith('.json'))
  .map((f) => read('results/' + f));
assert.equal(all.length, 65);
assert.equal(controls.length, 4);
for (const key of engines) {
  if (process.argv.includes('--artifacts')) {
    assert.equal(sha(readFileSync(key + '/engine')), qa.engines[key].nativeSha256);
    assert.equal(sha(readFileSync(key + '/engine.wasm')), qa.engines[key].wasmSha256);
  }
}
if (process.argv.includes('--artifacts'))
  assert.equal(sha(readFileSync('blood/adapter.js')), qa.engines.blood.adapterSha256);

function verify(args, env = {}) {
  execFileSync(process.execPath, args, {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
}
verify(['bench/suite.js', '.', '--verify']);
for (const family of ['chromium', 'webkit', 'firefox'])
  verify(['bench/browser.js', 'results', '--verify'], { PW_BROWSER: family });
for (const r of [...controls, ...all]) {
  for (const k of engines) {
    const key = r.runtime === 'native' ? 'nativeSha256' : 'wasmSha256';
    assert.equal(r.host.binaries[k].sha256, qa.engines[k][key]);
  }
  assert.deepEqual(r.summary, inputs.find((t) => t.sha256 === r.tape.sha256).summary);
  assert.equal(
    r.tape.counts.reduce((a, b) => a + b),
    r.config.n,
  );
}
const group = (r) => (r.runtime === 'native' ? 'native' : r.host.family || 'chrome');
const runtimeOrder = ['native', 'chrome', 'webkit', 'firefox'];
const groups = Object.keys(scenarios);
all.sort(
  (a, b) =>
    runtimeOrder.indexOf(group(a)) - runtimeOrder.indexOf(group(b)) ||
    a.config.n - b.config.n ||
    groups.indexOf(a.config.scenario) - groups.indexOf(b.config.scenario) ||
    a.config.seed - b.config.seed,
);
const rowList = [
  [
    'runtime',
    'scenario',
    'events',
    'seed',
    'pairs',
    'blood_Mevents_s',
    'rust_Mevents_s',
    'blood_ms',
    'rust_ms',
    'B_over_R',
    'ci_low',
    'ci_high',
    'B_over_R_blood_first',
    'B_over_R_rust_first',
    'fills',
    'lots',
    'resting',
    'rejected',
    'sha256',
    'finished_utc',
  ],
];
for (const r of all) {
  const { config: c, summary: s } = r;
  const { stats: x, ratio, ci } = calculate(r);
  const byOrder = engines.map((k) =>
    Math.exp(median(r.samples.filter((t) => t.first === k).map((t) => Math.log(t.rust / t.blood)))),
  );
  rowList.push([
    group(r),
    c.scenario,
    c.n,
    c.seed,
    c.pairs,
    x.blood.rate,
    x.rust.rate,
    x.blood.ms,
    x.rust.ms,
    ratio,
    ...ci,
    ...byOrder,
    s.fills,
    s.volume,
    s.live,
    s.rejects,
    r.tape.sha256,
    r.at,
  ]);
}
const csv = rowList.map((row) => row.join(',')).join('\n') + '\n';
if (process.argv.includes('--csv')) writeFileSync('receipts/runs.csv', csv);
else if (existsSync('receipts/runs.csv'))
  assert.equal(readFileSync('receipts/runs.csv', 'utf8'), csv);
console.log(
  'PASS 65 cross-language conditions, four A/A controls, pinned binaries, tape digests and all reference summaries.',
);
for (const runtime of runtimeOrder) {
  const records = all.filter((r) => group(r) === runtime && r.config.n === 5e6);
  const theHost = records[0].host;
  console.log(
    '\n',
    runtime,
    theHost.browser || theHost.cpu,
    'clock step (ns)',
    theHost.timerStepNs || 'native',
  );
  for (const key of groups) {
    const runs = records.filter((r) => r.config.scenario === key).map(calculate);
    assert.equal(runs.length, 3);
    const rates = engines.map((k) => median(runs.map((x) => x.stats[k].rate)).toFixed(2));
    const ratios = runs.map((x) => x.ratio),
      m = median(ratios);
    const sign = engines.find((k) => runs.every((x) => x.winner === k)) || 'split';
    console.log(
      key,
      ...rates,
      'B/R',
      m.toFixed(5),
      Math.min(...ratios).toFixed(5),
      Math.max(...ratios).toFixed(5),
      sign,
      ((Math.max(m, 1 / m) - 1) * 100).toFixed(2) + '%',
    );
  }
}
const stress = calculate(all.find((r) => r.config.n === 1e8));
console.log('\nStress test', stress.stats, stress.ratio, stress.ci);
console.log(
  'Measured paired trials',
  all.reduce((sum, r) => sum + r.samples.length, 0),
);
console.log(
  'Measured events / language',
  all.reduce((sum, r) => sum + r.config.n * r.samples.length, 0),
);
