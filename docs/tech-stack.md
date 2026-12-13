# Tech stack and engineering notes

## Stack

| Technology | Role |
| --- | --- |
| React 19 | Component UI and application rendering |
| TypeScript 5 | Strict application, domain, and function code |
| Vite 8 | Development server and production bundler |
| React Router 7 (`HashRouter`) | Client-side navigation without host rewrite rules |
| Dexie 4 + `dexie-react-hooks` | IndexedDB schema, queries, and reactive UI updates |
| `vite-plugin-pwa` + Workbox | Web app manifest, service worker, precaching, and updates |
| Web Crypto API | PBKDF2 key derivation and AES-GCM encrypted backups |
| `pdf-lib` + `@pdf-lib/fontkit` | Client-generated PDF reports |
| Vitest | Unit and domain/service tests |
| Playwright | Desktop and mobile browser smoke tests |

The app has no hosted user-data API or server database. Netlify Functions and Cloudflare Pages
Functions proxy stock quotes from DNSE, Yahoo Finance and CafeF; both adapters call the same typed
implementation in `src/server/stock-price.ts`.

## Data and security boundaries

### Browser persistence

- Main records use the Dexie database `asset-ledger` in IndexedDB.
- Locale and Pre-Earnings tool state use `localStorage`.
- Browser data is isolated by origin and is not synchronized between devices.
- JSON backup and restore are the supported way to move user records between origins/devices.

### Encryption

The optional password flow derives a non-exportable AES-256-GCM key from a password using PBKDF2
with SHA-256 and 310,000 iterations. Random salts and 96-bit IVs are generated with Web Crypto.
The app stores a verifier and KDF settings, not the password. Encrypted backup envelopes carry the
KDF/cipher metadata needed for restore.

**Important boundary:** this feature encrypts backup files and gates the app UI; it does not encrypt
the IndexedDB records themselves. Anyone with access to the browser profile/devtools may still
inspect local database data. This should not be described as server-side encryption or as a secure
user account boundary.

### Backups

Backups use a versioned JSON envelope. Restore validates the envelope and records before replacing
data. If the database is non-empty, the restore workflow creates a safety copy first. Folder-based
backup uses the File System Access API where available; otherwise the app downloads a file. Regular
folder backups are pruned to the newest 30, while pinned backups are retained.

## Pricing and runtime behavior

1. The browser requests `/api/stock?symbol=...`.
2. The hosting platform routes it to its function adapter.
3. The shared handler validates the symbol, calls DNSE, Yahoo Finance and CafeF in sequence,
   retries transient failures, and normalizes the quote to whole VND.
4. The client validates the response and persists the resulting quote in IndexedDB.
5. If every source fails, the app reports the error and keeps the current asset price.

Gold prices are fetched directly from `https://www.vang.today/api/prices`. This call is subject to
the external service's availability and browser CORS policy. Both live price sources are optional
to the core ledger.

## Build and deployment

```bash
npm run build
npm test
npm run e2e
```

`npm run build` runs strict TypeScript checking before generating `dist/`, the manifest, and service
worker. The Cloudflare and Netlify deployment commands are:

```bash
npm run dev:cloudflare
npm run deploy:cloudflare
npm run dev:netlify
npm run deploy:netlify
```

Both platforms use Node 22 for builds, publish `dist/`, and expose `/api/stock`. Cloudflare Pages
discovers `functions/api/stock.ts`; Netlify uses the function directory configured in
`netlify.toml`. The shared `public/_headers` file sets service-worker revalidation and the manifest
content type. See [the README deployment guide](../README.md#deploy-on-cloudflare-pages) for setup.

## Testing strategy

- Domain tests cover period arithmetic, money formatting, balance-sheet calculations, backup
  validation/encryption, and price parsing.
- `tests/stock-handler.test.ts` checks the shared stock handler and that Cloudflare and Netlify
  adapters return the same contract.
- Playwright smoke tests exercise complete user workflows at desktop and mobile viewport sizes.

## Useful implementation locations

- [Application shell and routes](../src/App.tsx)
- [Database schema and helpers](../src/db/db.ts)
- [Core financial calculations](../src/domain/netWorth.ts)
- [Backup and encryption implementation](../src/domain/backup.ts)
- [Cloudflare Pages adapter](../functions/api/stock.ts)
- [Netlify adapter](../netlify/functions/stock-price.ts)
- [Shared stock-price handler](../src/server/stock-price.ts)
