import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import {
  DEFAULT_ITERATIONS,
  checkVerifier,
  createVerifier,
  deriveKey,
  randomSalt,
} from '../domain/crypto'
import type { Settings } from '../domain/types'
import { ensureSettings, updateSettings as persistSettings } from '../db/db'

interface AppContextValue {
  ready: boolean
  settings: Settings | null
  overviewValuesHidden: boolean
  setOverviewValuesHidden: Dispatch<SetStateAction<boolean>>
  key: CryptoKey | null
  locked: boolean
  unlock: (password: string) => Promise<boolean>
  enableEncryption: (password: string) => Promise<void>
  disableEncryption: (password: string) => Promise<boolean>
  changePassword: (currentPassword: string, nextPassword: string) => Promise<boolean>
  saveSettings: (patch: Partial<Omit<Settings, 'id' | 'createdAt'>>) => Promise<void>
}

const AppContext = createContext<AppContextValue | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [ready, setReady] = useState(false)
  const [key, setKey] = useState<CryptoKey | null>(null)
  const [overviewValuesHidden, setOverviewValuesHidden] = useState(false)

  useEffect(() => {
    let cancelled = false
    ensureSettings()
      .then((value) => {
        if (!cancelled) {
          setSettings(value)
          setReady(true)
        }
      })
      .catch((error: unknown) => {
        console.error('Failed to open the database', error)
        if (!cancelled) setReady(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = settings?.themeMode ?? 'system'
  }, [settings?.themeMode])

  const saveSettings = useCallback(
    async (patch: Partial<Omit<Settings, 'id' | 'createdAt'>>) => {
      const next = await persistSettings(patch)
      setSettings(next)
    },
    [],
  )

  const unlock = useCallback(
    async (password: string) => {
      if (!settings?.encryption) return true
      const derived = await deriveKey(
        password,
        settings.encryption.salt,
        settings.encryption.iterations,
      )
      const ok = await checkVerifier(derived, settings.encryption.verifier)
      if (ok) setKey(derived)
      return ok
    },
    [settings],
  )

  const enableEncryption = useCallback(
    async (password: string) => {
      const salt = randomSalt()
      const derived = await deriveKey(password, salt, DEFAULT_ITERATIONS)
      const verifier = await createVerifier(derived)
      await saveSettings({
        encryption: { salt, iterations: DEFAULT_ITERATIONS, verifier },
      })
      setKey(derived)
    },
    [saveSettings],
  )

  const disableEncryption = useCallback(
    async (password: string) => {
      if (!settings?.encryption) return true
      const derived = await deriveKey(
        password,
        settings.encryption.salt,
        settings.encryption.iterations,
      )
      const ok = await checkVerifier(derived, settings.encryption.verifier)
      if (!ok) return false
      await saveSettings({ encryption: null })
      setKey(null)
      return true
    },
    [settings, saveSettings],
  )

  const changePassword = useCallback(
    async (currentPassword: string, nextPassword: string) => {
      if (!settings?.encryption) return false
      const current = await deriveKey(
        currentPassword,
        settings.encryption.salt,
        settings.encryption.iterations,
      )
      const ok = await checkVerifier(current, settings.encryption.verifier)
      if (!ok) return false
      const salt = randomSalt()
      const next = await deriveKey(nextPassword, salt, DEFAULT_ITERATIONS)
      const verifier = await createVerifier(next)
      await saveSettings({ encryption: { salt, iterations: DEFAULT_ITERATIONS, verifier } })
      setKey(next)
      return true
    },
    [settings, saveSettings],
  )

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      settings,
      overviewValuesHidden,
      setOverviewValuesHidden,
      key,
      locked: Boolean(settings?.encryption && !key),
      unlock,
      enableEncryption,
      disableEncryption,
      changePassword,
      saveSettings,
    }),
    [
      ready,
      settings,
      overviewValuesHidden,
      key,
      unlock,
      enableEncryption,
      disableEncryption,
      changePassword,
      saveSettings,
    ],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppContextValue {
  const value = useContext(AppContext)
  if (!value) throw new Error('useApp must be used inside AppProvider')
  return value
}
