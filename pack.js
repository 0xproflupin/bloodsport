// Produces a single file. No server, external resources, external scripts,
// analytics or network access are necessary to operate the browser lab.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { sha } from './bench/measure.js';
import { engines } from './bench/stats.js';
const require = createRequire(import.meta.url);
const esbuild = require('esbuild');
process.chdir(fileURLToPath(new URL('.', import.meta.url)));
const read = (p) => readFileSync(p, 'utf8');
function bundle(name) {
  return esbuild.buildSync({
    entryPoints: ['web/' + name + '.js'],
    bundle: true,
    write: false,
    minify: true,
    format: 'iife',
    target: 'es2022',
    charset: 'utf8',
  }).outputFiles[0].text;
}
const payload = {};
for (const key of engines) {
  const b = readFileSync(key + '/engine.wasm');
  payload[key] = { wasm: b.toString('base64'), bytes: b.length, sha256: sha(b) };
}
const records = readdirSync('results')
  .filter((f) => f.endsWith('.json'))
  .sort()
  .map((f) => JSON.parse(read('results/' + f)));
const versions = existsSync('toolchains.json') ? JSON.parse(read('toolchains.json')) : {};
const worker = bundle('worker'),
  app = bundle('app');
const controls = existsSync('controls')
  ? readdirSync('controls')
      .filter((f) => f.endsWith('.json'))
      .map((f) => JSON.parse(read('controls/' + f)))
  : [];
const manifest = { records, payload, worker, versions, controls };
const json = JSON.stringify(manifest).replaceAll('<', '\\u003c');
const css = read('web/style.css').replaceAll(
  /url\(([\w-]+)\.woff2\)/g,
  (_, name) =>
    'url(data:font/woff2;base64,' +
    readFileSync('web/fonts/' + name + '.woff2').toString('base64') +
    ')',
);
const licenses = [
  'web/fonts/inter-LICENSE.txt',
  'web/fonts/jetbrains-mono-LICENSE.txt',
  'notices/blood/LICENSE',
  'notices/blood/THIRD-PARTY-NOTICES.md',
  'notices/blood/UNICODE-LICENSE.txt',
  'notices/rust/MIT.txt',
  'notices/rust/Apache-2.0.txt',
  'notices/rust/LLVM-exception.txt',
  'notices/rust/Unicode-3.0.txt',
]
  .map((path) => path + '\n' + read(path))
  .join('\n');
const html = read('web/index.html')
  .replace('/*STYLE*/', () => css)
  .replace('/*MANIFEST*/', () => json)
  .replace('/*APP*/', () => app)
  .replace('<!--LICENSES-->', () => '<!--\n' + licenses.replaceAll('--', '- -') + '\n-->');
writeFileSync('Bloodsport.html', html);
console.log(
  'Bloodsport.html · ' +
    (Buffer.byteLength(html) / 1024).toFixed(0) +
    ' KiB · ' +
    records.length +
    ' recorded runs',
);
