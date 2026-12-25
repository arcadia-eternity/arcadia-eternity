import { Workbox } from 'workbox-window'

let registration: Promise<ServiceWorkerRegistration | undefined> | undefined
let waitingWorker: ServiceWorker | undefined
const updateReadyListeners = new Set<(ready: boolean) => void>()
let updateReady = false
let controllerChangedDuringBattle = false

function setUpdateReady(ready: boolean) {
  updateReady = ready
  for (const listener of updateReadyListeners) listener(ready)
}

export function subscribeToAppUpdate(listener: (ready: boolean) => void) {
  updateReadyListeners.add(listener)
  listener(updateReady)
  return () => updateReadyListeners.delete(listener)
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
  const hadController = Boolean(navigator.serviceWorker.controller)
  const worker = new Workbox(new URL('sw.js', root).href, { scope: root.pathname })
  worker.addEventListener('waiting', event => {
    waitingWorker = event.sw as ServiceWorker
    setUpdateReady(true)
  })
  worker.addEventListener('controlling', () => {
    if (!hadController) return
    if (window.location.pathname === '/battle') {
      controllerChangedDuringBattle = true
      return
    }
    window.location.reload()
  })
  worker.addEventListener('redundant', () => {
    registration = undefined
  })
  registration = worker.register({ immediate: true }).catch(error => {
    registration = undefined
    console.warn('应用离线资源保存失败', error)
    return undefined
  })
}
