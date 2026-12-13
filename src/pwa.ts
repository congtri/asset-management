const PWA_UPDATE_NOTIFIED_KEY = 'asset-app.pwa.last-notified'
const PWA_UPDATE_TIMEOUT_MS = 15_000

export interface PwaUpdate {
  id: string
  build: string
  activate: () => Promise<void>
}

interface PwaUpdateCallbacks {
  onUpdateAvailable: (update: PwaUpdate) => void
  onError: (error: unknown) => void
}

export function buildPwaUpdateId(source: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

export function buildPwaBuildLabel(id: string): string {
  return id.slice(0, 4).padStart(4, '0')
}

async function getPwaBuildId(): Promise<string> {
  const response = await fetch('/sw.js', {
    cache: 'no-store',
    headers: { 'Cache-Control': 'no-cache' },
  })
  if (!response.ok) {
    throw new Error(`Could not read the service worker: HTTP ${response.status}`)
  }
  return buildPwaUpdateId(await response.text())
}

function wasPwaUpdateNotified(id: string): boolean {
  return window.localStorage.getItem(PWA_UPDATE_NOTIFIED_KEY) === id
}

function markPwaUpdateNotified(id: string): void {
  window.localStorage.setItem(PWA_UPDATE_NOTIFIED_KEY, id)
}

export function dismissPwaUpdate(id: string): void {
  markPwaUpdateNotified(id)
}

function activateWaitingWorker(
  registration: ServiceWorkerRegistration,
  waiting: ServiceWorker,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let timeoutId: number | undefined
    let pollId: number | undefined

    const cleanup = () => {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange)
      if (timeoutId !== undefined) window.clearTimeout(timeoutId)
      if (pollId !== undefined) window.clearInterval(pollId)
    }

    const onControllerChange = () => {
      cleanup()
      resolve()
    }

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange)
    pollId = window.setInterval(() => {
      if (registration.active === waiting || waiting.state === 'activated') {
        cleanup()
        resolve()
      }
    }, 100)
    timeoutId = window.setTimeout(() => {
      cleanup()
      reject(new Error('The new service worker did not become ready in time.'))
    }, PWA_UPDATE_TIMEOUT_MS)

    try {
      waiting.postMessage({ type: 'SKIP_WAITING' })
    } catch (error) {
      cleanup()
      reject(error)
    }
  })
}

export function registerPwaUpdates(callbacks: PwaUpdateCallbacks): () => void {
  let disposed = false
  let registration: ServiceWorkerRegistration | undefined
  let updateCheckInFlight: Promise<void> | undefined
  let notificationInFlight: Promise<void> | undefined
  let notifiedId: string | undefined

  const onError = (error: unknown) => {
    if (!disposed) callbacks.onError(error)
  }

  const notifyWaitingWorker = async () => {
    if (disposed || !registration?.waiting) return

    if (notificationInFlight) {
      await notificationInFlight
      return
    }

    notificationInFlight = (async () => {
      try {
        const id = await getPwaBuildId()
        try {
          if (wasPwaUpdateNotified(id)) return
        } catch (error) {
          onError(error)
        }

        const currentRegistration = registration
        if (!currentRegistration) return
        const waiting = currentRegistration.waiting
        if (!waiting) return
        if (notifiedId === id) return
        notifiedId = id
        callbacks.onUpdateAvailable({
          id,
          build: buildPwaBuildLabel(id),
          activate: async () => {
            await activateWaitingWorker(currentRegistration, waiting)
            try {
              markPwaUpdateNotified(id)
            } catch (error) {
              onError(error)
            }
          },
        })
      } catch (error) {
        onError(error)
      }
    })()

    await notificationInFlight
    notificationInFlight = undefined
  }

  const checkForUpdates = () => {
    if (disposed || !registration || updateCheckInFlight) return

    updateCheckInFlight = registration
      .update()
      .then(() => notifyWaitingWorker())
      .catch(onError)
      .finally(() => {
        updateCheckInFlight = undefined
      })
  }

  const onUpdateFound = () => {
    const installing = registration?.installing
    if (!installing) return

    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed') void notifyWaitingWorker()
    })
  }

  const onForeground = () => {
    if (document.visibilityState === 'visible') checkForUpdates()
  }

  const onPageShow = () => checkForUpdates()

  const register = async () => {
    if (!('serviceWorker' in navigator)) {
      throw new Error('Service workers are not supported by this browser.')
    }

    registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    })
    registration.addEventListener('updatefound', onUpdateFound)

    await notifyWaitingWorker()
    checkForUpdates()
  }

  void register().catch(onError)

  document.addEventListener('visibilitychange', onForeground)
  window.addEventListener('pageshow', onPageShow)
  window.addEventListener('focus', checkForUpdates)

  return () => {
    disposed = true
    document.removeEventListener('visibilitychange', onForeground)
    window.removeEventListener('pageshow', onPageShow)
    window.removeEventListener('focus', checkForUpdates)
    registration?.removeEventListener('updatefound', onUpdateFound)
  }
}
