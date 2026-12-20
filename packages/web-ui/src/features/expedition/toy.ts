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

await loadDeploymentConfig()
initI18n()
const app = createApp(ExpeditionPage)
const pinia = createPinia()
app.use(pinia)
app.use(installMediaPreload, pinia)
app.use(createRouter({ history: createWebHashHistory(), routes: [{ path: '/', component: ExpeditionPage }] }))
app.use(I18NextVue, { i18next })
app.mount('#app')

interface Toy {
  isSupport(ability: string): Promise<boolean>
  onContainerChange(
    listener: (state: { safeArea: Record<'top' | 'right' | 'bottom' | 'left', number> }) => void,
  ): () => void
}
const root = document.querySelector<HTMLElement>('#app')!

// A slow or unavailable platform script must never gate launch.
let stop: (() => void) | undefined
async function connect() {
  const toy = (window as Window & { toy?: Toy }).toy
  if (!toy || !(await toy.isSupport('onContainerChange'))) return
  stop = toy.onContainerChange(({ safeArea: area }) => {
    root.style.padding = [area.top, area.right, area.bottom, area.left].map(n => Math.max(0, n) + 'px').join(' ')
  })
}
const start = () => void connect().catch(() => {})
const sdk = document.querySelector('script[async]')
if ('toy' in window) start()
else sdk?.addEventListener('load', start, { once: true })
app.onUnmount(() => {
  sdk?.removeEventListener('load', start)
  stop?.()
})
