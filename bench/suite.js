// Independent policy for the recorded suite. Only run on the final binaries.
import { nativeRun, machine, root } from './measure.js';
import { calculate, checkResult, engines, fields, schedule, WARM_PAIRS, BATCH } from './stats.js';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
const oracle = JSON.parse(readFileSync(join(root, 'qa/verified.json')));
const scenarios = ['mixed', 'crash', 'churn', 'deep'];
const rows = [];
function plan(scenario, n, seed, control = null) {
  const name = control ? 'control-' + control + '-' + seed : scenario + '-' + n / 1e6 + 'm-' + seed;
  rows.push({ name, config: { scenario, n, seed, pairs: n === 100000000 ? 12 : 24 }, control });
}
// Two initial controls, the four demos, a rotated order in each seed block,
// then two controls after the primary series and finally a long stress pass.
for (const k of engines) plan('mixed', 5e6, 104729, k);
for (const s of scenarios) plan(s, 1e6, 42);
for (const [j, seed] of [104729, 982451653, 2309].entries()) {
  for (let i = 0; i < 4; i++) plan(scenarios[(i + j + 1) % 4], 5e6, seed);
}
for (const k of engines.slice().reverse()) plan('mixed', 5e6, 2309, k);
plan('mixed', 1e8, 42);

function verify(r, row) {
  const { scenario, n, seed, pairs } = row.config;
  const expected = oracle.find((x) => x.scenario === scenario && x.n === n && x.seed === seed);
  assert(expected);
  assert.deepEqual(r.config, row.config);
  assert.equal(r.control, row.control);
  assert.equal(r.tape.sha256, expected.sha256);
  assert.deepEqual(r.tape.counts, expected.counts);
  checkResult(r.summary, expected.summary, n);
  assert.deepEqual(Object.keys(r.summary), fields);
  assert.equal(r.samples.length, pairs);
  assert.equal(r.warmups.length, WARM_PAIRS);
  const order = schedule(pairs + WARM_PAIRS + 2, seed);
  [...r.warmups, ...r.samples].forEach((x, i) => {
    assert.equal(x.first, order[i][0]);
    for (const k of engines) assert(Number.isSafeInteger(x[k]) && x[k] > 0);
  });
  for (const k of engines) {
    assert(r.host.versions[k]);
    assert.equal(r.profile[k].length, Math.floor(n / BATCH));
    assert(r.profile[k].every((n) => n > 0 && Number.isSafeInteger(n)));
  }
}
const [dest, mode] = process.argv.slice(2);
if (!dest) throw Error('Pass a fresh directory for output or a directory and --verify');
const dir = resolve(dest);
const verifyOnly = mode === '--verify';
const frozen = verifyOnly ? null : machine();
const summary = [];
let host;
for (const row of rows) {
  const { name, config, control } = row;
  const path = join(dir, control ? 'controls' : 'results', name + '.json');
  if (!verifyOnly && existsSync(path)) throw Error('Refusing to overwrite ' + path);
  const r = verifyOnly
    ? JSON.parse(readFileSync(path))
    : await nativeRun(config, undefined, undefined, control);
  verify(r, row);
  host ||= r.host;
  assert.deepEqual(r.host, host);
  if (!verifyOnly) {
    assert.deepEqual(frozen.binaries, machine().binaries);
    mkdirSync(resolve(path, '..'), { recursive: true });
    writeFileSync(path, JSON.stringify(r) + '\n', { flag: 'wx' });
  }
  const { stats, ratio, ci } = calculate(r);
  const entry = {
    name,
    a: stats.blood.rate,
    b: stats.rust.rate,
    ratio,
    lo: ci[0],
    hi: ci[1],
    control,
  };
  summary.push(entry);
  console.log(
    name,
    'A / B rates',
    entry.a.toFixed(3),
    entry.b.toFixed(3),
    'ratio',
    ratio.toFixed(4),
    '[' + ci.map((n) => n.toFixed(4)).join(', ') + ']',
    r.at,
  );
}
console.log(
  'Verified all native runs against independent Python output, ' + summary.length + ' files.',
);
