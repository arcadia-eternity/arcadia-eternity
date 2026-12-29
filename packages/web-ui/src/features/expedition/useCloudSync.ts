import { traceError } from '@/services/diagnostics'
import { computed, onUnmounted, ref, watch } from 'vue'
import { useConnectionSettingsStore } from '@/stores/connectionSettings'
import { profileReady } from '@/services/profile'
import { useAuthStore } from '@/stores/auth'
import { toyGuest } from '@arcadia-eternity/expedition/browser'
import { lampCloud, toyCloud, toySDK } from './cloudAdapters'
import { inspectSync } from './cloudSync'
import type { useExpedition } from './useExpedition'

export function useCloudSync(game: ReturnType<typeof useExpedition>, debug: boolean) {
  const toy = import.meta.env.MODE === 'expedition-toy'
  const auth = toy || debug ? undefined : useAuthStore()
  const settings = auth && useConnectionSettingsStore()
  function restoreAccount() {
    if (!auth || auth.session || !settings?.shouldAutoConnect || !profileReady()) return
    // Restore credentials without creating a guest seat or resuming an online battle.
    void auth.restoreAccountProof(auth.serverUrl).catch(error => console.warn('远征账号恢复失败', error))
  }
  restoreAccount()
  const manual = ref(false)
  const status = ref('')
  const { saved, environment, saves, view, busy } = game
  let timer: ReturnType<typeof setTimeout> | undefined
  let running = false
  let pending = false
  let controller = new AbortController()

  function schedule(delay = 0) {
    clearTimeout(timer)
    if (
      controller.signal.aborted ||
      debug ||
      manual.value ||
      !saved.value ||
      !saves.value ||
      !environment.value ||
      (toy ? saves.value.owner.account === toyGuest : !auth?.isAccount)
    )
      return
    timer = setTimeout(() => void sync(), delay)
  }
  async function sync() {
    if (running) {
      pending = true
      return
    }
    const local = saved.value
    const store = saves.value
    const env = environment.value
    if (!local || !store || !env || manual.value) return
    const { signal } = controller
    running = true
    let locked = false
    try {
      const sdk = toy && toySDK()
      const slot = auth ? lampCloud(auth, signal) : sdk ? await toyCloud(sdk, signal) : null
      if (!slot) return
      const current = await inspectSync(env.content, store, local, slot)
      signal.throwIfAborted()
      if (saved.value !== local) return
      status.value = ''
      switch (current.decision) {
        case 'conflict':
          status.value = '请选择要保留的存档'
          break
        case 'unbound':
          status.value = '首次上传后自动同步'
          break
        case 'equal':
          await current.link()
          break
        case 'upload':
          await current.upload()
          break
        case 'merge':
        case 'download': {
          if (view.value !== 'home' || busy.value) return
          const apply = current.decision === 'merge' ? current.merge : current.download
          const next = await apply(() => {
            signal.throwIfAborted()
            if (view.value !== 'home' || busy.value || saved.value !== local) throw Error('Local progress changed')
            busy.value = locked = true
          })
          if (saves.value === store && saved.value === local) saved.value = next
          break
        }
      }
    } catch (error) {
      if (!signal.aborted) {
        traceError('cloud-sync', error)
        status.value = '自动同步暂停'
        schedule(60000)
      }
    } finally {
      if (locked && saves.value === store) busy.value = false
      running = false
      if (pending) {
        pending = false
        schedule(1500)
      }
    }
  }
  function reset() {
    controller.abort()
    controller = new AbortController()
    status.value = ''
    schedule()
  }
  watch(
    [
      saves,
      manual,
      () => auth?.serverGeneration,
      () => auth?.session?.serverId,
      () => (auth?.session?.principal.kind === 'account' ? auth.session.principal.accountId : null),
    ],
    reset,
    { flush: 'sync' },
  )
  watch(saved, (next, prev) => schedule(prev && next ? 2500 : 0))
  watch(view, value => {
    if (value === 'home') schedule()
  })
  const wake = () => schedule()
  window.addEventListener('online', restoreAccount)
  window.addEventListener('online', wake)
  window.addEventListener('focus', wake)
  onUnmounted(() => {
    controller.abort()
    pending = false
    clearTimeout(timer)
    window.removeEventListener('online', restoreAccount)
    window.removeEventListener('online', wake)
    window.removeEventListener('focus', wake)
  })
  return { manual, status, isAccount: computed(() => auth?.isAccount) }
}
