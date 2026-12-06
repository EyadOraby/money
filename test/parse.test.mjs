import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAmount, parseDate, parseCdLine } from '../js/parse.js';
import { events, parse, ymd, monthly } from '../js/model.js';

const today = new Date(2026, 11, 6);

test('amounts in shorthand, with commas and in Arabic digits', () => {
  assert.equal(parseAmount('500k'), 500000);
  assert.equal(parseAmount('1.2m'), 1200000);
  assert.equal(parseAmount('250,000'), 250000);
  assert.equal(parseAmount('٥٠٠٠٠'), 50000);
  assert.equal(parseAmount('50 الف'), 50000);
  assert.equal(parseAmount('EGP 1,500.50'), 1500.5);
  assert.equal(parseAmount('abc'), null);
});

test('dates: day first, ISO, month names, today', () => {
  assert.equal(parseDate('1/3/2026'), '2026-03-01');
  assert.equal(parseDate('2026-03-15'), '2026-03-15');
  assert.equal(parseDate('from 15 mar 2025'), '2025-03-15');
  assert.equal(parseDate('march 2025'), '2025-03-01');
  assert.equal(parseDate('today', today), '2026-12-06');
  assert.equal(parseDate('31/2/2026'), null);
});

test('a whole CD in one line', () => {
  assert.deepEqual(parseCdLine('NBE 500k 18.75% monthly 3y 1/3/2026', today), {
    place: 'NBE', rate: '18.75', payout: 'monthly', months: 36, start: '2026-03-01', principal: '500000', end: '2029-03-01',
  });
});

test('a CD by product name, with stepped rates and a yearly payout', () => {
  const cd = parseCdLine('ابن مصر 200,000 22% 17.5% 13.25% yearly from mar 2025', today);
  assert.equal(cd.place, 'Banque Misr');
  assert.equal(cd.product, 'bm-ibn-misr');
  assert.equal(cd.principal, '200000');
  assert.equal(cd.rates, '22, 17.5, 13.25');
  assert.equal(cd.payout, 'annual');
  assert.equal(cd.start, '2025-03-01');
  assert.equal(cd.end, '2028-03-01');
});

test('one line with few details returns only what it found', () => {
  assert.deepEqual(parseCdLine('Banque Misr 100k quarterly', today), { place: 'Banque Misr', payout: 'quarterly', principal: '100000' });
});

test('a CD whose rate steps down pays each year at that year\'s rate', () => {
  const cd = { kind: 'cd', principal: '120000', rates: '20, 15, 10', rate: '20', payout: 'monthly', start: '2026-01-10', end: '2029-01-10' };
  const ev = events([cd], parse('2026-01-01'), parse('2029-12-31')).filter((e) => e.interest);
  assert.equal(ev.length, 36);
  assert.equal(ev[0].amount, 2000);
  assert.equal(ev[11].amount, 2000); // the 12th payment, on the first anniversary
  assert.equal(ev[12].amount, 1500);
  assert.equal(ev[35].amount, 1000);
  assert.equal(monthly([cd], parse('2027-06-01')).interest, 1500);
});

test('a daily CD pays every day', () => {
  const cd = { kind: 'cd', principal: '365000', rate: '20', payout: 'daily', start: '2026-12-01', end: '2029-12-01' };
  const ev = events([cd], parse('2026-12-06'), parse('2026-12-10'));
  const interest = ev.filter((e) => e.interest);
  assert.equal(interest.length, 5);
  assert.equal(interest[0].amount, 200);
  assert.ok(interest.every((e) => e.daily));
  assert.equal(ymd(interest[0].date), '2026-12-06');
});
