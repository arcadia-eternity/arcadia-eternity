import { onUnmounted, provide, watch, ref, type Ref, type InjectionKey } from 'vue'
import { journeyKey, type Campaign, type Checkpoint, type Run } from '@arcadia-eternity/expedition'

export const clockKey: InjectionKey<(next: Campaign) => Campaign> = Symbol()
export const pendingTime: InjectionKey<Ref<{ total: number; run: number }>> = Symbol()
export function finished(run: Run) {
  return run.phase.kind === 'failed' || run.phase.kind === 'cleared'
}
export function usePlayClock(saved: Ref<Checkpoint | undefined>, view: Ref<string>, error: Ref<string>) {
  const pending = ref({ total: 0, run: 0 })
  provide(pendingTime, pending)
  let last = performance.now(),
    active = last,
    key = '',
    tracking = false,
    playing = false
  function tick() {
    const now = performance.now()
    const delta = Math.max(0, Math.floor(Math.min(now, active + 300000) - last))
    if (tracking && now - last < 60000 && delta) {
      pending.value.total += delta
      if (playing) pending.value.run += delta
    }
    last = now
  }
  function cache() {
    tick()
    if (key && pending.value.total)
      try {
        localStorage.setItem(key, JSON.stringify(pending.value))
      } catch {
        /* Storage may be disabled. */
      }
  }
  function update() {
    tick()
    const run = saved.value?.campaign.run
    tracking = !!saved.value && !document.hidden && !error.value
    playing = view.value === 'journey' && !!run && !finished(run)
  }
  watch(
    saved,
    (cp, previous) => {
      cache()
      if (key && previous && cp && previous.campaign.profile.seed === cp.campaign.profile.seed) {
        try {
          localStorage.removeItem(key)
        } catch {
          /* optional cache */
        }
      }
      key = cp
        ? JSON.stringify([
            'expedition.time',
            cp.owner.platform,
            cp.owner.account,
            cp.campaign.profile.seed,
            cp.sequence,
          ])
        : ''
      pending.value = { total: 0, run: 0 }
      if (key)
        try {
          const data = JSON.parse(localStorage.getItem(key) ?? 'null')
          if (
            data &&
            Number.isSafeInteger(data.total) &&
            Number.isSafeInteger(data.run) &&
            data.total >= data.run &&
            data.run >= 0 &&
            data.total < 1e12
          )
            pending.value = data
        } catch {
          /* Ignore incomplete timers. */
        }
      update()
    },
    { flush: 'sync' },
  )
  watch([view, error], update, { flush: 'sync' })
  function input() {
    tick()
    active = last
  }
  function visibility() {
    cache()
    update()
    active = last
  }
  const timer = setInterval(tick, 1000)
  const backup = setInterval(cache, 15000)
  const events = ['pointerdown', 'keydown', 'wheel']
  for (const event of events) window.addEventListener(event, input, true)
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('pagehide', cache)
  onUnmounted(() => {
    cache()
    clearInterval(timer)
    clearInterval(backup)
    for (const event of events) window.removeEventListener(event, input, true)
    document.removeEventListener('visibilitychange', visibility)
    window.removeEventListener('pagehide', cache)
  })
  function stamp(next: Campaign): Campaign {
    tick()
    const prior = saved.value?.campaign
    const run = next.run
    const profile = { ...next.profile, playMs: (next.profile.playMs ?? 0) + pending.value.total }
    if (!run || !prior?.run || finished(prior.run) || (!playing && !pending.value.run)) return { ...next, profile }
    const key = journeyKey(run)
    if (key !== journeyKey(prior.run)) return { ...next, profile }
    const statistics = {
      ...run.statistics,
      elapsed: (run.statistics?.elapsed ?? 0) + pending.value.run,
      updated: Date.now(),
    }
    // Replaying an older checkpoint of a settled journey must not retime its original record.
    if (finished(run) && !prior.profile.history.some(r => journeyKey(r) === key)) {
      profile.history = profile.history.map(r => (journeyKey(r) === key ? { ...r, statistics } : r))
    }
    return { ...next, profile, run: { ...run, statistics } }
  }
  provide(clockKey, stamp)
  return stamp
}
