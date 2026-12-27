/* CSV/XLSX: the LLM only describes the layout (mapping); every row is parsed here. */
(function (root) {
  'use strict';

  function decodeText(buf) {
    const b = new Uint8Array(buf);
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
    if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(b); }
    catch (e) {
      const a = new TextDecoder('windows-1251').decode(b);
      // a mostly-Cyrillic result means cp1251, otherwise assume western European
      return /[а-яіїє]{3}/i.test(a) ? a : new TextDecoder('windows-1252').decode(b);
    }
  }

  const nonEmpty = row => row.some(c => String(c ?? '').trim() !== '');

  function parseCsv(text, delimiter) {
    const rows = [];
    let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch !== '"') cell += ch;
        else if (text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else if (ch === '"' && cell === '') quoted = true;
      else if (ch === delimiter) { row.push(cell); cell = ''; }
      else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (ch !== '\r') cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(nonEmpty);
  }

  const csvSample = text => text.split(/\r?\n/).filter(l => l.trim()).slice(0, 10).map(l => l.slice(0, 1000));
  const sheetSample = rows => rows.filter(nonEmpty).slice(0, 10).map(r => r.map(c =>
    c instanceof Date ? isoFromDate(c) : String(c ?? '').slice(0, 200)));

  const pad = n => String(n).padStart(2, '0');
  function makeIso(y, m, d) {
    const x = new Date(Date.UTC(y, m - 1, d));
    return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d
      ? y + '-' + pad(m) + '-' + pad(d) : null;
  }
  function isoFromDate(v) {
    const z = new Date(v.getTime() + 432e5); // SheetJS dates can be a few seconds short of midnight
    return makeIso(z.getFullYear(), z.getMonth() + 1, z.getDate());
  }

  // month names come from Intl, so there is no per-bank or per-language table
  let MONTHS = null;
  function monthNumber(word) {
    if (!MONTHS) {
      MONTHS = [];
      for (const loc of ['en', 'ru', 'uk', 'de', 'fr', 'es', 'it', 'pl', 'pt', 'nl', 'tr', 'cs'])
        for (const month of ['long', 'short'])
          for (const day of [undefined, 'numeric']) {
            const f = new Intl.DateTimeFormat(loc, { month, day, timeZone: 'UTC' });
            for (let m = 0; m < 12; m++) {
              const p = f.formatToParts(new Date(Date.UTC(2026, m, 15))).find(x => x.type === 'month');
              if (p && !/^\d+$/.test(p.value)) MONTHS.push([p.value.toLowerCase().replace(/\.$/, ''), m + 1]);
            }
          }
    }
    const w = word.toLowerCase();
    const exact = MONTHS.find(x => x[0] === w);
    if (exact) return exact[1];
    if (w.length < 3) return null;
    const found = new Set(MONTHS.filter(x => x[0].startsWith(w)).map(x => x[1]));
    return found.size === 1 ? [...found][0] : null;
  }

  function parseDate(value, format) {
    if (value instanceof Date) return isNaN(value) ? null : isoFromDate(value);
    const s = String(value ?? '').trim();
    if (!s) return null;
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return makeIso(+iso[1], +iso[2], +iso[3]);
    const f = String(format || '').toUpperCase();
    const order = ['D', 'M', 'Y'].filter(k => f.includes(k)).sort((a, b) => f.indexOf(a) - f.indexOf(b));
    if (order.length !== 3) return null;
    if (/^\d{8}$/.test(s)) {
      let at = 0; const p = {};
      for (const k of order) { const n = k === 'Y' ? 4 : 2; p[k] = +s.slice(at, at + n); at += n; }
      return makeIso(p.Y, p.M, p.D);
    }
    const tokens = s.match(/\d+|\p{L}+/gu) || [];
    const p = {};
    let i = 0;
    for (const k of order) {
      for (; i < tokens.length; i++) {
        const t = tokens[i];
        if (/^\d+$/.test(t)) { p[k] = +t; if (k === 'Y' && t.length <= 2) p[k] += 2000; i++; break; }
        if (k === 'M' && monthNumber(t)) { p[k] = monthNumber(t); i++; break; }
      }
    }
    return p.D && p.M && p.Y ? makeIso(p.Y, p.M, p.D) : null;
  }

  function parseAmount(value, decimal) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    let s = String(value ?? '').replace(/[−–—]/g, '-').trim();
    if (!/\d/.test(s)) return null;
    const negative = /^\(.*\)$/.test(s) || /-\s*[^\d\s]*\s*\d|\d\s*[^\d\s]*\s*-$/.test(s) || /\bDR\b/i.test(s);
    const m = s.match(/\d[\d\s.,'’]*/);
    let n = m[0].replace(/[\s'’]/g, '').replace(/[.,]+$/, '');
    n = decimal === ',' ? n.replace(/\./g, '').replace(',', '.') : n.replace(/,/g, '');
    if (!/^\d+(\.\d+)?$/.test(n)) return null;
    return negative ? -Number(n) : Number(n);
  }

  const round2 = n => Math.round(n * 100) / 100;

  /* Running balance gives opening/closing. Statements may be oldest-first or newest-first,
     so take the direction in which more neighbouring rows agree with each other. */
  function balancesFromColumn(list) {
    const l = list.filter(x => x.balance != null);
    if (!l.length || l.length !== list.length) return null;
    const score = a => a.reduce((n, x, i) => n + (i && Math.abs(a[i - 1].balance + x.amount - x.balance) <= 0.01 ? 1 : 0), 0);
    const fwd = l, back = l.slice().reverse();
    let a = score(back) > score(fwd) ? back : fwd;
    if (score(back) === score(fwd) && l[0].date > l[l.length - 1].date) a = back;
    return { opening: round2(a[0].balance - a[0].amount), closing: a[a.length - 1].balance };
  }

  function applyMapping(allRows, m) {
    const rows = allRows.filter(nonEmpty);
    const col = i => Number.isInteger(i) && i >= 0;
    if (!col(m.date_column) || !(col(m.amount_column) || col(m.debit_column) || col(m.credit_column)))
      throw new Error('bad-mapping');
    const transactions = [], skipped = [];
    const start = col(m.header_row) ? m.header_row + 1 : 0;
    for (let i = start; i < rows.length; i++) {
      const r = rows[i];
      const num = c => col(c) ? parseAmount(r[c], m.decimal_separator) : null;
      const date = parseDate(r[m.date_column], m.date_format);
      let amount = null;
      if (col(m.amount_column)) {
        amount = num(m.amount_column);
        if (amount != null && m.expense_is_positive) amount = -amount;
      } else {
        const debit = num(m.debit_column), credit = num(m.credit_column);
        if (debit != null || credit != null) amount = Math.abs(credit || 0) - Math.abs(debit || 0);
      }
      if (!date || amount == null) {
        // totals and footers have no date; a dated row, or a garbled date next to money, is worth reporting
        if (date || (amount && /\d/.test(String(r[m.date_column] ?? '')))) skipped.push({ line: i + 1, text: r.join(' | ').slice(0, 100) });
        continue;
      }
      if (amount === 0) continue;
      const description = (m.description_columns || []).filter(col)
        .map(c => String(r[c] ?? '').trim()).filter(Boolean).join(' · ');
      transactions.push({ date, description, amount: round2(amount), balance: num(m.balance_column) });
    }
    let currency = m.currency || null;
    if (col(m.currency_column)) {
      const codes = [...new Set(rows.slice(start).filter(r => parseDate(r[m.date_column], m.date_format))
        .map(r => String(r[m.currency_column] ?? '').trim().toUpperCase()).filter(Boolean))];
      if (codes.length > 1) throw new Error('mixed-currency');
      if (codes.length === 1 && /^[A-Z]{3}$/.test(codes[0])) currency = codes[0];
    }
    const fromColumn = col(m.balance_column) && !skipped.length ? balancesFromColumn(transactions) : null;
    return {
      currency,
      opening_balance: m.opening_balance ?? fromColumn?.opening ?? null,
      closing_balance: m.closing_balance ?? fromColumn?.closing ?? null,
      transactions: transactions.map(({ balance, ...t }) => t),
      skipped,
    };
  }

  const api = { decodeText, parseCsv, csvSample, sheetSample, parseDate, parseAmount, applyMapping, nonEmpty };
  if (typeof module !== 'undefined') module.exports = api; else root.ImportTable = api;
})(this);
