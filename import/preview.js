/* Smart import: file intake, consent, server calls, preview screen.
   Loaded after the main script and uses its globals (S, $, A, esc, render, addTx ...). */
'use strict';
// Address of the Cloudflare Worker (also allow it in connect-src of the CSP in index.html)
const IMPORT_API = window.STASHLY_IMPORT_API || '';

window.ImportUI = (() => {
  const T = ImportTable, V_ = ImportVerify;
  const CONSENT = 'stashly_ai_consent';
  const TEXT = {
    ru: {
      consent: 'Для разбора любого банка файл отправится в Google Gemini через сервер Stashly: из таблиц только первые 10 строк, PDF и фото целиком. На бесплатном тарифе Gemini Google может использовать эти данные для улучшения своих продуктов.',
      send: 'Отправить', local: 'Разобрать на устройстве', reading: 'Распознаю выписку…', title: 'Проверьте перед импортом',
      ok: '✓ Баланс сошёлся', bad: '⚠ Баланс не сошёлся, разница {d}', none: 'Без сверки баланса',
      opening: 'Начальный', closing: 'Конечный', currency: 'Валюта', unsupported: 'Валюта {c} пока не поддерживается. Выберите другую, только если она распознана неверно.',
      nocur: 'Валюта не найдена, проверьте выбор.', dup: 'дубликат', skipped: 'Строк не распознано: {n}', del: 'Удалить',
      go: 'Импортировать выбранные ({n})', cancel: 'Отмена', invalid: 'Исправьте выделенные строки', date: 'Дата', desc: 'Описание', amount: 'Сумма',
      retry: 'Попробуйте другой формат, например CSV.', e_empty: 'Файл пустой.', e_type: 'Такой формат не поддерживается.', e_size: 'Файл больше 10 МБ.',
      e_unrec: 'Не удалось распознать выписку: файл повреждён или это не выписка.', e_login: 'Для фото нужно войти в аккаунт и разрешить распознавание.',
      e_auth: 'Войдите в аккаунт заново.', e_limit: 'Дневной лимит распознаваний исчерпан.', e_busy: 'Сервис перегружен, повторите позже.',
      e_forbidden: 'Для этого аккаунта умный импорт закрыт.', 'e_too-long': 'Выписка слишком длинная, разделите её или загрузите CSV.',
      'e_mixed-currency': 'В файле несколько валют. Разделите выписку по валютам.', e_net: 'Нет связи с сервером.', e_server: 'Сервер распознавания сейчас не работает.',
      accept: 'PDF, CSV, XLSX, PNG, JPG. Можно перетащить файл сюда.',
    },
    uk: {
      consent: 'Щоб розібрати виписку будь-якого банку, файл буде надіслано в Google Gemini через сервер Stashly: з таблиць лише перші 10 рядків, PDF і фото повністю. На безкоштовному тарифі Gemini Google може використовувати ці дані для покращення своїх продуктів.',
      send: 'Надіслати', local: 'Розібрати на пристрої', reading: 'Розпізнаю виписку…', title: 'Перевірте перед імпортом',
      ok: '✓ Баланс зійшовся', bad: '⚠ Баланс не зійшовся, різниця {d}', none: 'Без звірки балансу',
      opening: 'Початковий', closing: 'Кінцевий', currency: 'Валюта', unsupported: 'Валюта {c} поки не підтримується. Оберіть іншу, лише якщо її розпізнано неправильно.',
      nocur: 'Валюту не знайдено, перевірте вибір.', dup: 'дублікат', skipped: 'Не розпізнано рядків: {n}', del: 'Видалити',
      go: 'Імпортувати вибрані ({n})', cancel: 'Скасувати', invalid: 'Виправте виділені рядки', date: 'Дата', desc: 'Опис', amount: 'Сума',
      retry: 'Спробуйте інший формат, наприклад CSV.', e_empty: 'Файл порожній.', e_type: 'Такий формат не підтримується.', e_size: 'Файл більший за 10 МБ.',
      e_unrec: 'Не вдалося розпізнати виписку: файл пошкоджений або це не виписка.', e_login: 'Для фото потрібно увійти в акаунт і дозволити розпізнавання.',
      e_auth: 'Увійдіть в акаунт ще раз.', e_limit: 'Денний ліміт розпізнавань вичерпано.', e_busy: 'Сервіс перевантажений, спробуйте пізніше.',
      e_forbidden: 'Для цього акаунта розумний імпорт закрито.', 'e_too-long': 'Виписка задовга, розділіть її або завантажте CSV.',
      'e_mixed-currency': 'У файлі кілька валют. Розділіть виписку за валютами.', e_net: 'Немає зв’язку з сервером.', e_server: 'Сервер розпізнавання зараз не працює.',
      accept: 'PDF, CSV, XLSX, PNG, JPG. Можна перетягнути файл сюди.',
    },
    en: {
      consent: 'To read any bank’s statement, the file is sent to Google Gemini via the Stashly server: only the first 10 rows of spreadsheets, the whole PDF or photo. On the free Gemini tier Google may use this data to improve its products.',
      send: 'Send', local: 'Parse on device', reading: 'Reading the statement…', title: 'Check before importing',
      ok: '✓ Balance matches', bad: '⚠ Balance does not match, difference {d}', none: 'No balance check',
      opening: 'Opening', closing: 'Closing', currency: 'Currency', unsupported: 'Currency {c} is not supported yet. Pick another one only if it was detected wrongly.',
      nocur: 'No currency found, please check.', dup: 'duplicate', skipped: 'Rows not recognised: {n}', del: 'Delete',
      go: 'Import selected ({n})', cancel: 'Cancel', invalid: 'Fix the highlighted rows', date: 'Date', desc: 'Description', amount: 'Amount',
      retry: 'Try another format, for example CSV.', e_empty: 'The file is empty.', e_type: 'This format is not supported.', e_size: 'The file is over 10 MB.',
      e_unrec: 'Could not read the statement: the file is damaged or is not a statement.', e_login: 'Photos need you to sign in and allow recognition.',
      e_auth: 'Please sign in again.', e_limit: 'Daily recognition limit reached.', e_busy: 'The service is busy, try later.',
      e_forbidden: 'Smart import is closed for this account.', 'e_too-long': 'The statement is too long; split it or upload CSV.',
      'e_mixed-currency': 'The file has several currencies. Split it by currency.', e_net: 'Cannot reach the server.', e_server: 'The recognition server is not working right now.',
      accept: 'PDF, CSV, XLSX, PNG, JPG. You can drop a file here.',
    },
  };
  const t = (k, p) => {
    let s = (TEXT[S.lang] || TEXT.en)[k] || k;
    for (const x in p || {}) s = s.replace('{' + x + '}', p[x]);
    return s;
  };

  let pending = null;  // file waiting for consent
  let view = null;     // preview state
  let run = 0, seq = 0;

  const smartReady = () => !!(IMPORT_API && !DEMO && getFirebaseConfig());
  const consented = () => LS.getItem(CONSENT) === '1';

  class ImportError extends Error {}
  const fileKind = name => (name.toLowerCase().match(/\.(csv|txt|xlsx|xls|pdf|png|jpe?g)$/) || [])[1];

  function showError(name, code) {
    IMP = { name, err: t('e_' + code) + ' ' + t('retry'), log: [] };
    render();
  }

  function reset() { run++; pending = null; view = null; }

  function start(file) {
    if (!file) return;
    reset();
    PEND = null; MSG = ''; IMP = null;
    dropDraft('m_'); dropDraft('im_');
    const kind = fileKind(file.name);
    if (!kind) return showError(file.name, 'type');
    if (!file.size) return showError(file.name, 'empty');
    if (file.size > 10 * 1024 * 1024) return showError(file.name, 'size');
    const image = /png|jpe?g/.test(kind);
    if (smartReady()) {
      if (consented()) return smart(file, kind);
      pending = { file, kind };
      return render();
    }
    if (image) return showError(file.name, 'login');
    return localImport(file);
  }

  async function api(path, body) {
    let auth, r, data;
    try { auth = await getFirebaseAuth(getFirebaseConfig()); } catch (e) { throw new ImportError('auth'); }
    try {
      r = await fetchTimed(IMPORT_API.replace(/\/$/, '') + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth.token },
        body: JSON.stringify(body),
      }, 120000);
      data = await r.json();
    } catch (e) { throw new ImportError('net'); }
    if (r.ok) return data;
    const known = ['auth', 'limit', 'busy', 'forbidden', 'too-long'];
    throw new ImportError(known.includes(data.error) ? data.error : data.error === 'too-big' ? 'size' : 'server');
  }

  const base64 = file => new Promise((ok, no) => {
    const f = new FileReader();
    f.onload = () => ok(String(f.result).split(',')[1]);
    f.onerror = no;
    f.readAsDataURL(file);
  });

  async function extract(file, kind) {
    if (kind === 'pdf' || /png|jpe?g/.test(kind)) {
      const mime = kind === 'pdf' ? 'application/pdf' : kind === 'png' ? 'image/png' : 'image/jpeg';
      return api('/extract', { mime, data: await base64(file) });
    }
    let text = null, rows = null;
    if (kind.startsWith('xls')) {
      if (!window.XLSX) await loadLib('xlsx.full.min.js');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true, cellFormula: false, cellHTML: false, cellStyles: false });
      rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' }).filter(T.nonEmpty);
    } else text = T.decodeText(await file.arrayBuffer()).replace(/^\uFEFF/, '');
    const sample = rows ? T.sheetSample(rows) : T.csvSample(text);
    if (!sample.length) throw new ImportError('empty');
    const map = await api('/mapping', { sample });
    if (!map.recognized) throw new ImportError('unrec');
    if (!rows) {
      const d = map.delimiter === '\\t' ? '\t' : map.delimiter;
      if (!d || d.length !== 1) throw new ImportError('unrec');
      rows = T.parseCsv(text, d);
    }
    return T.applyMapping(rows, map);
  }

  async function smart(file, kind) {
    const mine = ++run;
    pending = null;
    IMP = { name: file.name, busy: 1, log: [] };
    render();
    try {
      const data = await extract(file, kind);
      if (mine !== run) return;
      const rows = (data.transactions || []).map(x => ({
        date: x.date, description: String(x.description || ''), amount: Number(x.amount), category: x.category,
      })).filter(x => Number.isFinite(x.amount) && x.amount !== 0);
      if (!rows.length) throw new ImportError('unrec');
      open({
        name: file.name, rows, skipped: data.skipped || [], currency: data.currency,
        opening: data.opening_balance, closing: data.closing_balance,
      });
    } catch (e) {
      if (mine !== run) return;
      const code = e instanceof ImportError ? e.message : e.message === 'mixed-currency' ? 'mixed-currency' : 'unrec';
      showError(file.name, code);
      if (/pdf|csv|txt|xls/.test(kind)) { pending = { file, kind, failed: true }; render(); }
    }
  }

  /* Both the smart path and the on-device parsers end here: nothing is saved without a preview. */
  function open({ name, rows, skipped, currency, opening, closing }) {
    dropDraft('im_');
    const code = String(currency || '').toUpperCase();
    const known = CURRENCIES.includes(code);
    view = {
      name, skipped: skipped || [],
      detected: code, currency: known ? code : code ? '' : S.cur,
      opening: Number.isFinite(opening) ? opening : null,
      closing: Number.isFinite(closing) ? closing : null,
      rows: rows.map(r => ({ ...r, id: ++seq, amountText: String(r.amount), on: true, touched: false, dup: false })),
    };
    IMP = null;
    refreshDuplicates();
    render();
  }

  const valid = r => validDate(r.date) && Number.isFinite(r.amount) && r.amount !== 0;

  function refreshDuplicates() {
    const flags = V_.markDuplicates(view.rows, view.currency, S.tx);
    view.rows.forEach((r, i) => {
      r.dup = flags[i];
      if (!r.touched) r.on = !r.dup;
    });
  }

  function statusHtml() {
    const c = V_.reconcile(view.opening, view.closing, view.rows.filter(valid));
    const balances = view.opening != null || view.closing != null
      ? `<div class="mu sel">${t('opening')}: ${view.opening ?? '—'} · ${t('closing')}: ${view.closing ?? '—'}</div>` : '';
    const line = c.status === 'ok' ? `<div class="im-ok">${t('ok')}</div>`
      : c.status === 'mismatch' ? `<div class=warn-box>${t('bad', { d: (c.diff > 0 ? '+' : '') + c.diff.toFixed(2) })}</div>`
        : `<p class=mu>${t('none')}</p>`;
    return line + balances;
  }

  const selected = () => view.rows.filter(r => r.on);
  const canImport = () => !!view.currency && selected().length > 0 && selected().every(valid);

  function rowHtml(r) {
    return `<div class="im-row${valid(r) ? '' : ' im-bad'}" data-row=${r.id}>
<input type=checkbox data-im=on ${r.on ? 'checked' : ''}>
<input type=date id=im_d${r.id} data-im=date value="${esc(validDate(r.date) ? r.date : '')}" aria-label="${t('date')}">
<input type=text id=im_a${r.id} data-im=amount inputmode=decimal value="${esc(r.amountText)}" aria-label="${t('amount')}">
<button type=button data-im=del aria-label="${t('del')}">×</button>
<input type=text id=im_t${r.id} data-im=description value="${esc(r.description)}" aria-label="${t('desc')}">
<span class=im-dup ${r.dup ? '' : 'hidden'}>${t('dup')}</span></div>`;
  }

  function html() {
    if (pending) {
      return `<div class=card><p class=sel>${esc(pending.file.name)}</p>${pending.failed ? '' : `<p class=mu>${t('consent')}</p>
<button type=button class=pri data-im=send>${t('send')}</button> `}${/png|jpe?g/.test(pending.kind) ? '' : `<button type=button data-im=local>${t('local')}</button> `}<button type=button data-im=cancel>${t('cancel')}</button></div>`;
    }
    if (!view) return '';
    const options = (view.currency ? '' : '<option value="" selected>—</option>') +
      CURRENCIES.map(c => `<option ${c === view.currency ? 'selected' : ''}>${c}</option>`).join('');
    return `<div class=card><b>${t('title')}</b><p class="mu sel">${esc(view.name)}</p>
<div id=im_status>${statusHtml()}</div>
<label>${t('currency')}<select data-im=currency>${options}</select></label>
${view.detected && !CURRENCIES.includes(view.detected) ? `<div class=warn-box>${esc(t('unsupported', { c: view.detected }))}</div>` : ''}
${view.detected ? '' : `<p class=mu>${t('nocur')}</p>`}
${view.skipped.length ? `<details><summary>${t('skipped', { n: view.skipped.length })}</summary><div class="mu sel">${view.skipped.slice(0, 60).map(x => `<div>${x.line}: ${esc(x.text)}</div>`).join('')}</div></details>` : ''}
<div class=im-rows>${view.rows.map(rowHtml).join('')}</div>
<p class=neg id=im_invalid ${selected().every(valid) ? 'hidden' : ''}>${t('invalid')}</p>
<button type=button class=pri data-im=go ${canImport() ? '' : 'disabled'}>${t('go', { n: selected().length })}</button>
<button type=button data-im=cancel>${t('cancel')}</button></div>`;
  }

  // update in place so that typing never loses focus
  function patch() {
    const status = $('#im_status');
    if (!status) return;
    status.innerHTML = statusHtml();
    for (const el of A.querySelectorAll('.im-row')) {
      const r = view.rows.find(x => x.id === +el.dataset.row);
      el.classList.toggle('im-bad', !valid(r));
      el.querySelector('[data-im=on]').checked = r.on;
      el.querySelector('.im-dup').hidden = !r.dup;
    }
    $('#im_invalid').hidden = selected().every(valid);
    const go = A.querySelector('[data-im=go]');
    go.disabled = !canImport();
    go.textContent = t('go', { n: selected().length });
  }

  function edit(e) {
    const el = e.target, field = el.dataset.im;
    if (!view || !field) return;
    if (field === 'currency') {
      if (e.type !== 'change') return;
      view.currency = el.value;
    } else {
      const row = el.closest('.im-row');
      if (!row) return;
      const r = view.rows.find(x => x.id === +row.dataset.row);
      if (field === 'on') { r.on = el.checked; r.touched = true; return patch(); }
      if (field === 'amount') {
        r.amountText = el.value;
        const v = el.value.replace(/[\s'’]/g, '').replace(/[−–]/g, '-').replace(',', '.');
        r.amount = /^[+-]?(\d+\.?\d*|\.\d+)$/.test(v) ? Number(v) : NaN;
      } else r[field] = el.value;
    }
    refreshDuplicates();
    patch();
  }

  async function commit() {
    if (!view || !canImport()) return;
    const v = view;
    view = null; // the file itself was never stored; drop the parsed state too
    dropDraft('im_');
    const list = v.rows.filter(r => r.on).map(r => ({
      d: r.date, a: r.amount, c: v.currency, t: r.description.trim(), m: '', cat: r.category,
    }));
    const last = list.reduce((m, x) => (x.d > m ? x.d : m), '');
    const anchor = v.closing != null && (!S.stmtAnchor || last >= S.stmtAnchor.date)
      ? { balance: v.closing, currency: v.currency, date: last, source: v.name } : null;
    IMP = { name: v.name, busy: 1, log: [] };
    render();
    await addTx(list, [], v.rows.length + v.skipped.length, v.name, anchor,
      v.rows.filter(r => r.dup && !r.on).length, v.skipped.length);
    render();
  }

  function click(e) {
    const b = e.target.closest('button[data-im]');
    if (!b) return;
    const a = b.dataset.im;
    if (a === 'send') { LS.setItem(CONSENT, '1'); if (pending) smart(pending.file, pending.kind); }
    else if (a === 'local') { const p = pending; reset(); IMP = null; if (p) localImport(p.file); }
    else if (a === 'cancel') { reset(); IMP = null; dropDraft('im_'); render(); }
    else if (a === 'del') { view.rows = view.rows.filter(r => r.id !== +b.closest('.im-row').dataset.row); refreshDuplicates(); render(); }
    else if (a === 'go') commit();
  }

  A.addEventListener('click', click);
  A.addEventListener('input', edit);
  A.addEventListener('change', edit);

  const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
  addEventListener('dragover', e => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    document.body.classList.add('im-drag');
  });
  addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('im-drag'); });
  addEventListener('drop', e => {
    if (!hasFiles(e)) return;
    e.preventDefault(); // otherwise the browser navigates away to the file
    document.body.classList.remove('im-drag');
    if (PIN_LOCKED) return;
    V = 'ops';
    start(e.dataTransfer.files[0]);
  });

  return { start, open, html, reset, hint: () => t('accept') };
})();
