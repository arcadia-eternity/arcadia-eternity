import { createApp, type Component } from 'vue'
import { createPinia } from 'pinia'
import { createPersistedState } from 'pinia-plugin-persistedstate'
import I18NextVue from 'i18next-vue'

import App from './App.vue'
import { installDiagnostics } from '@/services/diagnostics'
import { installMediaPreload } from './app/mediaPreload'
import router from './router'
import { initI18n } from './i18n/i18n'
import i18next from 'i18next'
import { useAuthStore } from './stores/auth'
import { usePrivateRoomStore } from './stores/privateRoom'
import { prepareSwfEntry } from './services/swf/assets'
import { isDesktop, isStaticMode } from './utils/env'
import { localDataStorage } from './services/localStorage'
import { initializeProfile } from './services/profile'
import { isManagementWindow } from './bootstrap/deployment'

async function bootstrap() {
  if (isStaticMode) await prepareSwfEntry()

  if (!window.arcadiaAuthorPreview && !isManagementWindow()) await initializeProfile()

  let shell: Component = App
  if (import.meta.env.VITE_BROWSER_ONLY !== '1') {
    if (window.arcadiaAuthorPreview) shell = (await import('./features/authoring/AuthorPreviewShell.vue')).default
    else if (isManagementWindow()) shell = (await import('./features/management/ManagementWindow.vue')).default
  }
  const app = createApp(shell)
  const pinia = createPinia()
  initI18n()
  pinia.use(createPersistedState({ storage: localDataStorage }))

  app.use(pinia)
  app.use(installDiagnostics)
  if (!isManagementWindow()) app.use(installMediaPreload, pinia, router)
  app.use(router)
  app.use(I18NextVue, { i18next })

  if (import.meta.env.DEV || import.meta.env.MODE === 'test') {
    ;(
      window as typeof window & {
        __APP_DEBUG__?: {
          pinia: typeof pinia
          stores: {
            auth: () => ReturnType<typeof useAuthStore>
            privateRoom: () => ReturnType<typeof usePrivateRoomStore>
          }
          createPrivateRoom: (config: {
            ruleSetId?: string
            battleMode?: 'server' | 'p2p'
            isPrivate?: boolean
            password?: string
            p2pTransport?: 'auto' | 'webrtc' | 'relay'
          }) => Promise<string>
        }
      }
    ).__APP_DEBUG__ = {
      pinia,
      stores: {
        auth: () => useAuthStore(),
        privateRoom: () => usePrivateRoomStore(),
      },
      createPrivateRoom: async config => usePrivateRoomStore().createRoom(config),
    }
  }

  app.mount('#app')
  if (isManagementWindow()) return
  if (!isDesktop && !window.arcadiaAuthorPreview)
    window.addEventListener('arcadia-web-content-updated', async () => {
      const { useGameDataStore } = await import('./stores/gameData')
      await useGameDataStore(pinia).refreshInstalledCatalog()
    })
  if (
    import.meta.env.PROD &&
    import.meta.env.VITE_BROWSER_ONLY !== '1' &&
    !window.arcadiaAuthorPreview &&
    (isDesktop || (import.meta.env.VITE_WEB_INSTALLATION === '1' && import.meta.env.MODE !== 'expedition-toy')) &&
    !window.arcadiaDesktop?.bundledOfficialMedia
  ) {
    const [{ startAutomaticContentUpdates }, { updateOfficialEnvironments }] = await Promise.all([
      import('@arcadia-eternity/content-sdk/registry-releases'),
      import('./features/content/environmentUpdates'),
    ])
    const stop = startAutomaticContentUpdates(
      ({ signal }) => updateOfficialEnvironments(signal),
      error => console.warn('Automatic content update failed', error),
    )
    app.onUnmount(() => {
      void stop()
    })
  }
  if (!window.arcadiaAuthorPreview) void import('./services/skins').then(({ loadSkins }) => loadSkins())
}

void bootstrap().catch(error => {
  console.error('Failed to bootstrap web-ui:', error)
  if (isStaticMode) {
    const container = document.getElementById('app')
    if (!container) return
    const alert = document.createElement('main')
    alert.setAttribute('role', 'alert')
    alert.style.cssText = 'max-width:40rem;margin:12vh auto;padding:2rem;font:1rem/1.6 system-ui'
    const title = document.createElement('h1')
    title.textContent = '无法启动本地对战'
    const message = document.createElement('p')
    message.textContent = '本地游戏资源未完整加载。请重新联网后刷新重试；如果仍然失败，请检查静态文件是否完整。'
    const retry = document.createElement('button')
    retry.type = 'button'
    retry.textContent = '刷新重试'
    retry.style.cssText = 'padding:.6rem 1.2rem;cursor:pointer'
    retry.addEventListener('click', () => window.location.reload())
    alert.append(title, message, retry)
    container.replaceChildren(alert)
  }
})
