import { onBeforeUnmount, onMounted } from 'vue'
import { readResourceBytes } from '@/services/resourceTransport'
import { isStaticMode } from '@/utils/env'

/** Compare the small public index to the catalog actually displayed in this tab. */
export function useEnvironmentVersionCheck(
  url: () => string,
  displayed: () => string | undefined,
  onChecked: (changed: boolean) => Promise<void>,
) {
  let pending: AbortController | undefined
  let timer: ReturnType<typeof setInterval> | undefined
  async function check() {
    const baseline = displayed()
    if (baseline === undefined || document.hidden || isStaticMode || pending) return
    const request = new AbortController()
    pending = request
    try {
      const bytes = await readResourceBytes(url(), { signal: request.signal, maxBytes: 128 * 1024 })
      const rows: unknown = JSON.parse(new TextDecoder().decode(bytes))
      if (
        !request.signal.aborted &&
        displayed() === baseline &&
        Array.isArray(rows) &&
        rows.every(row => Array.isArray(row) && row.length === 2 && row.every(value => typeof value === 'string'))
      )
        await onChecked(JSON.stringify(rows) !== baseline)
    } catch {
      // Offline and older hosts can still use the full catalog on manual refresh.
    } finally {
      pending = undefined
    }
  }
  onMounted(() => {
    if (isStaticMode) return
    timer = setInterval(check, 30_000)
    document.addEventListener('visibilitychange', check)
  })
  onBeforeUnmount(() => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', check)
    pending?.abort()
  })
  return check
}
