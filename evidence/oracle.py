"""Check all new tapes against Bloodsport's independent Python order book."""
import json, sys
from pathlib import Path
sys.dont_write_bytecode=True
sys.path.insert(0,str(Path(sys.argv[1]).resolve() / "qa"))
from verify import replay
results=sorted(Path('.').glob('pair-*.json'))
assert len(results)==7
for path in results:
    result=json.loads(path.read_text())
    config=result['config']
    row,=replay(config['scenario'],config['seed'],(config['n'],))
    for item in [path,*Path('.').glob('blood-'+str(config['seed'])+'.json'),*Path('.').glob('rust-'+str(config['seed'])+'.json')]:
        data=json.loads(item.read_text())
        assert row['summary']==data['summary']
        for label in ['sha256','counts']:
            assert row[label]==data['tape'][label]
print('PASS all seven independent references and two A/A passes')
