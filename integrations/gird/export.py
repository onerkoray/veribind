"""Read one comparable, day-dated pair from a trusted GIRD v9 SQLite database."""
import argparse
import json
import sqlite3
from contextlib import closing
from pathlib import Path

QUERY = """
SELECT c.unit, v.label, w.label, a.end_date, b.end_date, e.old_n, e.new_n
FROM eligible e JOIN area USING(m49) JOIN catalog c USING(series)
JOIN vintage v ON v.id=e.old_id JOIN vintage w ON w.id=e.new_id
JOIN release_clock a ON a.vid=e.old_id JOIN release_clock b ON b.vid=e.new_id
WHERE e.series=? AND area.iso=? AND e.yr=? AND e.old_id=? AND e.new_id=?
  AND e.same_signature=1 AND a.precision='day' AND b.precision='day'
  AND a.start_date=a.end_date AND b.start_date=b.end_date AND a.end_date<b.end_date
"""


def number(n):
    if type(n) is not int:
        raise ValueError("Expected integer nano-units")
    a, b = divmod(abs(n), 10**9)
    return (('-' if n < 0 else '') + f'{a}.{b:09d}').rstrip('0').rstrip('.')


def export(db, series, iso, year, old, new, source_unit, unit, threshold):
    if db.execute('PRAGMA user_version').fetchone()[0] != 9:
        raise ValueError("Expected GIRD schema 9")
    rows = db.execute(QUERY, (series, iso, year, old, new)).fetchmany(2)
    if len(rows) != 1 or rows[0][0] != source_unit:
        raise ValueError("Need one eligible pair, matching signature, day precision and exact unit")
    _, left, right, first, last, x, y = rows[0]
    releases = []
    for vid, label, day, n in [(old, left, first, x), (new, right, last, y)]:
        releases.append(dict(date=day, label=label,
                             source=f'GIRD v9 / {series} / {iso} / {year} / vintage {vid}',
                             observations=[dict(id='value', value=number(n))]))
    return dict(version=1, context=f'GIRD / {iso} / {series} / {source_unit}',
                period=str(year), published=first, as_of=last,
                series=[dict(id='value', label=series, unit=unit)], releases=releases,
                claims=[dict(id='level', left='value', op='ge', threshold=threshold, unit=unit)])


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__)
    for name in ('database', 'series', 'iso', 'year', 'old', 'new', 'source_unit', 'unit', 'threshold'):
        ap.add_argument(name, type=int if name in ('year', 'old', 'new') else str)
    args = vars(ap.parse_args())
    url = Path(args.pop('database')).resolve(strict=True).as_uri() + '?mode=ro'
    with closing(sqlite3.connect(url, uri=True)) as con:
        con.execute('PRAGMA query_only=ON')
        print(json.dumps(export(con, **args), indent=2))
