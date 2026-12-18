"""Exercise the generated file offline in a real browser."""
import csv
import json
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright

with sync_playwright() as pw, TemporaryDirectory() as tmp:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    page = browser.new_page(viewport={'width': 1366, 'height': 920})
    page.set_default_timeout(5000)
    errors, remote = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda req: remote.append(req.url) if req.url.startswith('http') else None)
    page.goto(Path('dist/index.html').resolve().as_uri())
    page.wait_for_selector('#workspace')
    def save(name):
        page.click('#export')
        with page.expect_download() as event:
            page.click('#'+name)
        path=Path(tmp)/(name+'.json')
        event.value.save_as(path)
        return path

    assert not page.is_visible('#file')
    assert page.locator('.item').count()==9
    assert '3 status changes' in page.inner_text('#detail')
    page.click('#trace summary')
    assert 'Δ ulc = 6.6' in page.inner_text('#trace')
    page.fill('#note','Revisit on next release.')
    page.click('#mark')
    assert 'Reopen claim' in page.inner_text('#detail')
    session=save('session')
    page.click('[data-show=open]')
    assert page.locator('.item').count()==4
    page.select_option('#document','labor.md')
    assert page.locator('.item').count()==1
    assert len(list(csv.reader(save('csv').read_text(encoding='utf-8-sig').splitlines())))==2
    page.click('#clear')
    page.click('[data-index="0"]')
    page.click('#edit')
    page.fill('#formula','ulc + 3')
    page.click('#apply')
    assert 'incompatible' in page.inner_text('#error')
    page.fill('#formula','bps(ulc - pce)')
    page.select_option('#unit','bps')
    page.fill('#threshold','300')
    page.click('#apply')
    assert '350 bps' in page.inner_text('#preview')
    page.click('#newClaim summary')
    page.fill('#newId','new_spread')
    page.fill('#subject','Additional spread test')
    page.click('#apply')
    page.click('#back')
    assert page.locator('.item').count()==10
    assert 'Mark reviewed' in page.inner_text('#detail')
    page.click('[data-tab=sources]')
    page.click('[data-release="1"] >> xpath=.. >> summary')
    for k,v in dict(date='2025-10-01',label='Synthetic test',locator='test:fixture',**{'obs-ulc':'5.1'}).items():
        page.fill('[data-release="1"] [name="'+k+'"]',v)
    page.click('[data-release="1"] button')
    assert page.input_value('#as_of')=='2025-10-01'
    assert [x.get_attribute('data-index') for x in page.locator('.item').all()]==['0','5','6','7','9']
    panel=save('panel')
    out=subprocess.check_output(['target/debug/veribind','check',panel,'--json'])
    assert json.loads(out)==json.loads(save('download').read_bytes())
    page.reload()
    page.wait_for_selector('#workspace')
    page.set_input_files('#file',session)
    page.wait_for_selector('#mark:text("Reopen claim")')
    assert page.input_value('#note')=='Revisit on next release.'
    page.click('[data-tab=sources]')
    page.click('#importBox summary')
    page.fill('#prefix','archive')
    page.fill('#importLabel','Archive example')
    page.set_input_files('#importFile','examples/bea/panel.json')
    page.click('#importForm button')
    page.wait_for_selector('h2:text("Archive example")')
    page.click('[data-tab=lab]')
    page.fill('#formula','archive.pce - pce')
    page.click('#apply')
    assert '0 pp' in page.inner_text('#preview')
    page.click('#legacy')
    assert page.locator('.item').count()==4
    page.select_option('#as_of','2025-09-25')
    assert '2 status changes' in page.inner_text('#detail')
    page.select_option('#published','2025-04-30')
    page.click('[data-index="2"]')
    assert 'Insufficient evidence' in page.inner_text('#detail')
    page.click('#demo')
    page.click('[data-tab=lineage]')
    page.select_option('#lineType','flip')
    assert page.locator('#eventList .event').count() > 0
    page.click('#origin [data-jump] >> nth=0')
    assert page.is_visible('#detail')
    for ext in ['csv','xlsx','parquet','sqlite']:
        name='us.'+ext
        page.set_input_files('#file','examples/files/'+name)
        page.wait_for_selector('#scanInfo:text("8 new releases")')
        page.locator("#origin").filter(has_text=name).wait_for()
        assert '8 new releases' in page.inner_text('#scanInfo')
    graph=json.loads(save('auditFiles').read_bytes())
    assert graph['origins']['bea/2025-04-30/sales']['evidence']['file']=='us.sqlite'
    page.click('#demo')
    page.set_input_files('#appendFiles','examples/files/us.xlsx')
    page.wait_for_selector('#scanInfo:text("8 equivalent snapshots")')
    assert 'us.csv' in page.inner_text('#origin')
    page.click('[data-tab=bench]')
    page.click('#rerun')
    assert '50 of 50 cases' in page.inner_text('#bench')
    assert page.locator('[data-bench]').count() == 9
    page.click('#showPaths')
    assert page.locator('#bench tbody tr:visible').count()==4
    with page.expect_download() as download:
        page.click('#predictCSV')
    exported=Path(tmp)/'wasm.csv'
    download.value.save_as(exported)
    assert json.loads(subprocess.check_output([os.sys.executable,'scripts/benchmark.py','--predictions',exported]))['exact_match']==1
    page.select_option('#impactFilter','indeterminate')
    assert page.locator('#bench tbody tr:visible').count()==7
    page.click('[data-bench=q262]')
    page.click('[data-tab=bench]')
    page.click('[data-bench=ca]')
    page.click('[data-tab=lineage]')
    assert 'Offset' in page.inner_text('#origin')
    assert 'Joint update' in page.inner_text('#origin')
    page.click('#demo')
    page.click('[data-tab=monitor]')
    page.click('#demoMonitor')
    assert page.locator('[data-alert]').count()==6
    page.click('[data-alert-group=lost]')
    assert page.locator('[data-alert]').count()==3
    page.select_option('#runFilter','1')
    assert page.locator('[data-alert]').count()==2
    page.click('#alertDetail [data-jump]')
    assert page.is_visible('#detail')
    page.click('[data-tab=monitor]')
    page.click('#realMonitor')
    assert 'OBSERVED UTC' in page.inner_text('#monitor').upper()
    assert page.locator('[data-alert]').count()==4
    with page.expect_download() as receipt:
        page.click('#exportArchive')
    saved=Path(tmp)/'receipt.json'
    receipt.value.save_as(saved)
    page.click('#demo')
    page.set_input_files('#file',saved)
    page.wait_for_selector('#monitor .monitorHead')
    assert 'OBSERVED UTC' in page.inner_text('#monitor').upper()
    page.click('#theme')
    for width in [1280,960,768,390,360]:
        page.set_viewport_size({'width':width,'height':844})
        for tab in ['review','sources','lab','lineage','bench','monitor']:
            page.click('[data-tab='+tab+']')
            assert page.evaluate('document.body.scrollWidth')<=width, (tab,width)
    page.set_input_files('#file', 'examples/bea/panel.json')
    page.set_input_files('#file', {'name':'x.json','mimeType':'application/json','buffer':b'{}'})
    assert 'last valid' in page.inner_text('#error')
    assert not errors and not remote, (errors,remote)
    browser.close()
    print('Studio passed offline, files, lineage, benchmark, review, session, formula, release, v1, export and viewport checks')
