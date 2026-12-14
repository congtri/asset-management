# Asset Ledger

An offline-first personal net-worth tracker for Vietnam. Track cash, savings, stocks, gold and
property in VND, record the flows that explain each quarter, and keep encrypted backups you own.

No account and no analytics. Asset data lives in the browser's IndexedDB and in backup files you
choose. Small hosting functions proxy stock quotes; they do not receive asset records or backups.

![Asset Ledger](public/pwa-512x512.png)

## Features

- **One clear net worth.** Active assets grouped into cash, savings, stocks, gold, real estate and
  other. Archived assets are excluded.
- **Asset mix at a glance.** A circle (donut) chart shows how net worth is distributed across
  groups, with values and shares in the legend.
- **Assets with or without prices.** Enter a plain VND value, or track quantity, the buy price you
  paid and the current price for stocks and gold, with gain/loss per holding. Gold prices come live
  from the Vietnamese market feed vang.today; stock quotes use a same-origin hosting function with
  DNSE, Yahoo Finance and CafeF fallbacks. Failed live requests keep the current price unchanged.
- **Activity that explains change.** Income, expenses, interest paid, dividends, interest received
  and principal repaid. Principal repaid is memo-only and never changes net worth.
- **Quarterly reports.** Capture the current quarter from live data, or type past group totals by
  hand (no spreadsheet import). Each snapshot keeps its own group allocation.
- **Investment toolkit.** A pre-earnings simulator for sizing a trim, stress-testing post-earnings
  moves, scenario expected value, heatmaps, limit locks, T+ and reconciliation. Inputs stay on the
  device.
- **PDF reports.** Download the current quarter or the full history as a PDF with the allocation
  chart, net-worth bridge or snapshot history, activity totals and every holding with buy price,
  current price and gain/loss. The file is generated on this device in Vietnamese.
- **Net-worth bridge.** Splits the change into savings, dividends/interest and a valuation/other
  residual, so market moves do not look like savings.
- **Backups you control.** Download a JSON file or write directly into a chosen folder. Pinned
  copies are never pruned, the newest 30 regular copies are kept, and restoring over existing data
  writes a `pre-restore` safety copy first.
- **Optional Google Drive backups.** Connect a Google account to upload the same JSON backups into
  an app-owned Drive folder, then list, download, or restore them. The integration uses
  `drive.file`, keeps tokens in memory, and never deletes cloud files on disconnect.
- **Optional encryption.** AES-GCM 256 with a PBKDF2-SHA256 key (310,000 iterations). The password
  is never stored. Encrypted backups use the app's salt and an in-memory key.
- **Vietnamese interface.** The app is Vietnamese only; there is no language switch.
- **Installable PWA.** Works offline after the first load. Choose a light or dark theme, or follow
  the system setting; responsive desktop sidebar and mobile tab bar.

## Documentation

