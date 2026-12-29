// Draw directly from the selected record, including outliers, in a fixed
// layout independent of screen width. No remote assets, no screenshot API.
import { calculate, engines } from '../bench/stats.js';
import { scenarios } from '../bench/tape.js';
import { name, fmt, runtimeName, short } from './art.js';

export async function poster(r) {
  await document.fonts.ready;
  const c = document.createElement('canvas');
  c.width = 1600;
  c.height = 1000;
  const g = c.getContext('2d');
  const colors = { blood: '#ff606b', rust: '#63a5ff' };
  const white = '#f5f6f8',
    muted = '#a9b0bd',
    line = '#30343c';
  const { stats, rates, ratio, ci, winner } = calculate(r);
  const { config, summary, host } = r;
  const label = (
    s,
    x,
    y,
    size = 22,
    color = white,
    bold = 500,
    right = false,
    family = 'Inter',
  ) => {
    g.fillStyle = color;
    g.textAlign = right ? 'right' : 'left';
    g.font = bold + ' ' + size + 'px ' + family + ', sans-serif';
    g.fillText(s, x, y);
  };
  function box(x, y, w, h, rad, bg, stroke) {
    g.beginPath();
    g.roundRect(x, y, w, h, rad);
    g.fillStyle = bg;
    g.fill();
    if (stroke) {
      g.lineWidth = 1.5;
      g.strokeStyle = stroke;
      g.stroke();
    }
  }
  box(0, 0, 1600, 1000, 0, '#0b0d10');
  for (const [i, color] of [colors.blood, colors.rust].entries()) {
    const x = 66 + 20 * i;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x, 85);
    g.lineTo(x + 17, 50);
    g.lineTo(x + 32, 50);
    g.lineTo(x + 15, 85);
    g.fill();
  }
  label('Bloodsport', 132, 81, 36, white, 760);
  const runtime = r.runtime === 'native' ? 'Native' : 'WebAssembly';
  const version = host.browser ? ' · ' + runtimeName(r) + ' ' + host.browser.split('.')[0] : '';
  label(
    runtime + version + '   /   ' + (host.cpu || 'Local browser'),
    1530,
    79,
    23,
    muted,
    530,
    true,
  );
  label(
    scenarios[config.scenario].name + '  /  ' + short(config.n) + ' events',
    66,
    172,
    58,
    white,
    680,
  );
  label(
    'Single-thread matching    ·    ' +
      config.pairs +
      ' paired trials    ·    Seed ' +
      config.seed +
      '    ·    ' +
      r.at.slice(0, 10),
    70,
    224,
    24,
    muted,
  );
  for (let i = 0; i < 2; i++) {
    const k = engines[i],
      color = colors[k],
      x = 68 + i * 745;
    const grad = g.createLinearGradient(x, 0, x + 718, 0);
    grad.addColorStop(0, '#17191e');
    grad.addColorStop(1, i ? '#19283b' : '#301d24');
    box(x, 265, 718, 209, 21, grad, color + '70');
    box(x + 32, 302, 16, 16, 8, color);
    label(name(k), 63 + x, 321, 31, white, 650);
    label('MEDIAN', x + 682, 320, 18, muted, 540, true, 'Jet');
    label(fmt(stats[k].rate, 2), 30 + x, 421, 82, white, 660);
    const width = g.measureText(fmt(stats[k].rate, 2)).width;
    label('M events/s', 48 + x + width, 419, 26, color, 560);
    label(fmt(stats[k].ms, 2) + ' ms', x + 682, 419, 24, muted, 540, true);
  }
  const left = 155,
    right = 1520,
    yMin = 599,
    yMax = 797;
  const all = [...rates.blood, ...rates.rust];
  const lo = Math.min(...all),
    hi = Math.max(...all);
  const margin = Math.max((hi - lo) * 0.1, hi * 0.018);
  const top = hi + margin,
    base = Math.max(0, lo - margin);
  label('Throughput by pair', 68, 545, 29, white, 620);
  label('Million events / s', 1530, 543, 20, muted, 500, true);
  for (let i = 0; i < 5; i++) {
    const y = yMin + ((yMax - yMin) * i) / 4;
    label(fmt(top - (i * (top - base)) / 4, 1), 135, y + 7, 18, muted, 480, true, 'Jet');
    box(left, y, right - left, 1, 0, line);
  }
  const xAt = (j) => left + (j * (right - left)) / (config.pairs - 1);
  const yAt = (v) => yMin + ((top - v) * (yMax - yMin)) / (top - base);
  for (const k of engines) {
    g.beginPath();
    g.lineWidth = 3.4;
    g.lineJoin = 'round';
    g.strokeStyle = colors[k];
    rates[k].forEach((v, j) => (j ? g.lineTo(xAt(j), yAt(v)) : g.moveTo(xAt(j), yAt(v))));
    g.stroke();
    rates[k].forEach((v, j) => box(xAt(j) - 4.5, yAt(v) - 4.5, 9, 9, 4.5, colors[k]));
  }
  for (let j = 0; j < config.pairs; j++)
    if (!j || (j + 1) % Math.ceil(config.pairs / 12) === 0)
      label(String(j + 1), xAt(j) - 6, 831, 18, muted, 480, false, 'Jet');
  box(68, 866, 1460, 1, 0, line);
  const multiplier = winner === 'rust' ? 1 / ratio : ratio;
  label(
    winner ? name(winner) + ' ahead by ' + fmt((multiplier - 1) * 100, 1) + '%' : 'No clear lead',
    68,
    920,
    30,
    winner ? colors[winner] : white,
    640,
  );
  label(
    `Blood / Rust  ${fmt(ratio, 3)}×     ·     95% CI  ${fmt(ci[0], 3)}–${fmt(ci[1], 3)}×`,
    1530,
    919,
    23,
    white,
    520,
    true,
  );
  label(
    `${fmt(summary.fills)} fills per trial    ·    Outputs matched    ·    ${r.background ? 'Window hidden during run' : host.timerStepNs ? 'Clock step ' + fmt(host.timerStepNs / 1e6, 3) + ' ms' : 'Synthetic data, I/O excluded'}`,
    69,
    966,
    21,
    muted,
    470,
  );
  return new Promise((resolve, reject) =>
    c.toBlob((blob) => (blob ? resolve(blob) : reject(Error('Image export failed'))), 'image/png'),
  );
}
