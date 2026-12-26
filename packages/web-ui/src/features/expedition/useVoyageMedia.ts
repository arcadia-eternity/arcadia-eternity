import { watchEffect, onScopeDispose } from 'vue'
import {
  expeditionBackground,
  journey,
  openingMember,
  roadWindow,
  type Campaign,
  type ExpeditionContent,
} from '@arcadia-eternity/expedition'
import { useGameSettingStore } from '@/stores/gameSetting'
import { activeMediaCatalog } from '@/services/mediaLoader'
import { createMediaPreloader } from '@/services/environmentMedia'

// Keep at most one selection warm. The regular battlefield joins the same
// in-flight reads. Never request a second installation or preload the whole roster.
export function useVoyageMedia(
  getContent: () => ExpeditionContent | undefined,
  getCampaign: () => Campaign | undefined,
) {
  const settings = useGameSettingStore()
  const preview = createMediaPreloader('远征出战', 'preview')
  onScopeDispose(preview.stop)
  watchEffect(() => {
    const content = getContent()
    const campaign = getCampaign()
    const run = campaign?.run
    if (!content || !campaign || !run || run.recall || !['road', 'battle'].includes(run.phase.kind)) {
      preview.stop()
      return
    }
    const lead = openingMember(run)
    if (!lead) {
      preview.stop()
      return
    }
    const phase = run.phase
    const opponents =
      phase.kind === 'battle'
        ? [phase.encounter.enemies[0].species]
        : roadWindow(content, journey(campaign)).offers.map(offer => offer.stop.roster[0])
    const species = new Set([lead.species, ...opponents])
    if (phase.kind === 'battle' && phase.encounter.ally) {
      species.add(phase.encounter.ally.species)
      species.add(phase.encounter.enemies[1].species)
    }
    preview.update(
      activeMediaCatalog(),
      [...species].map(species => ({ species })),
      {
        battleRenderer: settings.battleRenderer,
        battleMusic: null,
        background: expeditionBackground(run) ?? settings.background,
      },
    )
  })
}
