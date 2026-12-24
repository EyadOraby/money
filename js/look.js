// Runs before the first paint (a plain script in the page's head), so the app never opens in the
// wrong colours or direction. Light or dark and Arabic or English follow the device until the user
// picks one; the choice has its own key, apart from the figures ('money-v1') and never in a backup.
(() => {
  const KEY = 'money-look-v1';
  const root = document.documentElement;
  const dark = matchMedia('(prefers-color-scheme: dark)');
  const read = () => {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || 'null');
      return v && typeof v === 'object' ? v : {};
    } catch {
      return {};
    }
  };
  let choice = read();
  const theme = () => (['light', 'dark'].includes(choice.theme) ? choice.theme : dark.matches ? 'dark' : 'light');
  const lang = () => {
    if (['ar', 'en'].includes(choice.lang)) return choice.lang;
    const known = (navigator.languages || [navigator.language]).map((l) => String(l).slice(0, 2).toLowerCase()).find((l) => l === 'ar' || l === 'en');
    return known || 'en';
  };
  function apply() {
    const was = root.lang + root.dataset.theme;
    root.lang = lang();
    root.dir = root.lang === 'ar' ? 'rtl' : 'ltr';
    root.dataset.theme = theme();
    // The phone's status bar takes the page's colour.
    const bar = document.querySelector('meta[name="theme-color"]');
    if (bar) bar.content = root.dataset.theme === 'dark' ? '#0f0f12' : '#f3f4f7';
    if (was !== root.lang + root.dataset.theme) dispatchEvent(new Event('lookchange'));
  }
  window.look = {
    get choice() {
      return { theme: choice.theme || 'auto', lang: choice.lang || 'auto' };
    },
    // set({ theme: 'dark' }), set({ lang: 'auto' }). Works for this visit even if storage is blocked.
    set(patch) {
      choice = { ...choice, ...patch };
      for (const k of Object.keys(choice)) if (choice[k] === 'auto') delete choice[k];
      try {
        localStorage.setItem(KEY, JSON.stringify(choice));
      } catch {}
      apply();
    },
  };
  dark.addEventListener('change', apply);
  addEventListener('languagechange', apply);
  addEventListener('storage', (e) => {
    if (e.key !== KEY && e.key !== null) return;
    choice = read();
    apply();
  });
  apply();
  // A code is set (js/lock.js): nothing is shown until it's typed.
  try {
    if (localStorage.getItem('money-lock-v1')) root.dataset.locked = '1';
  } catch {}
})();
