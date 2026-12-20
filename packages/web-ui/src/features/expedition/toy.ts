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
app.use(installMediaPreload, pinia)
app.use(createRouter({ history: createWebHashHistory(), routes: [{ path: '/', component: ExpeditionPage }] }))
app.use(I18NextVue, { i18next })
const container = createToyFullscreen()
app.provide(battleFullscreenKey, container.fullscreen)
app.mount('#app')

const root = document.querySelector<HTMLElement>('#app')!

// A slow or unavailable platform script must never gate launch.
let stop: (() => void) | undefined
async function connect() {
  const toy = (window as Window & { toy?: ToyContainer }).toy
  if (!toy || !(await toy.isSupport('onContainerChange'))) return
  stop = toy.onContainerChange(state => {
    container.update(state)
    const area = state.safeArea
    root.style.padding = [area.top, area.right, area.bottom, area.left].map(n => Math.max(0, n) + 'px').join(' ')
  })
  await container.connect(toy)
}
const start = () => void connect().catch(() => {})
const sdk = document.querySelector('script[src*="/toy/app/sdk/toy-sdk.js"]')
if ('toy' in window) start()
else sdk?.addEventListener('load', start, { once: true })
app.onUnmount(() => {
  sdk?.removeEventListener('load', start)
  stop?.()
})
