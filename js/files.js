// What leaves the app as a file, when he asks for it: every entry as a table, the due dates for a calendar.
// Plain functions, no page code.
import { allEntries, planned, plusMonths, plusDays, monthOf, addKey, dayIn, dueOf, cardDues, parts } from './ledger.js';

/* A cell of a table. A text that starts like a formula gets a ' so that no spreadsheet runs it. */
const cell = (v) => {
  let s = typeof v === 'number' ? String(v) : String(v ?? '');
  if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/* Every entry, newest first, as a table any spreadsheet opens. Money out is below zero. */
export function toCsv(L, { heads, kinds, catName, placeName, goalName, noteOf }) {
  const rows = allEntries(L).map((e) => [
    e.date, kinds[e.t], ((e.t === 'out' || e.t === 'goal' ? -1 : 1) * e.amount) / 100, e.goal ? goalName(e.goal) : e.cat ? catName(e.cat) : '', noteOf(e.note), e.acct ? placeName(e.acct) : '', e.to ? placeName(e.to) : '',
    e.inst ? parts(e).length : '', e.fx ? e.fx.amount / 100 : '', e.fx ? e.fx.cur : '',
  ]);
  // The mark at the start tells Excel the letters are Unicode, or Arabic comes out as noise.
  return '\ufeff' + [heads, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

const icsText = (s) => String(s).replace(/[\u2066-\u2069]/g, '').replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\n/g, '\\n');
/* Lines of a calendar file are at most 75 bytes; longer ones go on in the next, never in the middle of a letter. */
const fold = (line) => {
  const enc = new TextEncoder();
  let out = '';
  let n = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (n + b > 73) {
      out += '\r\n ';
      n = 1;
    }
    out += ch;
    n += b;
  }
  return out;
};
/* The next twelve months of payments: cards, debts, planned costs and CDs that end, each with a reminder the day before.
   A name for each event that stays the same, so a newer file replaces it instead of adding it again. */
export function dueList(L, items, today) {
  const to = plusMonths(today, 12);
  const out = [];
  const known = cardDues(L, today, to);
  for (const c of L.cards) {
    if (c.gone) continue;
    for (let k = addKey(monthOf(today), -2); k <= monthOf(to); k = addKey(k, 1)) {
      const s = dayIn(k, c.stDay);
      const day = dueOf(c, s);
      if (day < today || day > to) continue;
      const d = known.find((x) => x.card === c && x.day === day);
      out.push({ uid: `card-${c.id}-${s}`, day, kind: 'card', name: c.name, amount: d?.sure ? d.amount : null });
    }
  }
  for (const o of planned(L, items, today, to)) {
    if (o.daily || (o.p > 0 && !o.principal)) continue;
    out.push({ uid: `plan-${o.key}`, day: o.day, kind: o.principal ? 'cd' : o.item.kind, name: o.item.name, amount: Math.abs(o.p) });
  }
  return out.sort((a, b) => (a.day < b.day ? -1 : 1));
}
export function toIcs(list, { title, stamp, name }) {
  const d = (s) => s.replace(/-/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Money//Due dates//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${icsText(name)}`];
  for (const e of list) {
    const t = icsText(title(e));
    lines.push('BEGIN:VEVENT', `UID:${icsText(e.uid.replace(/\s/g, '_'))}@money`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d(e.day)}`, `DTEND;VALUE=DATE:${d(plusDays(e.day, 1))}`, `SUMMARY:${t}`, 'TRANSP:TRANSPARENT', 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${t}`, 'TRIGGER:-PT15H', 'END:VALARM', 'END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
