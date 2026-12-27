import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import worker, { verifyToken } from '../server/worker.js';
const require = createRequire(import.meta.url);
const T = require('../import/parse-table.js');
const V = require('../import/verify.js');

const base = { header_row: 0, date_column: 0, date_format: 'DD.MM.YYYY', decimal_separator: ',', description_columns: [1],
  amount_column: 2, debit_column: -1, credit_column: -1, balance_column: -1, currency_column: -1, currency: 'EUR',
  expense_is_positive: false, opening_balance: null, closing_balance: null };

test('semicolon CSV, decimal comma, preamble and footer', () => {
  const text = 'My Bank\nDatum;Text;Betrag\n01.12.2026;"Shop; Berlin";-1.234,50\n02.12.2026;Salary;2.000,00\nSumme;;765,50\n';
  const r = T.applyMapping(T.parseCsv(text, ';'), { ...base, header_row: 1, opening_balance: 100, closing_balance: 865.5 });
  assert.deepEqual(r.transactions.map(t => t.amount), [-1234.5, 2000]);
  assert.equal(r.transactions[0].description, 'Shop; Berlin');
  assert.equal(r.skipped.length, 0);
  assert.equal(V.reconcile(r.opening_balance, r.closing_balance, r.transactions).status, 'ok');
});

test('debit/credit columns, US dates, running balance newest first', () => {
  const rows = [['Date', 'Desc', 'Debit', 'Credit', 'Balance'],
    ['12/03/2026', 'Coffee', '4.50', '', '1,095.50'], ['12/01/2026', 'Pay', '', '1,000.00', '1,100.00']];
  const r = T.applyMapping(rows, { ...base, date_format: 'MM/DD/YYYY', decimal_separator: '.', amount_column: -1,
    debit_column: 2, credit_column: 3, balance_column: 4 });
  assert.deepEqual(r.transactions.map(t => [t.date, t.amount]), [['2026-12-03', -4.5], ['2026-12-01', 1000]]);
  assert.deepEqual([r.opening_balance, r.closing_balance], [100, 1095.5]);
});

test('dates and amounts in other shapes', () => {
  assert.equal(T.parseDate('5 дек. 2026', 'D MMM YYYY'), '2026-12-05');
  assert.equal(T.parseDate('5 grudnia 2026', 'D MMMM YYYY'), '2026-12-05');
  assert.equal(T.parseDate('Dec 5, 2026', 'MMM D, YYYY'), '2026-12-05');
  assert.equal(T.parseDate('20261205', 'YYYYMMDD'), '2026-12-05');
  assert.equal(T.parseDate('05/12/26 14:30', 'DD/MM/YY'), '2026-12-05');
  assert.equal(T.parseDate('31.02.2026', 'DD.MM.YYYY'), null);
  assert.equal(T.parseAmount('(1 250,00)', ','), -1250);
  assert.equal(T.parseAmount('12.50-', '.'), -12.5);
  assert.equal(T.parseAmount('-$45.10', '.'), -45.1);
  assert.equal(T.parseAmount("1'000.00 CHF", '.'), 1000);
  assert.equal(T.parseAmount('abc', '.'), null);
});

test('cp1251 decoding and mixed currencies', () => {
  assert.equal(T.decodeText(new Uint8Array([0xc4, 0xe0, 0xf2, 0xe0]).buffer), 'Дата');
  assert.throws(() => T.applyMapping([['d', 't', 'a', 'c'], ['01.12.2026', 'x', '1', 'EUR'], ['02.12.2026', 'y', '1', 'USD']],
    { ...base, currency_column: 3 }), /mixed-currency/);
});

test('reconciliation tolerance and missing balances', () => {
  const rows = [{ amount: 0.1 }, { amount: 0.2 }];
  assert.equal(V.reconcile(0, 0.3, rows).status, 'ok');
  assert.equal(V.reconcile(0, 0.31, rows).status, 'ok');
  assert.equal(V.reconcile(0, 0.35, rows).diff, 0.05);
  assert.equal(V.reconcile(null, 1, rows).status, 'none');
});

test('duplicates are counted, not just matched', () => {
  const row = { date: '2026-12-01', amount: -5, description: 'COFFEE,  Bar' };
  const db = [{ d: '2026-12-01', a: -5, c: 'EUR', t: 'coffee bar' }];
  assert.deepEqual(V.markDuplicates([row, row], 'EUR', db), [true, false]);
  assert.deepEqual(V.markDuplicates([row], 'USD', db), [false]);
});

// ---- worker: real RS256 signature check, fake Google and Gemini ----
const b64 = o => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...await crypto.subtle.exportKey('jwk', pair.publicKey), kid: 'k1' };
async function token(extra = {}) {
  const now = Math.floor(Date.now() / 1000);
  const body = b64({ alg: 'RS256', kid: 'k1' }) + '.' + b64({ aud: 'p', iss: 'https://securetoken.google.com/p', sub: 'u1', email: 'a@b.c', iat: now - 5, exp: now + 600, ...extra });
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(body));
  return body + '.' + Buffer.from(sig).toString('base64url');
}
let sent;
globalThis.fetch = async (url, init) => {
  if (String(url).includes('jwk')) return Response.json({ keys: [jwk] });
  sent = { url, init };
  return Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"recognized":true}' }] } }] });
};
const env = { GEMINI_API_KEY: 'secret-key', FIREBASE_PROJECT: 'p', ALLOWED_ORIGIN: 'https://x.io', DAILY_LIMIT: '2' };
const call = async (tok, { origin = 'https://x.io', e = env, body = { sample: ['a;b'] } } = {}) => {
  const r = await worker.fetch(new Request('https://w.dev/mapping', { method: 'POST', headers: { Origin: origin, Authorization: 'Bearer ' + tok }, body: JSON.stringify(body) }), e);
  return [r.status, await r.json()];
};

test('worker rejects strangers', async () => {
  assert.equal((await call('junk'))[0], 401);
  assert.equal((await call(await token({ aud: 'other' })))[0], 401);
  assert.equal((await call(await token({ exp: 1 })))[0], 401);
  const good = await token();
  assert.equal((await call(good.slice(0, -4) + 'AAAA'))[0], 401);
  assert.equal((await call(good, { origin: 'https://evil.io' }))[0], 403);
  assert.equal((await call(good, { e: { ...env, ALLOWED_EMAILS: 'z@z.z' } }))[0], 403);
  assert.equal((await verifyToken(good, 'p')).sub, 'u1');
});

test('worker calls Gemini with the key in a header, then limits', async () => {
  const good = await token();
  assert.deepEqual(await call(good), [200, { recognized: true }]);
  assert.equal(sent.init.headers['x-goog-api-key'], 'secret-key');
  assert.ok(!String(sent.url).includes('secret-key'));
  assert.equal((await call(good))[0], 200);
  assert.deepEqual(await call(good), [429, { error: 'limit' }]);
});
