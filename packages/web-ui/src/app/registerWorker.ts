import { Workbox } from 'workbox-window'

let registration: Promise<ServiceWorkerRegistration | undefined> | undefined
let waitingWorker: ServiceWorker | undefined
type UpdateListener = (ready: boolean, deferred: boolean) => void
const updateReadyListeners = new Set<UpdateListener>()
const updateHolds = new Set<symbol>()
let controllerChangedDuringBattle = false

function notifyUpdateReady(listeners: Iterable<UpdateListener> = updateReadyListeners) {
  const deferred = updateHolds.size > 0
  for (const listener of listeners) listener(!!waitingWorker && !deferred, deferred)
}

function setWaitingWorker(worker?: ServiceWorker) {
  waitingWorker = worker
  notifyUpdateReady()
}

export function subscribeToAppUpdate(listener: UpdateListener) {
  updateReadyListeners.add(listener)
  notifyUpdateReady([listener])
  return () => updateReadyListeners.delete(listener)
}

const onBattleRoute = () => /^\/battle\/?$/.test(window.location.pathname)

/** Embedded battles stay on their parent route, including while their result is being saved. */
export function deferAppUpdate() {
  const hold = Symbol()
  updateHolds.add(hold)
  notifyUpdateReady()
  return () => {
    if (!updateHolds.delete(hold) || updateHolds.size) return
    if (controllerChangedDuringBattle && !onBattleRoute()) applyAppUpdateAfterBattle()
    else notifyUpdateReady()
  }
}

export async function checkAppUpdate() {
  const current = await registration
  if (!current || !navigator.serviceWorker.controller) return 'reload'
  if (!current.waiting && !current.installing) await current.update()
  const installing = current.installing
  if (installing?.state === 'installing') {
    await new Promise<void>(resolve => installing.addEventListener('statechange', () => resolve(), { once: true }))
  }
  if (current.waiting) {
    setWaitingWorker(current.waiting)
    return 'ready'
  }
  if (installing?.state === 'redundant') throw new Error('更新下载失败')
  return 'current'
}

export function applyAppUpdate() {
  if (!waitingWorker || updateHolds.size) return false
  waitingWorker.postMessage({ type: 'SKIP_WAITING' })
  return true
}

export function applyAppUpdateAfterBattle() {
  if (updateHolds.size) return
  if (controllerChangedDuringBattle) {
    controllerChangedDuringBattle = false
    window.location.reload()
    return
  }
  applyAppUpdate()
}

export function prepareAppOffline() {
  if (registration || !window.isSecureContext || !('serviceWorker' in navigator) || !navigator.onLine) return
  const root = new URL(import.meta.env.BASE_URL, location.href)
  let hadController = Boolean(navigator.serviceWorker.controller)
  const worker = new Workbox(new URL('sw.js', root).href, { scope: root.pathname, updateViaCache: 'none' })
  worker.addEventListener('waiting', event => {
    setWaitingWorker(event.sw as ServiceWorker)
  })
  worker.addEventListener('controlling', () => {
    setWaitingWorker()
    if (!hadController) {
      hadController = true
      return
    }
    if (updateHolds.size || onBattleRoute()) {
      controllerChangedDuringBattle = true
      return
    }
    window.location.reload()
  })
  worker.addEventListener('redundant', event => {
    if (event.sw && event.sw !== waitingWorker) return
    setWaitingWorker()
    registration = undefined
  })
  registration = worker.register({ immediate: true }).catch(error => {
    registration = undefined
    console.warn('应用离线资源保存失败', error)
    return undefined
  })
}
