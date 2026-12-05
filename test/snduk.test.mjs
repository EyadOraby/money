import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { toAscii, parseDate, parsePrice, parseSnduk, pickKnown, mergePrices } from '../scripts/snduk.mjs';

const fixture = (name) => readFile(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

test('Arabic digits and separators become plain numbers', () => {
  assert.equal(toAscii('٢٢٫٢٨١٦').trim(), '22.2816');
  assert.equal(toAscii('١٬٢٣٤٫٥').trim(), '1234.5');
  assert.equal(toAscii('۱۲').trim(), '12');
});

test('dates in Arabic and English', () => {
  assert.equal(parseDate('٣ ديسمبر ٢٠٢٦'), '2026-12-03');
  assert.equal(parseDate('28 نوفمبر 2026'), '2026-11-28');
  assert.equal(parseDate('١ أغسطس ٢٠٢٦'), '2026-08-01');
  assert.equal(parseDate('5 Dec 2026'), '2026-12-05');
  assert.equal(parseDate('—'), null);
});

test('prices with currency', () => {
  assert.deepEqual(parsePrice('‏٢٢٫٢٨١٦ ج.م.‏'), { price: 22.2816, cur: 'EGP' });
  assert.deepEqual(parsePrice('١٠٫٥ US$'), { price: 10.5, cur: 'USD' });
  assert.deepEqual(parsePrice('3.2 €'), { price: 3.2, cur: 'EUR' });
  assert.equal(parsePrice('—'), null);
});

test('reads every row of the price table', async () => {
  const rows = parseSnduk(await fixture('snduk-table.html'));
  assert.equal(rows.length, 7);
  const az = rows.find((r) => r.id === 'az-gold-fund');
  assert.deepEqual(az, { id: 'az-gold-fund', name: 'صندوق ازيموت جولد المتوافق مع الشريعة', type: 'فى الذهب', date: '2026-12-03', price: 22.2816, cur: 'EGP' });
  assert.equal(rows.find((r) => r.id === 'big-fund').price, 1234.5);
  assert.equal(rows.find((r) => r.id === 'dollar-fund').cur, 'USD');
  const thndr = rows.find((r) => r.id === 'thndr-gold');
  assert.equal(thndr.price, null);
  assert.equal(thndr.date, null);
});

test('finds the known funds by slug', async () => {
  const known = pickKnown(parseSnduk(await fixture('snduk-table.html')));
  assert.deepEqual(Object.keys(known).sort(), ['AZG', 'BSB', 'CIM', 'HORUS']);
  assert.equal(known.HORUS.price, 21.9476);
  assert.equal(known.HORUS.date, '2026-12-02');
  assert.equal(known.CIM.price, 1.9341);
});

test('finds a known fund by name when its slug changes', () => {
  const known = pickKnown([{ id: 'new-slug', name: 'صندوق بلتون سبائك للذهب', date: '2026-12-04', price: 1.6, cur: 'EGP' }]);
  assert.equal(known.BSB.price, 1.6);
});

test('reads fund links when the page has no table', async () => {
  const rows = parseSnduk(await fixture('snduk-cards.html'));
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => [r.id, r.date, r.price]), [
    ['az-gold-fund', '2026-12-04', 22.5],
    ['horas-money-market-fund', '2026-12-04', 21.96],
  ]);
});

test('merging keeps the newer price for each fund', () => {
  const previous = {
    checkedAt: 'old',
    funds: { AZG: { price: 22, date: '2026-12-03' }, BSB: { price: 1.5, date: '2026-12-04' } },
    all: [{ id: 'x' }],
  };
  const next = { checkedAt: 'new', funds: { AZG: { price: 23, date: '2026-12-04' }, BSB: { price: 1.4, date: '2026-12-01' } }, all: [] };
  const m = mergePrices(previous, next);
  assert.equal(m.funds.AZG.price, 23);
  assert.equal(m.funds.BSB.price, 1.5);
  assert.deepEqual(m.all, [{ id: 'x' }]);
  assert.equal(m.checkedAt, 'new');
  assert.equal(mergePrices(previous, null).checkedAt, 'old');
});
