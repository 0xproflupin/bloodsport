// Run with "node recheck.mjs /path/to/bloodsport" in a fresh output directory.
// Follow-up only. Do not mix these runs into the original 65 comparisons.
import assert from 'node:assert/strict';
import {resolve, join} from 'node:path';
import {readFileSync, writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const project = resolve(process.argv[2]);
const { nativeRun, machine } = await import(pathToFileURL(join(project, 'bench/measure.js')));
const { calculate, median, signInterval } = await import(pathToFileURL(join(project, 'bench/stats.js')));
const audit = JSON.parse(readFileSync(join(project,'receipts/qa.json')));
const original = machine();
for(const key of ['blood','rust']) assert.equal(original.binaries[key].sha256, audit.engines[key].nativeSha256);
const ratios = [];
const seeds=[314159,271828,161803,141421,173205,223606,244948];
const plan = [[seeds[0],'blood'], ...seeds.map(seed=>[seed,null]), [seeds.at(-1),'rust']];
const table=['control,seed,blood_Mevents_s,rust_Mevents_s,paired_rate_ratio,low,high,blood_first,rust_first'];
for(const [seed,control] of plan) {
  const cfg={n:5000000, scenario:'churn', pairs:24, seed};
  const filename=(control??'pair')+'-'+seed+'.json';
  const result=process.argv[3]==='--verify'?JSON.parse(readFileSync(filename)):await nativeRun(cfg,undefined,undefined,control);
  assert.deepEqual(result.config,cfg);
  assert.deepEqual(result.host.binaries, original.binaries);
  assert.equal(result.control,control);
  if(process.argv[3]!=='--verify')writeFileSync(filename,JSON.stringify(result)+'\n',{flag:'wx'});
  const {stats,ratio,ci}=calculate(result);
  if(!control) ratios.push(ratio);
  const splits=['blood','rust'].map(key=>Math.exp(median(result.samples.filter(r=>r.first===key).map(r=>Math.log(r.rust/r.blood)))));
  const line=[control||'none',seed,stats.blood.rate,stats.rust.rate,ratio,...ci,...splits].join(',');
  console.log(line);
  table.push(line);
}
console.log('Across seven seeds',median(ratios),signInterval(ratios));
const csv=table.join('\n')+'\n';
if(process.argv[3]==='--verify')assert.equal(csv,readFileSync('recheck.csv','utf8'));
else writeFileSync('recheck.csv',csv,{flag:'wx'});
