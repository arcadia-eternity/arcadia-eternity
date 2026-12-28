import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  applyAppUpdate,
  applyAppUpdateAfterBattle,
  checkAppUpdate,
  deferAppUpdate,
  prepareAppOffline,
  subscribeToAppUpdate,
} from '../registerWorker'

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

it('skips only the first install and reloads after a later update in the same tab', () => {
  vi.stubGlobal('navigator', { serviceWorker: { controller: null }, onLine: true })
  const reload = vi.fn()
  vi.stubGlobal('location', { href: 'https://example.test/', pathname: '/', reload })
  prepareAppOffline()
  workerInstances.at(-1)!.dispatchEvent(new Event('controlling'))
  expect(reload).not.toHaveBeenCalled()
  workerInstances.at(-1)!.dispatchEvent(new Event('controlling'))
  expect(reload).toHaveBeenCalledOnce()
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

it('keeps an embedded battle and pending save alive when another tab applies the update', () => {
  const reload = vi.fn()
  vi.stubGlobal('location', { href: 'https://example.test/expedition', pathname: '/expedition', reload })
  prepareAppOffline()
  const worker = workerInstances.at(-1)!
  const finishBattle = deferAppUpdate()
  worker.dispatchEvent(new Event('controlling'))
  const finishWrite = deferAppUpdate()
  finishBattle()
  applyAppUpdateAfterBattle()
  worker.dispatchEvent(new Event('controlling'))
  expect(reload).not.toHaveBeenCalled()
  finishWrite()
  finishWrite()
  finishBattle()
  expect(reload).toHaveBeenCalledOnce()
})

it('hides an update throughout an encounter and offers it again after settlement without auto-applying', () => {
  prepareAppOffline()
  const worker = workerInstances.at(-1)!
  const sw = { postMessage: vi.fn() }
  const ready = vi.fn()
  const unsubscribe = subscribeToAppUpdate(ready)
  worker.dispatchEvent(Object.assign(new Event('waiting'), { sw }))
  expect(ready).toHaveBeenLastCalledWith(true, false)
  const finish = deferAppUpdate()
  expect(ready).toHaveBeenLastCalledWith(false, true)
  worker.dispatchEvent(Object.assign(new Event('waiting'), { sw }))
  expect(ready).toHaveBeenLastCalledWith(false, true)
  expect(applyAppUpdate()).toBe(false)
  finish()
  expect(ready).toHaveBeenLastCalledWith(true, false)
  expect(sw.postMessage).not.toHaveBeenCalled()
  expect(applyAppUpdate()).toBe(true)
  unsubscribe()
})

it('checks an active PWA again on protocol mismatch and waits for consent before refreshing', async () => {
  const next = { postMessage: vi.fn() }
  const active = { waiting: null as typeof next | null, update: vi.fn() }
  active.update.mockImplementation(async () => {
    active.waiting = next
  })
  register.mockResolvedValueOnce(active)
  prepareAppOffline()
  expect(await checkAppUpdate()).toBe('ready')
  expect(await checkAppUpdate()).toBe('ready')
  expect(active.update).toHaveBeenCalledOnce()
  expect(next.postMessage).not.toHaveBeenCalled()
  expect(applyAppUpdate()).toBe(true)
  expect(next.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
})

it('does not promise an update if the host still serves the installed build', async () => {
  register.mockResolvedValueOnce({ update: vi.fn() })
  prepareAppOffline()
  expect(await checkAppUpdate()).toBe('current')
  expect(applyAppUpdate()).toBe(false)
})
