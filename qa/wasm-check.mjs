// Independent WASM host for check.py. No UI, benchmark timer or workload
// generator participates in these assertions.
import { readFileSync } from 'node:fs';

const names = ['events', 'fills', 'volume', 'notional', 'rejects',
               'fillHash', 'live', 'bookHash', 'bid', 'ask'];
const expectedDepth = new Uint32Array(8192);
const zero = [names.map(() => '0'), [], []];
const context = {index: 0, events: 0, phase: 'load'};
let checks = 0;

function check(api, [summary, bids, asks]) {
  const off = api.report() >>> 0;
  const view = new DataView(api.memory.buffer, off, 80 + 8192 * 4);
  for (let i = 0; i < names.length; i++) {
    const actual = view.getBigUint64(i * 8, true).toString();
    if (actual !== summary[i]) {
      throw Error(`${names[i]} was ${actual}, expected ${summary[i]}`);
    }
  }

  expectedDepth.fill(0);
  for (const [p, qty] of bids) expectedDepth[p] = qty;
  for (const [p, qty] of asks) expectedDepth[p + 4096] = qty;
  for (let i = 0; i < 8192; i++) {
    const actual = view.getUint32(80 + 4 * i, true);
    if (actual !== expectedDepth[i]) {
      const side = i < 4096 ? 'bid' : 'ask';
      throw Error(`${side}[${i % 4096}] was ${actual}, expected ${expectedDepth[i]}`);
    }
  }
  checks++;
}

function exercise(api, {input, final, trace}) {
  const bytes = readFileSync(input);
  const n = bytes.byteLength / 16;
  const reset = () => {
    context.phase = 'prepare';
    context.events = 0;
    const start = api.prepare(n) >>> 0;
    new Uint8Array(api.memory.buffer, start, bytes.length).set(bytes);
    api.run(0, 0);
    check(api, zero);
  };

  reset();
  if (trace) {
    context.phase = 'trace';
    for (const [i, expected] of JSON.parse(readFileSync(trace, 'utf8')).entries()) {
      context.events = i + 1;
      api.run(i, 1);
      check(api, expected);
    }
  } else {
    // Non-power-of-two splits exercise continuation across batch boundaries.
    context.phase = 'chunked';
    const chunks = [1, 2, 4094, 4096, 23, 65537];
    let i = 0;
    for (let start = 0; start < n; i++) {
      const count = Math.min(n - start, chunks[i % chunks.length]);
      context.events = start + count;
      api.run(start, count);
      start += count;
    }
  }
  context.phase = 'repeat-report';
  api.run(n, 0);
  check(api, final);
  check(api, final);

  reset();
  context.phase = 'one-shot';
  context.events = n;
  api.run(0, n);
  check(api, final);
}

async function main() {
  const [, , file, manifest, kind] = process.argv;
  const cases = JSON.parse(readFileSync(manifest, 'utf8'));
  const {instance} = await WebAssembly.instantiate(readFileSync(file));
  const api = kind === 'blood' && !instance.exports.prepare
    ? (await import('../blood/adapter.js')).adapt(instance)
    : instance.exports;
  try {
    for (const [index, test] of cases.entries()) {
      context.index = index;
      exercise(api, test);
    }
    context.phase = 'clear';
    context.events = 0;
    api.prepare(0);
    check(api, zero);
    console.log(JSON.stringify({checks}));
  } finally {
    api.dispose?.();
  }
}

main().catch(error => {
  console.error(JSON.stringify({...context, message: String(error.stack ?? error)}));
  process.exitCode = 1;
});
