# Money

A personal money planner that installs like an app: what you have, what you owe, and when money comes in and goes out over the next year.

**Live:** https://eyadoraby.github.io/money/

- **Home:** net worth after debts, gain on investments, what's left each month, cards for CDs, funds, cash and debts, the next payments, and a 12-month chart: tap a month to see its payments.
- **CDs in a few taps:** pick the bank, then the certificate (NBE and Banque Misr products come with their current rates, term and payout), type the amount, confirm. Or type the whole CD in one line: `NBE 500k 18.75% monthly 3y 1/3/2026`. Rates that step down each year (Ibn Misr) and daily payouts (Yomaty) are supported; "Add another like this" repeats a CD with a new amount.
- **Funds** are valued at the latest published price: AZ Gold, Beltone Sabayek, Horus, CI fixed income, or any Egyptian fund on [snduk.com](https://snduk.com/eg/page/mutual-funds-prices-today).
- **Income and costs** picked from common names, once, daily, weekly, monthly, every 3 months or yearly; **debts** with instalments and a payoff date. Amounts accept shorthand (`25k`, `1.2m`).
- **Coming up:** every payment in the next 30 days, 3 months or a year, by month.
- **Holdings** by bank or app; tap any row to see its details, update a balance or units in one step, edit or delete.
- Dark, with an eye button that hides amounts.

## Your figures stay on your device

Everything you enter is saved in the browser on that device (local storage) and is never sent anywhere. The site only downloads its own files and `prices.json`. To move to another phone or keep a copy, use **Backup → Save a backup file**, then **Open a backup file** on the other device.

## Install

- **Android:** open the link in Chrome, tap **Install app** (or menu ⋮ → **Add to home screen**). Long-press the icon for **Add a CD**, **Add a cost** and **Add income**.
- **Windows / Mac:** the install icon at the end of Chrome's or Edge's address bar.
- **iPhone:** Safari → Share → **Add to Home Screen**.

It works offline; prices refresh when you're online.

## Fund prices

`.github/workflows/site.yml` runs on every change to `main` and every 3 hours from 06:43 to 21:43 Cairo time (GitHub can skip a scheduled run, so there are several slots; a run with nothing new publishes nothing). It reads the price table on snduk.com (`scripts/fetch-prices.mjs`, parser in `scripts/snduk.mjs`), keeps the newer of the published and new price for each fund, builds the site with that `prices.json` and publishes it to the `gh-pages` branch, which GitHub Pages serves. If the page can't be read, the run warns and keeps the last prices; the app shows each price's date and flags prices more than 6 days old. `prices.json` in the repo is the starting point.

GitHub pauses scheduled workflows after 60 days without commits; re-enable **Site** under Actions if prices stop updating.

## Development

No dependencies. Node 22 or later.

```sh
npm test               # model and price parser (node:test)
npm run check          # syntax check
npm run build          # _site/ as GitHub Pages serves it
npm run prices         # fetch today's prices into build/prices.json
npm run serve          # build, then serve _site on http://localhost:8080
```

`test/browser.mjs` opens the built app in Chromium (install readiness, backup restore, reload, offline, shortcut, adding CDs step by step and in one line, backup file); CI installs Playwright for it.

CD rates in `js/catalog.js` are for new certificates as reported in December 2026; update them when the banks change rates.

| Path | What it is |
| --- | --- |
| `index.html`, `css/app.css` | The page |
| `js/model.js` | Values, payment schedules (including stepped and daily CDs), forecast, backup checks (no page code; shared with the tests and the price job) |
| `js/catalog.js` | Banks, their CDs with rates, common income and cost names |
| `js/parse.js` | Amount shorthand, dates and the one-line CD |
| `js/app.js` | Screens, the CD steps, forms, saving, backup, install and update |
| `sw.js` | Offline cache; the build stamps its version from a hash of the app files |
| `manifest.webmanifest`, `icons/` | Install details and icons |
| `scripts/` | Build and the fund price job |
