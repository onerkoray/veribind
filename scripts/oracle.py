"""Independent Decimal oracle for generated single-release comparisons."""
from decimal import Decimal, localcontext
import json
import operator
import random
import subprocess
from pathlib import Path

ops = {'lt':operator.lt,'le':operator.le,'eq':operator.eq,'ge':operator.ge,'gt':operator.gt}
rng = random.Random(715)
panel = json.loads(Path('examples/bea/panel.json').read_bytes())
panel['releases'] = panel['releases'][1:3]
cases = 0
with localcontext() as ctx:
    ctx.prec = 40
    for _ in range(40):
        values = []
        for release in panel['releases']:
            a, b = (Decimal(rng.randrange(-10**27+1, 10**27)).scaleb(-9) for _ in range(2))
            release['observations'] = [{'id':'sales','value':format(a,'f')},{'id':'gdp','value':format(b,'f')}]
            values.append(a-b)
        panel['claims'] = []
        for k in range(50):
            t = rng.choice(values) + Decimal(rng.choice([-1,0,1])).scaleb(-9)
            if abs(t) >= 10**18:
                t /= 10
                t = t.quantize(Decimal('0.000000001'))
            panel['claims'].append(dict(id='c'+str(k),left='sales',minus='gdp',op=list(ops)[k%5],
                                        threshold=format(t,'f'),unit='pp'))
        data = json.dumps(panel).encode()
        result = json.loads(subprocess.check_output(['target/debug/veribind','check','-','--json'],input=data))
        for c, f in zip(panel['claims'], result['findings'], strict=True):
            truth = [ops[c['op']](n,Decimal(c['threshold'])) for n in values]
            for key, n, ok in zip(['before','after'], values, truth, strict=True):
                assert Decimal(f[key]['value']) == n
                assert f[key]['status'] == ('supported' if ok else 'contradicted')
            assert Decimal(f['delta']) == values[1]-values[0]
            assert f['flips'] == int(truth[0] != truth[1])
            assert f['review'] == (not all(truth))
            cases += 1
print(cases, 'seeded comparisons match Python Decimal')
