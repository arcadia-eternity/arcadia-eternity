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

// Fixed checkpoint for presenting the finale without playing through the campaign.
export async function stageFinale() {
  const { launch, starterOptions, roadWindow, initialFamilies } = await import('@arcadia-eternity/expedition')
  const { grow } = await import('../../../expedition/src/world/roster')
  const env = await openExpeditionEnvironment('standard', new AbortController().signal)
  try {
    const { content } = env
    const seed = 'voyage-0'
    const campaign = standardCampaign(content, seed)
    const c = launch(
      content,
      campaign,
      seed,
      initialFamilies.map(k => starterOptions(content, campaign.profile, k).choice),
    )
    while (c.run.wins < 59) {
      const road = roadWindow(content, c)
      c.run = grow(content, { ...c.run, path: road.offers[0].path, wins: c.run.wins + 1 })
    }
    await commitCheckpoint(lampLocalStore(usePlayerStore().id), content, null, c)
  } finally {
    await env.close()
  }
}
