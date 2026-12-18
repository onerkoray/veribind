"""Optional developer check. Requires jsonschema >=4.18."""
import json
from pathlib import Path
import subprocess
from jsonschema import Draft202012Validator, FormatChecker

for file in [Path('examples/bea/panel.json'), Path('examples/us-brief/panel.json'),
             *Path('benchmarks/revision-50').glob('q*.json'), *(Path('benchmarks/international') / (key+'.json') for key in ['ca','eu','uk'])]:
    suffix = '' if file.parent.name == 'bea' else '-v2'
    data = file.read_bytes()
    out = subprocess.check_output(['target/debug/veribind','check','-','--json'],input=data)
    for kind, raw in [('panel',data),('report',out)]:
        name = kind + suffix
        schema = json.loads(Path('schemas',name+'.schema.json').read_bytes())
        Draft202012Validator.check_schema(schema)
        Draft202012Validator(schema,format_checker=FormatChecker()).validate(json.loads(raw))
        print(name, 'passed')
