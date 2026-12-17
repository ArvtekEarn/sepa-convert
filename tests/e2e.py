"""Browser test (headless Chromium): serve dist/, open the FR page, load a bad file, an .xls, the xlsx fixture with an
error line, fill the debtor, check the summary and the error, leave the bad line out, download the XML in both versions
and validate it against the official XSD; CSV on the NL page; EN page example download.
Usage: python3 build.py && python3 tests/e2e.py   (E2E_URL=... to test a live copy)"""
import sys, site; sys.path.append(site.getusersitepackages())
import os, threading, http.server, functools, tempfile, datetime, subprocess
from playwright.sync_api import sync_playwright
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.join(here, '..', 'dist')
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root))
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = os.environ.get('E2E_URL') or f'http://127.0.0.1:{srv.server_address[1]}/'
tmp = tempfile.mkdtemp()
bad = os.path.join(tmp, 'broken.xlsx'); open(bad, 'wb').write(b'PK\3\4' + b'\0' * 100)
xls = os.path.join(tmp, 'old.xls'); open(xls, 'wb').write(bytes([0xd0, 0xcf, 0x11, 0xe0]) + b'\0' * 100)
fx = lambda n: os.path.join(here, 'fixtures', n)
errors = []
def xsd(path):
    r = subprocess.run([sys.executable, os.path.join(here, 'xsd_check.py'), path], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
    return r.stdout
tomorrow = (datetime.date.today() + datetime.timedelta(days=1)).isoformat()
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(accept_downloads=True)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    pg.goto(url + 'fr/')
    assert pg.locator('html').get_attribute('lang') == 'fr' and 'SEPA' in pg.title()
    pg.set_input_files('#pick', bad)
    pg.wait_for_selector('#status.err'); assert 'Impossible de lire' in pg.inner_text('#status')
    pg.set_input_files('#pick', xls)
    pg.wait_for_function("document.querySelector('#status').textContent.includes('.xls')")
    errors.clear()  # the console errors of the two bad files are expected
    pg.set_input_files('#pick', fx('remboursements.xlsx'))
    pg.wait_for_selector('#work:not([hidden])')
    assert pg.input_value('#map_iban') == '1' and pg.input_value('#map_amount') == '2' and pg.input_value('#map_ref') == '3'
    assert pg.locator('#sheet option').count() == 2
    s = pg.inner_text('#summary')
    assert '3 paiements' in s and '1247,16' in ''.join(s.split()).replace('\u202f', '') and '1 lignes en erreur' in s, s
    t = pg.inner_text('#result table')
    assert 'Chiffres de contrôle de l\'IBAN incorrects' in t and 'Communication structurée' in t and '+++090/9337/55493+++' in t, t
    assert pg.is_disabled('#dl')
    pg.fill('#d_name', 'ASBL Les Amis du Vélo'); pg.fill('#d_iban', 'BE68 5390 0754 7034')
    pg.fill('#d_date', '2020-01-01'); pg.dispatch_event('#d_date', 'input')
    assert 'date d\'exécution est passée' in pg.inner_text('#result') and pg.is_disabled('#dl')
    pg.fill('#d_date', tomorrow); pg.dispatch_event('#d_date', 'input')
    assert pg.is_disabled('#dl')  # still one error line
    pg.check('#skip')
    assert pg.is_enabled('#dl')
    for ver in ('09', '03'):
        pg.select_option('#d_ver', ver)
        with pg.expect_download() as d: pg.click('#dl')
        path = os.path.join(tmp, f'out-{ver}.xml'); d.value.save_as(path)
        assert d.value.suggested_filename == f'sepa-{tomorrow}-3.xml'
        out = xsd(path); assert f'pain.001.001.{ver}' in out
        x = open(path, encoding='utf-8').read()
        assert '<NbOfTxs>3</NbOfTxs><CtrlSum>1247.16</CtrlSum>' in x and '<Issr>BBA</Issr></Tp><Ref>090933755493</Ref>' in x
        assert 'Societe Generale d\'Electricite' in x and 'BE71096123456768' not in x
    assert '3 paiements' in pg.inner_text('#done_text') and '1 lignes en erreur' in pg.inner_text('#done_text')
    # NL page, CSV with ; and quotes, BIC column
    pg.goto(url + 'nl/')
    pg.set_input_files('#pick', fx('leden.csv'))
    pg.wait_for_selector('#work:not([hidden])')
    assert pg.input_value('#map_bic') == '2'
    assert '2 betalingen' in pg.inner_text('#summary') and '1.265,50' in pg.inner_text('#summary'), pg.inner_text('#summary')
    pg.fill('#d_name', 'VZW De Fietsvrienden'); pg.fill('#d_iban', 'BE68539007547034'); pg.fill('#d_bic', 'GEBABEBB')
    with pg.expect_download() as d: pg.click('#dl')
    path = os.path.join(tmp, 'nl.xml'); d.value.save_as(path); xsd(path)
    x = open(path, encoding='utf-8').read()
    assert '<Nm>De Smet, Els</Nm>' in x and '<Ustrd>Lidgeld 2027</Ustrd>' in x and '<BICFI>GKCCBEBB</BICFI>' in x, x
    # EN page: example file round trip
    pg.goto(url)
    with pg.expect_download() as d: pg.click('#example')
    ex = os.path.join(tmp, 'sepa-example.csv'); d.value.save_as(ex)
    pg.set_input_files('#pick', ex)
    pg.wait_for_selector('#work:not([hidden])')
    assert '3 payments' in pg.inner_text('#summary') and '€180.50' in pg.inner_text('#summary'), pg.inner_text('#summary')
    assert 'lines with errors' not in pg.inner_text('#summary')
    for lang, word in (('', 'Questions'), ('fr/', 'Questions'), ('nl/', 'Vragen')):
        pg.goto(url + lang); assert word in pg.inner_text('main')
    br.close()
assert not errors, errors
print('e2e ok')
