import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const root=resolve(process.argv[2]||'..');
const read=p=>JSON.parse(readFileSync(p,'utf8'));
const {sha,machine}=await import(pathToFileURL(join(root,'bench/measure.js')));
const {calculate,checkResult,schedule,median}=await import(pathToFileURL(join(root,'bench/stats.js')));
const guard=read(join(root,'receipts/guard.json')),size=read('sizes.json'),engines=machine().binaries;
execFileSync(process.execPath,[join(root,'bench/audit.js'),'--artifacts'],{stdio:['ignore','pipe','inherit']});
execFileSync(process.execPath,['recheck.mjs',root,'--verify'],{stdio:['ignore','pipe','inherit']});
const files=readFileSync('recheck.csv','utf8').trim().split('\n').slice(1).map(r=>r.split(',').slice(0,2));
const estimates=[],hashes=new Set();
for(const [id,seed] of files){
 const r=read((id==='none'?'pair':id)+'-'+seed+'.json');
 assert.equal(r.runtime,'native');
 assert.equal(r.samples.length,24);
 assert.equal(r.warmups.length,4);
 checkResult(r.summary,null,5000000);
 assert.equal(r.tape.counts.reduce((a,b)=>a+b),5000000);
 const ord=schedule(28,+seed);
 [...r.warmups,...r.samples].forEach((p,i)=>{
    assert.equal(p.first,ord[i][0]);
    for(const k of ['blood','rust'])assert(Number.isSafeInteger(p[k]) && p[k]>0);
 });
 const res=calculate(r);
 if(id==='none'){
   estimates.push(res);
   hashes.add(r.tape.sha256);
 }else{
   assert.equal(res.winner,null);
   const other=read('pair-'+seed+'.json');
   assert.deepEqual(r.summary,other.summary);
   assert.deepEqual(r.tape,other.tape);
 }
}
assert.equal(hashes.size,7);
assert.equal(estimates.filter(e=>e.ratio>1).length,7);
assert.equal(estimates.filter(e=>e.winner==='blood').length,6);
const lead=100*(median(estimates.map(e=>e.ratio))-1);
assert.equal(lead.toFixed(1),'2.2');
for(const lang of ['blood','rust']){
 for(const key of ['bytes','sha256']) assert.equal(engines[lang][key],size[lang][key]);
 for(const [name,record] of Object.entries(guard.cases)){
    const row=record[lang];
    for(const [p,h] of Object.entries(row.originalSources))assert.equal(sha(readFileSync(join(root,lang,p))),h);
    if(lang==='rust')assert.equal(row.optionalLint.status===0,name==='original');
    if(name==='inside' && lang==='blood'){
      assert.equal(row.build.status,1);assert.match(row.build.stderr,/service_wiring.*std.sys.Stdio.*process_slices/);assert(!row.trial);
    }else{
      assert.equal(row.build.status,0);assert.equal(row.trial.status,0);
      assert.equal(row.trial.stderr,'trace: matching\n'.repeat({original:0,outside:1,inside:5}[name]));
      assert.deepEqual(row.trial.stdout.trim().split(/\s+/).slice(0,-1),'4 1 2 200 0 562962844876801 0 0 0 0'.split(' '));
    }
 }
}
for(const col of ['bytes','strippedCopyBytes'])assert.equal((100-100*size.blood[col]/size.rust[col]).toFixed(1),'48.3');
console.log('PASS original audit, saved compiler trials, engine files, benchmark order, 7 new tapes, 168 new measured pairs, two same-binary controls and CSV. Blood churn lead '+lead.toFixed(2)+'%.');
