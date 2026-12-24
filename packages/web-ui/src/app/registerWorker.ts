import { Workbox } from 'workbox-window'

let registration: Promise<ServiceWorkerRegistration | undefined> | undefined

export function prepareAppOffline() {
  if (registration || !window.isSecureContext || !('serviceWorker' in navigator) || !navigator.onLine) return
  const root = new URL(import.meta.env.BASE_URL, location.href)
  // Leave updates waiting until all game tabs close. Never reload a running battle.
  const worker = new Workbox(new URL('sw.js', root).href, { scope: root.pathname })
  // Registration can succeed before precaching fails during a network interruption.
  worker.addEventListener('redundant', () => {
    registration = undefined
  })
  registration = worker.register({ immediate: true }).catch(error => {
    registration = undefined
    console.warn('应用离线资源保存失败', error)
    return undefined
  })
}
