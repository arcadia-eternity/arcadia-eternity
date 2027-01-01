import {
  award,
  collect,
  commitCheckpoint,
  standardCampaign,
  roadWindow,
  type Checkpoint,
  type ExpeditionContent,
  type Journey,
} from '@arcadia-eternity/expedition'
import { breaks } from '../../../expedition/src/world/registry'
import { Gender, individualValueSpread } from '@arcadia-eternity/const'
import { lampLocalStore } from '@arcadia-eternity/expedition/browser'
import { openExpeditionEnvironment } from '@/features/expedition/environment'
import { usePlayerStore } from '@/stores/player'

export async function currentExpeditionRun() {
  const save = (await lampLocalStore(usePlayerStore().id).read()) as Checkpoint
  return save.campaign.run!
}

// This ordinary encounter rolls a single with one nectar. Claiming the other
// nectar in the shop must update the preview and the actual encounter together.
export async function stageWildDouble() {
  const { experienceAt, launch, starterOptions } = await import('@arcadia-eternity/expedition')
  const { jumpToRoad } = await import('@arcadia-eternity/expedition/debug')
  const { advanceMember } = await import('../../../expedition/src/world/roster')
  const env = await openExpeditionEnvironment('standard', new AbortController().signal)
  try {
    const { content } = env
    const seed = 'nectar-18'
    const campaign = standardCampaign(content, seed)
    const starters = ['dilan', 'xiuxiu'].map(k => starterOptions(content, campaign.profile, k).choice)
    const c = jumpToRoad(content, launch(content, campaign, seed, starters), 11)
    c.run.team = c.run.team.map(member => advanceMember(content, member, experienceAt(100)))
    c.run.team[0].skills = ['skill_shuipao']
    c.run.team[1].skills = ['skill_jiasu']
    c.run = content.rewards.grantRelic(c.run, 'scanner')
    c.run = content.rewards.item('nectar.honey').apply(c, 'party', content.rewards.benefits(c.run), content).run
    c.run.capsules.master = 1
    c.run.phase = {
      kind: 'reward',
      round: 0,
      sequence: 0,
      offers: { free: ['nectar.sweet'], shelf: [], sold: [], bound: {} },
    }
    await commitCheckpoint(lampLocalStore(usePlayerStore().id), content, null, c)
  } finally {
    await env.close()
  }
}

// Only used in a fresh Playwright context. Use the shipped families and real acquisition rules.
export async function fullCollection() {
  const store = lampLocalStore(usePlayerStore().id)
  const env = await openExpeditionEnvironment('standard', new AbortController().signal)
  try {
    const { content } = env
    const campaign = standardCampaign(content, 'collection-layout')
    campaign.profile = collect(
      content,
      campaign.profile,
      {
        family: 'dilan',
        nature: 'Modest',
        ivs: individualValueSpread(24),
      },
      'capture',
    )
    campaign.profile.collection.dilan.hidden.push('skill_yanmo')
    for (const gender of [Gender.Male, Gender.Female]) {
      campaign.profile = collect(
        content,
        campaign.profile,
        { family: 'xiaoxiaokui', gender, nature: 'Hardy', ivs: individualValueSpread(24) },
        'capture',
      )
    }
    for (const family of content.families) {
      if (family.finale || campaign.profile.collection[family.id]) continue
      campaign.profile = collect(
        content,
        campaign.profile,
        { family: family.id, nature: 'Hardy', ivs: individualValueSpread(24) },
        'capture',
      )
    }
    for (const starters of [['dilan', 'xiuxiu'], ['dilan']]) {
      campaign.profile = award(campaign.profile, { kind: 'clear', starters, team: starters })
    }
    await commitCheckpoint(store, content, null, campaign)
    return Object.keys(campaign.profile.collection).length
  } finally {
    await env.close()
  }
}

