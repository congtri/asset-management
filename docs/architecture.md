# Architecture

## Overview

Asset Ledger is an offline-first, client-rendered personal finance tracker and installable PWA.
The browser owns the application state and user data. There is no account service or application
database on the hosting platform. Hosting functions are used only to proxy stock-price requests.

```mermaid
flowchart TB
  subgraph Browser["Browser or installed PWA"]
    UI["React pages and components"]
    State["AppProvider<br/>settings, lock state, encryption key"]
    Domain["Domain modules<br/>money, net worth, periods, prices, backups"]
    DB["Dexie"]
    IDB[("IndexedDB<br/>assets, liabilities, activities, snapshots,<br/>quotes, trade fills, planner config, settings")]
    LS[("localStorage<br/>Pre-Earnings tool data")]
    Files["Browser file APIs<br/>backup folder or downloads"]
    SW["Service worker<br/>pre-cached app shell"]
  end

  subgraph Hosting["Hosting platform"]
    Netlify["Netlify Function adapter"]
    Pages["Cloudflare Pages Function"]
    Shared["Shared stock-price handler"]
  end

  DNSE["DNSE stock chart API"]
  Yahoo["Yahoo Finance chart API"]
  CafeF["CafeF price history API"]
  Gold["vang.today gold API"]

  UI --> State
  UI --> Domain
  UI --> DB --> IDB
  UI --> LS
  UI --> Files
  SW -. serves cached static assets .-> UI
  UI -->|"GET /api/stock?symbol=..."| Netlify
  UI -->|"GET /api/stock?symbol=..."| Pages
  Netlify --> Shared
  Pages --> Shared
  Shared --> DNSE
  Shared --> Yahoo
  Shared --> CafeF
  UI -->|"Gold quote request"| Gold
```

Only one hosting platform handles a request in a given deployment. Both provider-specific
adapters call the same handler, so the browser endpoint and response format remain the same.

## Application startup and navigation

`src/main.tsx` mounts the React application under `StrictMode`, `I18nProvider`, and `HashRouter`.
`AppProvider` initializes settings from IndexedDB. `AppGate` then chooses the startup screen:

1. Show a loading screen while settings are read.
2. Show an error screen if IndexedDB cannot be opened.
3. Show the unlock screen if encryption is enabled and no key is in memory.
4. Show onboarding until setup is complete.
5. Render the application shell and route content.

Routes are client-side hash routes: Overview (`/`), Assets, Activity, Reports, Tools, Pre-Earnings,
Trade Journal, Portfolio Risk, Portfolio Planner, Gold Prices, and Settings. The hash-based router
allows the static app to be hosted at the domain root without server-side route rewrites.

```mermaid
flowchart TD
  Start["Load index.html"] --> Init["Mount providers and HashRouter"]
  Init --> DB["Open IndexedDB and ensure settings"]
  DB --> Ready{"Database ready?"}
  Ready -->|"No"| Error["Storage error screen"]
  Ready -->|"Yes"| Locked{"Encryption enabled<br/>and key absent?"}
  Locked -->|"Yes"| Unlock["Unlock screen"]
  Locked -->|"No"| Onboard{"Onboarding complete?"}
  Unlock --> Onboard
  Onboard -->|"No"| Welcome["Welcome / onboarding"]
  Onboard -->|"Yes"| Shell["Layout and selected route"]
```

## Code boundaries

| Area | Responsibility |
| --- | --- |
| `src/pages/` | Route-level screens and page workflows |
| `src/components/` | Shared UI, forms, charts, dialogs, layout, and Pre-Earnings sections |
| `src/domain/` | Typed models and mostly pure calculations/validation for assets, money, periods, net worth, pricing, crypto, and backups |
| `src/db/` | Dexie schema, settings initialization, and persistence helpers |
| `src/store/` | React application context for readiness, settings, and lock/key state |
| `src/i18n/` | Vietnamese dictionary and the translation helper |
| `src/lib/` | Backup orchestration, file access, downloads, errors, and PDF support |
| `src/services/google-drive/` | Optional Google Drive integration: OAuth token lifecycle, Drive API v3 client, app-folder management, and remote backup operations |
| `src/server/` | Hosting-neutral stock-price proxy shared by both providers |
| `functions/api/` | Cloudflare Pages Function adapter for `/api/stock` |
| `netlify/functions/` | Netlify Function adapter for `/api/stock` |

Pages read live database values through Dexie and `dexie-react-hooks`. Domain modules perform
calculations such as balance-sheet totals, allocations, period flow summaries, and snapshot
bridges. Components render those results; they do not depend on a remote application API.

## Data model and persistence

The main database is IndexedDB, accessed through the `asset-ledger` Dexie database:

```mermaid
erDiagram
  ASSET {
    string id PK
    string name
    string group
    number value
    boolean archived
  }
  LIABILITY {
    string id PK
    string name
    string term
    number amount
  }
  ACTIVITY {
    string id PK
    string date
    string type
    number amount
    string assetId
  }
  SNAPSHOT {
    string id PK
    string period
    number total
    number liabilities
    string origin
  }
  QUOTE {
    string id PK
    string kind
    string symbol
    number market
    number buyBack
  }
  SETTINGS {
    string id PK
    string goldBasis
    boolean onboardingComplete
  }
  STORED_HANDLE {
    string id PK
  }
  INTEGRATION {
    string id PK
    string provider
    boolean connected
    string accountEmail
    string rootFolderId
    string backupFolderId
  }
```

Activities may optionally reference an asset; other relationships are intentionally lightweight and
are resolved in the client. Pre-Earnings tool data also uses `localStorage`.
The backup-folder handle is stored in IndexedDB where the browser supports the File System Access
API.

Google Drive connection metadata is stored in the `integrations` table. It contains no OAuth
tokens: access tokens exist in memory only and are renewed through Google Identity Services. Local
data remains the source of truth; cloud backup is an opt-in destination and never blocks startup.

Browser storage is scoped to an origin. Moving from localhost or another host to a new Cloudflare or
Netlify domain does not transfer data. Use the app's backup and restore workflow to move records.

## Price request flow

Stock requests use the same-origin route `/api/stock?symbol=...`. `src/server/stock-price.ts`
validates and normalizes the symbol, then tries DNSE, Yahoo Finance and CafeF in that order.
It converts each provider's unit to whole VND and returns a small JSON response. Transient errors
are retried; invalid symbols and complete upstream failures return explicit non-success responses.
The client reports an error and leaves the current asset prices unchanged.

Gold prices are requested by the browser directly from `vang.today`. They do not use the stock
proxy. Neither price flow sends the user's asset database or backups to the provider.

## PWA and hosting

`vite-plugin-pwa` generates the web manifest and Workbox service worker at build time. The app
registers that worker directly with `updateViaCache: "none"`, checks for updates on startup and
foreground resume, and prompts before activating a waiting worker. A build-generated service worker
identifier prevents repeated notifications for the same deployment. Workbox precaches the static
application shell, cleans obsolete application caches, and supports offline access to
already-cached app files. External price feeds still require network access; unavailable live
quotes are only applied when the live response is valid.

The displayed application version uses the package version as a normal semantic version. Update
the package version deliberately for releases; the build-generated service worker identifier
remains separate and is used only for update detection.

The build output is `dist/`. Netlify reads `netlify.toml` and the `netlify/functions/` adapter.
Cloudflare Pages discovers the root `functions/` directory. Both deploy the same static build and
serve the same browser-facing stock endpoint.
