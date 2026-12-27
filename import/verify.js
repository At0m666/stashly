/* Accuracy checks done by plain code, never by the LLM. */
(function (root) {
  'use strict';

  const normalize = s => String(s || '').normalize('NFKC').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  function hash(s) { // cyrb53
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }

  const txHash = (date, amount, currency, description) =>
    hash([date, Number(amount).toFixed(2), currency, normalize(description)].join('|'));

  /* Count-aware: two equal purchases on one day are both real. A row is a duplicate only
     while the database still has an unmatched copy of it. */
  function markDuplicates(rows, currency, existing) {
    const have = new Map();
    for (const t of existing) {
      const h = txHash(t.d, t.a, t.c, t.t);
      have.set(h, (have.get(h) || 0) + 1);
    }
    return rows.map(r => {
      const h = txHash(r.date, r.amount, currency, r.description);
      const n = have.get(h) || 0;
      if (n > 0) have.set(h, n - 1);
      return n > 0;
    });
  }

  function reconcile(opening, closing, rows) {
    if (opening == null || closing == null) return { status: 'none' };
    const cents = v => Math.round(v * 100);
    const sum = rows.reduce((s, r) => s + cents(r.amount), cents(opening));
    const diff = (cents(closing) - sum) / 100;
    return { status: Math.abs(diff) <= 0.01 ? 'ok' : 'mismatch', diff, expected: sum / 100 };
  }

  const api = { normalize, txHash, markDuplicates, reconcile };
  if (typeof module !== 'undefined') module.exports = api; else root.ImportVerify = api;
})(this);
