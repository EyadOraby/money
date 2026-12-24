// Small helpers every screen uses: text, amounts, icons, the bottom panel and the message at the bottom.
import { ymd, parse, dayOf, num } from './model.js';
import { bankOf } from './catalog.js';
import { T, nameOf } from './i18n.js';

/* ---------- small helpers ---------- */
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const fmt0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
export const fmt2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtU = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
export const money = (n) => {
  const s = Math.abs(n || 0) < 100 && Math.round((n || 0) * 100) % 100 ? fmt2.format(n) : fmt0.format(Math.round(n || 0));
  return n < 0 ? T.num(s) : s;
};
export const amt = (n, cls = '') => `<span class="amt num ${cls}">${esc(money(n))}</span>`;
export const signed = (n) => T.num(`${n >= 0 ? '+' : '−'}${money(Math.abs(n))}`);
export const pct = (n) => T.num(`${Math.abs(n).toFixed(Math.abs(n) < 10 ? 2 : 1)}%`);
export const ratesText = (rates) => rates.map((x) => T.num(`${x}%`)).join(T.then);
/* A saved name on the page: in the current language if it is a ready-made one, and kept in its own direction. */
export const nm = (s) => `<bdi>${esc(nameOf(s))}</bdi>`;
export const today = () => dayOf(new Date());
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export const dText = (s) => {
  const d = typeof s === 'string' ? parse(s) : s;
  return d ? `${d.getDate()} ${T.mon[d.getMonth()]} ${d.getFullYear()}` : '';
};
export const dShort = (d) => (d ? `${d.getDate()} ${T.mon[d.getMonth()]}` : '');
export const buzz = () => navigator.vibrate && navigator.vibrate(12);

