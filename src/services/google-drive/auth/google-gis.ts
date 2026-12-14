export interface GoogleTokenResponse {
  access_token?: string
  expires_in?: number
  scope?: string
  token_type?: string
  error?: string
  error_description?: string
  error_uri?: string
}

export interface GoogleTokenError {
  type?: string
  message?: string
}

export interface GoogleTokenClientConfig {
  client_id: string
  scope: string
  callback: (response: GoogleTokenResponse) => void
  error_callback?: (error: GoogleTokenError) => void
}

export interface GoogleTokenClient {
  requestAccessToken: (overrides?: { prompt?: string }) => void
}

export interface GoogleOAuth2 {
  initTokenClient: (config: GoogleTokenClientConfig) => GoogleTokenClient
  revoke?: (accessToken: string, done?: () => void) => void
}

export interface GoogleIdentityServices {
  accounts?: {
    oauth2?: GoogleOAuth2
  }
}

declare global {
  interface Window {
    google?: GoogleIdentityServices
  }
}
