import { randomSource, scenarios } from './tape.js';
export const engines = ['blood', 'rust'];
export const fields = [
  'events',
  'fills',
  'volume',
  'notional',
  'rejects',
  'fillHash',
  'live',
  'bookHash',
  'bid',
  'ask',
];
export function validate(config, max = 100_000_000) {
  const { scenario, n, pairs, seed } = config;
  if (
    typeof scenario !== 'string' ||
    !Object.hasOwn(scenarios, scenario) ||
    !Number.isInteger(n) ||
    n < 100000 ||
    n > max ||
    !Number.isInteger(pairs) ||
    pairs < 8 ||
    pairs > 64 ||
    pairs % 2 ||
    !Number.isInteger(seed) ||
    seed < 1 ||
    seed > 4294967295
  )
    throw Error('Invalid benchmark settings');
  return { scenario, n, pairs, seed };
}
export function checkResult(summary, expected, n) {
  const mismatch = fields.find(
    (field) => !/^\d+$/.test(summary[field]) || (expected && summary[field] !== expected[field]),
  );
  if (mismatch) throw Error('Output mismatch in ' + mismatch + '. Discarding timings.');
  if (
    +summary.events !== n ||
    +summary.rejects !== 0 ||
    +summary.live > 65535 ||
    (+summary.ask > 0 && +summary.bid >= +summary.ask)
  )
    throw Error('Invalid final book or rejected events. Discarding timings.');
}
// Within every four invocations flip a coin for ABBA vs BAAB.
// Each adjacent pair gets one observation from each language.
export function schedule(pairs, seed) {
  const random = randomSource(seed ^ 0x527df309),
    result = [];
  for (let i = 0; i < pairs; i += 2) {
    const a = random() & 1;
    result.push([engines[a], engines[1 - a]], [engines[1 - a], engines[a]]);
  }
  return result;
}
export const median = (data) => {
  const d = data.slice().sort((a, b) => a - b),
    n = d.length;
  return n ? (d[(n - 1) >> 1] + d[n >> 1]) / 2 : NaN;
};
export function percentile(data, fraction) {
  const d = data.slice().sort((a, b) => a - b);
  return d[Math.max(0, Math.ceil(fraction * d.length) - 1)];
}
// Equal-tailed, non-parametric sign interval for the median, via Bin(n, 1/2).
// CI is at least 95% under independent, identically distributed pairs.
export function signInterval(ratios) {
  const d = ratios.slice().sort((a, b) => a - b),
    n = d.length;
  let term = 2 ** -n,
    tail = term,
    k = 0;
  while (k < n && tail <= 0.025) {
    term *= (n - k) / (k + 1);
    k++;
    tail += term;
  }
  return k ? [d[k - 1], d[n - k]] : null;
}
export function calculate({ samples, config, profile }) {
  const rates = {},
    stats = {};
  for (const engine of engines) {
    const times = samples.map((pair) => pair[engine]);
    const speed = times.map((ns) => (config.n * 1000) / ns);
    rates[engine] = speed;
    const batches = profile?.[engine] || [];
    stats[engine] = {
      rate: median(speed),
      ms: median(times) / 1e6,
      min: Math.min(...speed),
      max: Math.max(...speed),
      p50: percentile(batches, 0.5) / 1000,
      p99: percentile(batches, 0.99) / 1000,
      mad: (median(speed.map((x) => Math.abs(x - median(speed)))) / median(speed)) * 100,
    };
  }
  const ratios = samples.map((pair) => pair.rust / pair.blood);
  const ratio = Math.exp(median(ratios.map(Math.log))),
    ci = signInterval(ratios);
  return {
    stats,
    rates,
    ratio,
    ci,
    winner: ci && ci[0] > 1 ? 'blood' : ci && ci[1] < 1 ? 'rust' : null,
  };
}
export const BATCH = 4096;
export const WARM_PAIRS = 4;
// Share the exact run procedure between native CLI and browser WASM.
// runOne returns a summary and elapsedNs from a fresh book for every pass.
export async function measure(config, runOne, emit = () => {}) {
  const order = schedule(config.pairs + WARM_PAIRS + 2, config.seed);
  const samples = [],
    warmups = [],
    profile = {};
  let summary;
  for (let i = 0; i < WARM_PAIRS + config.pairs + 1; i++) {
    const warmup = i < WARM_PAIRS,
      profiling = i === WARM_PAIRS + config.pairs;
    const trial = { first: order[i][0] };
    for (const key of order[i]) {
      const observation = await runOne(key, profiling);
      checkResult(observation.summary, summary, config.n);
      summary ||= observation.summary;
      if (profiling) {
        if (
          observation.batches?.length !== Math.floor(config.n / BATCH) ||
          observation.batches.some((n) => !(n >= 0 && Number.isFinite(n)))
        )
          throw Error('Invalid batch times');
        profile[key] = observation.batches;
      } else {
        const ns = observation.ns;
        if (!(ns > 0 && Number.isFinite(ns)))
          throw Error('Timer resolution too low. Increase the event count.');
        trial[key] = ns;
      }
    }
    if (profiling) break;
    if (warmup) warmups.push(trial);
    else samples.push(trial);
    emit({ phase: warmup ? 'warmup' : 'sample', done: warmup ? i + 1 : samples.length, trial });
  }
  return { config, samples, warmups, summary, profile };
}
