import { makeGenerator } from '../bench/tape.js';
import { measure, validate, BATCH } from '../bench/stats.js';
import { loadModules, copyIn, read, checkDepth } from './wasm.js';

function timerStep() {
  let a = performance.now(),
    best = Infinity;
  for (let i = 0; i < 16; i++) {
    let b;
    do {
      b = performance.now();
    } while (b === a);
    best = Math.min(best, b - a);
    a = b;
  }
  return Math.max(1, Math.round(best * 1e6));
}

async function run({ config, payload, versions }) {
  validate(config, 5000000);
  const modules = await loadModules(payload);
  const g = makeGenerator(config.scenario, config.seed);
  const words = g.generate(config.n);
  const digest = globalThis.crypto.subtle ? await crypto.subtle.digest('SHA-256', words) : null;
  const sha256 = digest
    ? Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
    : null;
  const resolution = timerStep();
  const n = config.n;
  let expectedDepth;
  const result = await measure(
    config,
    (key, profile) => {
      const engine = modules[key];
      copyIn(engine, words);
      let ns;
      const batches = [];
      if (!profile) {
        const start = performance.now();
        engine.run(0, n);
        ns = Math.round((performance.now() - start) * 1e6);
      } else {
        for (let offset = 0; offset < n; offset += BATCH) {
          const size = Math.min(BATCH, n - offset);
          const start = performance.now();
          engine.run(offset, size);
          const elapsed = performance.now() - start;
          if (size === BATCH) batches.push(Math.round(elapsed * 1e6));
        }
      }
      const { summary, depths } = read(engine);
      if (expectedDepth) checkDepth(expectedDepth, depths);
      expectedDepth = depths;
      return { summary, ns, batches };
    },
    (progress) => postMessage({ progress }),
  );
  for (const [field, val] of Object.entries(g.state()))
    if (+result.summary[field] !== val) throw Error('Generator book disagrees on ' + field);
  const binaries = {};
  for (const key of ['blood', 'rust']) {
    const { bytes, sha256 } = payload[key];
    binaries[key] = { bytes, sha256 };
    modules[key].dispose?.();
  }
  const host = { userAgent: navigator.userAgent, timerStepNs: resolution, binaries, versions };
  return {
    ...result,
    runtime: 'wasm',
    at: new Date().toISOString(),
    host,
    tape: { sha256, counts: g.counts, state: g.state() },
  };
}

self.onmessage = async (e) => {
  try {
    postMessage({ result: await run(e.data) });
  } catch (error) {
    postMessage({ error: error.message });
  }
};
