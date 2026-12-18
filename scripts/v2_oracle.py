"""Compare the v2 verifier to independently computed Fraction results."""
from fractions import Fraction as F
import json
import random
import subprocess
from pathlib import Path
from check_publication import match

root = Path('examples/us-brief').resolve()
panel = json.loads((root/'panel.json').read_text(encoding='utf-8'))


def run():
    return json.loads(subprocess.check_output(
        ['target/debug/veribind','check','-','--json'], input=json.dumps(panel).encode()))


baseline = run()
assert [x['claim'] for x in match(baseline, root)] == [
    'cost_gap','sales_gap','income','prices','productivity']
for key,value in [('threshold','2'), ('document','../README.md'), ('line',8)]:
    invalid = json.loads(json.dumps(baseline))
    invalid['findings'][0]['predicate'][key] = value
    try:
        match(invalid,root)
    except ValueError:
        continue
    raise AssertionError(key)

rng = random.Random(8723)
cases = 0
panel['published'] = panel['as_of'] = '2025-05-29'
model = panel['claims'][0]
for _ in range(20):
    aa, bb = [rng.randrange(1,1000000) for _ in range(2)]
    panel['sources'][0]['releases'][1]['observations']=[dict(id='pce',value=str(aa))]
    panel['sources'][1]['releases'][0]['observations']=[dict(id='ulc',value=str(bb))]
    a,b = F(aa),F(bb)
    panel['claims'] = []
    expected = []
    for i in range(1,11):
        for expr,unit,value in [
            (f'round(share(pce,ulc),{i%9})','percent',round(100*a/b,i%9)),
            (f'pct_change(pce, ulc) / {i}','percent',100*(a-b)/b/i),
            (f'mean(pce, ulc, pce / {i})','percent',(a+b+a/i)/3),
            (f'bps(abs(pce - ulc * {i}))','bps',abs(a-b*i)*100),
            (f'median(pce, ulc, pce / {i}, -ulc)','percent',sum(sorted([a,b,a/i,-b])[1:3])/2),
            (f'(ratio(pce,ulc) + 2) * {i}','scalar',(a/b+2)*i)]:
            panel['claims'].append(dict(model,id='c'+str(len(expected)),formula=expr,unit=unit))
            expected.append(value)
    for result,value in zip(run()['findings'],expected,strict=True):
        assert F(result['after']['exact']) == value
        assert (result['after']['status']=='supported') == (value < 3)
        cases += 1
print(cases, 'v2 expressions match Fraction, both bulletins and negative controls passed')
