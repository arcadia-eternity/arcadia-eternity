import { Workbox } from 'workbox-window'

let registration: Promise<ServiceWorkerRegistration | undefined> | undefined
let waitingWorker: ServiceWorker | undefined
const updateReadyListeners = new Set<(ready: boolean) => void>()
let controllerChangedDuringBattle = false

function setWaitingWorker(worker?: ServiceWorker) {
  waitingWorker = worker
  for (const listener of updateReadyListeners) listener(!!worker)
}

export function subscribeToAppUpdate(listener: (ready: boolean) => void) {
  updateReadyListeners.add(listener)
  listener(!!waitingWorker)
  return () => updateReadyListeners.delete(listener)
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
  if (!waitingWorker) return false
  waitingWorker.postMessage({ type: 'SKIP_WAITING' })
  return true
}

export function applyAppUpdateAfterBattle() {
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
    if (window.location.pathname === '/battle') {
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