// Fixed checkpoint for presenting the finale without playing through the campaign.
export async function stageFinale(scanner = false, story: 'joseph' | 'satan' | 'stargazer' = 'joseph', wins = 59) {
  const { launch, starterOptions, initialFamilies } = await import('@arcadia-eternity/expedition')
  const { grow } = await import('../../../expedition/src/world/roster')
  const env = await openExpeditionEnvironment('standard', new AbortController().signal)
  try {
    const { content } = env
    const { jumpToRoad } = await import('@arcadia-eternity/expedition/debug')
    const seed = { joseph: 'voyage-0', satan: 'voyage-2', stargazer: 'voyage-1' }[story]
    const campaign = standardCampaign(content, seed)
    const c = launch(
      content,
      campaign,
      seed,
      initialFamilies.map(k => starterOptions(content, campaign.profile, k).choice),
    )
    if (scanner) c.run = content.rewards.grantRelic(c.run, 'scanner')
    while (c.run.wins < wins) {
      const road = roadWindow(content, c)
      c.run = grow(content, { ...c.run, path: road.offers[0].path, wins: c.run.wins + 1 })
    }
    await commitCheckpoint(lampLocalStore(usePlayerStore().id), content, null, jumpToRoad(content, c, wins))
  } finally {
    await env.close()
  }
}

export async function stageOrdinaryReward({
  burn = false,
  merchant = false,
  bagItems = false,
  rageReward = false,
  withMoves = false,
  pendingMove = false,
} = {}) {
  const { continueOrdinaryEncounter, initialFamilies, launch, marketWindow, starterOptions } =
    await import('@arcadia-eternity/expedition')
  const { grow } = await import('../../../expedition/src/world/roster')
  const env = await openExpeditionEnvironment('standard', new AbortController().signal)
  try {
    const { content } = env
    // The merchant test needs a visit on the first chapter's route.
    const seed = merchant ? 'merchant-test' : 'interlude-test'
    const campaign = standardCampaign(content, seed)
    const c = launch(
      content,
      campaign,
      seed,
      initialFamilies.map(k => starterOptions(content, campaign.profile, k).choice),
    )
    c.run = { ...c.run, path: roadWindow(content, c).offers[0].path }
    for (let wins = 1; wins < (merchant ? 10 : 8); wins++) {
      c.run = grow(content, { ...c.run, wins })
      if (
        merchant ? !roadWindow(content, c).merchant : continueOrdinaryEncounter(content, c).run.phase.kind !== 'battle'
      )
        continue
      c.run = { ...c.run, phase: { kind: 'reward', round: 0, sequence: 0 } }
      if (rageReward) {
        c.run.modifiers['potion.rage'] = 1
        c.run.phase.offers = {
          free: ['potion.rage', 'capsule.regular', 'capsule.great', 'training.10'],
          shelf: [],
          sold: [],
          bound: {},
        }
      }
      if (burn) c.run.team[0].skills = ['skill_tahuochongzhuang']
      if (withMoves || pendingMove) {
        c.run.report = {
          income: 0,
          tickets: {},
          hatched: [],
          growth: c.run.team.map(({ id, species, level, skills }) => ({
            member: id,
            species,
            level,
            moves: skills,
            equipped: skills,
          })),
        }
        if (pendingMove) {
          const member = c.run.team[0]
          member.skills = member.skills.slice(1)
          c.run.report.growth[0].equipped = member.skills
        }
      }
      if (bagItems) {
        c.run.team[0].ivs = { ...individualValueSpread(31), atk: 23 }
        const gem = content.rewards.items.find(d => d.gem && d.bind?.mode === 'choice' && d.targets(c.run).length)
        if (!gem?.bind) throw Error('No skill gem')
        const targets = gem.targets(c.run)
        const group = gem.bind.group(targets[0])
        c.run.phase.offers = {
          free: ['training.10', gem.id, 'training.iv.high'],
          shelf: [],
          sold: [],
          bound: {},
          choices: { [gem.id]: targets.filter(t => gem.bind!.group(t) === group) },
        }
      }
      const market = marketWindow(content, c)
      await commitCheckpoint(lampLocalStore(usePlayerStore().id), content, null, market.actions.checkpoint.state)
      return wins
    }
    throw new Error(merchant ? 'Expected a visiting merchant' : 'Expected an ordinary wild encounter')
  } finally {
    await env.close()
  }
}

