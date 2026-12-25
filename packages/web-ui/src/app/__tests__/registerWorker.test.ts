import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { applyAppUpdate, applyAppUpdateAfterBattle, prepareAppOffline, subscribeToAppUpdate } from '../registerWorker'

const register = vi.hoisted(() => vi.fn().mockResolvedValue({}))
const workerInstances: EventTarget[] = []
vi.mock('workbox-window', () => ({
  Workbox: class extends EventTarget {
    register = register
    constructor() {
      super()
      workerInstances.push(this)
    }
  },
}))

beforeEach(() => {
  workerInstances.length = 0
  register.mockReset().mockResolvedValue({})
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('navigator', { serviceWorker: { controller: {} }, onLine: true })
  vi.stubGlobal('location', { href: 'https://example.test/', pathname: '/', reload: vi.fn() })
})

afterEach(() => {
  for (const worker of workerInstances) worker.dispatchEvent(new Event('redundant'))
  vi.unstubAllGlobals()
})

it('retries a failed installation without duplicating an active registration', async () => {
  register.mockRejectedValueOnce(new Error('offline'))
  prepareAppOffline()
  await Promise.resolve()
  prepareAppOffline()
  expect(register).toHaveBeenCalledTimes(2)
})

it('waits for the user to apply an update and reloads after it takes control', () => {
  const reload = vi.fn()
  vi.stubGlobal('location', { href: 'https://example.test/', pathname: '/', reload })
  let ready = false
  const unsubscribe = subscribeToAppUpdate(value => {
    ready = value
  })
  prepareAppOffline()
  const worker = workerInstances.at(-1)!
  const waitingWorker = { postMessage: vi.fn() }
  const waiting = Object.assign(new Event('waiting'), { sw: waitingWorker })
  worker.dispatchEvent(waiting)
  expect(ready).toBe(true)
  expect(waitingWorker.postMessage).not.toHaveBeenCalled()
  expect(applyAppUpdate()).toBe(true)
  expect(waitingWorker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
  worker.dispatchEvent(new Event('controlling'))
  expect(reload).toHaveBeenCalledOnce()
  unsubscribe()
})

it('does not reload on first install', () => {
  vi.stubGlobal('navigator', { serviceWorker: { controller: null }, onLine: true })
  const reload = vi.fn()
  vi.stubGlobal('location', { href: 'https://example.test/', pathname: '/', reload })
  prepareAppOffline()
  workerInstances.at(-1)!.dispatchEvent(new Event('controlling'))
  expect(reload).not.toHaveBeenCalled()
})

it('does not apply an update before the user requests it', () => {
  prepareAppOffline()
  const waitingWorker = { postMessage: vi.fn() }
  workerInstances.at(-1)!.dispatchEvent(Object.assign(new Event('waiting'), { sw: waitingWorker }))
  expect(waitingWorker.postMessage).not.toHaveBeenCalled()
})

it('defers a controller change from another tab until battle exit', () => {
  const reload = vi.fn()
  vi.stubGlobal('location', { href: 'https://example.test/battle', pathname: '/battle', reload })
  prepareAppOffline()
  workerInstances.at(-1)!.dispatchEvent(new Event('controlling'))
  expect(reload).not.toHaveBeenCalled()
  applyAppUpdateAfterBattle()
  expect(reload).toHaveBeenCalledOnce()
})
