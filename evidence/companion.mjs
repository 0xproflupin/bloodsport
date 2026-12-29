import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {strict as assert} from 'node:assert';
const root = resolve(process.argv[2]), read=p=>JSON.parse(readFileSync(p,'utf8')), load=p=>read(join(root,p));
const {median,calculate}=await import(pathToFileURL(join(root,'bench/stats.js')));
const size=read('sizes.json'), guard=load('receipts/guard.json'), seeds=[314159,271828,161803,141421,173205,223606,244948];
const data=seeds.map(seed=>({seed,...calculate(read('pair-'+seed+'.json'))}));
const pct=r=>((r-1)*100).toFixed(1), delta=(100*(1-size.blood.bytes/size.rust.bytes)).toFixed(1);
const mix=[104729,982451653,2309].map(seed=>calculate(load('results/mixed-5m-'+seed+'.json')));
const rates=['blood','rust'].map(engine=>median(mix.map(r=>r.stats[engine].rate)));
const lead=pct(median(data.map(d=>d.ratio)));
assert.equal(data.filter(d=>d.ratio>1).length,7);
assert.equal(data.filter(d=>d.ci[0]>1).length,6);
assert.equal(mix.filter(d=>d.winner).length,0);
const logo='<span class="logo"><svg width="33" height="30" viewBox="0 0 38 32" aria-hidden="true"><path fill="#ff606b" d="M0 28 12 4h9L9 28Z"/><path fill="#63a5ff" d="M14 28 26 4h9L23 28Z"/></svg>Bloodsport</span>';
const font=name=>readFileSync(join(root,'web/fonts/'+name+'.woff2')).toString('base64');
const bars=(v,unit,n)=>v.map((num,i)=>'<div class="br '+(i?'rust':'blood')+'"><b>'+(i?'Rust':'Blood')+'</b><div class="track"><div style="width:'+100*num/Math.max(...v)+'%"></div></div><span>'+num.toFixed(n)+' '+unit+'</span></div>').join('');
const x=r=>(r-0.99)*2000;
const rows=data.map(d=>'<div class="point"><code>'+d.seed+'</code><div class="span"><div style="left:'+x(d.ci[0])+'%;width:'+(x(d.ci[1])-x(d.ci[0]))+'%" class="interval"></div><div class="dot" style="left:'+x(d.ratio)+'%"></div></div><b>+'+pct(d.ratio)+'%</b><code class="range">'+d.ci.map(k=>(k>=1?'+':'')+pct(k)+'%').join(' to ')+'</code></div>').join('');
const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Bloodsport · What Blood caught</title>
<link
      rel="icon"
      href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpath d='M0 28 12 4h8L8 28Z' fill='%23ff545d'/%3E%3Cpath d='M12 28 24 4h8L20 28Z' fill='%236aa8ff'/%3E%3C/svg%3E"
    />
