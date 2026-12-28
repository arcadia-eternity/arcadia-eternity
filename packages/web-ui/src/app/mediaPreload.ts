import { battleMediaKinds, skinPresentations } from '@arcadia-eternity/schema'
import { computed, shallowRef, watch, type App } from 'vue'
import type { Pinia } from 'pinia'
import type { Router } from 'vue-router'
import { createMediaPreloader, warmLocalTeam } from '@/services/environmentMedia'
import { activeMediaCatalog, mediaEnvironment, trimStoredMedia } from '@/services/mediaLoader'
import { hasNativePlayer, preloadSwfPlayer, readSwfRuntime } from '@/services/swf/assets'
import { installedSkins } from '@/services/skins'
import { useBattleClientStore } from '@/stores/battleClient'
import { useGameDataStore } from '@/stores/gameData'
import { useLocalBattleSetupStore } from '@/stores/localBattleSetup'
import { usePrivateRoomStore } from '@/stores/privateRoom'
import { useGameSettingStore } from '@/stores/gameSetting'
import { usePetStorageStore } from '@/stores/petStorage'
import { isStaticMode } from '@/utils/env'
import { idleQuietMs, mediaBudget, scheduleIdleMedia, type MediaConnection } from './mediaIdle'

function preferredMediaTeam(storage: ReturnType<typeof usePetStorageStore>) {
  const team =
    storage.teams.find(row => row.id === storage.lastMatchingConfig?.teamId) ?? storage.teams[storage.currentTeamIndex]
  return (
    team?.pets.map(({ species, skinId, skills, ability, emblem }) => ({
      species,
      skinId,
      skills: [...skills],
      ability,
      emblem,
    })) ?? []
  )
}

