"""Measure the binaries pinned in the QA receipt. Only strip temporary copies."""
from pathlib import Path
from tempfile import TemporaryDirectory
import json,sys,hashlib,subprocess,shutil

project=Path(sys.argv[1]).resolve()
qa=json.loads((project/'receipts/qa.json').read_text())['engines']
info={}
with TemporaryDirectory(dir='.') as temp:
    for lang in ['blood','rust']:
        src=project/lang/'engine'
        sha=hashlib.sha256(src.read_bytes()).hexdigest()
        assert sha==qa[lang]['nativeSha256']
        copy=Path(temp)/lang
        shutil.copyfile(src,copy)
        out=subprocess.check_output(['otool','-L',str(copy)],text=True)
        dylibs=[s.strip() for s in out.splitlines()[1:]]
        segments=subprocess.check_output(['size','-m',str(copy)],text=True)
        subprocess.run(['strip','-S','-x',str(copy)],check=True)
        info[lang]=dict(bytes=src.stat().st_size,sha256=sha,strippedCopyBytes=copy.stat().st_size,dependencies=dylibs,layout=segments)
for field in ['bytes','strippedCopyBytes']:
    print(field,'Blood smaller by',round((1-info['blood'][field]/info['rust'][field])*100,3),'%')
Path('sizes.json').write_text(json.dumps(info,indent=2)+'\n')
