import { computed, onUnmounted, provide, ref } from 'vue'
import { toyGuest } from '@arcadia-eternity/expedition/browser'
import { toyProfile, toySDK, recheckToyAccount } from './cloudAdapters'

export function useToyOwner() {
  const profile = ref<{ account: string; name: string }>()
  const guest = { account: toyGuest, name: '' }
  let pending: AbortController | undefined
  let activeHost = toySDK()
  async function refresh() {
    pending?.abort()
    const controller = new AbortController()
    pending = controller
    const sdk = toySDK()
    if (activeHost !== sdk) {
      // Never leave an old user's save visible while a new host is resolving.
      profile.value = undefined
      activeHost = sdk
    }
    try {
      const resolved = sdk ? await toyProfile(sdk, controller.signal, 2000) : guest
      if (!controller.signal.aborted) profile.value = resolved
    } catch (e) {
      if (controller.signal.aborted) return
      if (sdk !== toySDK()) return void refresh()
      // A missing ID means a guest. Transient network problems must not
      // abandon an already-open local adventure.
      if (!profile.value || (e instanceof Error && e.message === '无法确认 Toy 账号')) profile.value = guest
    }
  }
  function foreground() {
    if (!document.hidden) void refresh()
  }
  const script = document.querySelector('script[async]')
  script?.addEventListener('load', foreground, { once: true })
  document.addEventListener('visibilitychange', foreground)
  window.addEventListener('focus', foreground)
  window.addEventListener('pageshow', foreground)
  provide(recheckToyAccount, refresh)
  onUnmounted(() => {
    pending?.abort()
    script?.removeEventListener('load', foreground)
    document.removeEventListener('visibilitychange', foreground)
    window.removeEventListener('focus', foreground)
    window.removeEventListener('pageshow', foreground)
  })
  void refresh()
  return { account: computed(() => profile.value?.account), name: computed(() => profile.value?.name) }
}
