// Rebuild and compare the original and tuned Blood implementations in isolation.
// This exercise is separate from Bloodsport's cross-language comparison.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {cpus, endianness, release, tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeGenerator, randomSource, scenarios} from '../../bench/tape.js';
import {median} from '../../bench/stats.js';
import {adapt} from '../adapter.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const n = 2_000_000, warmup = 4, pairs = 20, seed = 143987;
const sha = buf => createHash('sha256').update(buf).digest('hex');
const exec = (file, args = [], options = {}) =>
  execFileSync(file, args, {encoding: 'utf8', ...options}).trim();

function build(temp, label) {
  const cwd = join(temp, label);
  mkdirSync(cwd);
  for (const entry of ['book.blood','book_tests.blood','package.blood','main.blood','report.blood','web.blood','build.sh']) {
    cpSync(join(root,entry), join(cwd,entry), {recursive:true});
  }
  if (label === 'initial') {
    exec('patch', ['-p1', '-s'], {cwd,input: readFileSync(join(root,'tuning/initial.patch'))});
  }
  const env = {...process.env, BLOOD_DB: join(temp, label + '-store')};
  exec('blood',['check'],{cwd,env});
  exec('blood',['test','--release'],{cwd,env});
  exec('sh',['build.sh'],{cwd,env});
  const native = join(cwd,'engine');
  const wasm = readFileSync(join(cwd,'engine.wasm'));
  return {
    native,
    web: adapt(new WebAssembly.Instance(new WebAssembly.Module(wasm))),
    hashes: {native:sha(readFileSync(native)), wasm:sha(wasm)}
  };
}

function compare(temp, builds, scenario) {
  const tape = new Uint8Array(makeGenerator(scenario, seed).generate(n).buffer);
  const path = join(temp,'events.bin');
  writeFileSync(path,tape);
  const results = {scenario, tapeSha256:sha(tape)};
  for (const mode of ['native','wasm']) {
    const random = randomSource(seed ^ 0x523acc);
    const samples = [];
    let first;
    for (let i=0; i<warmup+pairs; i++) {
      first = i % 2 ? 1-first : random() & 1;
      const row = [first];
      for (const k of [first, 1-first]) {
        let summary, ns;
        if (mode === 'native') {
          const fields = exec(builds[k].native, [path]).split(' ');
          ns = Number(fields.pop());
          summary = fields.join(' ');
        } else {
          const m = builds[k].web, start = m.prepare(n);
          new Uint8Array(m.memory.buffer,start,tape.length).set(tape);
          const before = process.hrtime.bigint();
          m.run(0,n);
          ns = Number(process.hrtime.bigint()-before);
          const offset = m.report();
          summary = Array.from(new BigUint64Array(m.memory.buffer,offset,10)).join(' ');
        }
        results.summary ??= summary;
        if (summary !== results.summary || !(ns>0) || +summary.split(' ')[4] !== 0) {
          throw Error('Incorrect result or timing in ' + scenario + ' ' + mode);
        }
        row[k+1] = ns;
      }
      samples.push(row);
    }
    const speedup = median(samples.slice(warmup).map(([,initial,tuned])=>initial/tuned));
    results[mode] = {speedup,samples};
    console.error(scenario,mode,speedup.toFixed(3)+'x');
  }
  return results;
}

if (endianness() !== 'LE') throw Error('Little-endian host required');
const report = {
  blood:exec('blood',['--version']), node:process.version,
  clang:exec(process.env.BLOOD_CC || 'clang',['--version']).split('\n')[0],
  wasmClang:exec(process.env.WASI_SDK_PATH ? join(process.env.WASI_SDK_PATH,'bin','clang') :
    process.env.BLOOD_CC || 'clang',['--version']).split('\n')[0],
  host:[process.platform,release(),process.arch,cpus()[0].model].join(' '),
  cpu: process.env.BLOOD_CPU || 'native',
  n,seed,warmup,pairs,
  sampleColumns:['first (0 initial, 1 tuned)','initial ns','tuned ns'],
};
const temp = mkdtempSync(join(tmpdir(),'blood-tuning-'));
try {
  const builds = ['initial','tuned'].map(label=>build(temp,label));
  report.binarySha256 = builds.map(b=>b.hashes);
  report.runs = Object.keys(scenarios).map(s=>compare(temp,builds,s));
  for (const b of builds) b.web.dispose();
  console.log(JSON.stringify(report));
} finally {
  rmSync(temp,{recursive:true,force:true});
}
