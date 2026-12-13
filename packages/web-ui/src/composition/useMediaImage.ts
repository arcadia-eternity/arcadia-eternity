import { computed, getCurrentInstance, onBeforeUnmount, shallowRef, watch } from 'vue'
import { acquireImageUrl, mediaEnvironment, mediaSourceKey, type DraftMediaSource } from '@/services/mediaLoader'
import unknownPet from '@/assets/images/unknown-pet.svg'

export function useMediaImage(
  source: () => string | DraftMediaSource | undefined,
  enabled: () => boolean = () => true,
) {
  const url = shallowRef('')
  const ready = shallowRef<Promise<void>>(Promise.resolve())
  const error = shallowRef<Error | null>(null)
  const owner = getCurrentInstance()
  let unmounting = false
  if (owner)
    onBeforeUnmount(() => {
      unmounting = true
    })
  const releaseAfterLeave = (release: () => void) => {
    const element = unmounting ? (owner?.subTree.el as Node | undefined) : undefined
    const Observer = element?.ownerDocument?.defaultView?.MutationObserver
    if (!element?.isConnected || !Observer) {
      release()
      return
    }
    // Vue stops child scopes before an ancestor's leave animation removes its
    // DOM. Keep that consumer's image valid until the retained DOM is detached.
    const observer = new Observer(() => {
      if (element.isConnected) return
      observer.disconnect()
      release()
    })
    observer.observe(element.ownerDocument!, { childList: true, subtree: true })
  }
  watch(
    [
      () => {
        const value = source()
        return value && mediaSourceKey(value)
      },
      enabled,
      () => (typeof source() === 'string' ? mediaEnvironment().scope : undefined),
    ],
    (_, _previous, cleanup) => {
      const value = source()
      ready.value = Promise.resolve()
      url.value = ''
      error.value = null
      // This exact bundled placeholder is application code, including on arcadia-client://app.
      if (!enabled() || !value || value === unknownPet) return
      const controller = new AbortController()
      let release: (() => void) | undefined
      cleanup(() => {
        controller.abort()
        if (release) releaseAfterLeave(release)
      })
      ready.value = (async () => {
        const image = await acquireImageUrl(value, controller.signal)
        if (controller.signal.aborted) return image.release()
        release = image.release
        url.value = image.url
      })().catch(reason => {
        if (!controller.signal.aborted) error.value = reason instanceof Error ? reason : new Error(String(reason))
      })
    },
    { immediate: true },
  )
  return { ready, url: computed(() => (source() === unknownPet ? unknownPet : url.value)), error }
}
