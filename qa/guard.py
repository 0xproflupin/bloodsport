"""Compile controlled edits of the actual engines. Never writes into the project."""
import json, os, sys, subprocess, hashlib, struct, shutil, difflib
from pathlib import Path
from tempfile import TemporaryDirectory

project = Path(sys.argv[1]).resolve()
events = [(1,1,100,3), (1,2,100,2), (5,1,0,0), (4,3,0,2)]
tag = 'trace: matching'
report = {'events': events, 'cases':{}}
for tool in [['blood','--version'],['rustc','--version'],['cargo','clippy','--version']]:
    report[' '.join(tool)] = subprocess.check_output(tool,text=True).strip()

def inject(text,old,extra):
    assert text.count(old)==1, old
    return text.replace(old,old+extra)
def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()

reference=None
with TemporaryDirectory(prefix='bloodsport-guard-',dir='.') as folder:
    root=Path(folder).resolve()
    tape=root/'orders.bin'
    tape.write_bytes(b''.join(struct.pack('<IIII',*e) for e in events))
    for case in ['original','outside','inside']:
        report['cases'][case]={}
        for lang in ['blood','rust']:
            wd=root/case/lang
            env=dict(os.environ,BLOOD_DB=str(wd.parent/'db'),BLOOD_CPU='native',RUSTFLAGS='-C target-cpu=native',
                     CARGO_TARGET_DIR=str(wd.parent/'target'),CARGO_TERM_COLOR='never',BLOOD_CALLS='off')
            if lang=='blood':
                wd.mkdir(parents=True)
                for src in (project/lang).glob('*.blood'): shutil.copyfile(src,wd/src.name)
                lib,cli=wd/'book.blood',wd/'main.blood'
                helper='\npriv fn trace_match() needs { std.sys.Stdio } {\n    std.sys.Stdio.eprintln("'+tag+'")\n}\n'
                outside=('    let book = empty_book()\n','    trace_match()\n')
                inside=('    for i in 0..data.len() / RECORD {\n','        trace_match()\n')
                cmd=['blood','build','matching.main','--release','--opt','3','--lto','thin','-o','engine','--no-color']
                exe=wd/'engine'
            else:
                shutil.copytree(project/lang/'src',wd/'src')
                for name in ['Cargo.toml','Cargo.lock']: shutil.copyfile(project/lang/name,wd/name)
                lib,cli=wd/'src/lib.rs',wd/'src/main.rs'
                helper='\npub fn trace_match() {\n    eprintln!("'+tag+'");\n}\n'
                outside=('    let mut book = Book::default();\n','    bloodsport_rust::trace_match();\n')
                inside=('        for record in records {\n','            trace_match();\n')
                cmd=['cargo','build','--locked','--release','--bin','engine']
                exe=wd.parent/'target/release/engine'
            sources={str(p.relative_to(wd)):digest(p) for p in sorted(wd.rglob('*')) if p.is_file()}
            if case!='original':
                cli.write_text(inject(cli.read_text(),*outside))
                lib.write_text(lib.read_text()+helper)
            if case=='inside': lib.write_text(inject(lib.read_text(),*inside))
            diff=''.join(''.join(difflib.unified_diff((project/lang/p.relative_to(wd)).read_text().splitlines(True),
                       p.read_text().splitlines(True),'a/'+str(p.relative_to(wd)),'b/'+str(p.relative_to(wd)))) for p in [cli,lib])
            def run(cmd):
                p=subprocess.run(cmd,cwd=wd,capture_output=True,text=True,env=env)
                return dict(command=' '.join(map(str,cmd)).replace(str(root),'<tmp>'),status=p.returncode,
                            stdout=p.stdout.replace(str(root),'<tmp>'),stderr=p.stderr.replace(str(root),'<tmp>'))
            build=run(cmd)
            rec={'originalSources':sources,'diff':diff,'build':build}
            report['cases'][case][lang]=rec
            print(case,lang,build['status'],(build['stderr']+build['stdout'])[:500],flush=True)
            if lang=='blood' and case=='inside':
                assert build['status']==1 and not exe.exists()
                assert 'service_wiring' in build['stderr'] and 'std.sys.Stdio' in build['stderr'] and 'process_slices' in build['stderr']
                continue
            assert build['status']==0, build
            trace=run([exe,tape])
            rec['trial']=trace
            assert trace['status']==0
            counts={'original':0,'outside':1,'inside':len(events)+1}
            assert trace['stderr'].splitlines()==[tag]*counts[case], trace
            fields=trace['stdout'].strip().split()
            assert len(fields)==11 and fields[:5]==['4','1','2','200','0'] and fields[6:10]==['0']*4
            if reference is None: reference=fields[:-1]
            assert fields[:-1]==reference
            if lang=='rust':
                lint=run(['cargo','clippy','--locked','--release','--bin','engine','--','-D','clippy::print_stderr'])
                rec['optionalLint']=lint
                assert lint['status']==0 if case=='original' else (lint['status']!=0 and 'eprintln!' in lint['stderr']),lint
print(json.dumps(report,indent=2),file=open('guard.json','w'))
print('PASS Both original builds and outer logging controls ran. Only Blood rejected the added inner call. Opt-in Clippy rejected both logging variants.')
