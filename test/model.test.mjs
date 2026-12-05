import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, parse, ymd, value, events, monthly, totals, forecast, fundChoices, normalizeBackup, expired } from '../js/model.js';

const day = (s) => parse(s);
const prices = {
  funds: { AZG: { price: 22, date: '2026-12-03' } },
  all: [{ id: 'other-fund', name: 'صندوق آخر', price: 10, date: '2026-12-03', cur: 'EGP' }],
};

test('month arithmetic keeps the day, or the last day of a short month', () => {
  assert.equal(ymd(addMonths(day('2026-01-31'), 1)), '2026-02-28');
  assert.equal(ymd(addMonths(day('2026-12-15'), 3)), '2027-03-15');
});

test('a fund is worth units times the live price, else its own price or value', () => {
  assert.equal(value({ kind: 'fund', feed: 'AZG', units: '10' }, prices), 220);
  assert.equal(value({ kind: 'fund', feed: 'id:other-fund', units: '3' }, prices), 30);
  assert.equal(value({ kind: 'fund', units: '10', price: '5' }, prices), 50);
  assert.equal(value({ kind: 'fund', feed: 'AZG', value: '1,000' }, prices), 1000);
  assert.equal(value({ kind: 'fund', feed: 'AZG', units: '2' }, null), 0);
});

test('a CD pays interest on its schedule and returns the money at the end', () => {
  const cd = { kind: 'cd', name: 'CD', principal: '120000', rate: '20', payout: 'monthly', start: '2026-01-10', end: '2027-01-10' };
  const ev = events([cd], day('2026-01-01'), day('2027-12-31'));
  const interest = ev.filter((e) => e.interest);
  assert.equal(interest.length, 12);
  assert.equal(interest[0].amount, 2000);
  assert.equal(ymd(interest[0].date), '2026-02-10');
  const back = ev.find((e) => e.principal);
  assert.equal(back.amount, 120000);
  assert.equal(ymd(back.date), '2027-01-10');
});

test('a CD that pays at the end pays simple interest for the days held', () => {
  const cd = { kind: 'cd', name: 'CD', principal: '36500', rate: '10', payout: 'maturity', start: '2026-01-01', end: '2027-01-01' };
  const ev = events([cd], day('2026-01-01'), day('2027-12-31'));
  assert.equal(ev.length, 2);
  assert.equal(Math.round(ev.find((e) => e.interest).amount), 3650);
});

test('recurring income and costs repeat until their end date', () => {
  const salary = { kind: 'income', name: 'Salary', amount: '30000', freq: 'monthly', start: '2026-12-25' };
  const gym = { kind: 'cost', name: 'Gym', amount: '500', freq: 'weekly', start: '2026-12-01', end: '2026-12-31' };
  const fee = { kind: 'cost', name: 'Fee', amount: '900', freq: 'quarterly', start: '2026-12-15' };
  const ev = events([salary, gym, fee], day('2026-12-01'), day('2027-03-31'));
  assert.equal(ev.filter((e) => e.item === salary).length, 4);
  assert.equal(ev.filter((e) => e.item === gym).length, 5);
  assert.deepEqual(ev.filter((e) => e.item === fee).map((e) => ymd(e.date)), ['2026-12-15', '2027-03-15']);
  assert.ok(ev.filter((e) => e.item === gym).every((e) => e.amount === -500));
});

test('a debt is paid in instalments until nothing is left', () => {
  const loan = { kind: 'debt', name: 'Loan', amount: '2500', installment: '1000', freq: 'monthly', next: '2026-12-10' };
  const pays = events([loan], day('2026-12-01'), day('2027-12-31'));
  assert.deepEqual(pays.map((e) => e.amount), [-1000, -1000, -500]);
});

test('about a month of money in and out', () => {
  const t = day('2026-12-06');
  const m = monthly([
    { kind: 'income', amount: '1200', freq: 'yearly', start: '2026-01-01' },
    { kind: 'cost', amount: '100', freq: 'weekly', start: '2026-01-01' },
    { kind: 'cost', amount: '50', freq: 'monthly', start: '2026-01-01', end: '2026-11-30' },
    { kind: 'debt', amount: '300', installment: '1000', freq: 'monthly' },
    { kind: 'cd', principal: '12000', rate: '10', end: '2027-01-01' },
  ], t);
  assert.equal(m.inc, 100);
  assert.equal(Math.round(m.cost), Math.round((100 * 52) / 12 + 300));
  assert.equal(m.interest, 100);
});

test('one-off amounts expire once their date has passed', () => {
  const t = day('2026-12-06');
  assert.equal(expired({ freq: 'once', start: '2026-12-01' }, t), true);
  assert.equal(expired({ freq: 'once', start: '2026-12-06' }, t), false);
  assert.equal(expired({ freq: 'monthly', start: '2026-01-01', end: '2026-12-05' }, t), true);
});

test('totals: worth after debts, and the gain on money put into funds', () => {
  const s = totals([
    { kind: 'account', balance: '1000' },
    { kind: 'fund', feed: 'AZG', units: '10', invested: '200' },
    { kind: 'fund', value: '50' },
    { kind: 'debt', amount: '300' },
  ], prices);
  assert.equal(s.have, 1270);
  assert.equal(s.owe, 300);
  assert.equal(s.net, 970);
  assert.equal(s.invested, 200);
  assert.equal(s.gain, 20);
});

test('the 12-month forecast carries cash from month to month', () => {
  const months = forecast([
    { kind: 'account', balance: '1000' },
    { kind: 'income', amount: '500', freq: 'monthly', start: '2026-12-20' },
    { kind: 'cost', amount: '200', freq: 'monthly', start: '2026-12-21' },
  ], day('2026-12-06'));
  assert.equal(months.length, 12);
  assert.equal(months[0].cash, 1300);
  assert.equal(months[11].cash, 1000 + 12 * 300);
  assert.equal(months[1].m, 0);
});

test('fund choices list the known funds first, then every priced fund', () => {
  const { known, all } = fundChoices(prices);
  assert.equal(known[0].value, 'AZG');
  assert.equal(known[0].price, 22);
  assert.deepEqual(all.map((c) => c.value), ['id:other-fund']);
});

test('a backup is cleaned before it is used', () => {
  assert.throws(() => normalizeBackup({ nope: 1 }));
  const b = normalizeBackup({ items: [
    { id: 'a', kind: 'fund', name: 'AZ Gold', units: 5, extra: { x: 1 } },
    { id: 'a', kind: 'cost', name: 'Rent', amount: '100' },
    { kind: 'weird', name: 'skip me' },
    null,
  ] });
  assert.equal(b.items.length, 2);
  assert.equal(b.items[0].units, '5');
  assert.equal(b.items[0].extra, undefined);
  assert.notEqual(b.items[0].id, b.items[1].id);
});