See [the project documentation](./docs/README.md) for architecture, interface design, and the
technology stack.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
```

Production build and local preview:

```bash
npm run build      # typecheck + production bundle + service worker
npm run preview
```

The app uses `HashRouter`, so the built `dist/` folder can be hosted from any static path without
server rewrite rules.

### Optional Google Drive setup

Google Drive backups are disabled until an OAuth client ID is present at build time:

```bash
VITE_GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
# Optional: VITE_GOOGLE_DRIVE_FOLDER_NAME=Asset Ledger
```

See [Google Drive setup](./docs/google-drive-setup.md) for the Google Cloud Console steps, OAuth
consent configuration, required origins, verification notes, and a manual test checklist. No
client secret, backend, or Service Account is used.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start Vite in development |
| `npm run build` | Typecheck and build the production PWA |
| `npm run preview` | Serve the production build |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm test` | Run the Vitest unit suite |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run e2e` | Playwright smoke tests (desktop + mobile viewports) |
| `npm run dev:cloudflare` | Build and run Pages Functions locally with Wrangler |
| `npm run deploy:cloudflare` | Build and deploy to Cloudflare Pages with Wrangler |
| `npm run dev:cloudflare:worker` | Build and run the Cloudflare Worker with static assets locally |
| `npm run deploy:cloudflare:worker` | Build and deploy the Cloudflare Worker with static assets |
| `npm run dev:netlify` | Run Vite and Netlify Functions together |
| `npm run deploy:netlify` | Build and deploy to Netlify production |
| `npm run icons` | Regenerate PNG icons and the favicon from the script |

### Playwright

```bash
npx playwright install chromium
npm run e2e
```

The test config builds the app and serves it on `127.0.0.1:4173`. It runs the same smoke flow in a
desktop Chrome viewport and a Pixel 5 mobile viewport.

## Deploy on Cloudflare Pages

The app and its `/api/stock` Pages Function can be deployed together:

- Build command: `npm run build`
- Build output directory: `dist`
- Set the build environment variable `NODE_VERSION` to `22`
- Keep the repository root as the project root so Cloudflare discovers `functions/api/stock.ts`

For a Git-connected Pages project, select **Workers & Pages → Create application → Pages →
Connect to Git**, then enter the build settings above. The Pages Function proxies stock quotes from
DNSE with Yahoo Finance and CafeF fallbacks; no API secret is required. The `_headers` file in
`public/` is copied into `dist/` and sets the service-worker and manifest headers.

To deploy from Wrangler, authenticate first and run:

```bash
npm run deploy:cloudflare
```

For local development with Pages Functions, run `npm run dev:cloudflare`. Wrangler may prompt you
to install its CLI the first time and asks for the Cloudflare project on first deployment. The app
stores user data in browser storage, so data on another domain or localhost does not move
automatically; export a backup before changing hosts, then restore it on the new site.

## Deploy on Cloudflare Workers

For a `workers.dev` deployment, `wrangler.jsonc` configures a Worker to serve the built `dist/`
assets and route `/api/stock` through the stock-price proxy. In Cloudflare Workers Builds, use the
repository root, `npm run build` as the build command, and `npx wrangler deploy` as the deploy
command. From a local checkout, run `npm run deploy:cloudflare:worker`. Use
`npm run dev:cloudflare:worker` to test the Worker locally.

The Worker and Pages share the same quote handler, so stock values stay on the hosting function
and asset data remains in browser storage.

## Deploy on Netlify

The repository includes `netlify.toml` and a Netlify Function:

- Build command: `npm run build`
- Publish directory: `dist`
- Node: 22
- Function: `netlify/functions/stock-price.ts`
- Public endpoint: `/api/stock?symbol=ASP` (redirected to the function)

Netlify reads these settings automatically. You need a free Netlify account; no credit card.
The function forwards stock symbols to DNSE, Yahoo Finance and CafeF — asset values and backups stay
in the browser.

The handler tries DNSE's chart endpoint first, then Yahoo Finance, then CafeF. Each upstream is
public and not a formal SLA. If all three fail, refresh reports an error and keeps the current asset
price unchanged.

The function never caches errors and retries each upstream once. The client retries once more.
When a symbol still fails, the toast names it and explains that the current price was kept.

### Option A: connect a Git repository

Push the project to GitHub/GitLab/Bitbucket, then **Add new site → Import an existing project** in
Netlify. Netlify uses `netlify.toml`, builds the PWA and deploys the function.

### Option B: deploy from the command line

```bash
npx netlify-cli login
npx netlify-cli init       # create/link the Netlify site
npm run build
npx netlify-cli deploy --prod --dir=dist
```

`netlify init` links the local folder to a site. The CLI uploads `dist/` and the function in
`netlify/functions/`.

### Local development with functions

`npm run dev` and `npm run preview` do not run Netlify Functions. Stock refresh then falls back to
live prices. To run the app and function together locally:

```bash
npx netlify-cli dev
```

This may ask you to link the site first. Gold prices still work directly with `npm run dev`,
because `vang.today` allows CORS.

### iPhone

After Netlify deploys, open the HTTPS URL in Safari, then **Share → Add to Home Screen**. The
`netlify.toml` headers and the `apple-mobile-web-app-*` meta tags make it launch standalone. No
Apple Developer account or App Store is involved.

## How the numbers work

Money is stored as whole VND integers. All display rounding goes through `roundVnd`.

### Net-worth bridge

For a snapshot period with a previous snapshot:

```
change               = current total − previous total
savings              = income − expenses − interest paid
dividends & interest = dividends + interest received
valuation & other    = change − savings − dividends & interest
```

`principal repaid` is shown as a memo item. Repaying loan principal moves debt and cash by the same
amount, so it does not change net worth.

The first recorded period has no previous total, so `change` and the residual are shown as `—`
rather than invented.

### Allocation shares

Shares are computed against **the selected period's own total**, not against the current live net
worth. This keeps historical allocations internally consistent even when today's assets have moved.

### Snapshots

- `captured` snapshots are built from active assets at capture time.
- `manual` snapshots accept a total per group for a past quarter (Reports → **Add past period**).
- Capturing a quarter that already has a snapshot asks before replacing it.

## Backups

Backup filenames:

```
asset-backup-YYYY-MM-DDTHHmmss.json
asset-backup-YYYY-MM-DDTHHmmss-<tag>.json
asset-backup-YYYY-MM-DDTHHmmss.enc.json
asset-backup-YYYY-MM-DDTHHmmss-<tag>.enc.json
```

Rules:

- A backup is never written from an empty database (cached quotes alone do not count as data).
- Pinned backups contain `-snapshot-` or `-pre-restore` and are never pruned.
- The newest 30 regular backups are kept in a folder; older regular copies are pruned after a new
  backup is written.
- Restoring into a non-empty database writes a pinned `-pre-restore` copy first.
- Restoring an encrypted backup adopts that backup's encryption (salt, iterations and verifier).
  After the reload, unlock with the backup password.
- Restoring a plain backup keeps the current encryption setting.
- **Delete unencrypted backups** removes every `*.json` backup in the folder that is not
  `*.enc.json`, including pinned copies. Use it after enabling encryption if old plain copies must
  not remain.

### Encryption details

- Key derivation: PBKDF2, SHA-256, 310,000 iterations, random 16-byte salt.
- Cipher: AES-GCM 256 with a random 12-byte IV per message.
- The derived `CryptoKey` is kept in memory only. Reloading the app locks it again.
- A small encrypted verifier lets the unlock screen reject a wrong password without touching data.
- There is no recovery path for a lost password.

### Folder backups

Direct folder writes use the File System Access API (`showDirectoryPicker`), available in
Chromium-based browsers. In other browsers the app downloads backup files instead. A stored folder
handle may need permission again after a browser restart; Settings offers **Reconnect**.

### Google Drive backups

Settings → **Cloud backup** can connect a Google account through Google Identity Services and
upload the same backup envelope produced for file or folder backups. The app creates and reuses:

```text
<ApplicationName>/
├── backups/
└── exports/
```

- The integration uses only the `drive.file` scope, so it sees and manages app-created files.
- Cloud files keep the existing `asset-backup-YYYY-MM-DDTHHmmss...json` naming, so the same
  validation and restore flow apply to local and remote copies.
- Access tokens live in memory; reloading may require a silent renewal or **Reconnect**.
- Remote backups show name, date, size, and encryption state. They can be downloaded, restored
  (through the same restore dialog and `pre-restore` safety copy), or deleted individually.
- Retention defaults to **Keep all**. Choosing a limit applies after the next upload and never
  removes pinned backups.
- **Disconnect** clears local auth and folder metadata but leaves every cloud file in Drive.
- Cloud operations require a network connection. Offline use of the ledger and local backups is
  unchanged, and a failed upload never changes local data or the last-backup timestamp.

Google Cloud configuration is required before the connect action works; follow
[Google Drive setup](./docs/google-drive-setup.md). Automated tests mock Google APIs and do not
replace a real OAuth connection check.

## Investment toolkit

The **Tools** page contains a pre-earnings position simulator, a stock trade journal, a portfolio
concentration and stress-test view, a goal-based portfolio planner, and a live gold price board. The
planner projects net worth toward a target with allocation sliders, three scenario presets and
explicit return, inflation and risk assumptions. The board converts buy/sell prices
for gold bars and rings to tael, chỉ, or grams and keeps the latest quotes available offline. The
simulator covers the current position, trim plan, post-earnings outcomes, costs, break-even,
sensitivity and chart, scenario expected value, heatmap, floor/ceiling locks with T+, and the
comparison and reconciliation tables. Its inputs are stored in `localStorage` under
`asset-ledger.preEarnings.v1`.

The trade journal records each buy or sell fill and updates the matching tracked stock holding. Buy
fees and taxes are included in weighted-average cost basis; sell fees and taxes are deducted when
calculating realized P&L. On confirmation, a sale can add net proceeds to the `Tiền bán cổ phiếu`
cash asset; a purchase can deduct its total cost from a chosen cash or savings asset, or use an
external source without changing assets. Cash movements are recorded with the fill and reversed
when the latest fill is undone. Existing holdings are the starting position, so do not re-enter
trades already reflected in their quantity and cost basis. A ticker must have no more than one
active tracked holding to synchronize fills safely. Stock sectors are entered manually and drive the
concentration view. Portfolio stress scenarios change stock values only and leave other assets and
liabilities unchanged. The latest fill for a ticker can be undone when the tracked quantity and cost
basis have not changed since that fill.

These tools are planning aids, not investment advice. Trade fills are included in version 3 and
newer backups; older version 1 and 2 backups restore with an empty trade journal.

## Prices

Gold prices are fetched from [`vang.today`](https://www.vang.today/api/prices), which publishes
Vietnamese shop prices in VND per tael (lượng). Refreshing prices:

- Lets you pick the gold type you hold, with Vietnamese labels: SJC gold bar, SJC ring, DOJI ring,
  DOJI Hanoi/HCM, PNJ, Bảo Tín, VN Gold and Viettin.
- Converts the per-tael price to the asset's unit (`chỉ`, `phân`, `gram`, `kg`, `oz`).
- Shows both market prices: **shop buy-in** (what you receive when you sell) and **shop sell-out**
  (what the shop charges). Gold value and gain/loss use the shop buy-in price.
- Keeps current prices unchanged and reports an error if a live feed is unreachable.

For gold, record the **total amount paid** (for example 124,930,000 for 8 chỉ) rather than a
per-unit price. The app derives the cost per chỉ and compares it with the current shop buy-in price,
so a purchase above the current buy-in shows a loss.

Stock prices use the same-origin `/api/stock` function. Netlify deploys
`netlify/functions/stock-price.ts`; Cloudflare Pages deploys `functions/api/stock.ts`. Both use the
shared handler in `src/server/stock-price.ts`, which tries DNSE, Yahoo Finance and CafeF in that
order, normalizes their response units to whole VND, and keeps the browser away from upstream
details. If every source is unavailable, refreshing reports an error and keeps current prices
unchanged.

Refreshing prices updates `quantity × unit price` for active stock and gold assets that have a
symbol.

## Data and privacy

- Data is stored locally in IndexedDB (`asset-ledger`).
- Language preference is stored in `localStorage`.
- The backup folder handle is stored in IndexedDB and only used for file operations.
- Google Drive connection metadata (account email, folder IDs, retention, timestamps) is stored in
  IndexedDB. OAuth access tokens are kept in memory only and are never persisted.
- Price refreshes contact `vang.today` for gold and the selected hosting platform's `/api/stock`
  function for stocks. Asset records and backups remain in browser storage; there is no analytics
  or tracking. PDF reports are created in the browser and never leave the device.
- When Google Drive backup is connected, backup files are sent to Google Drive only after an
  explicit user action. No other data leaves the device.
- Clearing browser site data deletes the local database. Keep backups somewhere else.
- The app is a personal record keeper, not financial advice.

## Project structure

```
src/
  components/     UI primitives, layout, forms, charts, icons, toasts
  db/             Dexie schema and data helpers
  domain/         Pure logic: money, periods, net worth, prices, crypto, backups
  i18n/           Vietnamese dictionary and translation provider
  lib/            Backup orchestration, folder access, downloads, error mapping
  pages/          Overview, Assets, Activity, Reports, Settings, Welcome, Unlock
  server/         Shared stock-price handler for hosting functions
  services/       Google Drive auth, API, folder and backup services
  store/          App settings, encryption key and unlock state
  styles.css      Design tokens, light/dark themes, responsive layout
