import json
import sqlite3
import subprocess
import unittest
from export import export


class PairTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        self.db.executescript("""
        PRAGMA user_version=9;
        CREATE TABLE eligible(series,m49,yr,old_id,new_id,old_n,new_n,same_signature);
        INSERT INTO eligible VALUES ('rate',1,2020,10,11,-1,1000000000,1);
        CREATE TABLE area(m49,iso);
        INSERT INTO area VALUES(1,'XXX');
        CREATE TABLE catalog(series,unit);
        INSERT INTO catalog VALUES('rate','%');
        CREATE TABLE vintage(id,label);
        INSERT INTO vintage VALUES(10,'Earlier'),(11,'Later');
        CREATE TABLE release_clock(vid,precision,start_date,end_date);
        INSERT INTO release_clock VALUES(10,'day','2021-01-01','2021-01-01'),
        (11,'day','2021-02-01','2021-02-01');
        """)

    def panel(self):
        return export(self.db, 'rate', 'XXX', 2020, 10, 11, '%', 'percent', '0')

    def test_native_replay(self):
        data = json.dumps(self.panel()).encode()
        out = subprocess.check_output(['target/debug/veribind','check','-','--json'], input=data)
        result = json.loads(out)['findings'][0]
        self.assertEqual(result['before']['value'], '-0.000000001')
        self.assertEqual(result['delta'], '1.000000001')
        self.assertEqual(result['flips'], 1)

    def test_reject_coarse_dates(self):
        self.db.execute("UPDATE release_clock SET precision='month'")
        with self.assertRaises(ValueError):
            self.panel()

    def test_reject_definition_break(self):
        self.db.execute("UPDATE eligible SET same_signature=0")
        with self.assertRaises(ValueError):
            self.panel()


if __name__ == '__main__':
    unittest.main()
