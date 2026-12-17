import {
  launch,
  standardCampaign,
  initialFamilies,
  ordinaryMoves,
  starterOptions,
  commitCheckpoint,
} from '@arcadia-eternity/expedition'
import { lampLocalStore } from '@arcadia-eternity/expedition/browser'
import { openExpeditionEnvironment } from '@/features/expedition/environment'
import { usePlayerStore } from '@/stores/player'
import { trainingLimits } from '@arcadia-eternity/const'

// Opt-in browser endurance check only. Boost the starting team, never settle battles in the fixture.
export async function departure(seed: string) {
  const env = await openExpeditionEnvironment('standard', new AbortController().signal)
  try {
    const { content } = env
    const initial = standardCampaign(content, seed)
    const c = launch(
      content,
      initial,
      seed,
      initialFamilies.map(k => starterOptions(content, initial.profile, k).choice),
    )
    const powers: Record<string, number> = {}
    for (const m of c.run.team) {
      m.level = trainingLimits.level
      m.partnerGems = { flow: 5, renewal: 20, focus: 30, variety: 50, barrage: 4, drain: 10 }
      const moves = ordinaryMoves(content.index, m.species, m.level)
        .map(id => content.index.getSkill(id))
        .filter(move => move.power > 0)
        .sort((a, b) => b.power - a.power)
      const chosen = new Set<string>()
      for (const cost of [10, 20, 40, 100]) {
        const move = moves.find(s => s.rage <= cost && !chosen.has(s.id))
        if (move) {
          chosen.add(move.id)
          powers[move.id] = move.power
        }
      }
      m.skills = [...chosen]
    }
    await commitCheckpoint(lampLocalStore(usePlayerStore().id), content, null, c)
    return { powers, story: c.run.story }
  } finally {
    await env.close()
  }
}
