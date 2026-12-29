import { scenarios } from '../bench/tape.js';
import { validate, engines, calculate, fields, WARM_PAIRS, BATCH } from '../bench/stats.js';
import {
  $,
  name,
  icon,
  logo,
  wake,
  fmt,
  hex,
  short,
  browserName,
  runtimeName,
  recordedGroup,
  escapeText as esc,
} from './art.js';
import { initChart, updateChart } from './chart.js';
import { poster } from './share.js';
import { initBook } from './book.js';
import { method, setupWitness, results } from './method.js';

const { records, payload, worker, versions, controls } = JSON.parse($('manifest').textContent);
const native = document.documentElement.dataset.native === 'yes';
const sceneOrder = Object.keys(scenarios);
records.sort(
  (a, b) =>
    ['native', 'wasm', 'webkit', 'firefox'].indexOf(recordedGroup(a)) -
      ['native', 'wasm', 'webkit', 'firefox'].indexOf(recordedGroup(b)) ||
    a.config.n - b.config.n ||
    sceneOrder.indexOf(a.config.scenario) - sceneOrder.indexOf(b.config.scenario) ||
    a.config.seed - b.config.seed,
);
const saved = records.slice();
const benchMode = (key) => (key === 'native' ? 'Native' : 'WebAssembly');
let mode = native ? 'native' : 'wasm',
  selected,
  active,
  stop,
  bookOpened = false;
const form = $('settings');
const all = (selector, fn) => document.querySelectorAll(selector).forEach(fn);
all('[data-i]', (el) =>
  el.replaceWith(
    new DOMParser().parseFromString(
      icon(el.dataset.i).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '),
      'image/svg+xml',
    ).documentElement,
  ),
);
$('scenario').innerHTML = Object.entries(scenarios)
  .map(([key, data]) => `<option value="${key}">${data.name}</option>`)
  .join('');
$('waves').innerHTML = engines.map(wake).join('');
function renderMode(n = +$('amount').value || 1000000) {
  $('runtime').innerHTML = native
    ? `${icon(mode === 'native' ? 'cpu' : 'globe')}<select id="runtimeSelect" aria-label="Benchmark runtime"><option value="native">Native</option><option value="wasm">Browser</option></select>${icon('chevron')}`
    : `${icon('globe')}<span>Browser</span>`;
  $('runtime').classList.toggle('offline', !native);
  $('runtime').title = native
    ? 'Run the native executables or WebAssembly in your browser'
    : 'This file runs new trials in WebAssembly. Open the local server for native trials.';
  if (native) $('runtimeSelect').value = mode;
  const amounts =
    mode === 'native' ? [1000000, 5000000, 10000000, 100000000] : [1000000, 2000000, 5000000];
  $('amount').innerHTML = amounts
    .map((v) => `<option value="${v}">${short(v)} events</option>`)
    .join('');
  $('amount').value = amounts.includes(n) ? n : 1000000;
}
$('runtime').addEventListener('change', (e) => {
  const next = e.target.value;
  if (!native || active || next === mode) return;
  mode = next;
  if (previousPairs !== null && $('pairs').value === '12') $('pairs').value = previousPairs;
  previousPairs = null;
  renderMode();
  previewPreset();
  $('runtimeSelect').focus({ preventScroll: true });
});
function disclose(trigger, region, open = $(region).hidden) {
  $(region).hidden = !open;
  $(trigger).setAttribute('aria-expanded', String(open));
}
$('tune').onclick = () => disclose('tune', 'advanced');
$('detailBtn').onclick = () => disclose('detailBtn', 'more');
$('seed').oninvalid = () => disclose('tune', 'advanced', true);
$('advanced').onkeydown = (e) => {
  if (e.key === 'Escape') {
    disclose('tune', 'advanced', false);
    $('tune').focus();
  }
};
$('shuffle').onclick = () => {
  $('seed').value = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
  settingsChanged();
};
const settings = () => ({
  scenario: $('scenario').value,
  n: +$('amount').value,
  pairs: +$('pairs').value,
  seed: +$('seed').value,
});
function settingsChanged() {
  if (active) return;
  const s = settings();
  const description = scenarios[s.scenario].desc;
  $('scenario').title = description;
  $('scenarioDesc').textContent = description;
  const changed =
    selected &&
    (Object.keys(s).some((k) => selected.config[k] !== s[k]) ||
      (native && selected.runtime !== mode));
  const warning =
    s.n === 100000000 ? '100M events require a temporary 1.6 GB file. You can stop any time.' : '';
  const previous = changed
    ? `Showing ${scenarios[selected.config.scenario].name.toLowerCase()} · ${short(selected.config.n)} events. Run to apply your changes.`
    : '';
  const message = [previous, warning].filter(Boolean).join(' ');
  $('status').innerHTML = message
    ? `<div class="notice">${icon('info', 16)}<span>${message}</span></div>`
    : '';
}
// Switching between recorded examples is instant. Never replace a live result
// or change a seed to manufacture a match to an archived run.
function previewPreset() {
  if (active) return;
  if (!records.includes(selected)) return settingsChanged();
  const config = settings();
  const group = mode === selected.runtime || !native ? recordedGroup(selected) : mode;
  const exact = records.find(
    (r) =>
      recordedGroup(r) === group && Object.keys(config).every((k) => r.config[k] === config[k]),
  );
  if (exact && exact !== selected) {
    selected = exact;
    render(exact);
  }
  settingsChanged();
}
let previousPairs = null;
$('amount').addEventListener('input', () => {
  if (+$('amount').value === 100000000) {
    previousPairs ??= $('pairs').value;
    $('pairs').value = '12';
  } else if (previousPairs !== null) {
    if ($('pairs').value === '12') $('pairs').value = previousPairs;
    previousPairs = null;
  }
});
form.addEventListener('input', settingsChanged);
for (const key of ['scenario', 'amount', 'pairs', 'seed'])
  $(key).addEventListener('change', previewPreset);
