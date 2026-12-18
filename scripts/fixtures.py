"""Optional fixture regeneration. Requires openpyxl 3.1 and pyarrow 21."""
import csv
import json
import sqlite3
from pathlib import Path
from decimal import Decimal
from datetime import date
import openpyxl
import pyarrow as pa
import pyarrow.parquet as pq

folder = Path('examples/files')
panel = json.loads(Path('examples/us-brief/panel.json').read_bytes())
rows = []
for src in panel['sources']:
    for r in src['releases']:
        for obs in r['observations']:
            rows.append(dict(period=panel['period'],source=src['id'],date=r['date'],
                             series=obs['id'],unit='percent',value=obs['value'],
                             edition=r['label'],locator=r['source']))
names=list(rows[0])
with (folder/'us.csv').open('w', newline='', encoding='utf8') as f:
    writer = csv.DictWriter(f,fieldnames=names,lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)
wb=openpyxl.Workbook()
ws=wb.active
ws.title='observations'
ws.append(names)
for row in rows:
    ws.append(list(row.values()))
    ws.cell(ws.max_row,3).value=date.fromisoformat(row['date'])
    ws.cell(ws.max_row,6).value=float(row['value'])
for col,width in zip('ABCDEFGH',[15,14,16,20,14,14,36,80]):
    ws.column_dimensions[col].width=width
ws.freeze_panes='A2'
wb.save(folder/'us.xlsx')
file=folder/'us.sqlite'
file.unlink(missing_ok=True)
db=sqlite3.connect(file)
with db:
    db.execute('CREATE TABLE observations ('+', '.join(c+' TEXT' for c in names)+')')
    db.executemany('INSERT INTO observations VALUES(?,?,?,?,?,?,?,?)',[tuple(r.values()) for r in rows])
db.close()
table=pa.Table.from_pylist([dict(r,date=date.fromisoformat(r['date']),value=Decimal(r['value'])) for r in rows])
pq.write_table(table,folder/'us.parquet',row_group_size=7,compression='snappy')