<style>
@font-face{font-family:Inter;src:url(data:font/woff2;base64,${font('inter')});font-weight:100 900}
@font-face{font-family:Jet;src:url(data:font/woff2;base64,${font('jetbrains-mono')});font-weight:100 800}
:root{color-scheme:dark;--fg:#f6f7f9;--muted:#abb2be;--line:#2c3038;--blood:#ff6b74;--rust:#70afff;--lime:#d1fa79;--panel:#14161a;--bg:#0b0c0f;font:16px/1.5 Inter,system-ui,sans-serif;background:var(--bg);color:var(--fg);font-variant-numeric:tabular-nums}
*{box-sizing:border-box}body,h1,h2,h3,p,pre{margin:0}
body{padding:0 36px}main{max-width:1060px;margin:auto}.logo,header,nav,.row,.switch,.label,.tags,.br{display:flex;align-items:center}
.logo{font-size:22px;letter-spacing:-.055em;font-weight:730;gap:8px;color:#fff}
header,.row{justify-content:space-between;gap:16px}header{min-height:78px;border-bottom:1px solid var(--line)}
nav{gap:24px;font-size:14px}a{color:var(--muted);text-decoration:none}a:hover{text-decoration:underline;color:var(--fg)}
section{padding:50px 0;scroll-margin-top:10px}section+section,footer{border-top:1px solid var(--line)}
code,pre,.mini,.tags,.point b,.br span{font-family:Jet,ui-monospace,monospace}
.mini,.tags{font-size:12px;font-weight:540;color:var(--muted);letter-spacing:.06em;text-transform:uppercase}
.mini em{color:var(--lime);font-style:normal;margin-right:14px}
h1,h2{font-weight:630;letter-spacing:-.05em;font-size:clamp(34px,4vw,49px);line-height:1.12;margin:16px 0 12px;text-wrap:balance}
h2{font-size:clamp(32px,3.8vw,43px)}
p{letter-spacing:-.015em;color:var(--muted);max-width:870px;line-height:1.55}
p.lede{font-size:18px}strong{font-weight:580;color:var(--fg)}
.switch{margin:28px 0 16px;gap:4px;flex-wrap:wrap}.switch button{font:540 14px Inter;color:var(--muted);background:transparent;cursor:pointer;border:1px solid transparent;border-radius:7px;padding:11px 16px}
.switch button:hover{background:#1d2025;color:white}.switch button[aria-pressed=true]{color:white;background:#24272e;border-color:#373c45}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:14px}
.blood{--c:var(--blood)}.rust{--c:var(--rust)}
.box{min-width:0;border:1px solid var(--line);background:var(--panel);border-radius:14px;overflow:hidden}
.box>.row{padding:18px 21px 12px}.box h3{color:var(--c);font-size:20px;letter-spacing:-.035em}
.badge{display:flex;align-items:center;gap:6px;font-weight:540;color:var(--fg);font-size:14px}
.badge:before{content:"";width:7px;height:7px;border-radius:100%;background:#86e8b1}.stop:before{background:#ffb971}
.code{padding:13px 20px;background:#0f1014;border-block:1px solid var(--line);font:13px/1.7 Jet,monospace;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--muted)}
.code b{font-weight:520;color:var(--c)}.out{padding:18px 21px;min-height:123px}.out b{font-size:17px;font-weight:610;letter-spacing:-.025em}
.out p{margin-top:7px;font-size:14px}.out code, p code{font-size:.9em;color:#e3e7ef}
.detail{margin-top:16px;font-size:14px;color:var(--muted);max-width:none}
details{border:1px solid var(--line);border-radius:10px;margin-top:14px;font-size:14px;overflow:hidden}
summary{cursor:pointer;font-weight:530;padding:13px 18px}summary:hover{background:#181b21}pre{font-size:12px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere;padding:20px;background:#13151a;color:#d4d9e3}
#poster{padding:40px 46px;background:#111317;border-radius:18px;border:1px solid var(--line)}
#poster h2{margin:36px 0 4px;font-weight:670;font-size:clamp(34px,4.6vw,54px)}
#poster h2 span{color:var(--blood)}
.subtitle{font-size:19px;margin:8px 0 34px}.tags{gap:10px}.tags i{height:4px;width:4px;background:currentColor;border-radius:100%}
.br{gap:20px;font-size:18px;margin:10px 0}.br b{color:var(--c);width:58px;font-size:16px;font-weight:610}.br span{width:130px;text-align:right;font-size:17px}
.track{flex:1;min-width:0;height:16px;border-radius:3px;background:#25282f;overflow:hidden}.track div{height:100%;background:var(--c);border-radius:3px}
.barset{border-top:1px solid #32363d;padding:22px 0 14px}
.barset h3{font-size:20px;font-weight:590;letter-spacing:-.03em;margin-bottom:14px}
.note{border-top:1px solid #32363d;padding-top:20px;font-size:14px;line-height:1.6;color:var(--muted)}
.plot{margin-top:28px;display:grid;gap:0}.point{display:grid;grid-template-columns:86px 1fr 80px 168px;gap:16px;align-items:center;font-size:14px;min-height:39px}
.point b,.range{text-align:right}.range,.axis{color:var(--muted)}.axis{font-size:12px}
.axisticks{position:relative;height:20px}.axisticks span{position:absolute;transform:translateX(-50%);white-space:nowrap}
.span{height:100%;position:relative;background:linear-gradient(to right,#242830 1px,transparent 1px) 0 0/20% 100%;border-right:1px solid #242830}
.span:after{content:"";position:absolute;height:100%;top:0;left:20%;border-left:1px dashed #a2a7b2}
.interval,.dot{position:absolute;top:50%;background:var(--blood)}.interval{height:2px;transform:translateY(-50%)}
.dot{width:11px;height:11px;transform:translate(-50%,-50%);border-radius:50%}
footer{padding:28px 0 48px;font-size:13px;color:var(--muted)}footer a{color:var(--fg)}a:focus-visible,button:focus-visible,summary:focus-visible{outline:2px solid var(--lime);outline-offset:2px}
@media(max-width:760px){body{padding:0 20px}header{min-height:66px}nav{gap:14px;font-size:13px}.logo{font-size:19px;gap:5px}.logo svg{width:27px}.pair{grid-template-columns:1fr}.out{min-height:0}section{padding:34px 0}.switch button{padding:10px 9px;font-size:13px}.point{grid-template-columns:54px 1fr 52px;gap:12px;font-size:12px}.range{display:none}.axis{font-size:11px}#poster{padding:24px 18px}#poster .logo{display:none}#poster h2{margin-top:20px}.br{gap:8px}.br b{font-size:13px;width:43px}.br span{font-size:13px;width:87px}.track{height:11px}.tags{font-size:10px}.subtitle,p.lede{font-size:16px}.barset h3{font-size:17px}.note{font-size:12px}.mini{font-size:11px}}
@media(max-width:480px){#poster h2{font-size:clamp(24px,7vw,32px)}#poster h2 span{display:block}nav a:first-child{display:none}.switch{gap:2px}.switch button{font-size:12px;padding:9px 6px}.code{font-size:12px;padding:12px}.box>.row,.out{padding:14px}.axisticks span:nth-child(odd){display:none}h1{font-size:32px}.axis{font-size:10px}}
</style></head><body><main>
<header><a href="./" aria-label="Open the benchmark" style="text-decoration:none">${logo}</a><nav><a href="#logging">Logging</a><a href="#native">Native builds</a><a href="#churn">Churn</a></nav></header>
<section id="logging"><div class="mini"><em>01</em>Compiler experiment  /  recorded builds</div>
<h1>Blood blocked logging in the matching loop.</h1>
<p class="lede">Both engines can log once at startup. What happens if the same helper gets called for every event? Compare the release builds on four input events.</p>
<div class="switch" role="group" aria-label="Logging experiment"><button data-case="original">No logging</button><button data-case="outside">Startup only</button><button data-case="inside" aria-pressed="true">Startup + every event</button></div>
<div class="pair" id="comparison" aria-live="polite"></div>
<p class="detail" id="explain"></p>
<details><summary>Inspect the source changes, compiler output and four-event replay</summary><pre id="logs"></pre></details>
<details><summary>What if we enable Rust’s optional Clippy rule?</summary><pre id="lint"></pre></details>
</section>
<section id="native"><div class="mini" style="margin-bottom:20px"><em>02</em>Native builds  /  mixed market</div><div id="poster"><div class="row">${logo}<span class="tags">Native <i></i> Single thread <i></i> Apple M4 Pro</span></div>
<h2>${rates[0].toFixed(1)}M events/s. <span>${delta}% smaller binary.</span></h2>
<p class="subtitle">Our Blood order book ran within 1% of Rust’s throughput on a mixed market.</p>
<div class="barset"><h3>Native executable size</h3>${bars([size.blood.bytes/1000,size.rust.bytes/1000],'kB',1)}</div>
<div class="barset"><h3>Mixed-market throughput</h3>${bars(rates,'M/s',2)}</div>
<div class="note">5 million synthetic events per pass · 3 seeds · 24 measured pairs per seed · Median of seed medians<br>Time covers matching and validation. File sizes include the command-line programs. Both builds used O3 and ThinLTO.</div>
</div>
<p class="detail">Blood 0.0.26 and Rust 1.101.0 on macOS. The size difference held after stripping copies of both files. It measures bytes on disk, including runtime code. We did not measure memory use. All three mixed-market intervals included a tie.</p></section>
<section id="churn"><div class="mini"><em>03</em>Native throughput  /  follow-up</div>
<h2>Blood led by ${lead}% on quote churn.</h2>
<p class="lede">In this workload, market makers frequently cancel and reprice orders. Blood led by 1.9% in the original experiment. We tested seven new inputs on the same Mac.</p>
<div class="plot" role="img" aria-label="Paired Blood throughput relative to Rust. Seven estimates favor Blood. Six intervals exclude a tie.">
<div class="point axis"><code>Seed</code><div class="axisticks">${[-1,0,1,2,3,4].map((n,i)=>'<span style="left:'+i*20+'%">'+(n===0?'Tie':(n>0?'+':'')+n+'%')+'</span>').join('')}</div><span style="text-align:right">Lead</span><code class="range">95% interval</code></div>${rows}</div>
<p class="detail">Each dot shows Blood’s paired throughput advantage on one stream of five million events. Each line shows the nominal 95% sign interval from 24 pairs. Six of seven intervals exclude a tie. The median of the seven estimates is +${lead}%. The two control intervals included a tie when we ran the same executable in both slots. An independent Python book reproduced all seven summaries.</p>
<p class="detail">Rust was 3.4% ahead on deep books and 3.1% ahead on the 100-million-event mixed run. Rust led all four primary workloads in each of the three browser runtimes. Results describe these implementations, inputs and hardware.</p>
</section><footer><a href="./">Run the benchmark</a> &nbsp; · &nbsp; <a href="https://github.com/0xproflupin/bloodsport/tree/main/evidence">Data and code</a> &nbsp; · &nbsp; <a href="https://blood-lang.org/#effects">Blood’s effect system ↗</a><details><summary>Font licenses</summary><pre>${['inter','jetbrains-mono'].map(n=>readFileSync(join(root,'web/fonts/'+n+'-LICENSE.txt'),'utf8').replaceAll('&','&amp;').replaceAll('<','&lt;')).join('\n')}</pre></details></footer>
</main><script>
const guard=${JSON.stringify(guard).replaceAll('<','\\u003c')};
const texts={
 original:'Each unmodified engine processed four input events and produced one fill. Neither printed a debug line.',
 outside:'The command-line entry point already has access to standard I/O in Blood. Both engines called the helper once and returned identical matching results.',
 inside:'Blood’s matcher lacks the standard I/O service required by trace_match(). Rust’s normal release build allowed the call. It printed one startup line plus four event lines. This experiment only tests the logging change.'
};
function show(kind){
 const c=guard.cases[kind];
 document.querySelectorAll('[data-case]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.case===kind)));
 document.getElementById('comparison').innerHTML=['blood','rust'].map(k=>{
   const b=k==='blood', result=c[k], stopped=result.build.status!==0;
   const logs=stopped?0:result.trial.stderr.split('\\n').filter(Boolean).length;
   const line=b?'for i in 0..data.len() / RECORD {':'for record in records {';
   const insert=kind==='inside'?'<b>    trace_match()'+(b?'':';')+'</b>':'    // no logging here';
   const heading=stopped?'Missing permission for standard I/O':logs+' debug line'+(logs===1?'':'s')+' printed';
   const msg=stopped?'The compiler refused the call at <code>book.blood:234</code>. The helper requires <code>std.sys.Stdio</code>.':logs>1?'The helper ran once before matching and once per event. All four events completed.':logs?'The helper ran once before matching. The loop wrote no debug lines.':'All four events completed. The book ended empty after one fill.';
   return '<article class="box '+k+'"><div class="row"><h3>'+(b?'Blood':'Rust')+'</h3><span class="badge '+(stopped?'stop':'')+'">'+(stopped?'Build rejected':'Build passed')+'</span></div><div class="code">'+line+'\\n'+insert+'\\n    …\\n}</div><div class="out"><b>'+heading+'</b><p>'+msg+'</p></div></article>';
 }).join('');
 document.getElementById('explain').textContent=texts[kind];
 const describe=run=>'$ '+run.command+'\\n'+run.stdout+run.stderr+'[exit '+run.status+']';
 document.getElementById('logs').textContent='Tape (opcode, order ID, price, quantity)\\n'+guard.events.map(e=>e.join('  ')).join('\\n')+'\\n\\n'+['blood','rust'].map(k=>k.toUpperCase()+'\\n'+(c[k].diff||'Original sources')+'\\n'+describe(c[k].build)+(c[k].trial?'\\n'+describe(c[k].trial):'')).join('\\n\\n');
 document.getElementById('lint').textContent='The opt-in print_stderr rule rejected the macro in the shared helper in both logging variants. A project can write a more specific Rust policy. This test covers the standard release build and this one lint.\\n\\n'+describe(c.rust.optionalLint);
}
document.querySelectorAll('[data-case]').forEach(b=>b.onclick=()=>show(b.dataset.case));
show('inside');
</script></body></html>`;
writeFileSync(join(root,'docs/evidence.html'),html);