export function installMediaPreload(app: App, pinia: Pinia, router?: Router) {
  if (window.arcadiaAuthorPreview) return
  const storage = usePetStorageStore(pinia)
  const settings = useGameSettingStore(pinia)
  const page = computed(() => router?.currentRoute.value.name)
  const ready = computed(() => !router || useBattleClientStore(pinia).initComplete)
  const connection = (navigator as Navigator & { connection?: MediaConnection }).connection
  const budget = shallowRef<ReturnType<typeof mediaBudget>>(null)
  const visible = shallowRef(!document.hidden)
  let since = 0
  function refresh() {
    visible.value = !document.hidden
    const next = ready.value && !isStaticMode ? mediaBudget(connection, since) : null
    if (
      next?.quietMs !== budget.value?.quietMs ||
      next?.fast !== budget.value?.fast ||
      next?.sweepMs !== budget.value?.sweepMs
    )
      budget.value = next
  }
  function changeNetwork() {
    since = performance.now()
    refresh()
  }
  const stopReady = watch(ready, refresh, { immediate: true })
  document.addEventListener('visibilitychange', refresh)
  connection?.addEventListener?.('change', changeNetwork)
  window.addEventListener('online', changeNetwork)
  window.addEventListener('offline', changeNetwork)
  const environment = computed(() => {
    const catalog = activeMediaCatalog()
    return catalog ? mediaEnvironment(catalog) : null
  })
  const holdSweep = computed(() => {
    if (isStaticMode || !router) return false
    return (
      page.value === 'Battle' ||
      page.value === 'LocalBattleReportPlay' ||
      page.value === 'LocalBattle' ||
      page.value === 'PrivateRoom' ||
      useBattleClientStore(pinia).currentState.matchmaking !== 'idle'
    )
  })
  const stopMemory = watch([visible, holdSweep], ([shown, playing]) => {
    if (!isStaticMode && !shown && !playing) trimStoredMedia()
  })
  const stopEnvironment = watch(
    [environment, installedSkins, budget, holdSweep],
    ([active, skins, network, paused], _, cleanup) => {
      if (!active) return
      const large = active.resources.length > 32 || skins.length > 0
      if (!isStaticMode && (!network || (large && paused))) return
      const controller = new AbortController()
      cleanup(() => controller.abort())
      const start = (wait?: () => Promise<void>) => {
        const sweep = createMediaPreloader('环境全量预载', 'environment', wait)
        controller.signal.addEventListener('abort', sweep.stop, { once: true })
        sweep.update(activeMediaCatalog(), preferredMediaTeam(storage), settings)
      }
      if (large && network) scheduleIdleMedia(controller.signal, network.sweepMs, start)
      else start()
    },
    { immediate: true },
  )
  const previewTeam = computed(() => {
    if (import.meta.env.VITE_STATIC_MODE === '1') return []
    if (!ready.value || !visible.value) return []
    if (page.value === 'Lobby' && !usePrivateRoomStore(pinia).currentRoom && !holdSweep.value)
      return preferredMediaTeam(storage)
    if (page.value !== 'LocalBattle' || useGameDataStore(pinia).rules?.team?.randomPool) return []
    const setup = useLocalBattleSetupStore(pinia)
    return storage.teams.flatMap(team =>
      team.id === setup.playerTeamId || team.id === setup.opponentTeamId ? team.pets : [],
    )
  })
  const stopTeam = watch(
    [
      previewTeam,
      environment,
      () => (page.value === 'Lobby' && budget.value?.fast ? budget.value.quietMs : undefined),
      () => [settings.battleRenderer, settings.background, settings.battleMusic],
      installedSkins,
    ],
    ([team, active, networkDelay], _, cleanup) => {
      if (!active || !team.length) return
      const controller = new AbortController()
      const { signal } = controller
      cleanup(() => controller.abort())
      if (networkDelay === undefined) {
        scheduleIdleMedia(signal, idleQuietMs, wait => {
          const content = activeMediaCatalog()
          if (content)
            void warmLocalTeam(content, team, settings, signal, () => wait(true)).catch(error => {
              if (!signal.aborted) console.warn('本地队伍资源预载失败', error)
            })
        })
        return
      }
      const preview = createMediaPreloader('大厅队伍', 'preview')
      signal.addEventListener('abort', preview.stop, { once: true })
      scheduleIdleMedia(signal, networkDelay, () => {
        preview.update(activeMediaCatalog(), team, settings)
      })
    },
    { immediate: true },
  )
  const preparePlayer = computed<boolean>(previous => {
    if (isStaticMode) return true
    if (!budget.value?.fast || hasNativePlayer()) return false
    if (page.value === 'Battle') return !!previous
    return page.value === 'Lobby' || page.value === 'LocalBattle' || page.value === 'PrivateRoom'
  })
  const stopPlayer = watch(
    () => {
      if (!preparePlayer.value) return
      const catalog = activeMediaCatalog()
      if (!catalog || settings.battleRenderer === 'image') return
      const renderers = new Set(catalog.species.map(row => row.presentation?.battle?.renderer))
      for (const pack of installedSkins.value)
        for (const skin of pack.skins) for (const form of skinPresentations(skin)) renderers.add(form.battle?.renderer)
      if ([...renderers].some(renderer => renderer && battleMediaKinds[renderer] === 'swf'))
        return renderers.has('flash-timeline') ? 'timeline' : 'swf'
    },
    (enabled, _, cleanup) => {
      if (!enabled) return
      const controller = new AbortController()
      cleanup(() => controller.abort())
      if (isStaticMode) void preloadSwfPlayer(controller.signal, enabled === 'timeline')
      else {
        const { signal } = controller
        scheduleIdleMedia(signal, budget.value!.quietMs, () => {
          if (page.value === 'Battle') return
          void readSwfRuntime(signal, 'playback').catch(error => {
            if (!signal.aborted) console.warn('动画播放器预载失败', error)
          })
        })
      }
    },
    { immediate: true },
  )
  app.onUnmount(() => {
    stopMemory()
    stopReady()
    stopEnvironment()
    stopTeam()
    stopPlayer()
    trimStoredMedia(0)
    document.removeEventListener('visibilitychange', refresh)
    connection?.removeEventListener?.('change', changeNetwork)
    window.removeEventListener('online', changeNetwork)
    window.removeEventListener('offline', changeNetwork)
  })
}
