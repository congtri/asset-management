import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildPwaBuildLabel,
  buildPwaUpdateId,
  dismissPwaUpdate,
  registerPwaUpdates,
  type PwaUpdate,
} from '../src/pwa'

function createRegistration(waiting?: ServiceWorker) {
  const listeners = new Map<string, Set<EventListener>>()
  const registration = {
    waiting,
    active: undefined as ServiceWorker | undefined,
    installing: undefined,
    update: vi.fn().mockResolvedValue(undefined),
    addEventListener: vi.fn((type: string, listener: EventListener) => {
      const current = listeners.get(type) ?? new Set()
      current.add(listener)
      listeners.set(type, current)
    }),
    removeEventListener: vi.fn((type: string, listener: EventListener) => {
      listeners.get(type)?.delete(listener)
    }),
  }
  return registration
}

function installBrowserMocks(registration: ReturnType<typeof createRegistration>) {
  const serviceWorkerListeners = new Map<string, Set<EventListener>>()
  const documentListeners = new Map<string, Set<EventListener>>()
  const serviceWorker = {
    register: vi.fn().mockResolvedValue(registration),
    addEventListener: vi.fn((type: string, listener: EventListener) => {
      const current = serviceWorkerListeners.get(type) ?? new Set()
      current.add(listener)
      serviceWorkerListeners.set(type, current)
    }),
    removeEventListener: vi.fn((type: string, listener: EventListener) => {
      serviceWorkerListeners.get(type)?.delete(listener)
    }),
  }
  const storage = new Map<string, string>()
  const localStorage = {
    getItem: vi.fn((key: string) => storage.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => storage.set(key, value)),
  }

  vi.stubGlobal('navigator', { serviceWorker })
  vi.stubGlobal('window', {
    localStorage,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
  })
  vi.stubGlobal('document', {
    visibilityState: 'visible',
    addEventListener: vi.fn((type: string, listener: EventListener) => {
      const current = documentListeners.get(type) ?? new Set()
      current.add(listener)
      documentListeners.set(type, current)
    }),
    removeEventListener: vi.fn((type: string, listener: EventListener) => {
      documentListeners.get(type)?.delete(listener)
    }),
  })
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: vi.fn().mockResolvedValue('generated-service-worker'),
    }),
  )

  return { serviceWorker, serviceWorkerListeners, documentListeners }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('PWA updates', () => {
  it('formats a four-character build label', () => {
    expect(buildPwaBuildLabel('abc')).toBe('0abc')
    expect(buildPwaBuildLabel('abcdef')).toBe('abcd')
  })

  it('creates build-generated IDs from service worker contents', () => {
    expect(buildPwaUpdateId('first-build')).not.toBe(buildPwaUpdateId('second-build'))
  })

  it('registers with updateViaCache none and checks for updates', async () => {
    const waiting = { postMessage: vi.fn() } as unknown as ServiceWorker
    const registration = createRegistration(waiting)
    const { serviceWorker } = installBrowserMocks(registration)
    let update: PwaUpdate | undefined

    registerPwaUpdates({
      onUpdateAvailable: (next) => {
        update = next
      },
      onError: vi.fn(),
    })

    await vi.waitFor(() => expect(update).toBeDefined())
    expect(update?.build).toBe(buildPwaBuildLabel(update?.id ?? ''))
    expect(serviceWorker.register).toHaveBeenCalledWith('/sw.js', {
      scope: '/',
      updateViaCache: 'none',
    })
    expect(registration.update).toHaveBeenCalled()
  })

  it('checks again when the app returns to the foreground', async () => {
    const waiting = { postMessage: vi.fn() } as unknown as ServiceWorker
    const registration = createRegistration(waiting)
    const { documentListeners } = installBrowserMocks(registration)

    registerPwaUpdates({
      onUpdateAvailable: vi.fn(),
      onError: vi.fn(),
    })

    await vi.waitFor(() => expect(registration.update).toHaveBeenCalledTimes(1))
    for (const listener of documentListeners.get('visibilitychange') ?? []) {
      listener(new Event('visibilitychange'))
    }
    await vi.waitFor(() => expect(registration.update).toHaveBeenCalledTimes(2))
  })

  it('does not notify repeatedly for the same service worker build', async () => {
    const waiting = { postMessage: vi.fn() } as unknown as ServiceWorker
    const registration = createRegistration(waiting)
    installBrowserMocks(registration)
    const onUpdateAvailable = vi.fn()
    let update: PwaUpdate | undefined

    const cleanupFirst = registerPwaUpdates({
      onUpdateAvailable: (next) => {
        update = next
        onUpdateAvailable(next)
      },
      onError: vi.fn(),
    })
    await vi.waitFor(() => expect(onUpdateAvailable).toHaveBeenCalledTimes(1))
    if (!update) throw new Error('Expected a PWA update')
    dismissPwaUpdate(update.id)
    cleanupFirst()

    registerPwaUpdates({
      onUpdateAvailable,
      onError: vi.fn(),
    })
    await vi.waitFor(() => expect(registration.update).toHaveBeenCalledTimes(2))
    expect(onUpdateAvailable).toHaveBeenCalledTimes(1)
  })

  it('activates a waiting worker before the page reloads', async () => {
    const waiting = { postMessage: vi.fn() } as unknown as ServiceWorker
    const registration = createRegistration(waiting)
    const { serviceWorker, serviceWorkerListeners } = installBrowserMocks(registration)
    let update: PwaUpdate | undefined

    registerPwaUpdates({
      onUpdateAvailable: (next) => {
        update = next
      },
      onError: vi.fn(),
    })

    await vi.waitFor(() => expect(update).toBeDefined())
    const activation = update?.activate()
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })

    for (const listener of serviceWorkerListeners.get('controllerchange') ?? []) {
      listener(new Event('controllerchange'))
    }
    await activation
    expect(serviceWorker.removeEventListener).toHaveBeenCalledWith(
      'controllerchange',
      expect.any(Function),
    )
  })

  it('treats an activated worker as ready when controllerchange is unavailable', async () => {
    const waiting = {
      state: 'activated',
      postMessage: vi.fn(),
    } as unknown as ServiceWorker
    const registration = createRegistration(waiting)
    registration.active = waiting
    installBrowserMocks(registration)
    let update: PwaUpdate | undefined

    registerPwaUpdates({
      onUpdateAvailable: (next) => {
        update = next
      },
      onError: vi.fn(),
    })

    await vi.waitFor(() => expect(update).toBeDefined())
    await update?.activate()
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
  })
})
