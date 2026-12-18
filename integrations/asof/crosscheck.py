"""Project the Q1 panel into asof-contract's CSV contract and compare lookups."""
import csv
import json
import subprocess
from decimal import Decimal
from pathlib import Path
from tempfile import TemporaryDirectory

data = Path('examples/bea/panel.json').read_bytes()
panel = json.loads(data)
releases = panel['releases']
assert panel['period'] == '2025-Q1'
units = {s['id']: s['unit'] for s in panel['series']}
with TemporaryDirectory() as tmp:
    path = Path(tmp) / 'q1.csv'
    with path.open('w', encoding='utf-8', newline='') as fh:
        rows = csv.writer(fh)
        rows.writerow('key valid_from valid_until known_from known_until value unit source'.split())
        for i, r in enumerate(releases):
            end = releases[i+1]['date'] if i+1 < len(releases) else ''
            for v in r['observations']:
                rows.writerow([v['id'], '2025-01-01', '2025-04-01', r['date'], end,
                               v['value'], units[v['id']], r['source']])
    subprocess.run(['asof-contract','check',path],check=True)
    count = 0
    for day in [r['date'] for r in releases]+['2025-06-25','2025-09-24']:
        panel['published'] = panel['as_of'] = day
        report = json.loads(subprocess.check_output(
            ['target/debug/veribind','check','-','--json'],input=json.dumps(panel).encode()))
        for finding in report['findings']:
            pred, point = finding['predicate'], finding['before']
            for key, side in [('left','left'), ('minus','right')]:
                if key not in pred:
                    continue
                result = subprocess.run(['asof-contract','get',path,'--key',pred[key],
                                         '--on','2025-02-15','--known-on',day],capture_output=True)
                if point[side] is None:
                    assert result.returncode == 1 and b'no rule for' in result.stderr
                else:
                    result.check_returncode()
                    rule = json.loads(result.stdout)
                    assert Decimal(rule['value']) == Decimal(point[side])
                    assert rule['known_from'] == point['release']
                    assert rule['unit'] == units[pred[key]]
                count += 1
    print(count,'asof-contract lookups agree with Veribind')
