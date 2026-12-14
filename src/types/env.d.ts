interface ImportMetaEnv {
  /** Google OAuth 2.0 Web client ID used by Google Identity Services. */
  readonly VITE_GOOGLE_CLIENT_ID?: string
  /** Name of the app-owned Google Drive folder. Defaults to "Asset Ledger". */
  readonly VITE_GOOGLE_DRIVE_FOLDER_NAME?: string
  /** Optional space-separated OAuth scopes override. */
  readonly VITE_GOOGLE_OAUTH_SCOPES?: string
}
