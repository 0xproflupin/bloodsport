// Same generator in Node and in a dedicated browser worker. Integers only.
// The lightweight shadow book chooses valid live IDs and quotes. Neither its
// implementation nor its output is used to adjudicate the benchmark.
export const scenarios = {
  mixed: {
    name: 'Mixed market',
    target: 6000,
    width: 64,
    cancel: 23,
    amend: 12,
    take: 12,
    desc: 'A steady mix of resting limits, aggressive orders, cancels and replacements.',
  },
  crash: {
    name: 'Flash crash',
    target: 9000,
    width: 180,
    cancel: 18,
    amend: 9,
    take: 10,
    desc: 'Bursts of large market sells sweep through the bids, followed by replenishment.',
  },
  churn: {
    name: 'Quote churn',
    target: 12000,
    width: 32,
    cancel: 36,
    amend: 20,
    take: 3,
    desc: 'Market makers repeatedly cancel and reprice quotes in tight queues.',
  },
  deep: {
    name: 'Deep book',
    target: 52000,
    width: 1700,
    cancel: 15,
    amend: 9,
    take: 18,
    desc: 'A broad price ladder with up to tens of thousands of resting orders.',
  },
};
export function randomSource(seed) {
  let x = seed >>> 0 || 0x75bcd15;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return x >>> 0;
  };
}
export function makeGenerator(scenario, seed) {
  const config = scenarios[scenario];
  if (!Object.hasOwn(scenarios, scenario)) throw Error('Unknown scenario');
  const { target, width, cancel, amend, take } = config;
  const random = randomSource(seed);
  const ids = new Uint32Array(65535);
  const loc = new Uint32Array(65536);
  const next = new Uint32Array(65536),
    prev = new Uint32Array(65536);
  const price = new Uint32Array(65536),
    qty = new Uint32Array(65536);
  const head = new Uint32Array(4096),
    tail = new Uint32Array(4096);
  for (let j = 0; j < 65535; j++) {
    ids[j] = j + 1;
    loc[j + 1] = j;
  }
  let live = 0,
    bid = 0,
    ask = 4096,
    index = 0,
    mid = 2048;
  const counts = [0, 0, 0, 0, 0, 0, 0];
  function unlink(id) {
    const p = price[id],
      a = prev[id],
      b = next[id];
    if (a) next[a] = b;
    else head[p] = b;
    if (b) prev[b] = a;
    else tail[p] = a;
    if (!head[p]) {
      if (p === bid)
        do {
          bid--;
        } while (bid && !head[bid]);
      if (p === ask)
        do {
          ask++;
        } while (ask < 4096 && !head[ask]);
    }
    const j = loc[id],
      other = ids[--live];
    ids[j] = other;
    loc[other] = j;
    ids[live] = id;
    loc[id] = live;
  }
  function enter(id, buy, p, size, market) {
    while (size && (buy ? ask <= p : bid >= p)) {
      const maker = head[buy ? ask : bid];
      if (qty[maker] > size) {
        qty[maker] -= size;
        return;
      }
      size -= qty[maker];
      unlink(maker);
    }
    if (!size || market) return;
    const j = loc[id],
      other = ids[live];
    ids[j] = other;
    loc[other] = j;
    ids[live] = id;
    loc[id] = live++;
    price[id] = p;
    qty[id] = size;
    prev[id] = tail[p];
    next[id] = 0;
    if (tail[p]) next[tail[p]] = id;
    else head[p] = id;
    tail[p] = id;
    if (buy && p > bid) bid = p;
    if (!buy && p < ask) ask = p;
  }
  function generate(n) {
    const data = new Uint32Array(n * 4);
    for (let j = 0; j < n * 4; j += 4, index++) {
      const r = random(),
        roll = r % 100;
      let buy = !!(r & 0x80000000),
        id,
        op,
        p = 0,
        size = 0;
      if ((index & 2047) === 0) mid = Math.max(1850, Math.min(2245, mid + ((r >>> 9) % 7) - 3));
      const burst = scenario === 'crash' && index % 100000 >= 80000 && index % 100000 < 80012;
      const building = live < target * 0.92;
      const trim = live > target * 1.08;
      if (!burst && (trim || (!building && roll < cancel + amend))) {
        id = ids[random() % live];
        if (trim || roll < cancel) {
          op = 5;
          unlink(id);
        } else {
          op = 6;
          buy = price[id] <= bid;
          size = 1 + (random() % 64);
          p = r & 256 ? price[id] : mid + (buy ? -1 : 1) * (1 + (random() % width));
          if (p === price[id] && size <= qty[id]) qty[id] = size;
          else {
            unlink(id);
            enter(id, buy, p, size, false);
          }
        }
      } else {
        // Draw from the free partition to avoid reusing just the hottest ID.
        id = ids[live + (random() % (65535 - live))];
        if (burst || (!building && roll < cancel + amend + take)) {
          if (burst) buy = false;
          op = buy ? 3 : 4;
          size = burst ? 12000 + (random() % 16000) : 1 + (random() % 128);
          enter(id, buy, buy ? 4095 : 1, size, true);
        } else {
          op = buy ? 1 : 2;
          size = 1 + (random() % 64);
          const aggressive = !building && random() % 100 < 15;
          const d = 1 + (random() % width);
          p = aggressive
            ? buy
              ? Math.min(4095, ask + 2)
              : Math.max(1, bid - 2)
            : mid + (buy ? -d : d);
          enter(id, buy, p, size, false);
        }
      }
      data[j] = op;
      data[j + 1] = id;
      data[j + 2] = p;
      data[j + 3] = size;
      counts[op]++;
    }
    return data;
  }
  return { generate, counts, state: () => ({ live, bid, ask: ask === 4096 ? 0 : ask }) };
}
