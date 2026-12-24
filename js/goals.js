// Saving for something: how much, by when, and what that asks of every month. The money stays in the account
// it is in; the app only keeps count of it and takes it off what can be spent.
import { parse, ymd } from './model.js';
import { parseAmount } from './parse.js';
import { goalSaved, goalNeed, allEntries, monthOf, limitsFor, plusMonths } from './ledger.js';
import { $, $$, esc, icon, uid, buzz, sheet, openSheet, closeSheet, head, toast, pm, psum, pamt, dText } from './ui.js';
import { L, commit, now, entry } from './data.js';
import { byDay } from './add.js';
import { T, iso } from './i18n.js';

const badge = '<span class="cat" style="--h:178">' + icon('target') + '</span>';
const live = () => L.goals.filter((g) => !g.gone);
/* The savings that aren't for anything in particular: the savings line of the limits. */
const plain = () => (limitsFor(L, monthOf(now())).save || goalSaved(L, 'save') ? [{ id: 'save', name: T.savings, target: 0 }] : []);
const bar = (g, saved) => (g.target ? `<span class="track save"><i style="width:${Math.min(100, Math.max(0, (saved / g.target) * 100)).toFixed(1)}%"></i></span>` : '');
const needWord = (g, saved) => {
  if (!g.target) return '';
  if (saved >= g.target) return T.goalDone;
  const need = goalNeed(L, g, monthOf(now()));
  return g.by ? (g.by < now() ? T.goalLate(dText(g.by)) : T.goalNeeds(pamt(need), dText(g.by))) : T.goalNoDate;
};
export function goalRows() {
  return [...live(), ...plain()].map((g) => {
    const saved = goalSaved(L, g.id);
    return `<li><button type="button" class="where" data-goal="${esc(g.id)}">${badge}<span class="w"><bdi>${esc(g.name)}</bdi><small>${needWord(g, saved)}</small>${bar(g, saved)}</span><span class="a">${pamt(saved)}<small>${g.target ? T.ofLimit(pamt(g.target)) : ''}</small></span></button></li>`;
  }).join('');
}
export const goalTotal = () => [...live(), { id: 'save' }].reduce((s, g) => s + goalSaved(L, g.id), 0);

