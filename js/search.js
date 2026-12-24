// Finding an entry: by any word, amount, kind, account or time.
import { allEntries, monthOf } from './ledger.js';
import { fold, digits } from './parse.js';
import { $, esc, icon, sheet, openSheet, closeSheet, pamt } from './ui.js';
import { L, now } from './data.js';
import { byDay, catName, outCats, places, placeName } from './add.js';
import { T, nameOf } from './i18n.js';

export function searchSheet() {
  const f = { q: '', t: '', acct: '', cat: '', when: '' };
  let many = 60;
  const all = allEntries(L).filter((e) => !(e.t === 'fix' && e.first));
  const goal = (e) => L.goals.find((g) => g.id === e.goal)?.name || (e.goal ? T.savings : '');
  const text = new Map(all.map((e) => [e, fold([nameOf(e.note), e.note, e.cat && catName(e.cat), placeName(e.acct), e.to && placeName(e.to), goal(e), e.amount / 100, e.fx && `${e.fx.amount / 100} ${e.fx.cur}`].filter(Boolean).join(' '))]));
  const used = new Set(all.map((e) => e.cat));
  const sel = (k, label, opts) => `<select class="inp pickr" data-k="${k}" aria-label="${label}"><option value="">${label}</option>${opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select>`;
  const years = [...new Set(all.map((e) => e.date.slice(0, 4)))];
  openSheet(
    `<div class="sh-h find"><button type="button" class="ic" data-s="close" aria-label="${T.close}">${icon('close')}</button><input class="inp" type="search" id="sq" placeholder="${T.searchPh}" aria-label="${T.search}" autocomplete="off" enterkeyhint="search"></div>
    <div class="picks">${sel('t', T.anyKind, [['out', T.expense], ['back', T.refund], ['in', T.incomeOne], ['move', T.move]])}${sel('cat', T.anyCat, outCats().filter((c) => used.has(c)).map((c) => [c, catName(c)]))}${sel('acct', T.anyAccount, places().map((p) => [p.id, p.label]))}${sel('when', T.anyTime, [[monthOf(now()), T.thisMonth], ...years.map((y) => [y, y])])}</div>
    <div id="sOut" aria-live="polite"></div>`,
    {
      close: closeSheet,
      more: () => {
        many += 200;
        draw();
      },
    },
    '#sq',
  );
  const draw = () => {
    const words = fold(digits(f.q)).split(/\s+/).filter(Boolean).map((w) => w.replace(/(\d),(?=\d)/g, '$1'));
    const hits = all.filter((e) => (!f.t || e.t === f.t) && (!f.cat || e.cat === f.cat) && (!f.acct || e.acct === f.acct || e.to === f.acct) && (!f.when || e.date.startsWith(f.when)) && words.every((w) => text.get(e).includes(w)));
    const spent = hits.reduce((s, e) => s + (e.t === 'out' ? e.amount : e.t === 'back' ? -e.amount : 0), 0);
    $('#sOut', sheet).innerHTML = hits.length ? `<p class="found"><b>${T.nFound(hits.length)}</b>${spent ? ` · ${T.spentWord} ${pamt(spent)}` : ''}</p>${byDay(hits.slice(0, many).map((e) => ({ e })))}${hits.length > many ? `<button type="button" class="link" data-s="more">${T.andMore(hits.length - many)}</button>` : ''}` : `<p class="empty-line">${all.length ? T.noneFound : T.noSpending}</p>`;
  };
  $('#sq', sheet).addEventListener('input', (e) => {
    f.q = e.target.value;
    many = 60;
    draw();
  });
  for (const s of sheet.querySelectorAll('.pickr')) s.addEventListener('change', () => {
    f[s.dataset.k] = s.value;
    s.classList.toggle('on', !!s.value);
    many = 60;
    draw();
  });
  draw();
}
