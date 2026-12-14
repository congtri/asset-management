import type { GoogleDriveConfigRecord } from '../../../domain/types'
import {
  clearGoogleDriveConfig,
  loadGoogleDriveConfig,
  saveGoogleDriveConfig,
} from '../../../db/db'

export interface GoogleDriveConfigStore {
  load: () => Promise<GoogleDriveConfigRecord | null>
  save: (config: GoogleDriveConfigRecord) => Promise<GoogleDriveConfigRecord>
  clear: () => Promise<void>
}

/** Persists only non-sensitive metadata; access tokens never reach storage. */
export const driveConfigStore: GoogleDriveConfigStore = {
  load: () => loadGoogleDriveConfig(),
  save: (config) => saveGoogleDriveConfig(config),
  clear: () => clearGoogleDriveConfig(),
}
