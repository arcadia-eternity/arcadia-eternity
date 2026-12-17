import { createApp } from 'vue'
import ExpeditionApp from '@arcadia-eternity/expedition-ui'
import { browserHost } from '../../web-ui/src/features/expedition/browser'

interface Toy {
  isSupport(ability: string): Promise<boolean>
  onContainerChange(
    listener: (state: { safeArea: Record<'top' | 'right' | 'bottom' | 'left', number> }) => void,
  ): () => void
}
const root = document.querySelector<HTMLElement>('#app')!
const app = createApp(ExpeditionApp, { host: browserHost })
app.mount(root)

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