export function goalSheet(id) {
  const g = id === 'save' ? { id: 'save', name: T.savings, target: 0 } : L.goals.find((x) => x.id === id);
  if (!g) return;
  const saved = goalSaved(L, id);
  const month = id === 'save' ? limitsFor(L, monthOf(now())).save : goalNeed(L, g, monthOf(now()));
  const already = allEntries(L).filter((e) => e.goal === id && monthOf(e.date) === monthOf(now())).reduce((s, e) => s + (e.t === 'goal' ? e.amount : -e.amount), 0);
  const ask = Math.max(0, Math.min(month - already, g.target ? g.target - saved : Infinity));
  const list = allEntries(L).filter((e) => e.goal === id);
  openSheet(
    `${head(g.name)}<div class="detail-top"><span class="cat lg" style="--h:178">${icon('target')}</span><div class="big num">${pamt(saved)}</div><div class="sub">${g.target ? T.ofLimit(pamt(g.target)) : T.putAside}</div></div>
    ${bar(g, saved)}<p class="center">${needWord(g, saved)}</p>
    <div class="fld"><label for="gAmt">${T.howMuchNow}</label><input class="inp big" id="gAmt" inputmode="decimal" autocomplete="off" placeholder="0" value="${ask ? pm(ask).replace(/[^\d.,]/g, '') : ''}"></div>
    <div class="two"><button type="button" class="btn" data-s="take" ${saved > 0 ? '' : 'disabled'}>${T.takeBack}</button><button type="button" class="btn pri" data-s="put">${T.putAsideNow}</button></div>
    <p class="note">${T.goalNote}</p>
    ${list.length ? `<div>${byDay(list.map((e) => ({ e })))}</div>` : ''}
    ${id === 'save' ? '' : `<div class="two"><button type="button" class="btn dan" data-s="del">${T.del}</button><button type="button" class="btn" data-s="edit">${T.edit}</button></div>`}`,
    {
      close: closeSheet,
      put: () => add('goal'),
      take: () => add('ungoal'),
      edit: () => goalForm(g),
      del: () => {
        const { undo } = commit({ docs: { goals: list.length ? L.goals.map((x) => (x.id === id ? { ...x, gone: 1 } : x)) : L.goals.filter((x) => x.id !== id) } });
        closeSheet();
        toast(T.deletedName(iso(g.name)), undo);
      },
    },
  );
  function add(t) {
    const p = Math.round((parseAmount($('#gAmt', sheet).value) || 0) * 100);
    if (!p) return toast(T.amountsOnly);
    if (t === 'ungoal' && p > saved) return toast(T.tooMuchBack(pm(saved)));
    const { undo } = commit({ put: [entry({ t, goal: id, amount: p })] });
    closeSheet();
    buzz();
    toast(`${iso(g.name)}: ${t === 'goal' ? '+' : '−'}${pm(p)}`, undo);
  }
}
export function goalForm(g = null) {
  const f = g || { name: '', target: 0, by: '' };
  const soon = [3, 6, 12, 24].map((m) => [T.term(m), plusMonths(now(), m)]);
  openSheet(
    `${head(g ? T.editGoal : T.addGoal)}
    <div class="fld"><label for="gName">${T.goalName}</label><input class="inp" id="gName" maxlength="40" autocomplete="off" value="${esc(f.name)}" placeholder="${T.goalPh}"></div>
    <div class="fld"><label for="gTarget">${T.goalTarget}</label><input class="inp big" id="gTarget" inputmode="decimal" autocomplete="off" placeholder="0" value="${f.target ? pm(f.target).replace(/[^\d.,]/g, '') : ''}"></div>
    <div class="fld"><label for="gBy">${T.goalBy}</label><div class="chips">${soon.map(([l, d]) => `<button type="button" class="chip" data-s="by" data-v="${d}" aria-pressed="${f.by === d}">${l}</button>`).join('')}</div><input class="inp" type="date" id="gBy" value="${f.by || ''}"></div>
    <div class="echo" id="gEcho"></div><p class="err" id="gErr" role="alert"></p>
    <div class="foot"><button type="button" class="btn pri" data-s="save">${T.save}</button></div>`,
    {
      close: closeSheet,
      by: (el) => {
        $('#gBy', sheet).value = el.dataset.v;
        $$('[data-s="by"]', sheet).forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
        echo();
      },
      save: () => {
        const next = read();
        if (!next.name || !next.target) return ($('#gErr', sheet).textContent = T.fillIn([!next.name && T.goalName, !next.target && T.need.amount].filter(Boolean)));
        const { undo } = commit({ docs: { goals: g ? L.goals.map((x) => (x.id === g.id ? { ...x, ...next } : x)) : [...L.goals, { id: `goal-${uid()}`, ...next }] } });
        closeSheet();
        toast(T.saved, undo);
      },
    },
    g ? null : '#gName',
  );
  const read = () => ({ name: $('#gName', sheet).value.trim(), target: Math.round((parseAmount($('#gTarget', sheet).value) || 0) * 100), by: parse($('#gBy', sheet).value) ? ymd(parse($('#gBy', sheet).value)) : '' });
  const echo = () => {
    const x = { id: g?.id || '-', ...read() };
    $('#gEcho', sheet).innerHTML = x.target && x.by && x.by >= now() ? T.goalNeeds(`<b>${psum(goalNeed(L, x, monthOf(now())))}</b>`, dText(x.by)) : '';
  };
  $$('#gTarget, #gBy', sheet).forEach((el) => el.addEventListener('input', echo));
  echo();
}
