import {
  fmt,
  name,
  icon,
  logo,
  selectValue,
  escapeText as esc,
  $,
  recordedGroup,
  browserName,
} from './art.js';
import { calculate, engines, fields, median } from '../bench/stats.js';
import { scenarios } from '../bench/tape.js';
import { loadModules, copyIn, read, checkDepth } from './wasm.js';
import witness from '../blood/model/witness.json';
import qa from '../receipts/qa.json';

import guard from '../receipts/guard.json';

function loggingTable() {
  const output = (r) => {
    if (r.build.status) return '<b>Build rejected</b>';
    const lines = r.trial.stderr.split('\n').filter(Boolean).length;
    return lines + (lines === 1 ? ' line' : ' lines');
  };
  const cases = [
    ['original', 'No logging'],
    ['outside', 'Startup only'],
    ['inside', 'Startup + each event'],
  ];
  return `<p>We added a logging helper to copies of both engines. Both could call it once at startup. Adding another call into the matching loop required a standard I/O service the Blood matcher didn’t have. Its compiler refused the build.</p>
    <div class="table-wrap"><table><thead><tr><th>Logging test</th><th>${logo('blood', 16)} Blood</th><th>${logo('rust', 16)} Rust</th></tr></thead><tbody>
    ${cases.map(([key, title]) => `<tr><td>${title}</td>${engines.map((k) => `<td>${output(guard.cases[key][k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p>These are recorded release builds on a ${guard.events.length}-event input. Rust’s optional Clippy rule against printing to standard error rejected both logging variants. Rust projects can also set more specific rules. The benchmark used the original engines.</p>`;
}
export function method(versions) {
  const fold = (title, body) =>
    `<details><summary>${title}${icon('chevron', 16)}</summary><div class="answer">${body}</div></details>`;
  return `<div class="heading"><div><h1>How it works</h1>
    <p>One thread, two matching engines and the same stream of orders. Both engines must return matching results.</p></div>
    <a class="bordered" href="#results">View results ${icon('arrow', 16)}</a></div>
    <section class="panel prose example">
      <div class="panel-title"><h2>Who gets filled first?</h2><span class="good">${icon('shield', 16)}Queue check</span></div>
      <p>Two buyers bid at the same price. The first buyer increases their order, losing priority. Step through the orders to see how both engines handle the change.</p>
      <div id="witness">
        <div id="wSteps"></div>
        <div class="queues"><div id="actual"></div><div id="broken"></div></div>
        <div id="explain" aria-live="polite">Loading both modules…</div>
      </div>
      <p class="fine">Both engines replay every step. The faulty queue is a deliberate test case.</p>
    </section>
    <section class="panel prose method-fold">
      ${fold(
        'What gets timed?',
        `<p>Each trial replays 16-byte messages against an empty order book. A message can place, cancel or replace an order. One message may produce many fills.</p>
      <div class="scope"><span>Before</span><b>Generate and load events</b><span>Timed</span><b>Decode → validate → match → count fills</b><span>After</span><b>Scan the book and compare results</b></div>
      <p>The timer includes the rolling fill digest. It excludes startup, allocation, input copies, output formatting, the UI and the final book digest. Both engines use 65,535 reusable order IDs, 4,095 price ticks, eight-byte slots, FIFO queues and a two-level bitmap. The best price wins. Arrival order breaks ties.</p>
      <p>The simulation runs in memory and excludes networking, persistence, balances and risk checks.</p>`,
      )}
      ${fold(
        'How do we decide who leads?',
        `<p>Each pair runs Blood and Rust on identical inputs, one at a time. The seed chooses the order for every two pairs, either Blood–Rust–Rust–Blood or the reverse. Four warm-up pairs come first. We keep all measured trials, including outliers.</p>
      <p>The scores show median throughput or median elapsed time. We divide Rust time by Blood time within each pair, take the median of the log ratios, then convert back to a multiplier. This can differ from dividing the displayed medians. Ratio always shows Blood divided by Rust. The lead percentage is relative to the slower engine.</p>
      <p>The nominal 95% sign interval uses binomial ranks for the median. If it includes 1× we show no clear lead. Intervals assume independent pairs, cover one workload and have no correction for multiple comparisons. Scheduling, other apps, battery and temperature can affect successive trials.</p>
      <p>The separate batch profile measures full groups of 4,096 events. Percentiles use nearest ranks. Coarse clocks can hide variation, so we suppress batch times when resolution is too low.</p>`,
      )}
      ${fold(
        'How do we verify the results?',
        `<p>Both engines must agree on ten values including fills, volume, notional, rejections and two order-sensitive 64-bit digests. Digests can collide. WebAssembly also compares depth at every price. We verify saved inputs against an independent Python book built with sorted prices and ordered maps.</p>
      <p>The recorded audit covers ${qa.cases.length} tapes, ${fmt(qa.events)} events and ${fmt(qa.traceRows)} per-event comparisons per native engine. Each WebAssembly engine also passed ${fmt(qa.engines.blood.wasmSnapshots)} snapshots across 8,192 depth entries.</p>
      <p>Blood’s bounded checker explored <strong>${fmt(witness.states)} states and ${fmt(witness.edges)} legal transitions</strong> with three IDs, two prices, sizes one and two and all six commands. It checked the real matcher, then found a three-event counterexample for a deliberately faulty test double. The model covers this finite domain. We added a sell to the example above to show which buyer fills.</p>`,
      )}
      ${fold('Can the matching loop write to the terminal?', loggingTable())}
      ${fold(
        'Runtimes and compiler versions',
        `<p>Native trials use a fresh release binary per pass. Both use optimization level 3, ThinLTO and native CPU targeting. Blood checks cumulative arithmetic. Rust uses its default release overflow semantics.</p>
      <p>The browser runs both WebAssembly modules in a dedicated worker. Each pass resets the book and times one call. Browser optimization tiers and timer resolution can vary. Open the standalone HTML to run in a browser, or start the local server for native trials.</p>
      <div class="builds">${engines.map((k) => `<div>${logo(k, 21)}<code>${esc(versions[k] || k)}</code></div>`).join('')}</div>
      <p>Blood is pre-alpha. Results describe these programs on the recorded device. Export JSON for build identifiers, timings, input checksums and settings.</p>`,
      )}
    </section>`;
}

function bookDigest(rows) {
  let h = 0n;
  for (const { op, id, price, qty } of rows) {
    const packed = (BigInt(op) << 48n) | (BigInt(id) << 32n) | (BigInt(price) << 16n) | BigInt(qty);
    h = BigInt.asUintN(64, (h << 9n) | (h >> 55n)) ^ packed;
  }
  return h.toString();
}
export async function setupWitness(payload) {
  const mount = $('witness');
  const messages = [
    'Order #1 joins the bid at 63. It has first priority.',
    'Order #2 joins at the same price. It waits behind #1.',
    'Increasing #1 to two lots sends it to the back. The faulty rule leaves it in front.',
    'A one-lot market sell fills #2 on both real engines. The faulty rule would fill #1.',
  ];
  const buttons = ['Buy #1', 'Buy #2', 'Increase #1', 'Sell 1 lot'];
  const steps = witness.steps.concat({ op: 4, id: 3, price: 0, qty: 1 });
  const queue = (rows) =>
    rows
      .map((o) => `<span>#${o.id} <small>${o.qty} lot${o.qty === 1 ? '' : 's'}</small></span>`)
      .join(icon('arrow', 15));
  try {
    const modules = await loadModules(payload);
    if (!mount.isConnected) return;
    function render(i) {
      const words = new Uint32Array(
        steps.slice(0, i + 1).flatMap((s) => [s.op, s.id, s.price, s.qty]),
      );
      const real =
        i < 2 ? steps.slice(0, i + 1) : i === 2 ? witness.correct : witness.correct.slice(1);
      const broken =
        i < 2
          ? real
          : i === 2
            ? witness.mutant
            : [{ ...witness.mutant[0], qty: 1 }, witness.mutant[1]];
      let ref;
      for (const k of engines) {
        const m = modules[k];
        copyIn(m, words);
        m.run(0, i + 1);
        const obs = read(m);
        if (ref) {
          checkDepth(ref.depths, obs.depths);
          if (fields.some((f) => ref.summary[f] !== obs.summary[f])) throw Error('Engine mismatch');
        }
        if (obs.summary.bookHash !== bookDigest(real))
          throw Error('Queue does not match the reference');
        if (
          i === 3 &&
          BigInt(obs.summary.fillHash) !== (((2n << 48n) | (3n << 32n) | (63n << 16n) | 1n) ^ 3n)
        )
          throw Error('Wrong maker');
        ref = obs;
      }
      selectValue('wSteps', String(i));
      $('actual').innerHTML =
        `<strong>${logo('blood', 17)} ${logo('rust', 17)} Both engines</strong><div>${queue(real)}</div>`;
      $('broken').innerHTML =
        `<strong>${icon('info', 16)} Faulty test rule</strong><div>${queue(broken)}</div>`;
      $('explain').textContent = messages[i];
    }
    $('wSteps').innerHTML = buttons
      .map((b, i) => `<button data-value="${i}">${i + 1}. ${b}</button>`)
      .join('');
    $('wSteps').onclick = (e) => {
      const v = e.target.closest('button')?.dataset.value;
      if (v !== undefined)
        try {
          render(+v);
        } catch (error) {
          mount.textContent = error.message;
        }
    };
    render(2);
  } catch (error) {
    mount.textContent = error.message;
  }
}

export function results(records, controls, open, locked) {
  const primary = records.filter((r) => r.config.n === 5e6);
  const host = primary[0]?.host;
  if (!host) {
    $('results').textContent = 'No recorded primary trials in this build.';
    return;
  }
  let runtime = $('showRuntime')?.querySelector('[aria-pressed=true]')?.dataset.value || 'native';
  const stress = records.find((r) => r.config.n === 1e8);
  const variants = ['wasm', 'webkit', 'firefox']
    .map((k) => primary.find((r) => recordedGroup(r) === k))
    .filter(Boolean);
  const stressStat = stress ? calculate(stress) : null;
  $('results').innerHTML = `<div class="heading"><div><h1>Results</h1>
    <p>${esc(host.cpu)} · 5M events · 24 pairs · 3 seeds per market</p></div>
    <div class="switch" id="showRuntime" role="group" aria-label="Recorded runtime"><button data-value="native">${icon('cpu', 16)}Native</button>
    ${variants.map((r) => `<button data-value="${recordedGroup(r)}">${browserName(r)}</button>`).join('')}</div></div>
    <section class="panel report">
      <div class="panel-title"><h2>Median throughput</h2><div class="legend"><span><i style="background:var(--blood)"></i>Blood</span><span><i style="background:var(--rust)"></i>Rust</span></div></div>
      <div id="bars"></div><details class="result-note"><summary>How to read these results ${icon('chevron', 16)}</summary><p class="muted" id="caption"></p></details>
    </section>
    <div class="method-grid comparison"><section id="binary" class="panel prose"></section>
    <section id="stress" class="panel prose">${
      stress
        ? `<div class="panel-title"><h2>100M events</h2><span class="good">${icon('shield', 15)}Matched</span></div>
        <p>Native · Mixed market · ${stress.config.pairs} paired trials</p>
        <div class="stress-speeds">${engines.map((k) => `<div>${logo(k, 21)}${name(k)} <b>${fmt(stressStat.stats[k].ms / 1000, 3)} s</b></div>`).join('')}</div>
        <p>Both engines produced ${fmt(stress.summary.fills)} fills with zero rejections. Timing excludes reading the 1.6 GB file.</p>
        <button class="link" data-run="${records.indexOf(stress)}">Open stress test ${icon('arrow', 16)}</button>`
        : 'Stress pass pending.'
    }</section>
    </div><details class="panel prose control-drawer"><summary>Same-engine controls ${icon('chevron', 16)}</summary>
      <p>We put the same native binary in both slots before and after the main series. The expected speed ratio is 1×. Small leads near the control gaps deserve caution.</p>
      <div class="control-table">${controls
        .map((c) => {
          const v = calculate(c);
          return `<div><span>${logo(c.control, 16)} ${name(c.control)} · ${c.config.seed === 104729 ? 'before' : 'after'}</span><b>${fmt(v.ratio, 4)}×</b><code>${fmt(v.ci[0], 3)}–${fmt(v.ci[1], 3)}</code></div>`;
        })
        .join(
          '',
        )}</div><p>Each row shows the paired ratio and its nominal 95% interval on 5M mixed events.</p>
    </details>`;
  function draw() {
    selectValue('showRuntime', runtime);
    const group = primary.filter((r) => recordedGroup(r) === runtime);
    const max = Math.max(...group.flatMap((r) => engines.map((k) => calculate(r).stats[k].rate)));
    const files = group[0].host.binaries;
    const smaller = files.blood.bytes < files.rust.bytes ? 'blood' : 'rust';
    const larger = smaller === 'blood' ? 'rust' : 'blood';
    const saving = 100 * (1 - files[smaller].bytes / files[larger].bytes);
    $('binary').innerHTML =
      `<h2>${runtime === 'native' ? 'Native executable size' : 'WebAssembly size'}</h2>
      <p>${runtime === 'native' ? 'Release builds · Apple Silicon' : 'Compiled modules · All browsers'}</p>
      <div class="stress-speeds">${engines.map((k) => `<div>${logo(k, 21)}${name(k)}<b>${fmt(files[k].bytes / 1000, 1)} kB</b></div>`).join('')}</div>
      <p><strong>${name(smaller)} is ${fmt(saving, 1)}% smaller on disk.</strong> ${runtime === 'native' ? 'Both files include the matching engine and its command-line program.' : 'Both sizes include the WebAssembly bindings and exclude the interface.'}</p>`;
    $('bars').innerHTML = Object.entries(scenarios)
      .map(([key, s]) => {
        const runs = group.filter((r) => r.config.scenario === key);
        if (!runs.length) return '';
        const stats = runs.map(calculate);
        const ratios = stats.map((c) => c.ratio);
        const ratio = median(ratios);
        const winner = stats.every((c) => c.winner === 'blood')
          ? 'blood'
          : stats.every((c) => c.winner === 'rust')
            ? 'rust'
            : null;
        const diff = (ratio > 1 ? ratio : 1 / ratio) - 1;
        return `<article class="result-row">
        <div class="result-kind"><h3>${s.name}</h3></div>
        <div class="r-bars">${engines
          .map((k) => {
            const v = median(stats.map((x) => x.stats[k].rate));
            return `<div class="${k}">${logo(k, 19)}<div><i style="width:${(v / max) * 100}%"></i></div><b>${fmt(v, 2)} <small>M/s</small></b></div>`;
          })
          .join('')}</div>
        <div class="result-out"><strong class="${winner || ''}">${winner ? name(winner) + ' +' + fmt(diff * 100, 1) + '%' : 'No clear lead'}</strong>
          </div>
        <details><summary aria-label="Inspect ${runs.length} runs for ${s.name}">${runs.length} runs ${icon('chevron', 14)}</summary>
        <p class="result-description">${s.desc} Blood / Rust ranged from ${fmt(Math.min(...ratios), 3)}× to ${fmt(Math.max(...ratios), 3)}×.</p>
        <div class="table-wrap"><table><thead><tr><th>Seed</th><th>Blood (M/s)</th><th>Rust (M/s)</th><th>B/R</th><th>95% CI</th><th></th></tr></thead><tbody>
          ${runs.map((r, i) => `<tr><td>${r.config.seed}</td><td>${fmt(stats[i].stats.blood.rate, 2)}</td><td>${fmt(stats[i].stats.rust.rate, 2)}</td><td>${fmt(stats[i].ratio, 3)}×</td><td>${fmt(stats[i].ci[0], 3)}–${fmt(stats[i].ci[1], 3)}</td><td><button data-run="${records.indexOf(r)}" class="link">Open ${icon('arrow', 15)}</button></td></tr>`).join('')}
        </tbody></table></div></details></article>`;
      })
      .join('');
    $('results')
      .querySelectorAll('[data-run]')
      .forEach((b) => {
        b.disabled = locked;
        b.onclick = () => open(records[+b.dataset.run]);
      });
    $('caption').textContent =
      (runtime === 'native'
        ? 'Native release binaries.'
        : 'WebAssembly in headless ' +
          browserName(group[0]) +
          ' ' +
          group[0].host.browser +
          ' on the same Mac. ' +
          (runtime === 'wasm' ? '' : 'Exploratory Playwright build. ') +
          (runtime === 'firefox'
            ? 'Both rates were unusually low in this build. The cause is unknown. Compare the engines within this browser. '
            : '') +
          (group[0].host.timerStepNs >= 500000
            ? 'The clock advances in ' +
              fmt(group[0].host.timerStepNs / 1e6, 1) +
              ' ms steps. Close results can reflect rounding. '
            : '')) +
      ' Bars show the median of three per-seed median rates. B/R is the range of paired Blood-to-Rust throughput ratios across seeds. A lead requires all three nominal 95% intervals on the same side of 1×. The percentage uses the middle seed ratio, oriented toward the leader.';
  }
  $('showRuntime').onclick = (e) => {
    const key = e.target.closest('[data-value]')?.dataset.value;
    if (key) {
      runtime = key;
      draw();
    }
  };
  draw();
}