functions/        Cloudflare Pages Function
tests/            Vitest unit and integration tests
e2e/              Playwright smoke tests
netlify/          Netlify Function adapter for stock prices
scripts/          PWA icon generator
public/           PWA icons, favicon, and shared hosting headers
```

### Tech stack

React 19, TypeScript (strict), Vite, Dexie 4, vite-plugin-pwa, Vitest, Playwright, and
`@fontsource` for IBM Plex Sans (tabular figures) and Be Vietnam Pro (text).

## Browser support

- Modern evergreen browsers with IndexedDB and Web Crypto.
- Folder backups: Chromium-based desktop browsers.
- Install from the browser menu for a standalone window; the service worker caches the app shell
  and fonts for offline use.

## Known limits

- Single-device local storage; there is no sync between devices. Move data with backup/restore.
- No Excel/CSV import. Past quarters are entered as per-group totals in Reports.
- Deterministic demo quotes exist only for development and tests; production refreshes never use
  them.
- Restoring or deleting data requires a page reload to re-lock encryption cleanly.

## License

Released under the MIT License. See [LICENSE](./LICENSE).

Third-party components and the bundled font licenses are listed in
[THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md).

## Disclaimer

Asset Ledger is a personal record-keeping tool, not financial, tax, or
investment advice. Use it at your own risk. Live stock and gold prices come from
third-party services and may be delayed, incomplete, or unavailable. Keep
independent backups of important data.