export async function stageMultiLineEvent() {
  return stageRoadEvent(false, 'traveller')
}

export async function stageCombatEvent() {
  return stageRoadEvent(true, 'grass-defense')
}

function previewChoice(content: ExpeditionContent, c: Journey, key: string) {
  const preview = roadWindow(content, c)
  const action = preview.choose(key)
  if (!preview.actions.canExecute(action)) return
  preview.actions.execute(action)
  return preview.actions.checkpoint.state
}

export async function stageRoadEvent(combat: boolean, target: string) {
  const { initialFamilies, launch, starterOptions } = await import('@arcadia-eternity/expedition')
  const { grow } = await import('../../../expedition/src/world/roster')
  const env = await openExpeditionEnvironment('standard', new AbortController().signal)
  try {
    const { content } = env
    const seeds = target === 'track-champions' ? [17] : Array.from({ length: 60 }, (_, i) => i)
    for (const i of seeds) {
      const seed = 'dialogue-layout-' + i
      const campaign = standardCampaign(content, seed)
      // The first arena invitation takes priority over ordinary sand events.
      if (target === 'track-champions') campaign.profile.sandArenaInvited = true
      const c = launch(
        content,
        campaign,
        seed,
        initialFamilies.map(k => starterOptions(content, campaign.profile, k).choice),
      )
      for (let wins = 1; wins < breaks[6]; wins++) {
        c.run = grow(content, { ...c.run, path: roadWindow(content, c).offers[0].path, wins })
        const road = roadWindow(content, c)
        const event = road.event
        if (!event || road.merchant || event.id !== target) continue
        let label = event.title
        if (combat) {
          const option = event.options.find(o => {
            return previewChoice(content, c, o.key)?.run.phase.kind === 'battle'
          })
          if (!option) continue
          label = option.label
        }
        await commitCheckpoint(lampLocalStore(usePlayerStore().id), content, null, c)
        return label
      }
    }
    throw new Error(`Expected ${target}${combat ? ' with a battle option' : ''}`)
  } finally {
    await env.close()
  }
}

export async function stageRouteChoice() {
  const { initialFamilies, launch, starterOptions } = await import('@arcadia-eternity/expedition')
  const { grow } = await import('../../../expedition/src/world/roster')
  const env = await openExpeditionEnvironment('standard', new AbortController().signal)
  try {
    const { content } = env
    for (let index = 0; index < 30; index++) {
      const seed = 'route-selection-' + index
      const campaign = standardCampaign(content, seed)
      const c = launch(
        content,
        campaign,
        seed,
        initialFamilies.map(k => starterOptions(content, campaign.profile, k).choice),
      )
      while (c.run.wins < breaks[6]) {
        const road = roadWindow(content, c)
        if (road.offers.length > 1) {
          // Camp events hide the fork until the player resolves them.
          let checkpoint = road.event ? undefined : c
          for (const option of road.event?.options ?? []) {
            const next = previewChoice(content, c, option.key)
            if (!next || next.run.recall || next.run.phase.kind !== 'road' || next.run.wins !== c.run.wins) continue
            const fork = roadWindow(content, next)
            if (fork.event || fork.merchant || fork.offers.length < 2) continue
            checkpoint = next
            break
          }
          if (checkpoint && !road.merchant) {
            await commitCheckpoint(lampLocalStore(usePlayerStore().id), content, null, checkpoint)
            return
          }
        }
        c.run = grow(content, { ...c.run, path: road.offers[0].path, wins: c.run.wins + 1 })
      }
    }
    throw new Error('Expected a route choice')
  } finally {
    await env.close()
  }
}

