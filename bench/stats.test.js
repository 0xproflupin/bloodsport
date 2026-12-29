import test from 'node:test';
import assert from 'node:assert/strict';
import { signInterval, median, schedule, calculate, measure, fields, validate } from './stats.js';
import { scenarios, makeGenerator } from './tape.js';
test('exact median interval and balance', () => {
  assert.deepEqual(signInterval([1, 2, 3, 4, 5, 6, 7, 8]), [1, 8]);
  assert.deepEqual(signInterval(Array.from({ length: 16 }, (_, i) => i + 1)), [4, 13]);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  const order = schedule(16, 42);
  for (let i = 0; i < 16; i += 2) assert.deepEqual(order[i], order[i + 1].slice().reverse());
});
const config = { scenario: 'mixed', n: 1000000, pairs: 8, seed: 42 };
test('units and paired ratio', () => {
  const result = calculate({ config, samples: Array(8).fill({ blood: 5000000, rust: 10000000 }) });
  assert.equal(result.stats.blood.rate, 200);
  assert.equal(result.stats.rust.ms, 10);
  assert.equal(result.ratio, 2);
  assert.equal(result.winner, 'blood');
});
test('throws on incorrect results, including warm-ups', async () => {
  const summary = Object.fromEntries(fields.map((k) => [k, '0']));
  summary.events = String(config.n);
  await assert.rejects(
    measure(config, (key) => ({
      summary: { ...summary, bookHash: key === 'rust' ? '1' : '2' },
      ns: 1,
    })),
    /bookHash/,
  );
  assert.throws(() => validate({ ...config, scenario: '__proto__' }));
});
for (const scenario in scenarios)
  test(scenario + ': generator unaffected by chunking', () => {
    const a = makeGenerator(scenario, 42),
      b = makeGenerator(scenario, 42);
    const x = a.generate(120000);
    assert.deepEqual(x.slice(0, 4096), b.generate(1024));
    assert.deepEqual(x.slice(4096), b.generate(120000 - 1024));
    assert.deepEqual(a.counts, b.counts);
    assert.deepEqual(a.state(), b.state());
  });
