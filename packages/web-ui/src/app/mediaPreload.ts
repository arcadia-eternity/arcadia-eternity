import { battleMediaKinds, skinPresentations } from '@arcadia-eternity/schema'
import { computed, watch, type App } from 'vue'
import type { Pinia } from 'pinia'
import { createMediaPreloader } from '@/services/environmentMedia'
import { activeMediaCatalog, mediaEnvironment } from '@/services/mediaLoader'
import { preloadSwfPlayer } from '@/services/swf/assets'
import { installedSkins } from '@/services/skins'
import { useGameSettingStore } from '@/stores/gameSetting'
import { usePetStorageStore } from '@/stores/petStorage'
import { isStaticMode } from '@/utils/env'

export function preferredMediaTeam(storage: ReturnType<typeof usePetStorageStore>) {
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

export function installMediaPreload(app: App, pinia: Pinia) {
  const storage = usePetStorageStore(pinia)
  const settings = useGameSettingStore(pinia)
  const sweep = createMediaPreloader('环境全量预载', 'environment')
  const environment = computed(() => {
    const catalog = activeMediaCatalog()
    return catalog ? mediaEnvironment(catalog) : null
  })
  const stopEnvironment = watch(
    [environment, installedSkins],
    ([active], _, cleanup) => {
      sweep.stop()
      if (!active) return
      const start = () => sweep.update(activeMediaCatalog(), preferredMediaTeam(storage), settings)
      if (isStaticMode || (active.resources.length <= 32 && !installedSkins.value.length)) {
        start()
        return
      }
      const connection = (
        navigator as Navigator & { connection?: EventTarget & { saveData?: boolean; effectiveType?: string } }
      ).connection
      let timer: ReturnType<typeof setTimeout>
      const schedule = () => {
        clearTimeout(timer)
        sweep.stop()
        if (connection?.saveData || connection?.effectiveType?.includes('2g')) return
        if (!document.hidden && navigator.onLine !== false) timer = setTimeout(start, 12_000)
      }
      document.addEventListener('visibilitychange', schedule)
      connection?.addEventListener?.('change', schedule)
      window.addEventListener('online', schedule)
      window.addEventListener('offline', schedule)
      schedule()
      cleanup(() => {
        clearTimeout(timer)
        document.removeEventListener('visibilitychange', schedule)
        connection?.removeEventListener?.('change', schedule)
        window.removeEventListener('online', schedule)
        window.removeEventListener('offline', schedule)
      })
    },
    { immediate: true },
  )
  const stopPlayer = watch(
    () => {
      if (!isStaticMode) return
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
      void preloadSwfPlayer(controller.signal, enabled === 'timeline')
    },
    { immediate: true },
  )
  app.onUnmount(() => {
    stopEnvironment()
    stopPlayer()
    sweep.stop()
  })
}