export async function stageCamp() {
  const { initialFamilies, launch, roadWindow, starterOptions } = await import('@arcadia-eternity/expedition')
  const { grow } = await import('../../../expedition/src/world/roster')
  const env = await openExpeditionEnvironment('standard', new AbortController().signal)
  try {
    const { content } = env
    for (let i = 0; i < 30; i++) {
      const seed = 'camp-interaction-' + i
      const campaign = standardCampaign(content, seed)
      const c = launch(
        content,
        campaign,
        seed,
        initialFamilies.map(k => starterOptions(content, campaign.profile, k).choice),
      )
      c.run = grow(content, { ...c.run, path: roadWindow(content, c).offers[0].path, wins: 10 })
      const lead = c.run.team[0]
      if (lead.skills.length < 2) continue
      const [forgotten, ...skills] = lead.skills
      c.run.team[0] = { ...lead, skills, forgotten: [forgotten] }
      const { event, merchant } = roadWindow(content, c)
      if (merchant || event?.id !== 'camp' || !event.options.some(o => o.key.startsWith('recall/'))) continue
      await commitCheckpoint(lampLocalStore(usePlayerStore().id), content, null, c)
      return
    }
    throw new Error('Expected a camp with a recall option')
  } finally {
    await env.close()
  }
}

export async function stageFullTeamEventRecruitment() {
  const { initialFamilies, launch, starterOptions } = await import('@arcadia-eternity/expedition')
  const { receiveGift } = await import('../../../expedition/src/run/capture')
  const { grow } = await import('../../../expedition/src/world/roster')
  const env = await openExpeditionEnvironment('standard', new AbortController().signal)
  try {
    const { content } = env
    const campaign = standardCampaign(content, 'mobile-event-recruitment')
    const journey = launch(
      content,
      campaign,
      'mobile-event-recruitment',
      initialFamilies.map(k => starterOptions(content, campaign.profile, k).choice),
    )
    journey.run = grow(content, { ...journey.run, path: roadWindow(content, journey).offers[0].path, wins: 1 })
    const source = journey.run.team[0]
    journey.run.team = Array.from({ length: 6 }, (_, index) => ({
      ...source,
      id: source.id.slice(0, -1) + index,
      name: source.name + ' ' + (index + 1),
    }))
    journey.run.lead = journey.run.team[0].id
    journey.run.visit = { wins: journey.run.wins, id: 'traveller-arrival', choice: 'join' }
    journey.run.seenEvents = [...(journey.run.seenEvents ?? []), 'traveller-arrival']
    const recruited = receiveGift(content, journey, 'pet_abao', '草目 · 阿宝的旅行计划', {
      region: 'grass',
      location: 'grass',
    })
    await commitCheckpoint(lampLocalStore(usePlayerStore().id), content, null, recruited)
  } finally {
    await env.close()
  }
}

// Stage the accepted invitation, retaining its real booking and battle seed.
export async function stageShadowTrial() {
  const { launch, starterOptions, initialFamilies } = await import('@arcadia-eternity/expedition')
  const { grow, loadout } = await import('../../../expedition/src/world/roster')
  const { regionalTrial } = await import('../../../expedition/src/world/regionalTrial')
  const { exits } = await import('../../../expedition/src/world/schedule')
  const env = await openExpeditionEnvironment('standard', new AbortController().signal)
  try {
    const { content } = env
    // With the shipped dual-element rules, two Waterfalls cross half HP and the fourth wins.
    const seed = 'guardian-later-15'
    const campaign = standardCampaign(content, seed)
    const c = launch(
      content,
      campaign,
      seed,
      initialFamilies.map(k => starterOptions(content, campaign.profile, k).choice),
    )
    const path: string[] = []
    while (path.length < 3) {
      const next = exits(content.world!, seed, path)
      path.push(next.includes('shadow') ? 'shadow' : next[0])
    }
    const trialPlan = regionalTrial(content, c.run, path)!.plan
    while (c.run.wins < trialPlan.battle) c.run = grow(content, { ...c.run, wins: c.run.wins + 1 })
    c.run = {
      ...c.run,
      path,
      trialPlan,
      wins: trialPlan.at,
      eventPace: { gap: 0, history: ['story', 'story', 'story', 'story'] },
    }
    for (const member of c.run.team) {
      if (member.species === 'pet_dilante') member.partnerGems = { survival: 1, berserk: 1 }
      member.skills = loadout(content.index, member.species, member.level, true)
      member.ivs = individualValueSpread(31)
      const base = content.index.getSpecies(member.species).baseStats
      member.evs[base.atk > base.spa ? 'atk' : 'spa'] = 252
      member.evs.spe = 252
      member.evs.hp = 6
    }
    const road = roadWindow(content, c)
    road.actions.execute(road.choose('track'))
    const tracked = road.actions.checkpoint.state
    await commitCheckpoint(lampLocalStore(usePlayerStore().id), content, null, {
      ...tracked,
      run: { ...tracked.run, wins: trialPlan.battle },
    })
  } finally {
    await env.close()
  }
}

