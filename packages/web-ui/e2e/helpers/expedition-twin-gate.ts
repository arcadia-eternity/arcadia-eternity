import {
  commitCheckpoint,
  initialFamilies,
  launch,
  receiveGift,
  roadWindow,
  standardCampaign,
  starterOptions,
} from '@arcadia-eternity/expedition'
import { lampLocalStore } from '@arcadia-eternity/expedition/browser'
import { jumpToRoad } from '@arcadia-eternity/expedition/debug'
import { openExpeditionEnvironment } from '@/features/expedition/environment'
import { usePlayerStore } from '@/stores/player'

// Save the real selection page so the browser resumes without a forced event.
export async function stageTwinGate() {
  const env = await openExpeditionEnvironment('standard', new AbortController().signal)
  try {
    const { content } = env
    for (let i = 0; i < 60; i++) {
      const seed = 'twin-gate-' + i
      const campaign = standardCampaign(content, seed)
      const starters = initialFamilies.map(key => starterOptions(content, campaign.profile, key).choice)
      const road = jumpToRoad(content, launch(content, campaign, seed, starters), 2)
      const current = receiveGift(content, road, 'pet_abao', '草目 · 阿宝的旅行计划', {
        region: 'grass',
        location: 'grass',
      })
      current.run.team[3].hp = 0
      current.run.team[2].hp = 0.75
      const gate = roadWindow(content, current, 'ingvar')
      const stop = gate.offers[0].stop
      if (!stop.ordinary || stop.kind !== 'wild') continue
      if (!gate.event?.options.some(option => option.key === 'twins') || roadWindow(content, current).merchant) continue
      gate.actions.execute(gate.choose('twins'))
      await commitCheckpoint(lampLocalStore(usePlayerStore().id), content, null, gate.actions.checkpoint.state)
      return
    }
    throw Error('No Twin Gate with an ordinary encounter')
  } finally {
    await env.close()
  }
}
