"""Browser run at phone size. Gemini/Worker and Firebase are faked; the app code is real."""
import json, subprocess, sys, time, tempfile, os
from pathlib import Path
from playwright.sync_api import sync_playwright
import openpyxl
from reportlab.pdfgen import canvas
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
tmp = Path(tempfile.mkdtemp())
(tmp/'a.csv').write_text('Date;Details;Amount\n01.12.2026;Coffee;-4,50\n02.12.2026;Salary;1000,00\n', encoding='utf-8')
wb = openpyxl.Workbook(); ws = wb.active
ws.append(['Date', 'Details', 'Amount']); ws.append(['03.12.2026', '<img src=x onerror=alert(1)>', -10]); wb.save(tmp/'a.xlsx')
c = canvas.Canvas(str(tmp/'a.pdf')); c.drawString(50, 800, '05.12.2026  Grocery  -25.00 EUR'); c.save()
Image.new('RGB', (200, 100), 'white').save(tmp/'a.png')
(tmp/'empty.csv').write_bytes(b''); (tmp/'broken.xlsx').write_bytes(b'PK\x03\x04garbage'); (tmp/'a.docx').write_bytes(b'x')

mapping = dict(recognized=True, delimiter=';', header_row=0, date_column=0, date_format='DD.MM.YYYY', decimal_separator=',',
    description_columns=[1], amount_column=2, debit_column=-1, credit_column=-1, balance_column=-1, currency_column=-1,
    currency='EUR', expense_is_positive=False, opening_balance=100, closing_balance=1095.5)
statement = dict(currency='EUR', opening_balance=100, closing_balance=50, transactions=[
    dict(date='2026-12-05', description='Grocery', amount=-25, category='food')])

server = subprocess.Popen([sys.executable, '-m', 'http.server', '8765'], cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
failures, calls, dialogs, errors = [], [], [], []
def check(name, cond):
    print(('PASS ' if cond else 'FAIL ') + name)
    if not cond: failures.append(name)
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, service_workers='block', locale='ru-RU')
        def api(route):
            req = route.request
            calls.append((req.url, req.post_data_json))
            route.fulfill(json=mapping if req.url.endswith('/mapping') else statement)
        ctx.route('https://worker.test/**', api)
        ctx.route('https://securetoken.googleapis.com/**', lambda r: r.fulfill(json=dict(id_token='t', user_id='u', expires_in='3600')))
        ctx.route(lambda u: 'firestore' in u or 'bank.gov.ua' in u or 'frankfurter' in u or 'binance' in u, lambda r: r.abort())
        # allow the fake worker in CSP, exactly as the README tells the owner to do
        def page_html(route):
            html = (ROOT/'index.html').read_text(encoding='utf-8').replace("connect-src 'self'", "connect-src 'self' https://worker.test")
            route.fulfill(body=html, content_type='text/html; charset=utf-8')
        ctx.route('http://localhost:8765/', page_html)
        ctx.add_init_script("window.STASHLY_IMPORT_API='https://worker.test';localStorage.setItem('stashly_auth',JSON.stringify({email:'a@b.c',refreshToken:'r'}))")
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('dialog', lambda d: (dialogs.append(d.message), d.dismiss()))
        pg.goto('http://localhost:8765/')
        pg.evaluate("V='ops';render()")
        upload = lambda f: pg.set_input_files('input[data-a=file]', str(tmp/f))
        txt = lambda: pg.inner_text('#app')

        upload('a.csv'); pg.wait_for_selector('[data-im=send]')
        check('asks consent before sending', not calls)
        pg.click('[data-im=send]'); pg.wait_for_selector('.im-row')
        check('only first rows sent for CSV', set(calls[-1][1]) == {'sample'} and len(calls[-1][1]['sample']) == 3)
        check('balance matches', 'Баланс сошёлся' in txt())
        pg.screenshot(path=str(ROOT.parent/'preview-phone.png'), full_page=False)
        amt = pg.locator('[data-im=amount]').first
        amt.fill('-5,50'); check('mismatch shows difference', 'разница +1.00' in txt())
        check('typing keeps focus', pg.evaluate("document.activeElement.dataset.im") == 'amount')
        amt.fill('abc'); check('bad amount blocks import', pg.is_disabled('[data-im=go]'))
        amt.fill('-4.50'); pg.click('[data-im=go]'); pg.wait_for_timeout(800)
        check('saved 2 rows', sorted(pg.evaluate('S.tx.map(t=>t.a)')) == [-4.5, 1000])

        upload('a.csv'); pg.wait_for_selector('.im-row')
        check('duplicates unchecked', pg.eval_on_selector_all('[data-im=on]', 'e=>e.map(x=>x.checked)') == [False, False])
        check('nothing to import', pg.is_disabled('[data-im=go]'))
        pg.locator('[data-im=on]').first.check(); check('duplicate can be re-enabled', not pg.is_disabled('[data-im=go]'))
        pg.click('[data-im=cancel]'); check('cancel saves nothing', pg.evaluate('S.tx.length') == 2)

        upload('a.xlsx'); pg.wait_for_selector('.im-row')
        check('HTML in description stays text', not dialogs and pg.locator('.im-row img').count() == 0)
        pg.click('[data-im=del]'); check('row deleted', pg.locator('.im-row').count() == 0)
        pg.click('[data-im=cancel]')

        upload('a.pdf'); pg.wait_for_selector('.im-row')
        check('PDF sent whole', calls[-1][1]['mime'] == 'application/pdf')
        pg.click('[data-im=cancel]')

        pg.evaluate("""async()=>{const dt=new DataTransfer();const bytes=Uint8Array.from(atob('%s'),c=>c.charCodeAt(0));
          dt.items.add(new File([bytes],'photo.png',{type:'image/png'}));V='sum';render();
          dispatchEvent(new DragEvent('drop',{dataTransfer:dt,cancelable:true}))}""" % __import__('base64').b64encode((tmp/'a.png').read_bytes()).decode())
        pg.wait_for_selector('.im-row')
        check('drag-and-drop photo', calls[-1][1]['mime'] == 'image/png')
        pg.click('[data-im=cancel]')

        for f, needle in [('empty.csv', 'Файл пустой'), ('a.docx', 'не поддерживается'), ('broken.xlsx', 'Не удалось распознать')]:
            upload(f); pg.wait_for_selector('.card .neg >> text=' + needle)
            check('friendly error: ' + f, 'CSV' in txt())

        statement['currency'] = 'KZT'
        upload('a.pdf'); pg.wait_for_selector('.im-row')
        check('unsupported currency blocks import', pg.is_disabled('[data-im=go]') and 'KZT' in txt())
        pg.click('[data-im=cancel]')

        pg.evaluate("localStorage.removeItem('stashly_ai_consent')")
        before = len(calls)
        upload('a.csv'); pg.click('[data-im=local]')
        pg.wait_for_selector('[data-a=imp]'); pg.click('[data-a=imp]'); pg.wait_for_selector('.im-row')
        check('on-device path ends in preview, nothing sent', len(calls) == before and pg.evaluate('S.tx.length') == 2)
        check('no horizontal scroll on phone', pg.evaluate('document.documentElement.scrollWidth<=390'))
        check('no page errors', not errors)
        if errors: print(errors)
        b.close()
finally:
    server.terminate()
sys.exit(1 if failures else 0)