export const ICON = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  month: '<path d="M3 5v15h18"/><path d="M7 8h4v4h4v3h5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  wallet: '<path d="M16 5H5a2 2 0 0 0-2 2"/><rect x="3" y="7" width="18" height="13" rx="3"/><path d="M16 13.5h2"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  cd: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h4"/>',
  fund: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  in: '<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>',
  out: '<path d="M12 15V4M7 9l5-5 5 5M4 20h16"/>',
  cup: '<path d="M4 9h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v2.5M12.5 3v2.5"/>',
  basket: '<path d="M3 10h18l-1.7 9a1.5 1.5 0 0 1-1.5 1.2H6.2A1.5 1.5 0 0 1 4.7 19zM8 10l3-6M16 10l-3-6M10 14v3M14 14v3"/>',
  bus: '<rect x="4" y="4" width="16" height="14" rx="3"/><path d="M4 12h16M8 18v2.5M16 18v2.5M8 15h.01M16 15h.01"/>',
  fuel: '<path d="M4 20V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v14M3 20h12M7 9h4M14 11h2a2 2 0 0 1 2 2v3a1.5 1.5 0 0 0 3 0V9l-3-3"/>',
  bill: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9.5 8h5M9.5 12h5"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l3 3"/>',
  health: '<path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5z"/>',
  kids: '<circle cx="12" cy="13" r="8"/><path d="M9 11.5h.01M15 11.5h.01M9.5 16a3.5 3.5 0 0 0 5 0M12 5c0-2 2-2 2-3"/>',
  ticket: '<path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4zM14 6.5v11"/>',
  shirt: '<path d="M8 4l-5 3 2 4 2-1v10h10V10l2 1 2-4-5-3a4 4 0 0 1-8 0z"/>',
  bag: '<path d="M5 8h14l1 12H4zM9 8V7a3 3 0 0 1 6 0v1"/>',
  repeat: '<path d="M4 11a7 7 0 0 1 12-4l3 3M19 5v5h-5M20 13a7 7 0 0 1-12 4l-3-3M5 19v-5h5"/>',
  plane: '<path d="M21 4 3 11l6 3 3 6z"/><path d="M9 14l5-5"/>',
  gift: '<path d="M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-4 0-5-4-2.5-4S12 7 12 7zM12 7c4 0 5-4 2.5-4S12 7 12 7z"/>',
  circle: '<circle cx="12" cy="5" r="2"/><circle cx="19" cy="12" r="2"/><circle cx="12" cy="19" r="2"/><circle cx="5" cy="12" r="2"/><path d="M14.5 6.5l3 3M17.5 14.5l-3 3M9.5 17.5l-3-3M6.5 9.5l3-3"/>',
  heart: '<path d="M12 20s-8-4.7-8-10.5A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.5C20 15.3 12 20 12 20z"/>',
  percent: '<path d="M6 18 18 6"/><circle cx="7.5" cy="7.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>',
  dots: '<circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/>',
  tag: '<path d="M4 4h8l8 8-8 8-8-8z"/><path d="M8.5 8.5h.01"/>',
  move: '<path d="M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4"/>',
  card: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h3"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><path d="M12 12h.01"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  erase: '<path d="M9 5h11v14H9l-6-7zM12.5 9.5l5 5M17.5 9.5l-5 5"/>',
  text: '<path d="M4 6h16M4 12h16M4 18h9"/>',
  lock: '<rect x="5" y="10" width="14" height="10" rx="3"/><path d="M8 10V7.5a4 4 0 0 1 8 0V10"/>',
  debt: '<path d="M17 7H9.5a3 3 0 0 0 0 6h5a3 3 0 0 1 0 6H6M12 3v18"/>',
};
export const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;
$$('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)));

export const PALETTE = ['#2f62e8', '#7c4dee', '#0b7d79', '#b93c0a', '#cf2070', '#4f46e5', '#0f766e', '#8f5706'];
export const FEED_COLOR = { AZG: '#87690f', BSB: '#786600', HORUS: '#2f6db5', CIM: '#24508f' };
export const hashColor = (s) => PALETTE[[...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETTE.length];
export const initials = (s) => {
  const w = String(s || '?').replace(/[()]/g, '').split(/\s+/).filter(Boolean);
  // Arabic letters would join into a word: the first letter of up to two words, kept apart, without the article.
  if (/^[\u0600-\u06ff]/.test(w[0] || '')) return w.slice(0, 2).map((x) => x.replace(/^ال(?=..)/, '')[0]).join('\u200c\u2009');
  return (w.length > 1 ? w.slice(0, 2).map((x) => x[0]).join('') : (w[0] || '?').slice(0, 3)).toUpperCase();
};
export const placeColor = (p) => (bankOf(p) ? bankOf(p).color : hashColor(p || '?'));
export const placeAvatar = (p) => `<span class="av" style="background:${placeColor(p)}">${esc(initials(p))}</span>`;
export function avatar(i) {
  if (i.kind === 'income') return `<span class="av" style="background:var(--in-bg);color:var(--green)">${icon('in')}</span>`;
  if (i.kind === 'cost') return `<span class="av" style="background:var(--out-bg);color:var(--red)">${icon('out')}</span>`;
  if (i.kind === 'debt') return `<span class="av" style="background:var(--out-bg);color:var(--red)">${icon('debt')}</span>`;
  if (i.kind === 'fund' && i.feed && !i.feed.startsWith('id:')) return `<span class="av" style="background:${FEED_COLOR[i.feed] || hashColor(i.feed)}">${esc(i.feed.slice(0, 3))}</span>`;
  if (i.kind === 'cd') return `<span class="av" style="background:${placeColor(i.place)}">${icon('cd')}</span>`;
  return `<span class="av" style="background:${placeColor(i.place || i.name)}">${esc(initials(i.place || i.name))}</span>`;
}

/* ---------- sheets: bottom panels, also closed by the phone's back button ---------- */
export const sheet = $('#sheet');
let sheetActions = {};
export function openSheet(html, actions = {}, focus = null) {
  $('#sheetBody').innerHTML = `<div class="sh">${html}</div>`;
  sheetActions = actions;
  if (!sheet.open) {
    sheet.showModal();
    history.pushState({ sheet: 1 }, '');
  }
  sheet.scrollTop = 0;
  const f = focus && $(focus, sheet);
  if (f) setTimeout(() => f.focus(), 60);
  else sheet.focus();
}
export function closeSheet() {
  if (sheet.open) sheet.close();
}
sheet.addEventListener('close', () => {
  if (history.state && history.state.sheet) history.back();
});
addEventListener('popstate', () => {
  if (sheet.open) sheet.close();
});
sheet.addEventListener('click', (e) => {
  if (e.target === sheet) return closeSheet();
  const a = e.target.closest('[data-s]');
  if (a && sheetActions[a.dataset.s]) {
    e.preventDefault();
    sheetActions[a.dataset.s](a, e);
  }
});
export const head = (title, { back, steps, at } = {}) =>
  `<div class="sh-h"><button type="button" class="ic" data-s="${back ? 'back' : 'close'}" aria-label="${back ? T.back : T.close}">${icon(back ? 'back' : 'close')}</button><div>${steps ? `<div class="steps">${Array.from({ length: steps }, (_, k) => `<i class="${k === at ? 'on' : ''}"></i>`).join('')}</div>` : `<h2>${esc(title)}</h2>`}</div><span></span></div>`;

/* ---------- toast ---------- */
let toastFn = null;
let toastTimer = 0;
export function toast(msg, action, label = T.undo, ms = 6000) {
  $('#toastMsg').textContent = msg;
  toastFn = action || null;
  $('#toastAct').textContent = label;
  $('#toastAct').hidden = !action;
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => ($('#toast').hidden = true), ms);
}
$('#toastAct').addEventListener('click', () => {
  const fn = toastFn;
  toastFn = null;
  $('#toast').hidden = true;
  if (fn) fn();
});

/* ---------- amounts in piastres, entries, days ---------- */
/* An amount that was entered shows its piastres; a total is rounded. */
export const pm = (p) => {
  const s = p % 100 ? fmt2.format(p / 100) : fmt0.format(p / 100);
  return p < 0 ? T.num(s.replace('-', '−')) : s;
};
export const psum = (p) => {
  const s = fmt0.format(Math.round(p / 100) || 0);
  return p < 0 ? T.num(s.replace('-', '−')) : s;
};
export const pamt = (p, cls = '') => `<span class="amt num ${cls}">${esc(psum(p))}</span>`;
export const psigned = (p) => T.num(`${p >= 0 ? '+' : '−'}${pm(Math.abs(p))}`);
/* "Today", "Yesterday", "Tue 22 Dec", with the year when it isn't this one. */
export const dayName = (date) => {
  const d = parse(date);
  const t = today();
  const ago = Math.round((t - d) / 864e5);
  if (ago === 0) return T.today;
  if (ago === 1) return T.yesterday;
  return `${T.weekday[d.getDay()]} ${dShort(d)}${d.getFullYear() === t.getFullYear() ? '' : ' ' + d.getFullYear()}`;
};
