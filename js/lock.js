// A code on opening. It keeps out somebody who picks up the unlocked phone, and says so: nothing is encrypted by it,
// because the plan has to stay readable for every version of the app. js/look.js covers the page before the first paint.
import { $, icon, openSheet, closeSheet, sheet, toast } from './ui.js';
import { digits } from './parse.js';
import { T } from './i18n.js';

const KEY = 'money-lock-v1';
const AWAY = 60e3; // back within a minute: no code
const DAY = 864e5;
const read = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    return v && v.hash && v.salt ? v : null;
  } catch {
    return null;
  }
};
const write = (v) => (v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY));
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
async function hash(code, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 300000 }, k, 256));
}
export const locked = () => !!read();
const root = document.documentElement;
const box = $('#lock');
let waiting = [];
/* Resolves once the figures may be shown. */
export const unlocked = () => (root.dataset.locked ? new Promise((ok) => waiting.push(ok)) : Promise.resolve());

function open() {
  delete root.dataset.locked;
  if (box.open) box.close();
  for (const ok of waiting.splice(0)) ok();
}
export function lockNow() {
  const l = read();
  if (!l) return open();
  // Forgotten a day ago: the lock is taken off.
  if (l.forgot && Date.now() - l.forgot >= DAY) {
    write(null);
    open();
    return toast(T.lockOff);
  }
  root.dataset.locked = '1';
  if (sheet.open) closeSheet();
  let code = '';
  const say = (m) => ($('#lockSay').textContent = m);
  const dots = () => ($('#lockDots').innerHTML = Array.from({ length: Math.max(4, code.length) }, (_, i) => `<i class="${i < code.length ? 'on' : ''}"></i>`).join(''));
  const wait = () => Math.max(0, (read()?.until || 0) - Date.now());
  const wrong = () => {
    const x = read();
    const bad = (x.bad || 0) + 1;
    write({ ...x, bad, ...(bad % 5 === 0 ? { until: Date.now() + 30e3 * 2 ** (bad / 5 - 1) } : {}) });
    code = '';
    dots();
    say(wait() ? T.lockWait(Math.ceil(wait() / 1000)) : T.lockWrong);
  };
  let busy = false;
  const enter = async () => {
    if (busy || code.length < 4) return;
    if (wait()) return say(T.lockWait(Math.ceil(wait() / 1000)));
    busy = true;
    const ok = (await hash(code, l.salt)) === l.hash;
    busy = false;
    if (!ok) return wrong();
    const { bad, until, forgot, ...rest } = read();
    write(rest);
    open();
  };
  const key = (k) => {
    if (k === 'del') code = code.slice(0, -1);
    else if (k === 'ok') return enter();
    else if (code.length < 8) code += k;
    say('');
    dots();
    if (code.length === l.len) enter();
  };
  const forgotSay = () => {
    const x = read();
    $('#lockForgot').textContent = x.forgot ? T.lockLeft(Math.max(1, Math.ceil((DAY - (Date.now() - x.forgot)) / 36e5))) : T.lockForgot;
    $('#lockForgot').disabled = !!x.forgot;
  };
  box.innerHTML = `<div class="lock-in">${icon('lock')}<h2>${T.lockTitle}</h2><div id="lockDots" class="dots" aria-hidden="true"></div><p id="lockSay" role="alert"></p>
    <div class="keys show" dir="ltr">${['1', '2', '3', '4', '5', '6', '7', '8', '9', 'ok', '0', 'del'].map((k) => `<button type="button" data-k="${k}" ${k === 'del' ? `aria-label="${T.erase}"` : k === 'ok' ? `aria-label="${T.ok}"` : ''}>${k === 'del' ? icon('erase') : k === 'ok' ? icon('check') : k}</button>`).join('')}</div>
    <button type="button" class="link" id="lockForgot"></button></div>`;
  dots();
  forgotSay();
  if (!box.open) box.showModal();
  box.onclick = (e) => {
    const b = e.target.closest('[data-k]');
    if (b) key(b.dataset.k);
    else if (e.target.id === 'lockForgot') {
      write({ ...read(), forgot: Date.now() });
      forgotSay();
      say(T.lockForgotSay);
    }
  };
  box.onkeydown = (e) => {
    const k = digits(e.key);
    if (/^\d$/.test(k)) key(k);
    else if (e.key === 'Backspace') key('del');
    else if (e.key === 'Enter' && !e.target.closest('button')) enter();
    else return;
    e.preventDefault();
  };
  box.oncancel = (e) => e.preventDefault();
}
// A page closed by the phone's back button must not open the lock.
box.addEventListener('close', () => root.dataset.locked && setTimeout(() => root.dataset.locked && lockNow()));

export function lockSheet(done) {
  const has = locked();
  openSheet(
    `<div class="sh-h"><button type="button" class="ic" data-s="close" aria-label="${T.close}">${icon('close')}</button><h2>${T.lockName}</h2><span></span></div>
    <p>${T.lockWhat}</p><p class="note">${T.lockWhatNot}</p>
    ${has ? '' : `<div class="fld"><label for="lk1">${T.lockCode}</label><input class="inp big" id="lk1" type="password" inputmode="numeric" autocomplete="off" maxlength="8"></div><div class="fld"><label for="lk2">${T.lockAgain}</label><input class="inp" id="lk2" type="password" inputmode="numeric" autocomplete="off" maxlength="8"></div><p class="err" id="lkErr" role="alert"></p>`}
    <p class="note">${T.lockForgotNote}</p>
    <div class="foot"><button type="button" class="btn ${has ? 'dan' : 'pri'}" data-s="go">${has ? T.lockRemove : T.lockSet}</button></div>`,
    {
      close: closeSheet,
      go: async () => {
        if (has) {
          write(null);
          closeSheet();
          done();
          return toast(T.lockOff);
        }
        const a = digits($('#lk1', sheet).value);
        if (!/^\d{4,8}$/.test(a)) return ($('#lkErr', sheet).textContent = T.lockShort);
        if (a !== digits($('#lk2', sheet).value)) return ($('#lkErr', sheet).textContent = T.lockDiffer);
        const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
        write({ salt, hash: await hash(a, salt), len: a.length });
        closeSheet();
        done();
        toast(T.lockOn);
      },
    },
    has ? null : '#lk1',
  );
}

let left = 0;
document.addEventListener('visibilitychange', () => {
  if (!locked()) return;
  if (document.visibilityState === 'hidden') {
    left = Date.now();
    // Covered at once, so the list of open apps doesn't show the figures.
    root.dataset.cover = '1';
  } else {
    delete root.dataset.cover;
    if (!root.dataset.locked && Date.now() - left > AWAY) lockNow();
  }
});
