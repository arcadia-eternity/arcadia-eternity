import { collect, commitCheckpoint, standardCampaign } from '@arcadia-eternity/expedition'
import { individualValueSpread } from '@arcadia-eternity/const'
import { lampLocalStore } from '@arcadia-eternity/expedition/browser'
import { openExpeditionEnvironment } from '@/features/expedition/environment'
import { usePlayerStore } from '@/stores/player'

// Only used in a fresh Playwright context. Use the shipped families and real acquisition rules.
export async function fullCollection() {
  const store = lampLocalStore(usePlayerStore().id)
  const env = await openExpeditionEnvironment('standard', new AbortController().signal)
  try {
    const { content } = env
    const campaign = standardCampaign(content, 'collection-layout')
    for (const family of content.families) {
      if (family.finale || campaign.profile.collection[family.id]) continue
      campaign.profile = collect(
        content,
        campaign.profile,
        { family: family.id, nature: 'Hardy', ivs: individualValueSpread(24) },
        'capture',
      )
    }
    await commitCheckpoint(store, content, null, campaign)
    return Object.keys(campaign.profile.collection).length
  } finally {
    await env.close()
  }
}

// Test-only fast forward. Keep the shipped itinerary, party growth, checkpoints and actual next battle.
export async function stageJourney(wins: number, seed: string) {
  const { launch, starterOptions, roadWindow, initialFamilies } = await import('@arcadia-eternity/expedition')
  const { grow } = await import('../../../expedition/src/world/roster')
  const env = await openExpeditionEnvironment('standard', new AbortController().signal)
  try {
    const { content } = env
    const campaign = standardCampaign(content, seed)
    const c = launch(
      content,
      campaign,
      seed,
      initialFamilies.map(k => starterOptions(content, campaign.profile, k).choice),
    )
    while (c.run.wins < wins) {
      const road = roadWindow(content, c)
      c.run = grow(content, { ...c.run, path: road.offers[0].path, wins: c.run.wins + 1 })
    }
    await commitCheckpoint(lampLocalStore(usePlayerStore().id), content, null, c)
  } finally {
    await env.close()
  }
}

// Find a genuine first reward roll and persist its binding, without replacing the pool.
export async function stagePartnerReward() {
  const { launch, starterOptions, roadWindow, initialFamilies, marketWindow } =
    await import('@arcadia-eternity/expedition')
  const { grow } = await import('../../../expedition/src/world/roster')
  const env = await openExpeditionEnvironment('standard', new AbortController().signal)
  try {
    const { content } = env
    const campaign = standardCampaign(content, 'partner-rewards')
    const team = initialFamilies.map(k => starterOptions(content, campaign.profile, k).choice)
    for (let i = 0; i < 256; i++) {
      const c = launch(content, campaign, 'partner-reward-' + i, team)
      c.run = grow(content, { ...c.run, path: roadWindow(content, c).offers[0].path, wins: 1 })
      c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
      const state = marketWindow(content, c).actions.checkpoint.state
      const phase = state.run.phase
      if (phase.kind !== 'reward' || !phase.offers) throw Error('Missing market')
      const key = phase.offers.free.find(k => content.rewards.item(k).partnerGem)
      if (!key) continue
      const target = phase.offers.bound[key]
      const m = state.run.team.find(m => m.id === target)!
      const item = content.rewards.item(key)
      await commitCheckpoint(lampLocalStore(usePlayerStore().id), content, null, state)
      return { title: item.title!, detail: item.partnerGem!.describe(m, 1), member: m.name }
    }
    throw Error('No partner gem in 256 opening rewards')
  } finally {
    await env.close()
  }
}
