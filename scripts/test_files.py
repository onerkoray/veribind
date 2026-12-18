"""End-to-end ingestion, replay, provenance and benchmark regression checks."""
import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path
from zipfile import ZipFile


def run(*args, code=0):
    ret = subprocess.run(['node', 'dist/veribind-files.cjs', *args], capture_output=True)
    assert ret.returncode == code, (args, ret.stderr, ret.stdout[:128])
    return ret.stderr.decode() if code == 2 else ret.stdout


def score(path):
    return json.loads(subprocess.check_output([sys.executable, 'scripts/benchmark.py', '--predictions', path]))


base = Path('examples/us-brief/panel.json')
reference = None
for ext, loc in [('csv', 'record 2, column 6'), ('xlsx', 'observations!F2'),
                 ('sqlite', 'observations · rowid 1'), ('parquet', 'row 1 · value')]:
    file = Path('examples/files/us.' + ext)
    data = json.loads(run(file))
    assert len(data['imported']) == 8
    row = data['cells']['bea/2025-04-30/sales']
    assert row['where'] == loc and row['sha256'] == hashlib.sha256(file.read_bytes()).hexdigest()
    panel = data['panel'].encode()
    assert data['digest'] == hashlib.sha256(panel).hexdigest()
    if reference is None:
        reference = panel
    assert panel == reference
    native = json.loads(subprocess.check_output(['target/debug/veribind', 'check', '-', '--json'], input=panel))
    assert native['input_sha256'] == data['digest']
    assert len(native['findings']) == len(json.loads(panel)['series'])

us = Path('examples/files/us.csv')
assert run('--panel', '--base', base, us) == base.read_bytes()
assert json.loads(run(us, us))['duplicates'] == ['us.csv']
assert 'Duplicate observation' in run(us, 'examples/files/us.xlsx', code=2)
ca = json.loads(run('--base', 'benchmarks/international/ca.json', '--lineage', '--fail-on-flip', code=1))
trade = [x for event in ca['changes'] for x in event['findings'] if x['claim'] == 'trade']
assert len(trade) == 2 and all(x['joint'] and x['impact'] == 'offset' for x in trade)
assert all(k in ca['origins'] for t in ca['evaluations'] for k in t['reads'].values())

header = 'period,source,date,series,unit,value\n'
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    folder = root/'incoming'
    folder.mkdir()
    first = folder/'z.csv'
    first.write_text(header + 'Q1,s,2025-01-01,a,count,1.000\nQ1,s,2025-01-01,b,count,\n')
    second = folder/'a.tsv'
    second.write_text((header + 'Q1,s,2025-01-02,b,count,4\nQ1,s,2025-01-03,a,count,0\n'
                       'Q1,s,2025-01-03,b,count,4.00\n').replace(',', '\t'))
    bundle = root/'scan.json'
    bundle.write_bytes(run(folder))
    assert run(first, second) == bundle.read_bytes()
    graph = json.loads(run('--base', bundle, '--lineage'))
    assert graph['counts'] == dict(initial=1, unavailable=1, unchanged=1, revised=0,
                                   introduced=1, withdrawn=1, restored=1)
    assert graph['origins']['s/2025-01-02/a']['value'] is None
    assert graph['origins']['s/2025-01-03/a']['value'] == '0'
    assert graph['origins']['s/2025-01-01/a']['evidence']['file'] == 'z.csv'
    bad = root/'bad.csv'
    for row, pattern in [
        ('Q1,s,2025-01-02,b,count,5','conflicts'),
        ('Q1,s,2025-01-04,a,pp,1','unit changed'),
        ('Q1,s,2025-01-04,c,count,2','Unknown series'),
        ('Q1,s,2025-01-04,a,count,1e3','plain decimal'),
        ('Q2,s,2025-01-04,a,count,1','matching period'),
        ('Q1,s,2025-02-30,a,count,1','invalid'),
    ]:
        bad.write_text(header + row + '\n')
        message = run('--base', bundle, bad, code=2)
        assert pattern in message, message
    bad.write_text(header + 'Q1,t,2025-01-03,c,count,0.1000\n')
    late = json.loads(run('--lineage', first, second, bad))
    new = next(c for c in late['changes'] if c['series']=='c')
    assert new['category']=='introduced' and new['findings'][0]['impact']=='indeterminate'
    altered = json.loads(bundle.read_bytes())
    altered['cells']['s/2025-01-01/a']['raw'] = '7'
    bundle.write_text(json.dumps(altered))
    assert 'Invalid evidence' in run('--base', bundle, '--lineage', code=2)
    book = root/'formula.xlsx'
    with ZipFile('examples/files/us.xlsx') as src, ZipFile(book, 'w') as dst:
        for name in src.namelist():
            data = src.read(name)
            if name.endswith('/sheet1.xml'):
                data = data.replace(b'<v>3</v>', b'<f>1+2</f><v>3</v>', 1)
            dst.writestr(name, data)
    assert 'formulas' in run(book, code=2)
    inbox = root/'watch'
    inbox.mkdir()
    state = root/'state.json'
    cmd = [sys.executable, 'scripts/watch.py', '--once', '--base', base, '--state', state, inbox]
    update = inbox/'next.csv'
    update.write_text(header + '2025-Q1,bea,2025-10-01,gdp,percent,2.0\n')
    event = json.loads(subprocess.check_output(cmd))
    assert event['status']=='updated' and 'output' in event['affected']
    previous = state.read_bytes()
    assert json.loads(subprocess.check_output(cmd))['status']=='unchanged'
    update.write_text(update.read_text().replace('2.0', '3.0'))
    assert subprocess.run(cmd, capture_output=True).returncode == 2 and previous == state.read_bytes()
    pred = root/'pred.csv'
    output = subprocess.check_output([sys.executable, 'scripts/benchmark.py', '--emit'])
    pred.write_bytes(output)
    assert score(pred)['exact_match'] == 1
    pred.write_bytes(b'\n'.join(output.replace(b'2.1,3.5', b'2.1,3.6', 1).splitlines()[:-1]))
    result = score(pred)
    assert result['coverage'] == 49/50 and result['exact_match'] == 48/50
    assert result['errors']['us/cost_gap'] == ['after']
print('File parity, discovery, provenance, rejection cases and external scores passed.')