function context(r, running = false) {
  const { config: c, host } = r;
  const rt = benchMode(r.runtime);
  const who = host?.cpu
    ? ' · ' +
      esc(host.cpu) +
      (host.browser ? ' · ' + browserName(r) + ' ' + esc(host.browser.split('.')[0]) : '')
    : r.runtime === 'native'
      ? ' · this computer'
      : ' · this browser';
  const source = running ? 'Running' : records.includes(r) ? 'Recorded' : 'Completed';
  $('context').innerHTML =
    `<span class="run-source ${running ? 'live' : ''}">${source} · ${rt}${who}</span><span>${scenarios[c.scenario].name} · ${short(c.n)} events<span class="context-pairs"> · ${c.pairs} pairs</span></span>`;
  $('context').title = 'Seed ' + c.seed;
}

function cards(r, calc, metric) {
  const time = metric === 'ms';
  const count = r.samples.length;
  $('cards').innerHTML = engines
    .map((k) => {
      const stat = calc.stats[k];
      const value = time ? stat.ms : stat.rate;
      const large = time && engines.every((engine) => calc.stats[engine].ms >= 1000);
      const figure = !count ? '—' : large ? fmt(value / 1000, 3) : fmt(value, 2);
      return `<article class="score ${k}">
      <h2>${logo(k, 26)}${name(k)}</h2>
      <div class="hero-value${figure.length > 6 || (time && figure.length >= 6) ? ' long' : ''}">${figure}<span>${!count ? '' : time ? (large ? 's' : 'ms') : 'M'}</span></div>
      <div class="hero-caption">${time ? 'median time per trial' : '<span class="sr-only">median </span>events per second'}</div>
    </article>`;
    })
    .join('<span class="versus" aria-hidden="true">vs</span>');
}
function audit(r, running) {
  $('audit').innerHTML = running
    ? `<span class="pending">${icon('shield', 16)}Checking outputs</span>`
    : `<button id="verify" title="Compare all ten output fields">${icon('shield', 17)}<span>Outputs matched</span>${icon('chevron', 15)}</button>`;
  if (!running) $('verify').onclick = () => showVerification(r);
}
function breakdown(r) {
  const {
    summary: s,
    tape: { counts: c },
  } = r;
  const mix = [
    ['Limit', c[1] + c[2], '#e3e5ec'],
    ['Market', c[3] + c[4], '#abaeb8'],
    ['Cancel', c[5], '#787f8e'],
    ['Replace', c[6], '#515969'],
  ];
  return `<section><h2>Matched output</h2>
    <dl>${[
      ['Fills', s.fills],
      ['Volume (lots)', s.volume],
      ['Resting orders', s.live],
      ['Rejected events', s.rejects],
    ]
      .map(([title, n]) => `<div><dt>${title}</dt><dd>${fmt(n)}</dd></div>`)
      .join('')}</dl>
    <h3>Event mix</h3>
    <div class="stack">${mix.map(([title, n, color]) => `<i title="${title} · ${fmt(n)}" style="width:${(n * 100) / s.events}%;background:${color}"></i>`).join('')}</div>
    <div class="mixlist">${mix.map(([title, n, color]) => `<span title="${fmt(n)} events"><i style="background:${color}"></i>${title} <b>${fmt((n * 100) / s.events, 1)}%</b></span>`).join('')}</div>
    <button class="link" id="compareAll">Compare outputs ${icon('arrow', 16)}</button></section>`;
}
function details(r, calc) {
  const { stats, ci, ratio } = calc;
  const profileOK =
    !r.host.timerStepNs ||
    (r.host.timerStepNs <= 5000 &&
      Math.min(...engines.map((k) => stats[k].p50)) * 1000 >= 5 * r.host.timerStepNs);
  const row = (title, value) =>
    `<tr><td>${title}</td>${engines.map((k) => `<td>${value(stats[k], k)}</td>`).join('')}</tr>`;
  $('more').innerHTML =
    `<section><div class="panel-title"><h2>Detailed metrics</h2><span>Seed ${r.config.seed} · ${fmt(r.config.pairs * 2)} trials</span></div>
    <div class="table-wrap"><table><thead><tr><th>Metric</th><th>${logo('blood', 16)} Blood</th><th>${logo('rust', 16)} Rust</th></tr></thead><tbody>
    ${row('Median throughput', (x) => fmt(x.rate, 3) + ' M/s')}
    ${row('Range (M/s)', (x) => fmt(x.min, 2) + ' – ' + fmt(x.max, 2))}
    ${row('Median time', (x) => fmt(x.ms, 3) + ' ms')}
    ${row('Variation', (x) => fmt(x.mad, 2) + '%')}
    ${row('Batch p50', (x) => (profileOK ? fmt(x.p50, 2) + ' µs' : '—'))}
    ${row('Batch p99', (x) => (profileOK ? fmt(x.p99, 2) + ' µs' : '—'))}
    ${row('Executable size', (_, k) => fmt(r.host.binaries[k].bytes / 1000, 1) + ' kB')}
    </tbody></table></div></section>${breakdown(r)}
    <div class="stats-foot"><p><strong>Blood / Rust &nbsp; ${fmt(ratio, 3)}×</strong> &nbsp; 95% interval &nbsp; ${fmt(ci[0], 3)}–${fmt(ci[1], 3)}×. The paired ratio compares throughput on the same input. An interval that includes 1× means there’s no clear lead.</p>
    <p>${profileOK ? `Batch times cover ${fmt(r.profile.blood.length)} groups of ${fmt(BATCH)} events in one separate pass. They include clock overhead and measure entire batches.` : 'The browser clock was too coarse to report batch percentiles.'} Variation is the median absolute deviation divided by median throughput. File sizes include the ${r.runtime === 'native' ? 'runtime and command-line code' : 'WebAssembly bindings'}.</p></div>`;
  $('compareAll').onclick = () => showVerification(r);
}
function render(r, running = false) {
  const calc = calculate(r);
  context(r, running);
  updateChart(r, calc, running);
  audit(r, running);
  $('detailBtn').hidden = running;
  $('more').hidden = running || $('detailBtn').getAttribute('aria-expanded') !== 'true';
  if (!running) details(r, calc);
  $('clockNote').hidden = !r.host?.timerStepNs || r.host.timerStepNs < 500000;
  if (!$('clockNote').hidden)
    $('clockNote').textContent =
      'This browser clock advances in ' +
      fmt(r.host.timerStepNs / 1e6, 1) +
      ' ms steps. Close results and identical sample times can reflect rounding. Use longer trials for more resolution.';
}
function choose(record) {
  if (active) return;
  selected = record;
  previousPairs = null;
  const c = record.config;
  if (native) mode = record.runtime;
  renderMode(c.n);
  $('scenario').value = c.scenario;
  $('pairs').value = c.pairs;
  $('seed').value = c.seed;
  settingsChanged();
  render(record);
  if (c.n > 10000000 && !native)
    $('status').innerHTML =
      `<div class="notice">${icon('info', 16)}The 100M stress test uses the native runner. New runs here use a smaller browser workload.</div>`;
}
function disable(disabled) {
  all(
    '#settings input, #settings select, #shuffle, #tune, #historyBtn, #exportBtn',
    (e) => (e.disabled = disabled),
  );
  $('go').innerHTML = disabled ? icon('stop') + 'Stop run' : icon('play') + 'Run benchmark';
  $('go').classList.toggle('stop', disabled);
}
function runStatus(message, fraction) {
  $('status').innerHTML =
    `<div class="progress"><div><i style="width:${fraction * 100}%"></i></div><span>${message}</span></div>`;
}
function browserRun(config, receive, signal) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([worker], { type: 'text/javascript' }));
    const thread = new Worker(url);
    function finish(error, result) {
      thread.terminate();
      URL.revokeObjectURL(url);
      if (error) reject(error);
      else resolve(result);
    }
    signal.addEventListener('abort', () => finish(Error('Run stopped.')), { once: true });
    thread.onmessage = ({ data }) => {
      if (data.progress) receive(data.progress);
      else finish(data.error ? Error(data.error) : null, data.result);
    };
    thread.onerror = (e) => finish(Error(e.message || 'Could not start the WebAssembly worker.'));
    thread.postMessage({ config, payload, versions });
  });
}
async function nativeRun(config, receive, signal) {
  const response = await fetch('/benchmark', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(config),
  });
  if (!response.ok) throw Error(await response.text());
  const stream = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = '';
  while (true) {
    const { done, value } = await stream.read();
    if (done) break;
    pending += value;
    const lines = pending.split('\n');
    pending = lines.pop();
    for (const line of lines) {
      const msg = JSON.parse(line);
      if (msg.error) throw Error(msg.error);
      if (msg.result) return msg.result;
      receive(msg.progress);
    }
  }
  throw Error('The native runner closed before sending the result.');
}
form.onsubmit = async (e) => {
  e.preventDefault();
  if (active) {
    stop.abort();
    return;
  }
  let config;
  try {
    config = validate(settings());
  } catch (error) {
    $('status').textContent = error.message;
    return;
  }
  stop = new AbortController();
  active = { config, runtime: mode, samples: [] };
  disclose('tune', 'advanced', false);
  disable(true);
  render(active, true);
  runStatus('Building the event stream…', 0);
  let background = false;
  const onVisibility = () => {
    if (document.hidden) background = true;
  };
  document.addEventListener('visibilitychange', onVisibility);
  try {
    const result = await (mode === 'native' ? nativeRun : browserRun)(
      config,
      ({ phase, done, trial }) => {
        const generateShare = mode === 'native' && config.n >= 1e7 ? 0.18 : 0;
        const passShare = 1 - generateShare;
        if (phase === 'generate')
          runStatus(
            'Building event stream · ' + short(done) + ' / ' + short(config.n),
            (generateShare * done) / config.n,
          );
        else if (phase === 'warmup')
          runStatus(
            'Warm-up ' + done + ' / ' + WARM_PAIRS,
            generateShare + (passShare * done) / (WARM_PAIRS + config.pairs + 1),
          );
        else {
          active.samples.push(trial);
          render(active, true);
          runStatus(
            done === config.pairs
              ? 'Checking batch timings…'
              : `Trial pair ${done} / ${config.pairs}`,
            generateShare + (passShare * (WARM_PAIRS + done)) / (WARM_PAIRS + config.pairs + 1),
          );
        }
      },
      stop.signal,
    );
    result.background = background;
    const similar = records.find(
      (x) =>
        x.config.n === config.n &&
        x.config.scenario === config.scenario &&
        x.config.seed === config.seed,
    );
    if (
      similar &&
      (fields.some((k) => similar.summary[k] !== result.summary[k]) ||
        (result.tape.sha256 && similar.tape.sha256 !== result.tape.sha256))
    )
      throw Error('Output differs from the saved reference.');
    active = null;
    saved.unshift(result);
    choose(result);
    if (background)
      $('status').innerHTML =
        `<div class="notice">${icon('info')}The window was hidden during this run. Browser throttling can distort timings.</div>`;
  } catch (err) {
    active = null;
    if (selected) render(selected);
    $('status').innerHTML =
      `<div class="notice">${icon('info')}${stop.signal.aborted ? 'Stopped.' : esc(err.message)} Previous results retained.</div>`;
  } finally {
    document.removeEventListener('visibilitychange', onVisibility);
    disable(false);
    if (location.hash === '#results') page();
  }
};
function modal(title, content) {
  $('dialogBody').innerHTML =
    `<div class="panel-title"><h2 id="modalTitle">${title}</h2><button class="icon" id="dismiss" aria-label="Close">${icon('close')}</button></div>${content}`;
  $('dismiss').onclick = () => $('dialog').close();
  $('dialog').showModal();
  $('dialog').scrollTop = 0;
}
$('dialog').onclick = (e) => {
  if (e.target === $('dialog')) $('dialog').close();
};
function showVerification(r) {
  const titles = [
    'Events',
    'Fills',
    'Lots traded',
    'Notional (tick-lots)',
    'Rejected',
    'Fill digest',
    'Resting orders',
    'Book digest',
    'Best bid',
    'Best ask',
  ];
  const rows = fields
    .map((field, i) => {
      const v = field.endsWith('Hash') ? hex(r.summary[field]) : fmt(r.summary[field]);
      return `<tr><td>${titles[i]}</td><td>${v}</td><td>${v}</td></tr>`;
    })
    .join('');
  modal(
    'Output check',
    `<p>Both engines returned the same ten values on every pass, including warm-ups and profiling. The digests summarize fill sequence and final queue order. They can collide.</p>
    <div class="table-wrap"><table><thead><tr><th>Field</th><th>${logo('blood', 16)} Blood</th><th>${logo('rust', 16)} Rust</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p>Event stream · SHA-256</p><code>${r.tape.sha256 || 'Unavailable in this browser'}</code>`,
  );
}
function download(filename, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
  $('dialog').close();
}
$('exportBtn').onclick = () => {
  const r = selected;
  modal(
    'Export benchmark',
    `<p>${scenarios[r.config.scenario].name} · ${short(r.config.n)} events · ${runtimeName(r)} · Seed ${r.config.seed}</p><button class="choice" id="json">${icon('file')}<span>Full result · JSON<small>All timings, host, settings, output and checksums</small></span>${icon('download')}</button>
    <button class="choice" id="png">${icon('chart')}<span>Result card · PNG<small>Share the chart, speeds and confidence interval</small></span>${icon('download')}</button>
    <button class="choice" id="csv">${icon('bars')}<span>Paired trials · CSV<small>One row per measured pair, with execution order</small></span>${icon('download')}</button>`,
  );
  const filename = `bloodsport-${recordedGroup(r)}-${r.config.scenario}-${r.config.n}-${r.config.seed}`;
  $('json').onclick = () =>
    download(filename + '.json', JSON.stringify(r, null, 2), 'application/json');
  $('png').onclick = async () => {
    const b = $('png');
    b.disabled = true;
    try {
      download(filename + '.png', await poster(r), 'image/png');
    } catch (err) {
      b.textContent = err.message;
    } finally {
      b.disabled = false;
    }
  };
  $('csv').onclick = () =>
    download(
      filename + '.csv',
      [
        'pair,first,blood_ns,rust_ns,blood_events_s,rust_events_s,blood_over_rust,scenario,events,seed,runtime,browser',
        ...r.samples.map((s, i) =>
          [
            i + 1,
            s.first,
            s.blood,
            s.rust,
            (r.config.n * 1e9) / s.blood,
            (r.config.n * 1e9) / s.rust,
            s.rust / s.blood,
            r.config.scenario,
            r.config.n,
            r.config.seed,
            r.runtime,
            r.host.browser ? browserName(r) + ' ' + r.host.browser : '',
          ].join(','),
        ),
      ].join('\r\n') + '\r\n',
      'text/csv',
    );
};
$('historyBtn').onclick = () => {
  modal(
    'Run history',
    `<p>Select a result to reopen it. Export your runs before closing this tab.</p><div class="switch small" id="filters"><button data-key="all" aria-pressed="true">All</button>${saved.length > records.length ? '<button data-key="mine">My runs</button>' : ''}<button data-key="native">Native</button><button data-key="wasm">Chrome</button><button data-key="webkit">WebKit</button><button data-key="firefox">Firefox</button></div><div class="history">${saved
      .map((r, i) => {
        const { config: c } = r;
        const { stats } = calculate(r);
        return `<button class="choice" data-group="${records.includes(r) ? recordedGroup(r) : r.runtime === 'native' ? 'native' : 'session'}" data-id="${i}">${icon(r.runtime === 'native' ? 'cpu' : 'globe')}<span>${scenarios[c.scenario].name} · ${short(c.n)} × ${c.pairs}<small>${records.includes(r) ? 'Recorded' : 'Session'} · ${runtimeName(r)} · seed ${c.seed}</small></span><span class="runrates"><b class="blood">${fmt(stats.blood.rate, 1)}</b> / <b class="rust">${fmt(stats.rust.rate, 1)}</b><small>M events/s</small></span>${r === selected ? icon('check') : icon('arrow')}</button>`;
      })
      .join('')}</div>`,
  );
  $('filters').onclick = (e) => {
    const key = e.target.dataset.key;
    if (!key) return;
    all('#filters button', (b) => b.setAttribute('aria-pressed', b.dataset.key === key));
    all(
      '.choice[data-id]',
      (el) =>
        (el.hidden =
          key === 'mine'
            ? records.includes(saved[+el.dataset.id])
            : key !== 'all' && el.dataset.group !== key),
    );
    document.querySelector('.history').scrollTop = 0;
  };
  all(
    '.choice[data-id]',
    (el) =>
      (el.onclick = () => {
        $('dialog').close();
        choose(saved[+el.dataset.id]);
        location.hash = 'benchmark';
      }),
  );
};
function page() {
  const key = ['book', 'method', 'results'].includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : 'benchmark';
  all('.page', (el) => (el.hidden = el.id !== key));
  all('nav a', (a) => {
    if (a.dataset.page === key) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  if (key === 'book' && !bookOpened) {
    bookOpened = true;
    initBook(payload).catch((err) => {
      $('book').textContent = err.message;
    });
  }
  if (key === 'method') {
    $('method').innerHTML = method(versions);
    setupWitness(payload);
  }
  if (key === 'results')
    results(
      records,
      controls,
      (r) => {
        if (!active) {
          choose(r);
          location.hash = 'benchmark';
        }
      },
      !!active,
    );
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', page);
initChart(cards);
if (saved.length)
  choose(
    records.find(
      (r) => r.runtime === 'native' && r.config.scenario === 'mixed' && r.config.n === 1000000,
    ) || saved[0],
  );
else {
  renderMode();
  $('content').hidden = true;
  form.requestSubmit();
  $('content').hidden = false;
}
page();
