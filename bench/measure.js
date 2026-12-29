// Native harness. No third party packages. Executables time their own loop.
import { makeGenerator } from './tape.js';
import { fields, measure, validate, calculate, engines } from './stats.js';
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  statSync,
  createWriteStream,
} from 'node:fs';
import { once } from 'node:events';
import { pipeline } from 'node:stream/promises';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpus, arch, platform, release, tmpdir, endianness } from 'node:os';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = dirname(dirname(fileURLToPath(import.meta.url)));
const exe = (key) => join(root, key, 'engine');
export const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
export function machine() {
  const binaries = {};
  for (const key of engines)
    binaries[key] = { bytes: statSync(exe(key)).size, sha256: sha(readFileSync(exe(key))) };
  let versions = {};
  try {
    versions = JSON.parse(readFileSync(join(root, 'toolchains.json'), 'utf8'));
  } catch {}
  return {
    cpu: cpus()[0].model,
    arch: arch(),
    os: platform() + ' ' + release(),
    node: process.version,
    binaries,
    versions,
  };
}
export async function createTape(config, path, signal, notify) {
  if (endianness() !== 'LE') throw Error('Generator needs little-endian host');
  const g = makeGenerator(config.scenario, config.seed);
  const f = createWriteStream(path, { flags: 'wx', mode: 0o600 });
  const hash = createHash('sha256');
  function* chunks() {
    for (let i = 0; i < config.n; i += 250000) {
      signal?.throwIfAborted();
      const chunk = Buffer.from(g.generate(Math.min(config.n - i, 250000)).buffer);
      hash.update(chunk);
      yield chunk;
      if (notify && config.n >= 10000000 && (i + 250000) % 1000000 === 0)
        notify({ phase: 'generate', done: i + 250000 });
    }
  }
  await pipeline(chunks(), f, { signal });
  return { counts: g.counts, sha256: hash.digest('hex'), state: g.state() };
}
async function invoke(key, path, profile, signal) {
  const args = [path, ...(profile ? ['profile'] : [])];
  const proc = spawn(exe(key), args, { signal, stdio: ['ignore', 'pipe', 'pipe'] });
  let raw = '',
    err = '';
  proc.stdout.on('data', (chunk) => {
    raw += chunk;
  });
  proc.stderr.on('data', (chunk) => {
    err += chunk;
  });
  const [code] = await once(proc, 'close');
  if (code !== 0) throw Error(key + ' failed (' + code + '). ' + err.slice(-500));
  const [line, batches] = raw.trim().split(/\r?\n/);
  const words = line.split(/\s+/);
  if (words.length !== 11) throw Error('Wrong CLI output shape for ' + key);
  return {
    summary: Object.fromEntries(fields.map((f, i) => [f, words[i]])),
    ns: +words[10],
    batches: batches?.trim().split(/\s+/).map(Number),
  };
}
export async function nativeRun(input, emit, signal, control = null) {
  if (control && !engines.includes(control)) throw Error('Unknown control');
  const config = validate(input);
  const host = machine();
  const dir = mkdtempSync(join(tmpdir(), 'bloodsport-')),
    path = join(dir, 'events.bin');
  try {
    const tape = await createTape(config, path, signal, emit);
    const result = await measure(config, (key, p) => invoke(control || key, path, p, signal), emit);
    for (const [field, val] of Object.entries(tape.state))
      if (+result.summary[field] !== val) throw Error('Generator book disagrees on ' + field);
    return { ...result, tape, host, at: new Date().toISOString(), runtime: 'native', control };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [scenario = 'mixed', n = '1000000', pairs = '24', seed = '42', file] =
    process.argv.slice(2);
  const config = validate({ scenario, n: +n, pairs: +pairs, seed: +seed });
  if (file?.endsWith('.bin')) {
    console.log(await createTape(config, file));
  } else {
    const result = await nativeRun(config, (progress) => {
      if (progress.done % 4 === 0) console.error(progress.phase, progress.done);
    });
    console.log(calculate(result), result.summary);
    if (file) writeFileSync(file, JSON.stringify(result) + '\n', { flag: 'wx' });
  }
}
