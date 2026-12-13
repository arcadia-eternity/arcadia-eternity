import { waitForMediaPriority } from '@/services/mediaPriority'

export type MediaConnection = EventTarget & {
  saveData?: boolean
  effectiveType?: string
  downlink?: number
  rtt?: number
}

export const idleQuietMs = 250

export function mediaBudget(connection?: MediaConnection, since = 0) {
  if (
    document.hidden ||
    navigator.onLine === false ||
    connection?.saveData ||
    connection?.effectiveType?.includes('2g')
  )
    return null

  let sample: PerformanceResourceTiming | undefined
  const transfers = /^https?:$/.test(location.protocol) ? performance.getEntriesByType?.('resource') : undefined
  for (const entry of (transfers ?? []) as PerformanceResourceTiming[]) {
    if (
      entry.startTime >= since &&
      entry.transferSize >= 128 * 1024 &&
      entry.transferSize > (sample?.transferSize ?? 0) &&
      entry.responseStart > 0 &&
      entry.responseEnd > entry.responseStart &&
      entry.name.startsWith(location.origin + '/')
    )
      sample = entry
  }
  const measured = sample && (sample.transferSize * 8) / (1000 * (sample.responseEnd - sample.responseStart))
  const rtt = Math.max(connection?.rtt ?? 0, sample ? sample.responseStart - sample.requestStart : 0)
  const slow = connection?.effectiveType === '3g' || rtt >= 180 || (connection?.downlink ?? Infinity) < 6
  const mbps = Math.max(1, Math.min(measured ?? connection?.downlink ?? 4, slow ? 2 : Infinity))
  const quietMs = Math.ceil(Math.max(idleQuietMs, Math.min(3000, 3 * rtt), 2000 / mbps))
  return { quietMs, fast: mbps >= 16, sweepMs: Math.ceil(Math.max(quietMs * 8, 32000 / mbps)) }
}

export function scheduleIdleMedia(
  signal: AbortSignal,
  quietMs: number,
  start: (wait: (yieldToBrowser?: boolean) => Promise<void>) => void,
) {
  let quietUntil = performance.now() + quietMs
  const postpone = () => {
    quietUntil = performance.now() + quietMs
  }
  for (const event of ['pointerdown', 'keydown', 'wheel', 'popstate'])
    window.addEventListener(event, postpone, { passive: true, signal })

  function idle() {
    return new Promise<void>(resolve => {
      let callback: number | undefined
      const timer = setTimeout(
        () => {
          if (window.requestIdleCallback) callback = window.requestIdleCallback(finish)
          else finish()
        },
        Math.max(0, quietUntil - performance.now()),
      )
      function finish() {
        clearTimeout(timer)
        if (callback !== undefined) window.cancelIdleCallback(callback)
        signal.removeEventListener('abort', finish)
        resolve()
      }
      signal.addEventListener('abort', finish, { once: true })
    })
  }

  async function wait(yieldToBrowser = false) {
    while (!signal.aborted && (yieldToBrowser || performance.now() < quietUntil)) {
      await waitForMediaPriority('background', signal)
      if (signal.aborted) return
      await idle()
      await waitForMediaPriority('background', signal)
      yieldToBrowser = false
    }
  }
  void wait(true).then(() => {
    if (!signal.aborted) start(wait)
  })
}
