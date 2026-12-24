import { onMounted, onUnmounted, shallowRef } from 'vue'
import { isStaticMode } from '@/utils/env'
import { prepareAppOffline } from '@/services/offlineResources'

interface InstallPrompt extends Event {
  prompt(): Promise<void>
}

export function useWebApp() {
  const installPrompt = shallowRef<InstallPrompt>()
  function offer(event: Event) {
    event.preventDefault()
    installPrompt.value = event as InstallPrompt
  }
  function clear() {
    installPrompt.value = undefined
  }
  async function installApp() {
    const prompt = installPrompt.value
    clear()
    await prompt?.prompt()
  }

  if (import.meta.env.VITE_BROWSER_ONLY === '1' && window.top === window) {
    onMounted(() => {
      window.addEventListener('beforeinstallprompt', offer)
      window.addEventListener('appinstalled', clear)
      if (!isStaticMode) {
        prepareAppOffline()
        window.addEventListener('online', prepareAppOffline)
      }
    })
    onUnmounted(() => {
      window.removeEventListener('beforeinstallprompt', offer)
      window.removeEventListener('appinstalled', clear)
      window.removeEventListener('online', prepareAppOffline)
    })
  }
  return { installPrompt, installApp }
}
