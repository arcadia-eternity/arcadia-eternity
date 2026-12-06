import { battleMediaKinds, skinPresentations } from '@arcadia-eternity/schema'
import { computed, watch, type App } from 'vue'
import type { Pinia } from 'pinia'
import { createMediaPreloader } from '@/services/environmentMedia'
import { activeMediaCatalog, mediaEnvironment } from '@/services/mediaLoader'
import { preloadSwfPlayer } from '@/services/swf/assets'
import { installedSkins } from '@/services/skins'
import { useGameSettingStore } from '@/stores/gameSetting'
import { usePetStorageStore } from '@/stores/petStorage'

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
    () => {
      sweep.update(activeMediaCatalog(), preferredMediaTeam(storage), settings)
    },
    { immediate: true },
  )
  const stopPlayer = watch(
    () => {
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
