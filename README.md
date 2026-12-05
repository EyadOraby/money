# Money

A personal money planner that installs like an app: what you have, what you owe, and when money comes in and goes out over the next year.

**Live:** https://eyadoraby.github.io/money/

- **Accounts, CDs and funds** grouped by bank or app, with the gain on what you put in.
- **CDs** pay interest on their schedule (monthly to yearly, or at the end) and return the principal on the end date.
- **Funds** are valued at the latest published price: AZ Gold, Beltone Sabayek, Horus, CI fixed income, or any of the Egyptian funds listed on [snduk.com](https://snduk.com/eg/page/mutual-funds-prices-today).
- **Income and costs** once, daily, weekly, monthly, every 3 months or yearly; **debts** with instalments and a payoff date.
- **Coming up:** a timetable of every payment in the next 30, 90 or 365 days, and a 12-month chart of money in, money out and cash in hand.

## Your figures stay on your device

Everything you enter is saved in the browser on that device (local storage) and is never sent anywhere. The site only downloads its own files and `prices.json`. To move to another phone or keep a copy, use **Backup → Save a backup file**, then **Open a backup file** on the other device.

## Install

- **Android:** open the link in Chrome, tap **Install app** (or menu ⋮ → **Add to home screen**). Long-press the icon for **Add a cost** and **Add income**.
- **Windows / Mac:** the install icon at the end of Chrome's or Edge's address bar.
- **iPhone:** Safari → Share → **Add to Home Screen**.

It works offline; prices refresh when you're online.

## Fund prices

`.github/workflows/site.yml` runs on every change to `main` and twice a day (06:17 and 18:17 Cairo time). It reads the price table on snduk.com (`scripts/fetch-prices.mjs`, parser in `scripts/snduk.mjs`), keeps the newer of the published and new price for each fund, builds the site with that `prices.json` and publishes it to the `gh-pages` branch, which GitHub Pages serves. If the page can't be read, the run warns and keeps the last prices; the app shows each price's date and flags prices more than 6 days old. `prices.json` in the repo is the starting point.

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

`test/browser.mjs` opens the built app in Chromium (install readiness, backup restore, reload, offline, shortcut, backup file); CI installs Playwright for it.

| Path | What it is |
| --- | --- |
| `index.html`, `css/app.css` | The page |
| `js/model.js` | Values, payment schedules, forecast, backup checks (no page code; shared with the tests and the price job) |
| `js/app.js` | Screens, form, saving, backup, install and update |
| `sw.js` | Offline cache; the build stamps its version from a hash of the app files |
| `manifest.webmanifest`, `icons/` | Install details and icons |
| `scripts/` | Build and the fund price job |
