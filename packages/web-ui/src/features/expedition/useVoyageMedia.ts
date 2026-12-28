import { watchEffect, onScopeDispose } from 'vue'
import {
  expeditionBackground,
  isWildDouble,
  journey,
  openingMember,
  roadWindow,
  challengeTeam,
  expeditionTeam,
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
    const team = expeditionTeam(content, run)
    const pair = challengeTeam(run)
    const first = run.phase.kind === 'battle' ? run.phase.encounter.lineup?.[0] : undefined
    const lead = pair?.[0] ?? (first ? run.team.find(m => m.id === first) : openingMember({ ...run, team }))
    if (!lead) {
      preview.stop()
      return
    }
    const species = new Set([lead.species])
    const addPair = (secondEnemy: string, ally?: string) => {
      const partner = ally ?? team.find(m => m.hp > 0 && m.id !== lead.id)?.species
      if (partner) species.add(partner)
      species.add(secondEnemy)
    }
    if (run.phase.kind === 'battle') {
      const { encounter } = run.phase
      species.add(encounter.enemies[0].species)
      if (pair || encounter.ally || encounter.lineup || isWildDouble(encounter)) {
        const partner = pair?.[1] ?? encounter.ally ?? run.team.find(m => m.id === encounter.lineup?.[1])
        addPair(encounter.enemies[1].species, partner?.species)
      }
    } else {
      for (const { stop } of roadWindow(content, journey(campaign)).offers) {
        species.add(stop.roster[0])
        if (stop.kind === 'wild' && stop.roster.length === 2) addPair(stop.roster[1])
      }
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
