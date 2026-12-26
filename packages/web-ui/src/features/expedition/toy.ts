import '@/bootstrap/abortSignal'
import { installDiagnostics } from '@/services/diagnostics'
import { installMediaPreload } from '@/app/mediaPreload'
import { loadDeploymentConfig } from '@/bootstrap/deployment'
import { createApp } from 'vue'
import { createWebHashHistory, createRouter } from 'vue-router'
import { createPinia } from 'pinia'
import I18NextVue from 'i18next-vue'
import i18next from 'i18next'
import { initI18n } from '@/i18n/i18n'
import ExpeditionPage from './ExpeditionPage.vue'
import './toy.css'
import { battleFullscreenKey } from '@/composition/battle/useBattleViewport'
import { createToyFullscreen, type ToyContainer } from './toyFullscreen'

await loadDeploymentConfig()
initI18n()
const app = createApp(ExpeditionPage)
const pinia = createPinia()
app.use(pinia)
app.use(installDiagnostics)
app.use(installMediaPreload, pinia)
app.use(createRouter({ history: createWebHashHistory(), routes: [{ path: '/', component: ExpeditionPage }] }))
app.use(I18NextVue, { i18next })
// The publisher draws phone chrome in a web iframe without the App container API.
const query = new URLSearchParams(location.search)
const mobilePreview = query.get('preview') === '1' && query.get('mobile') === '1'
if (mobilePreview || /BiliApp|BiliHarmony/i.test(navigator.userAgent)) {
  document.documentElement.classList.add('toy-phone')
}
const container = createToyFullscreen(area => {
  if (mobilePreview) return
  for (const [side, value] of Object.entries(area)) {
    document.documentElement.style.setProperty(`--toy-${side}`, `${Math.max(0, value)}px`)
  }
})
app.provide(battleFullscreenKey, container.fullscreen)
app.mount('#app')

// A slow or unavailable platform script must never gate launch.
let stop: (() => void) | undefined
async function connect() {
  const toy = (window as Window & { toy?: ToyContainer }).toy
  if (!toy) return
  if (await toy.isSupport('onContainerChange')) stop = toy.onContainerChange(container.update)
  await container.connect(toy)
}
const start = () => void connect().catch(() => {})
const sdk = document.querySelector('script[src*="/toy-sdk.js"]')
if ('toy' in window) start()
else sdk?.addEventListener('load', start, { once: true })
app.onUnmount(() => {
  sdk?.removeEventListener('load', start)
  stop?.()
})
