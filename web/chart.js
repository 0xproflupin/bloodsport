import { engines } from '../bench/stats.js';
import { icon, fmt, $, name, selectValue } from './art.js';

let active = null,
  metric = 'rate',
  highlight = null,
  zoom = true;
const colors = { blood: '#ff626e', rust: '#65a8ff', ratio: '#e2deff' };
let onMetric;
export function initChart(onChange) {
  onMetric = onChange;
  new ResizeObserver(() => draw()).observe($('plot'));
  $('metric').onclick = (e) => {
    const next = e.target.closest('[data-value]')?.dataset.value;
    if (next) {
      metric = next;
      onMetric(active.record, active.calc, metric);
      highlight = null;
      draw();
    }
  };
  const plot = $('plot');
  function pointer(e) {
    if (!active?.scale) return;
    const { left, dx } = active.scale;
    const id = Math.round((e.clientX - plot.getBoundingClientRect().left - left) / dx);
    inspect(id);
  }
  plot.addEventListener('pointermove', pointer);
  plot.addEventListener('pointerdown', pointer);
  plot.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'touch') inspect(null);
  });
  plot.addEventListener('blur', () => inspect(null));
  plot.addEventListener('keydown', (e) => {
    if (['ArrowLeft', 'ArrowRight', 'Escape'].includes(e.key)) {
      e.preventDefault();
      inspect(e.key === 'Escape' ? null : (highlight ?? -1) + (e.key === 'ArrowLeft' ? -1 : 1));
    }
  });
}
export function updateChart(record, calc, running) {
  active = { record, calc, running };
  onMetric(record, calc, metric);
  highlight = null;
  draw();
}
function inspect(idx) {
  if (!active?.scale || !active.record.samples.length) return;
  const { record, scale } = active;
  const { x, y, traces, width, unit, places } = scale;
  const tip = $('chartTip'),
    cursor = $('cursor');
  if (!tip || !cursor) return;
  if (idx === null) {
    highlight = null;
    tip.hidden = true;
    cursor.innerHTML = '';
    return;
  }
  idx = Math.min(record.samples.length - 1, Math.max(0, idx));
  highlight = idx;
  const at = x(idx);
  cursor.innerHTML =
    `<path d="M${at} 12V${scale.bottom}" stroke="#ffffff50" stroke-dasharray="3 3"/>` +
    traces
      .map(
        ([key, values]) =>
          `<circle cx="${at}" cy="${y(values[idx])}" fill="${colors[key]}" stroke="#17191e" stroke-width="2" r="5"/>`,
      )
      .join('');
  tip.innerHTML =
    `<b>Pair ${idx + 1} · ${name(record.samples[idx].first)} first</b>` +
    traces
      .map(
        ([k, v]) =>
          `<div><span style="color:${colors[k]}">${k === 'ratio' ? 'B/R' : name(k)}</span> ${fmt(v[idx], places)} ${unit}</div>`,
      )
      .join('');
  tip.hidden = false;
  tip.style.left =
    Math.max(
      0,
      Math.min(
        width - tip.offsetWidth,
        at + tip.offsetWidth + 15 > width ? at - 12 - tip.offsetWidth : at + 12,
      ),
    ) + 'px';
}
function draw() {
  const plot = $('plot'),
    width = plot.clientWidth,
    height = plot.clientHeight;
  if (!width || !height || !active) return;
  const { record, calc, running } = active;
  const { samples, config } = record;
  const isRatio = metric === 'ratio',
    isTime = metric === 'ms';
  const unit = isRatio ? '×' : isTime ? 'ms' : 'M/s',
    places = isRatio ? 3 : 2;
  const traces = isRatio
    ? [['ratio', samples.map((s) => s.rust / s.blood)]]
    : engines.map((k) => [k, isTime ? samples.map((s) => s[k] / 1e6) : calc.rates[k]]);
  const values = traces.flatMap((t) => t[1]);
  if (isRatio) values.push(1);
  const min = Math.min(...values),
    max = Math.max(...values);
  selectValue('metric', metric);
  $('chartTitle').textContent = isRatio
    ? 'Paired speed ratio'
    : isTime
      ? 'Elapsed time'
      : 'Trial throughput';
  const label = isRatio ? 'Blood ÷ Rust' : isTime ? 'ms per trial' : 'Million events / s';
  $('legend').innerHTML = traces
    .map(
      ([key]) =>
        `<span><i style="background:${colors[key]}"></i>${key === 'ratio' ? 'Blood / Rust' : name(key)}</span>`,
    )
    .join('');
  const scaleButton = $('scaleBtn');
  scaleButton.setAttribute('aria-pressed', String(!zoom));
  scaleButton.setAttribute(
    'aria-label',
    zoom ? 'Start vertical axis at zero' : 'Fit vertical axis to samples',
  );
  scaleButton.title = zoom ? 'Start vertical axis at zero' : 'Fit vertical axis to samples';
  scaleButton.innerHTML = `${icon('expand', 15)}<span>${zoom ? 'Fit scale' : 'From zero'}</span>`;
  scaleButton.onclick = () => {
    zoom = !zoom;
    draw();
  };
  const note = $('chartNote');
  const { ci, winner, ratio } = calc;
  if (running) {
    note.innerHTML = '<b>Measuring…</b>';
    note.removeAttribute('title');
  } else {
    const speed = winner === 'rust' ? 1 / ratio : ratio;
    const gain = (speed - 1) * 100;
    const text = winner
      ? name(winner) + ' leads by ' + (gain < 0.05 ? '&lt;0.1' : fmt(gain, 1)) + '%'
      : 'No clear lead';
    note.title =
      'Paired throughput, Blood / Rust · ' +
      fmt(ratio, 3) +
      '× · 95% interval ' +
      fmt(ci[0], 3) +
      '–' +
      fmt(ci[1], 3) +
      '×';
    const hint = isRatio
      ? '95% interval ' + fmt(ci[0], 3) + '–' + fmt(ci[1], 3) + '×'
      : config.pairs + ' trial pairs';
    note.innerHTML = `<b class="${winner || 'draw'}">${icon(winner ? 'up' : 'equal', 17)}${text}</b><span>${hint}</span>`;
  }
  if (!samples.length) {
    active.scale = null;
    plot.innerHTML = '<div class="waiting">Waiting for the first pair…</div>';
    return;
  }
  const left = width < 480 ? (isTime ? 60 : 46) : isTime ? 76 : 60,
    bottom = height - 34,
    top = 13,
    right = width - 15;
  const dx = (right - left) / (config.pairs - 1);
  const stepRaw = (zoom ? Math.max((max - min) * 1.18, max * 0.06) : max * 1.04) / 4;
  const power = 10 ** Math.floor(Math.log10(stepRaw));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((s) => s * power >= stepRaw) * power;
  const lo = zoom ? Math.max(0, Math.floor((min - step * 0.24) / step) * step) : 0;
  const hi = Math.ceil((max + step * 0.24) / step) * step;
  const x = (i) => left + i * dx,
    y = (v) => bottom - ((v - lo) * (bottom - top)) / (hi - lo);
  const ticks = Math.round((hi - lo) / step);
  const ydec = Math.min(
    4,
    Math.max(
      0,
      -Math.floor(Math.log10(step)) +
        (Math.abs(step / power - Math.round(step / power)) > 0.001 ? 1 : 0),
    ),
  );
  const labels = Array.from({ length: ticks + 1 }, (_, i) =>
    fmt(lo + step * i, ydec).replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1'),
  );
  let h = '';
  for (let i = 0; i <= ticks; i++) {
    const v = lo + step * i,
      at = y(v);
    h += `<text x="${left - 12}" y="${at + 4}" text-anchor="end">${labels[i]}${isRatio ? '×' : isTime ? ' ms' : 'M'}</text>
      <path d="M${left} ${at}H${right}" stroke="#ffffff19" ${i ? 'stroke-dasharray="3 5"' : ''}/>`;
  }
  const interval = Math.max(1, Math.ceil(50 / dx));
  for (let i = 0; i < config.pairs; i++) {
    if (
      i &&
      i !== config.pairs - 1 &&
      ((i + 1) % interval || (config.pairs - i - 1) * dx < 26 || i * dx < 35)
    )
      continue;
    h += `<text text-anchor="middle" x="${x(i)}" y="${height - 5}">${i + 1}</text>`;
  }
  if (isRatio)
    h += `<path d="M${left} ${y(1)}H${right}" stroke="#d9deec88" stroke-dasharray="4 4"/>`;
  for (const [key, data] of traces) {
    const line = data
      .map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(2) + ' ' + y(v).toFixed(2))
      .join(' ');
    const c = colors[key];
    h += `<defs><linearGradient id="grad-${key}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${c}" stop-opacity=".105"/><stop offset="1" stop-color="${c}" stop-opacity=".005"/></linearGradient></defs>
      <path d="${line} L${x(data.length - 1)} ${bottom} H${left}Z" fill="url(#grad-${key})"/>
      <path d="${line}" stroke="${c}" fill="none" stroke-width="${width < 480 ? 1.9 : 2.25}" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${x(data.length - 1)}" cy="${y(data.at(-1))}" r="7.5" fill="${c}" opacity=".16"/>
      <circle cx="${x(data.length - 1)}" cy="${y(data.at(-1))}" r="3.7" fill="${c}" stroke="#141519" stroke-width="1.1"/>`;
  }
  plot.innerHTML = `<svg width="${width}" height="${height}" role="img" aria-label="${label} over ${samples.length} paired trials">${h}<g id="cursor"></g></svg><div id="chartTip" hidden role="status"></div>`;
  active.scale = { x, y, traces, unit, places, width, left, dx, bottom };
  if (highlight !== null) inspect(highlight);
}