export async function stageFullEscort() {
  const { initialFamilies, launch, receiveGift, starterOptions } = await import('@arcadia-eternity/expedition')
  const { jumpToRoad } = await import('@arcadia-eternity/expedition/debug')
  const env = await openExpeditionEnvironment('standard', new AbortController().signal)
  try {
    const { content } = env
    const seed = 'lantern-fight'
    const campaign = standardCampaign(content, seed)
    const starters = initialFamilies.map(k => starterOptions(content, campaign.profile, k).choice)
    let c = jumpToRoad(content, launch(content, campaign, seed, starters), 2)
    for (const species of ['pet_abao', 'pet_xiaoxiaokui', 'pet_lulu']) {
      c = receiveGift(content, c, species, '草目', { region: 'grass', location: species })
    }
    const road = roadWindow(content, c, 'lantern-watch')
    road.actions.execute(road.choose('fight'))
    await commitCheckpoint(lampLocalStore(usePlayerStore().id), content, null, road.actions.checkpoint.state)
    return c.run.team[5].name
  } finally {
    await env.close()
  }
}

export async function stageKaiyi() {
  const { createMember, launch, starterOptions } = await import('@arcadia-eternity/expedition')
  const { jumpToRoad } = await import('@arcadia-eternity/expedition/debug')
  const env = await openExpeditionEnvironment('standard', new AbortController().signal)
  try {
    const { content } = env
    const seed = 'nectar-18'
    const campaign = standardCampaign(content, seed)
    const c = jumpToRoad(
      content,
      launch(content, campaign, seed, [starterOptions(content, campaign.profile, 'dilan').choice]),
      11,
    )
    for (const [family, name, skills] of [
      ['kaisa', '凯萨', ['skill_huoquan', 'skill_huanghuo', 'skill_yandihuangyanshan']],
      ['leiyi', '雷伊', ['skill_fengchidianche', 'skill_jingleiqie', 'skill_shanguangji', 'skill_leishentianmingshan']],
    ] as const) {
      const member = createMember(content, family, {
        species: 'pet_' + family,
        name,
        nature: 'Hardy',
        level: 100,
        skills: [...skills],
        ivs: individualValueSpread(31),
      })
      member.partnerGems = { survival: family === 'leiyi' ? 1 : 2 }
      member.emblem = family === 'leiyi' ? 'mark_emblem_juexing' : 'mark_emblem_yangyan'
      if (family === 'leiyi') {
        member.forgotten = ['skill_baiguangren']
        member.unequipped = ['skill_chongdian']
        member.gems = { efficient: ['skill_fengchidianche'], force: ['skill_jingleiqie'] }
      }
      c.profile = collect(content, c.profile, { ...member, family }, 'capture')
      c.run.team.unshift(member)
    }
    c.profile.unlockedFusions = ['expedition:pet_kaiyi']
    c.run = content.rewards.grantRelic(c.run, 'infinite-ring')
    c.run.coins = 10000
    c.run.lead = c.run.team[0].id
    c.run.phase = {
      kind: 'reward',
      round: 0,
      sequence: 0,
      offers: { free: ['nectar.sweet'], shelf: ['memory-mushroom'], sold: [], bound: {} },
    }
    await commitCheckpoint(lampLocalStore(usePlayerStore().id), content, null, c)
  } finally {
    await env.close()
  }
}
