# Google Drive backup setup

Google Drive backups are optional. The app remains fully usable without this integration, and
local data in IndexedDB stays the source of truth.

The integration is client-only:

- Google Identity Services (GIS) obtains a short-lived OAuth access token in the browser.
- Google Drive API v3 stores files in a folder created by the app.
- No backend, Cloudflare Worker, Service Account, or OAuth client secret is used.

## How it works

On first connection the app:

1. Opens the Google account chooser and asks for `https://www.googleapis.com/auth/drive.file`.
2. Looks for an existing app folder by the configured name.
3. Creates the folder tree only when it does not exist:

```text
Google Drive/
└── <ApplicationName>/
    ├── backups/
    └── exports/
```

4. Stores only the folder IDs, account email, timestamps, and retention setting in IndexedDB.

`drive.file` is deliberately narrow. The app can only see and manage files and folders it created
(the "app-created" subset of Drive). It does not scan or request access to unrelated Drive files.
Files and folders created outside this app cannot be listed or opened with this scope, which is why
the app creates its own folder instead of asking the user to pick one.

Access tokens are kept in memory only. Reloading the app requires a silent token renewal; if Google
requires interaction, Settings shows **Reconnect**. Disconnecting clears all local auth and
connection metadata but never deletes cloud files.

## Google Cloud Console setup

These steps are required once per deployment environment. They must be done by the project owner;
the source code contains only placeholders.

### 1. Create or select a Google Cloud project

1. Open <https://console.cloud.google.com/>.
2. Create a project (for example `asset-ledger`) or select an existing one.

### 2. Enable the Google Drive API

1. Go to **APIs & Services → Library**.
2. Search for **Google Drive API** and enable it.
3. Also enable **Google Identity Services** if it appears separately in the library.

### 3. Configure the OAuth consent screen

1. Go to **APIs & Services → OAuth consent screen**.
2. Choose **External** unless the app is only for a Google Workspace organisation.
3. Fill in the app name, support email, and developer contact email.
4. Add the scopes:
   - `https://www.googleapis.com/auth/drive.file` (Drive permission)
   - `openid`, `email` (only used to display the connected account)
5. While the app is in **Testing**, add every Google account that should be allowed to connect as a
   test user.
6. Publish the app when it is ready. `drive.file` is a sensitive scope, so Google may require an
   OAuth verification review before accounts outside your test users can connect. Plan for that
   review before public launch.

### 4. Create an OAuth client ID

1. Go to **APIs & Services → Credentials**.
2. Choose **Create credentials → OAuth client ID**.
3. Application type: **Web application**.
4. Add **Authorized JavaScript origins**:
   - `http://localhost:5173` (Vite development)
   - `http://127.0.0.1:4173` (local Playwright preview, optional)
   - Your production origin, for example `https://assets.example.com`
5. Do **not** add a client secret to this app. The GIS token flow does not use one, and a secret in
   frontend code is public.

Copy the **Client ID**. It looks like `1234567890-abc.apps.googleusercontent.com`.

## Configure the build

Add the client ID to the environment used by `npm run build` (and `npm run dev`):

```bash
VITE_GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
# Optional, defaults to "Asset Ledger"
VITE_GOOGLE_DRIVE_FOLDER_NAME=Asset Ledger
# Optional override; must keep the drive.file scope
VITE_GOOGLE_OAUTH_SCOPES=openid email https://www.googleapis.com/auth/drive.file
```

Use a local `.env.local` for development (ignored by git), or the hosting provider's build
environment settings. The repository includes `.env.example` with the same names.

After changing these values, rebuild and redeploy. Vite bakes them into the production bundle.

When `VITE_GOOGLE_CLIENT_ID` is missing, Settings shows a warning and the connect action stays
disabled. The rest of the app, including local backups, is unaffected.

## Verify a real connection

Automated tests use mocked Google responses and cannot prove that OAuth and Drive are configured
correctly. After setup:

1. Run `npm run dev` (or open the deployed HTTPS site).
2. Open **Settings → Cloud backup**.
3. Click **Connect Google Drive**, choose an account, and grant the requested permission.
4. Confirm Settings shows **Connected**, the account email, and the `Asset Ledger` storage folder.
5. Open <https://drive.google.com/> and confirm the folder was created once.
6. Click **Back up to Google Drive**, then **View backups** and confirm the file appears.
7. Download the file and restore it into a test database.
8. Reload the page and confirm a cloud action renews the token without a new popup, or offers
   **Reconnect** when Google requires interaction.
9. Disconnect and confirm the files remain in Drive.

## Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `Google Drive is not configured for this build.` | `VITE_GOOGLE_CLIENT_ID` was not present at build time. Rebuild. |
| `Google sign-in was cancelled.` | The popup was closed or consent was denied. |
| `Google Drive access expired. Reconnect Google Drive.` | Silent renewal failed; click **Reconnect**. |
| `Google Drive permission was denied.` | The Drive scope was not granted, or the token was revoked in the Google Account permissions page. |
| `The given origin is not allowed for the given client ID` | Add the exact origin (scheme, host, and port) to the OAuth client's authorized JavaScript origins. |
| Access blocked / unverified app | Add the account as a test user, or complete OAuth verification for the `drive.file` scope. |
| Popup does not open | Allow popups for the app origin. GIS uses a popup for consent. |
| `Google Drive rate limit reached` | Google throttled the request; wait briefly and retry. The client already retries transient failures. |
| Folder not visible in Drive | The app folder may have been deleted or moved. The next cloud action recreates it. |

## Security notes

- Never commit `.env.local`, client secrets, access tokens, or refresh tokens.
- Access tokens are held in memory and discarded on reload and disconnect.
- The app only lists, downloads, and deletes files that are directly inside its own `backups`
  folder and match the app backup filename format.
- Disconnect never deletes Drive files. Use Google Drive itself or the app's per-file delete action.
- Revoking app access from <https://myaccount.google.com/permissions> requires reconnecting before
  the next cloud operation.
