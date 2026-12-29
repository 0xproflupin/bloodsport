const shapes = {
  sliders:
    '<path d="M3 7h7m4 0h7M3 17h2m5 0h11"/><circle cx="12" cy="7" r="2.5"/><circle cx="7.5" cy="17" r="2.5"/>',
  expand: '<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
  equal: '<path d="M5 9h14M5 15h14"/>',
  up: '<path d="M4 18 18 4M6 4h12v12"/>',
  chart: '<path d="M4 19V9m6 10V4m6 15v-6m5 6V7"/>',
  layers: '<path d="m12 3 10 5-10 5L2 8Zm-10 9 10 5 10-5M2 16l10 5 10-5"/>',
  book: '<path d="M12 6q-4-3-10-2v15q6-1 10 2 4-3 10-2V4q-6-1-10 2Zm0 0v15"/>',
  history: '<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  pulse: '<path d="M2 13h5l4-10 4 18 3-8h4"/>',
  dice: '<rect x="3" y="3" width="18" height="18" rx="4" transform="rotate(-12 12 12)"/><path stroke-width="3" d="M7 9h.1m9.8 6h.1M12 12h.1"/>',
  play: '<path fill="currentColor" stroke="none" d="M6 4.5a1.5 1.5 0 0 1 2.2-1.3l12 7.5a1.5 1.5 0 0 1 0 2.6l-12 7.5A1.5 1.5 0 0 1 6 19.5Z"/>',
  stop: '<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  shield: '<path d="M12 2 3.5 5v6Q4 18 12 22q8-4 8.5-11V5Z"/><path d="m8 12 3 3 5-6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  cpu: '<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3M9 9h6v6H9Z"/>',
  globe:
    '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.3"/>',
  reset: '<path d="M4 9a8.5 8.5 0 1 1 .6 8M4 3v6h6"/>',
  plus: '<path d="M12 4v16M4 12h16"/>',
  edit: '<path d="m4 16 12-12 4 4-12 12H4Zm10-10 4 4"/>',
  trophy: '<path d="M7 3h10v6a5 5 0 0 1-10 0Zm0 2H3v2q0 5 5 5m9-7h4v2q0 5-5 5m-4 2v5m-4 2h8"/>',
  bolt: '<path d="m14 2-10 12h7l-1 8 10-13h-7Z"/>',
  file: '<path d="M5 3h10l4 4v14H5Zm8 0v6h6M9 13h6m-6 4h6"/>',
  bars: '<path d="M3 7h18M3 12h14M3 17h9"/>',
};
export function icon(name, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[name]}</svg>`;
}
export const name = (k) => (k === 'blood' ? 'Blood' : 'Rust');
export function logo(k, size = 26) {
  let path = '';
  if (k === 'blood') {
    path =
      '<path fill="currentColor" fill-rule="evenodd" d="M32 1C28 13 9 27 9 40a23 23 0 1 0 46 0C55 27 36 13 32 1ZM18 36c-3 10 4 19 14 19-8-3-13-9-14-19Z"/>';
  } else {
    const pts = Array.from({ length: 96 }, (_, i) => {
      const r = [28, 32, 32, 28][i % 4],
        t = (Math.PI * 2 * i) / 96;
      return [32 + Math.sin(t) * r, 32 + Math.cos(t) * r].map((n) => n.toFixed(2)).join(',');
    }).join(' ');
    path = `<path fill="currentColor" fill-rule="evenodd" d="M${pts}Z M32 9a23 23 0 1 0 0 46a23 23 0 1 0 0-46ZM9 18h27q12 0 12 8 0 5-6 7 5 1 6 6h7v6H41l-3-8q-1-2-4-2h-5v5h5v5H10v-5h9V24H9Zm20 6v6h7q5-3 0-6Z"/>`;
  }
  return `<svg class="lang-logo ${k}" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">${path}</svg>`;
}
// The two ribbons frame the numbers. The chart alone encodes trial data.
export function wake(k) {
  const lines = Array.from({ length: 31 }, (_, i) => {
    const t = i / 30;
    const d = `M-18 ${54 + 132 * t} C68 ${-11 + t * 147} 157 ${302 - t * 180} 283 ${154 - t * 62} S393 ${83 + 86 * t} 470 123`;
    return `<path d="${d}" opacity="${0.28 + 0.66 * Math.pow(Math.abs(2 * t - 1), 1.45)}"/>`;
  }).join('');
  return `<svg viewBox="0 0 420 246" class="wake ${k}" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="ribbon-${k}" gradientUnits="userSpaceOnUse" x1="0" x2="400">
      <stop stop-color="currentColor"/><stop offset=".32" stop-color="currentColor" stop-opacity=".77"/><stop offset=".7" stop-color="currentColor" stop-opacity=".15"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/>
    </linearGradient></defs>
    <g fill="none" stroke="url(#ribbon-${k})" stroke-width="1.05">${lines}</g></svg>`;
}
export const fmt = (x, d = 0) =>
  Number(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export const short = (n) => (n >= 1e6 ? n / 1e6 + 'M' : n >= 1000 ? n / 1000 + 'K' : String(n));
export const hex = (v) => BigInt(v).toString(16).padStart(16, '0');
export const escapeText = (x) =>
  String(x).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const $ = (id) => document.getElementById(id);
export const selectValue = (id, key) =>
  $(id)
    .querySelectorAll('[data-value]')
    .forEach((el) => {
      el.setAttribute('aria-pressed', el.dataset.value === key);
    });

export const browserName = (r) =>
  r.host?.family === 'webkit' ? 'WebKit' : r.host?.family === 'firefox' ? 'Firefox' : 'Chrome';
export const runtimeName = (r) =>
  r.runtime === 'native' ? 'Native' : r.host?.browser ? browserName(r) : 'WebAssembly';
export const recordedGroup = (r) => (r.runtime === 'native' ? 'native' : r.host?.family || 'wasm');
