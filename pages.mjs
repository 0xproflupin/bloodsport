// Rebuild the two self-contained HTML files served from /docs by GitHub Pages.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
execFileSync(process.execPath, ['companion.mjs', '..'], { cwd: 'evidence' });

const base = 'https://0xproflupin.github.io/bloodsport/';
const repo = 'https://github.com/0xproflupin/bloodsport';
function page(source, target, url, title, description, preview) {
  const meta = [
    '<meta name="description" content="' + description + '">',
    '<meta property="og:type" content="website">',
    '<meta property="og:url" content="' + base + url + '">',
    '<meta property="og:title" content="' + title + '">',
    '<meta property="og:description" content="' + description + '">',
    '<meta property="og:image" content="' + base + preview + '">',
    '<meta name="twitter:card" content="summary_large_image">',
  ].join('\n    ');
  const html = readFileSync(source, 'utf8')
    .replace('<title>', meta + '\n    <title>')
    .replace('</head>', '<style>.publication-links a { display: inline-flex; }</style></head>')
    .replace(
      '<span>Bloodsport <b> / </b> Single-threaded matching</span>',
      '<span class="publication-links"><a href="' + repo + '">GitHub</a> <b> / </b> <a href="./evidence.html">Compiler experiment</a></span>',
    );
  writeFileSync(target, html);
}
page('Bloodsport.html', 'docs/index.html', '', 'Bloodsport · Blood vs Rust',
  'Send the same orders through two matching engines. Compare native results and try fresh WebAssembly runs in your browser.', 'preview.png');
page('docs/evidence.html', 'docs/evidence.html', 'evidence.html', 'Bloodsport · What Blood caught',
  'Explore a compiler test, native executable sizes and seven quote churn trials in Blood and Rust.', 'native.png');
