import { expect, it, vi } from 'vitest'
import { prepareAppOffline } from '../registerWorker'

const register = vi.hoisted(() => vi.fn().mockResolvedValue({}))
vi.mock('workbox-window', () => ({
  Workbox: class extends EventTarget {
    register = register
  },
}))

it('retries a failed installation on reconnect without duplicating an active registration', async () => {
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('navigator', { serviceWorker: {}, onLine: true })
  try {
    prepareAppOffline()
    await Promise.resolve()
    prepareAppOffline()
    expect(register).toHaveBeenCalledTimes(1)
    const worker = register.mock.contexts[0] as EventTarget
    worker.dispatchEvent(new Event('redundant'))
    prepareAppOffline()
    expect(register).toHaveBeenCalledTimes(2)
  } finally {
    vi.unstubAllGlobals()
  }
})
