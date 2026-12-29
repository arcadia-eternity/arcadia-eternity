import { it, expect } from 'vitest'
import { Gender, individualValueSpread } from '@arcadia-eternity/const'
import {
  archiveJourney,
  checkpointFor,
  readCheckpoint,
  gemOpening,
  defineSkillGems,
  standardGems,
  standardPartnerGems,
  prepareExpedition,
  collect,
  createMember,
  lastDeparture,
  launch,
  newProfile,
  recallWindow,
  roadWindow,
  marketWindow,
  registerRewards,
  standardEconomy,
  registerExpedition,
  restore,
  journey,
  recordCapture,
  captureWindow,
  standardCampaign,
  starterOptions,
  mostLikelyGender,
  type WorldDefinition,
  type Journey,
} from '../src'
import { emblemReward } from '../src/standard/emblem'
import { memoryRewards, getRecallChoices } from '../src/standard/memory'
import { fits, selectLoadout } from '../src/world/slots'
import { learnTrialMoves, updateGrowthReport } from '../src/run/report'
import { experienceAt } from '../src/run/experience'
import { joiningMember, advanceMember, grow, encounterFor, ordinaryMoves } from '../src/world/roster'
import { auditCampaign, groups, index, config, data } from './base'

const north = ['grass', 'water', 'fire', 'ice']
const areas = [...north, 'wind', 'bug']
const site = (species: string) => ({ species, location: species })
const world: WorldDefinition = {
  revision: 'slot-contract',
  origins: north,
  regions: areas.map(id => ({
    id,
    name: id,
    common: [site('pet_qilu')],
    uncommon: [],
    leaders: [site('pet_buer')],
    exits: north.includes(id) ? north.filter(k => k !== id) : undefined,
  })),
  chapters: areas.map(() => ({ first: 8, last: 18, challenge: 21, trainers: [] })),
  invitations: [],
  stories: [
    {
      id: 'satan',
      title: '七宗炼狱',
      hint: '裂隙',
      warning: '变身',
      rare: [site('pet_buer'), site('pet_lanmiao')],
      guards: ['pet_qilu'],
      guardCount: 1,
      guardSite: '七宗回廊',
      final: site('pet_sadan'),
      moves: ['skill_mingwangmieshi'],
    },
  ],
  ending: [92, 94, 97, 100],
  budget: 10,
  startLevel: 15,
  training: { north: 2, south: 1, catchUpGap: 4, recovery: 0.3 },
  growth: [
    { from: 'pet_dilan', to: 'pet_didilan', level: 16 },
    { from: 'pet_didilan', to: 'pet_dilante', level: 32 },
  ],
}
const gemIndex = prepareExpedition({ config, groups }, data, index.revision, index.effectIds).index
const bindings = defineSkillGems(standardGems(data.marks), standardPartnerGems)
  .rewards(gemIndex)
  .filter(item => item.id === 'aim.heavy' || item.id === 'partner.resolve')
  .map(item => ({ ...item, targets: () => [] }))
const catalog = registerRewards({
  ...standardEconomy,
  relics: standardEconomy.relics.filter(d => d.id === 'memory-spores'),
  weights: { ...standardEconomy.weights, memory: 10 },
  items: [...memoryRewards(index), ...bindings],
})
const content = registerExpedition(
  index,
  groups,
  {
    ...config,
    families: config.families.map(f =>
      f.id === 'sadan' ? { ...f, finale: { required: ['dilan'], roster: ['xiuxiu'], minimum: 1 } } : f,
    ),
  },
  catalog,
  world,
)
const account = { account: 'slots', platform: 'lamp' } as const
const normals = ['skill_paida', 'skill_shuipao', 'skill_tuoli', 'skill_ruodiangongji']
const old = 'skill_paida'
const hidden = 'skill_shuihuajianshe'
function start() {
  const profile = collect(
    content,
    newProfile('slots'),
    { family: 'dilan', ivs: individualValueSpread(20), nature: 'Hardy' },
    'starter',
  )
  const c = launch(content, { profile, run: null, attempts: 0 }, 'seed', [
    starterOptions(content, profile, 'dilan').choice,
  ])
  return c
}
function restored(c: Journey) {
  const saved = checkpointFor(content, account, 1, c)
  return journey(restore(content, account, JSON.parse(JSON.stringify(saved))).campaign)
}
it('remembers departure order across slots and only infers the latest attempt for older saves', () => {
  const campaign = standardCampaign(content, 'lineup')
  const starter = (id: string) => starterOptions(content, campaign.profile, id).choice
  const first = launch(content, campaign, 'first', [starter('dilan')])
  const second = launch(content, { ...first, run: null }, 'second', [starter('laao'), starter('xiuxiu')])
  expect(campaign.profile.lastStarters).toBeUndefined()
  expect(first.profile.lastStarters).toEqual(['dilan'])
  const saved = checkpointFor(content, account, 1, { ...second, run: first.run })
  expect(lastDeparture(saved)).toEqual(['laao', 'xiuxiu'])

  delete saved.campaign.profile.lastStarters
  expect(lastDeparture(saved)).toBeUndefined()
  saved.parked = [{ run: second.run }]
  expect(lastDeparture(saved)).toEqual(['laao', 'xiuxiu'])
  second.run.team.reverse()
  second.run.phase = { kind: 'failed' }
  const archived = archiveJourney(second)
  const legacy = checkpointFor(content, account, 2, { ...archived, run: first.run })
  delete legacy.campaign.profile.lastStarters
  expect(lastDeparture(legacy)).toEqual(['laao', 'xiuxiu'])
})

it('remembers each departure loadout independently of captures, drafts and later runs', () => {
  const pet = { family: 'dilan', ivs: individualValueSpread(20), nature: 'Hardy' }
  const initial = collect(content, newProfile('slots'), pet, 'starter')
  const profile = collect(content, initial, { ...pet, nature: 'Modest', hidden }, 'capture')
  const choice = { ...starterOptions(content, profile, 'dilan').choice, nature: 'Modest', skills: [hidden, old] }
  const first = launch(content, { profile, run: null, attempts: 0 }, 'first', [choice])
  expect(profile.collection.dilan.lastStarter).toBeUndefined()
  const next = collect(
    content,
    collect(content, first.profile, pet, 'capture'),
    { ...pet, family: 'xiuxiu' },
    'starter',
  )
  const second = launch(content, { profile: next, run: null, attempts: 1 }, 'second', [
    starterOptions(content, next, 'xiuxiu').choice,
  ])
  const saved = restored(second).profile
  starterOptions(content, saved, 'dilan').choice.skills.pop()
  expect(starterOptions(content, saved, 'dilan').choice).toEqual(choice)
  saved.collection.dilan.lastStarter = { nature: 'missing', skills: ['missing'] }
  expect(starterOptions(content, saved, 'dilan').choice).toEqual(starterOptions(content, profile, 'dilan').choice)
})
it('remembers captured genders even when declining a recruit, and only launches unlocked choices', () => {
  const c = start()
  const target = createMember(content, 'wild', {
    species: 'pet_qilu',
    name: '奇鲁',
    level: 15,
    nature: 'Hardy',
    skills: ordinaryMoves(index, 'pet_qilu', 15),
    ivs: individualValueSpread(20),
  })
  function catchAndDecline(current: Journey, gender: Gender) {
    const window = captureWindow(content, recordCapture(content, current, { ...target, gender }, 1))
    window.actions.execute(window.recruit('keep'))
    return window.actions.checkpoint.state
  }
  const first = catchAndDecline(c, Gender.Male)
  const options = starterOptions(content, first.profile, 'qilu')
  expect(options.genders).toEqual([Gender.Male])
  expect(options.choice.gender).toBe(Gender.Male)
  const choice = { ...options.choice, gender: Gender.Female }
  expect(() => launch(content, { ...first, run: null }, 'locked', [choice])).toThrow(/Locked starter gender/)
  const both = catchAndDecline(catchAndDecline(first, Gender.Male), Gender.Female)
  const next = restored(launch(content, { ...both, run: null }, 'next', [choice]))
  expect(next.run.team[0].gender).toBe(Gender.Female)
  const saved = starterOptions(content, next.profile, 'qilu')
  expect(saved.genders).toEqual([Gender.Male, Gender.Female])
  expect(saved.choice).toEqual(choice)
})

it('uses the most likely gender for old catches and keeps existing gender records and team members', () => {
  const c = start()
  const pet = { family: 'qilu', ivs: individualValueSpread(20), nature: 'Hardy' }
  c.profile = collect(content, c.profile, pet, 'capture')
  c.profile = collect(content, c.profile, { ...pet, family: 'lanmiao', gender: Gender.Female }, 'capture')
  const recruit = createMember(content, 'wild', {
    name: '奇鲁',
    nature: pet.nature,
    skills: ordinaryMoves(index, 'pet_qilu', 15),
    species: 'pet_qilu',
    level: 15,
    ivs: pet.ivs,
  })
  c.run.team.push({ ...recruit, gender: Gender.Male })
  const old = checkpointFor(content, account, 1, c)
  for (const revision of [content.revision, 'older']) {
    const { save } = readCheckpoint(content, account, { ...old, revision })
    const { profile, run } = save.campaign
    expect(profile.collection.qilu.genders).toEqual([Gender.Female])
    expect(profile.collection.lanmiao.genders).toEqual([Gender.Female])
    expect(profile.collection.dilan.genders).toBeUndefined()
    expect(run?.team[1].gender).toBe(Gender.Male)
    const { choice } = starterOptions(content, profile, 'qilu')
    expect(choice.gender).toBe(Gender.Female)
    const next = launch(content, { ...save.campaign, run: null }, 'next', [choice])
    expect(next.run.team[0].gender).toBe(Gender.Female)
    const updated = collect(content, profile, { ...pet, gender: Gender.Male }, 'capture')
    expect(updated.collection.qilu.genders).toEqual([Gender.Female, Gender.Male])
  }
  expect(old.campaign.profile.collection.qilu.genders).toBeUndefined()
})

it('defaults tied gender weights to male except for genderless species', () => {
  expect(mostLikelyGender([5, 5])).toBe(Gender.Male)
  expect(mostLikelyGender([3, 7])).toBe(Gender.Male)
  expect(mostLikelyGender([8, 2])).toBe(Gender.Female)
  expect(mostLikelyGender([0, 0])).toBe(Gender.NoGender)
  expect(mostLikelyGender(null)).toBe(Gender.NoGender)
  expect(mostLikelyGender('Fusion')).toBe(Gender.Fusion)
})

it('uses four normal slots and one climax and rejects a fifth normal', () => {
  const c = start()
  const fifth = [...normals, hidden]
  expect(fits(index, fifth)).toBe(false)
  expect(fits(index, ['skill_wujindaxuanwo', 'skill_mingwangmieshi'])).toBe(false)
  expect(selectLoadout(index, [...fifth, 'skill_wujindaxuanwo'])).toEqual([...normals, 'skill_wujindaxuanwo'])
  c.profile.collection.dilan.hidden.push(hidden)
  expect(() =>
    launch(content, { profile: c.profile, run: null, attempts: 0 }, 'invalid', [
      { ...starterOptions(content, c.profile, 'dilan').choice, skills: fifth },
    ]),
  ).toThrow(/普通/)
  c.run.team[0].skills = fifth
  expect(() => auditCampaign(content, c)).toThrow(/普通/)
})
it('preserves unequipped moves and their gems across evolution and equipping', () => {
  const c = start()
  c.run.team[0].partnerGems = { resolve: 1 }
  c.run.team[0].gems = { heavy: [old] }
  const unequipped = restored({
    ...c,
    run: {
      ...c.run,
      team: [{ ...c.run.team[0], skills: normals.slice(1), unequipped: [old] }],
    },
  })
  const grown = grow(content, unequipped.run)
  expect(grown.team[0].species).toBe('pet_didilan')
  expect(grown.team[0].skills).toEqual(normals.slice(1))
  const afterSave = restored({ ...c, run: grown })
  expect(afterSave.run.team[0].gems.heavy).toEqual([old])
  expect(gemOpening(afterSave.run.team[0])[0].params?.loadout).not.toContain(old)
  const back = roadWindow(content, afterSave)
  back.actions.execute(back.equip(grown.lead, old))
  expect(back.actions.checkpoint.state.run.team[0].skills).toEqual([...normals.slice(1), old])
  expect(back.actions.checkpoint.state.run.team[0].partnerGems).toEqual({ resolve: 1 })
  expect(gemOpening(back.actions.checkpoint.state.run.team[0])[0].params?.loadout).toContain(old)
  expect(c.run.team[0].skills).toEqual(normals)
})
it('limits a mushroom to one owner, persists spore uses and restores the market on stop without learning an unearned move', () => {
  const c = start()
  c.run.path = roadWindow(content, c).offers[0].path
  c.run.wins = 1
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  c.run.modifiers.relics = { 'memory-spores': 2 }
  c.run.team[0].gems = { heavy: [old] }
  const target = c.run.lead
  expect(getRecallChoices(content, c, target)).toEqual([])
  c.profile.collection.dilan.hidden.push(hidden, 'skill_yanmo')
  const shop = marketWindow(content, c)
  shop.actions.execute(shop.take('memory-mushroom', target))
  const granted = restored(shop.actions.checkpoint.state)
  const pending = marketWindow(content, granted)
  expect(pending.previewRoad().run.recall).toBeUndefined()
  expect(pending.previewRoad().run.statistics?.choices).toBeUndefined()
  expect(pending.actions.canExecute(pending.pass())).toBe(false)
  expect(() => pending.changeRoad(pending.previewRoad())).toThrow('Recall in progress')
  expect(() =>
    auditCampaign(content, { ...granted, run: { ...granted.run, recall: { member: 'x'.repeat(21), remaining: 1 } } }),
  ).toThrow(/Invalid recall/)
  const first = recallWindow(content, granted)
  const cancel = recallWindow(content, granted)
  cancel.actions.execute(cancel.stop())
  const retry = marketWindow(content, restored(cancel.actions.checkpoint.state))
  expect(retry.actions.checkpoint.state.run.statistics?.choices).toBeUndefined()
  expect(retry.actions.canExecute(retry.take('memory-mushroom', target))).toBe(true)
  expect(first.remaining).toBe(3)
  expect(() => roadWindow(content, granted)).toThrow()
  expect(first.actions.canExecute(first.learn(hidden, null))).toBe(false)
  expect(first.actions.canExecute(first.learn('skill_dixiulazhinu', old))).toBe(false)
  first.actions.execute(first.learn(hidden, old))
  const second = recallWindow(content, restored(first.actions.checkpoint.state))
  expect(second.remaining).toBe(2)
  expect(second.member.id).toBe(target)
  expect(second.member.skills).toEqual([...normals.filter(move => move !== old), hidden])
  expect(second.member.gems.heavy).toEqual([old])
  expect(gemOpening(second.member)).toEqual([])
  expect(second.choices.map(k => k.move)).toContain(old)
  second.actions.execute(second.learn(old, hidden))
  const last = recallWindow(content, restored(second.actions.checkpoint.state))
  expect(last.remaining).toBe(1)
  last.actions.execute(last.stop())
  const complete = restored(last.actions.checkpoint.state)
  expect(complete.run.recall).toBeUndefined()
  expect(complete.run.team[0].skills).toEqual([...normals.filter(move => move !== old), old])
  expect(complete.profile).toEqual({
    ...c.profile,
    itemDiscoveries: [...(c.profile.itemDiscoveries ?? []), 'memory-mushroom'],
  })
  expect(gemOpening(complete.run.team[0])[0].params?.loadout).toContain(old)
  const resumed = marketWindow(content, complete)
  resumed.actions.execute(resumed.pass())
  expect(roadWindow(content, resumed.actions.checkpoint.state).offers.length).toBeGreaterThan(0)
})
it('rolls only native wild emblems deterministically, carries them on capture and never grants them to a starter', () => {
  const c = start()
  const stop = {
    id: 'wild',
    kind: 'wild' as const,
    location: 'water',
    region: 'water',
    level: 15,
    roster: ['pet_dilan'],
    capture: 0.5,
  }
  const rolls = Array.from(
    { length: 48 },
    (_, i) => encounterFor(content, { ...c.run, seed: String(i) }, stop).enemies[0],
  )
  const i = rolls.findIndex(m => m.emblem)
  expect(i).toBeGreaterThanOrEqual(0)
  const target = rolls[i]
  expect(target.emblem).toBe('mark_emblem_zhuiji')
  expect(encounterFor(content, { ...c.run, seed: String(i) }, stop).enemies[0]).toEqual(target)
  const scripted = encounterFor(content, { ...c.run, seed: String(i) }, { ...stop, capture: undefined })
  expect(scripted.enemies[0].emblem).toBeUndefined()
  const taken = recordCapture(content, c, target, 1)
  const phase = captureWindow(content, taken)
  phase.actions.execute(phase.recruit('append'))
  const result = phase.actions.checkpoint.state
  expect(result.run.team[1].emblem).toBe(target.emblem)
  const again = launch(content, { profile: result.profile, run: null, attempts: 1 }, 'again', [
    starterOptions(content, result.profile, 'dilan').choice,
  ])
  expect(again.run.team[0].emblem).toBeUndefined()
})
it('requires a living partner before a paired emblem can be offered or applied', () => {
  const c = start()
  const pair = ['pet_dayanzai', 'pet_maoguai'].map(species =>
    createMember(content, species, {
      species,
      name: species,
      skills: [old],
      nature: 'Hardy',
      ivs: individualValueSpread(20),
      level: 30,
    }),
  )
  const d = emblemReward(index)
  c.run.team = [pair[0]]
  const target = pair[0].id + '/mark_emblem_pengyou'
  expect(d.targets(c.run)).not.toContain(target)
  expect(() => d.apply(c, target, catalog.benefits(c.run))).toThrow()
  c.run.team = pair
  expect(d.targets(c.run)).toContain(target)
  expect(d.targets(c.run)).toContain(pair[1].id + '/mark_emblem_huoban')
  pair[1].hp = 0
  expect(d.targets(c.run)).not.toContain(target)
})

it.each(['free', 'shop'] as const)('lets the player choose any eligible mushroom recipient from %s', source => {
  const c = start()
  c.run.coins = 1000
  const lead = c.run.team[0]
  const partner = createMember(content, 'recall-partner', lead)
  const ineligible = createMember(content, 'recall-ineligible', {
    ...lead,
    level: 1,
    skills: [...new Set([...ordinaryMoves(index, lead.species, 1), hidden])],
  })
  c.run.team.push(partner, ineligible)
  c.profile.collection.dilan.hidden.push(hidden)
  const key = 'memory-mushroom'
  c.run.phase = {
    kind: 'reward',
    round: 0,
    sequence: 0,
    offers: { free: source === 'free' ? [key] : [], shelf: source === 'shop' ? [key] : [], bound: {}, sold: [] },
  }
  const market = marketWindow(content, c)
  const action = (target: string) => (source === 'free' ? market.take(key, target) : market.buy(key, target, source))
  expect(market.targets(c, key)).toEqual([lead.id, partner.id])
  expect(market.actions.canExecute(action(lead.id))).toBe(true)
  expect(market.actions.canExecute(action(ineligible.id))).toBe(false)
  market.actions.execute(action(partner.id))
  expect(market.actions.checkpoint.state.run.recall?.member).toBe(partner.id)
})

it('requires a mushroom to replace an equipped move with another ordinary move', () => {
  const c = start()
  const member = c.run.team[0]
  member.skills = [old]
  const next = ordinaryMoves(index, member.species, member.level).find(move => move !== old)!
  const road = roadWindow(content, c)
  expect(road.actions.canExecute(road.equip(member.id, next))).toBe(true)
  road.actions.execute(road.equip(member.id, next))
  expect(road.actions.checkpoint.state.run.team[0].skills).toEqual([old, next])

  c.run.phase = {
    kind: 'reward',
    round: 0,
    sequence: 0,
    offers: { free: ['memory-mushroom'], shelf: [], bound: {}, sold: [] },
  }
  const market = marketWindow(content, c)
  market.actions.execute(market.take('memory-mushroom', member.id))
  const recall = recallWindow(content, market.actions.checkpoint.state)
  expect(recall.actions.canExecute(recall.learn(next, old))).toBe(true)
  recall.actions.execute(recall.learn(next, old))
  const after = recall.actions.checkpoint.state.run
  expect(after.team[0].skills).toEqual([next])
  expect(after.team[0].forgotten).toContain(old)
  expect(after.recall).toBeUndefined()
})

async function campWithRecall() {
  const { standardEvents } = await import('../src/standard/events')
  const game = registerExpedition(
    index,
    groups,
    { ...config, families: content.families },
    registerRewards({
      ...standardEconomy,
      weights: { ...standardEconomy.weights, memory: 10, emblem: 8 },
      items: [...memoryRewards(index), emblemReward(index)],
    }),
    world,
    undefined,
    standardEvents(new Map()).filter(e => e.id === 'camp'),
  )
  const c = start()
  c.run.path = roadWindow(game, c).offers[0].path
  c.run.wins = 10
  c.profile.collection.dilan.hidden.push(hidden)
  return { game, c }
}

it('lets the party leave camp without recalling when all emblems are equipped', async () => {
  const { game, c } = await campWithRecall()
  for (const m of c.run.team) m.emblem = index.getSpecies(m.species).emblem[0]
  const camp = roadWindow(game, c)
  expect(camp.event!.options.some(o => o.emblem)).toBe(false)
  expect(camp.event!.options.some(o => o.key.startsWith('recall/'))).toBe(true)
  const team = structuredClone(c.run.team)
  camp.actions.execute(camp.choose('leave'))
  const after = camp.actions.checkpoint.state
  expect(after.run.team).toEqual(team)
  expect(after.run.visit).toMatchObject({ id: 'camp', choice: 'leave' })
  expect(roadWindow(game, after).event).toBeUndefined()
})

it('keeps the camp choice until the first successful recall', async () => {
  const { game, c } = await campWithRecall()
  const camp = roadWindow(game, c)
  const choice = 'recall/' + c.run.lead
  camp.actions.execute(camp.choose(choice))
  const preview = journey(
    restore(game, account, checkpointFor(game, account, 1, camp.actions.checkpoint.state)).campaign,
  )
  const cancel = recallWindow(game, preview)
  cancel.actions.execute(cancel.stop())
  const retry = roadWindow(game, cancel.actions.checkpoint.state)
  retry.actions.execute(retry.choose(choice))
  const panel = recallWindow(game, retry.actions.checkpoint.state)
  panel.actions.execute(panel.learn(hidden, old))
  expect(panel.actions.checkpoint.state.run.visit).toMatchObject({ id: 'camp', choice })
  expect(roadWindow(game, panel.actions.checkpoint.state).event).toBeUndefined()
})

it('charges a supply mushroom only once across saved spore uses', () => {
  const c = start()
  c.run.path = roadWindow(content, c).offers[0].path
  for (const wins of [10, 20]) {
    c.run.wins = wins
    c.run.path = roadWindow(content, c).offers[0].path
  }
  c.run.wins = 25
  c.run.coins = 10000
  c.run.modifiers.relics = { 'memory-spores': 2 }
  c.run.phase = { kind: 'reward', round: 0, sequence: 0, offers: { free: [], shelf: [], sold: [], bound: {} } }
  c.profile.collection.dilan.hidden.push(hidden)
  const market = marketWindow(content, c)
  const price = market.price(c, 'memory-mushroom', true)
  market.actions.execute(market.buy('memory-mushroom', c.run.lead, 'supply'))
  const first = recallWindow(content, restored(market.actions.checkpoint.state))
  first.actions.execute(first.learn(hidden, old))
  const charged = restored(first.actions.checkpoint.state)
  expect(charged.run.coins).toBe(10000 - price)
  const second = recallWindow(content, charged)
  second.actions.execute(second.learn(old, hidden))
  const last = recallWindow(content, restored(second.actions.checkpoint.state))
  last.actions.execute(last.stop())
  expect(last.actions.checkpoint.state.run.coins).toBe(10000 - price)
  expect(last.actions.checkpoint.state.run.statistics).toMatchObject({ purchases: 1, spent: price })
})

it('returns to the same sold shelf after a paid recall and rejects a second purchase', () => {
  const c = start()
  c.run.path = roadWindow(content, c).offers[0].path
  c.run.wins = 1
  c.run.coins = 1000
  const key = 'memory-mushroom'
  c.run.phase = { kind: 'reward', round: 0, sequence: 0, offers: { free: [], shelf: [key], bound: {}, sold: [] } }
  c.profile.collection.dilan.hidden.push(hidden)
  const market = marketWindow(content, c)
  market.actions.execute(market.buy(key, c.run.lead, 'shop'))
  const paid = restored(market.actions.checkpoint.state)
  expect(paid.run.coins).toBe(1000)
  const cancel = recallWindow(content, paid)
  cancel.actions.execute(cancel.stop())
  expect(restored(cancel.actions.checkpoint.state)).toEqual(restored(c))
  expect(market.actions.canExecute(market.pass())).toBe(false)
  const panel = recallWindow(content, paid)
  panel.actions.execute(panel.learn(hidden, old))
  const done = restored(panel.actions.checkpoint.state)
  expect(done.run.recall).toBeUndefined()
  expect(done.run.coins).toBe(600)
  expect(done.run.statistics).toMatchObject({ purchases: 1, spent: 400 })
  expect(done.run.phase).toMatchObject({ kind: 'reward', offers: { shelf: [key], sold: [key] } })
  const resumed = marketWindow(content, done)
  expect(resumed.actions.canExecute(resumed.buy(key, c.run.lead, 'shop'))).toBe(false)
})

it.each([
  [59, 60],
  [58, 62],
  [60, 61],
])('fills an empty climax slot on Xiuluosi growth from %i to %i', (level, target) => {
  const species = 'pet_xiuluosi'
  const skills = ordinaryMoves(index, species, 59).slice(-4)
  const member = { ...start().run.team[0], species, skills, level, experience: experienceAt(level) }
  const next = advanceMember(content, member, experienceAt(target))
  expect(next.skills).toEqual([...skills, 'skill_liehuofentianshao'])
})

it('respects deliberately removed climax moves and occupied climax slots during growth', () => {
  const species = 'pet_xiuluosi'
  const move = 'skill_liehuofentianshao'
  const skills = ordinaryMoves(index, species, 59).slice(-4)
  const member = { ...start().run.team[0], species, skills, level: 60, experience: experienceAt(60) }
  for (const state of [{ forgotten: [move] }, { unequipped: [move] }, { skills: [...skills, 'skill_wujindaxuanwo'] }]) {
    const before = { ...member, ...state }
    expect(advanceMember(content, before, experienceAt(61)).skills).toEqual(before.skills)
  }
})

it('reserves the chosen hidden climax through saves and evolution, with mushroom recall gated at level 60', () => {
  const { profile } = start()
  const move = 'skill_dixiulazhinu'
  const natural = 'skill_wujindaxuanwo'
  profile.collection.dilan.hidden.push(move)
  const { choice, moves } = starterOptions(content, profile, 'dilan')
  expect(moves).toContain(move)
  expect(choice.skills).not.toContain(move)
  const selected = { ...choice, skills: [...choice.skills, move] }
  const c = restored(launch(content, { profile, run: null, attempts: 0 }, 'reserve', [selected]))
  auditCampaign(content, c)
  expect(starterOptions(content, c.profile, 'dilan').choice.skills).toEqual(selected.skills)
  const m = c.run.team[0]
  expect(m.skills).toEqual(choice.skills)
  const before = advanceMember(content, m, experienceAt(59))
  const young = { ...c, run: { ...c.run, team: [before] } }
  expect(getRecallChoices(content, young, m.id).map(o => o.move)).not.toContain(move)
  expect(learnTrialMoves(content, [before], [{ member: m.id, skill: move }])[0].skills).not.toContain(move)
  expect(updateGrowthReport(content, young.run, before, before, [move]).growth[0].moves).not.toContain(move)
  const caught = joiningMember(content, { ...before, skills: [old, natural] })
  expect(caught.skills).toEqual([old])
  const normal = advanceMember(content, { ...before, reservedClimax: undefined }, experienceAt(60))
  expect(normal.skills).toContain(natural)
  const mature = { ...c, run: { ...c.run, team: [normal] } }
  const mushroom = content.rewards.item('memory-mushroom')
  const recall = recallWindow(content, mushroom.apply(mature, m.id, content.rewards.benefits(mature.run), content))
  recall.actions.execute(recall.learn(move, natural))
  const recalled = restored(recall.actions.checkpoint.state).run.team[0]
  expect(recalled.skills).toContain(move)
  expect(recalled.skills).not.toContain(natural)
  expect(before.skills).not.toContain(move)
  for (const level of [60, 62]) {
    const after = advanceMember(content, before, experienceAt(level))
    expect(after.skills).toContain(move)
    expect(after.skills).not.toContain(natural)
    expect(updateGrowthReport(content, c.run, before, after).growth[0]).toMatchObject({
      moves: [move],
      equipped: [move],
    })
    expect(getRecallChoices(content, { ...c, run: { ...c.run, team: [after] } }, m.id).map(o => o.move)).not.toContain(
      natural,
    )
  }
})

it('learns a natural climax beside four occupied normal slots', () => {
  const c = start()
  const m = c.run.team[0]
  m.level = 70
  m.skills = [...normals]
  const evolved = grow(content, c.run).team[0]
  expect(evolved.species).toBe('pet_dilante')
  expect(evolved.skills).toEqual([...normals, 'skill_wujindaxuanwo'])
})

it('lets only the member who just learned a skill replace an equipped move for free', () => {
  const c = start()
  const member = { ...c.run.team[0], species: 'pet_didilan', level: 25, skills: [...normals] }
  const other = { ...member, id: 'abcdefghijklmnopqrstu' }
  const incoming = 'skill_sashui'
  c.run.team = [member, other]
  c.run.path = roadWindow(content, c).offers[0].path
  c.run.wins = 1
  c.run.report = {
    income: 0,
    tickets: {},
    hatched: [],
    growth: [{ member: member.id, species: member.species, level: member.level, moves: [incoming], equipped: [] }],
  }
  const road = roadWindow(content, restored(c))
  expect(road.moveOptions(member, incoming)).toEqual({ equip: false, replace: normals })
  expect(road.moveOptions(other, incoming)).toEqual({ equip: false, replace: [] })
  expect(road.actions.canExecute(road.replaceNewMove(member.id, 'skill_jiliuchuanji', old))).toBe(false)
  expect(road.actions.canExecute(road.replaceNewMove(other.id, incoming, old))).toBe(false)
  expect(road.actions.canExecute(road.replaceNewMove(member.id, incoming, 'skill_jiliuchuanji'))).toBe(false)
  road.actions.execute(road.replaceNewMove(member.id, incoming, old))
  const next = road.actions.checkpoint.state
  expect(next.run.team[0].skills).toEqual([...normals.slice(1), incoming])
  expect(next.run.team[0].forgotten).toContain(old)
  expect(next.run.team[1].skills).toEqual(normals)
  expect(next.run.recall).toBeUndefined()
  expect(roadWindow(content, next).moveOptions(next.run.team[0], incoming)).toEqual({ equip: false, replace: [] })
})

it.each([false, true])(
  'offers the trial move to its winner without a level up (occupied climax: %s)',
  async occupied => {
    const { settleTrials } = await import('../src/profile/trials')
    const { learnTrialMoves, victoryReport } = await import('../src/run/report')
    const c = start()
    const skill = 'skill_dixiulazhinu'
    const previous = 'skill_wujindaxuanwo'
    const member = {
      ...c.run.team[0],
      species: 'pet_dilante',
      level: 60,
      skills: occupied ? [...normals, previous] : normals,
    }
    const other = { ...member, id: 'abcdefghijklmnopqrstu' }
    c.run.path = roadWindow(content, c).offers[0].path
    c.run.team = [member, other]
    const run = { ...c.run, wins: 1 }
    const trial = settleTrials(content, c.profile, run, member.id, {
      id: 'duel',
      kind: 'leader',
      invitation: true,
      enemies: [other],
    })
    expect(trial.learned).toEqual([{ member: member.id, skill }])
    run.unlock = trial.unlocked[0]
    run.team = learnTrialMoves(content, run.team, trial.learned)
    run.report = victoryReport(content, c, run, trial.profile, [], trial.learned)
    expect(run.report.growth).toMatchObject([{ member: member.id, moves: [skill], equipped: occupied ? [] : [skill] }])
    const state = restored({ ...c, run, profile: trial.profile })
    const road = roadWindow(content, state)
    expect(road.moveOptions(other, skill)).toEqual({ equip: false, replace: [] })
    if (occupied) {
      expect(road.moveOptions(member, skill).replace).toEqual([previous])
      road.actions.execute(road.replaceNewMove(member.id, skill, previous))
    }
    const next = restored(road.actions.checkpoint.state)
    expect(next.run.team[0].skills).toEqual([...normals, skill])
    expect(next.run.team[1].skills).toEqual(other.skills)
  },
)

it.each(['free', 'shop'] as const)(
  'transfers one equipped hidden move from %s and keeps it local to the learner',
  source => {
    const c = start()
    const key = 'skill-transfer'
    c.run.path = roadWindow(content, c).offers[0].path
    c.run.wins = 1
    const climax = 'skill_wujindaxuanwo'
    const lead = c.run.team[0]
    lead.skills = [...normals, climax]
    const item = content.rewards.item(key)
    expect(item.rarity).toBe('legendary')
    expect(item.validTargets!(c, content)).toEqual([])
    const teacher = createMember(content, 'teacher', { ...lead, skills: [hidden, 'skill_mingwangmieshi'] })
    c.run.team.push(teacher)
    c.run.coins = 10000
    c.run.modifiers.relics = { 'memory-spores': 2 }
    c.run.phase = {
      kind: 'reward',
      round: 0,
      sequence: 0,
      offers: { free: source === 'free' ? [key] : [], shelf: source === 'shop' ? [key] : [], bound: {}, sold: [] },
    }
    const market = marketWindow(content, c)
    market.actions.execute(source === 'free' ? market.take(key, lead.id) : market.buy(key, lead.id, source))
    const panel = recallWindow(content, restored(market.actions.checkpoint.state))
    expect(panel.choices.map(o => o.move)).toEqual([hidden])
    expect(panel.actions.canExecute(panel.learn(hidden, null))).toBe(false)
    expect(panel.actions.canExecute(panel.learn(hidden, climax))).toBe(false)
    expect(panel.actions.canExecute(panel.learn('skill_mingwangmieshi', climax))).toBe(false)
    panel.actions.execute(panel.learn(hidden, old))
    const done = restored(panel.actions.checkpoint.state)
    expect(done.run.recall).toBeUndefined()
    expect(done.run.team[1].skills).toEqual(teacher.skills)
    expect(done.run.team[0].skills).toContain(hidden)
    expect(done.run.team[0].forgotten).toContain(old)
    expect(done.profile.collection.dilan.hidden).not.toContain(hidden)
    const mushroom = content.rewards.item('memory-mushroom')
    const recall = recallWindow(content, mushroom.apply(done, lead.id, content.rewards.benefits(done.run), content))
    recall.actions.execute(recall.learn(old, hidden))
    const changed = restored(recall.actions.checkpoint.state)
    expect(getRecallChoices(content, changed, lead.id).some(o => o.move === hidden)).toBe(true)
  },
)

it('allows only one transfer per learner into an empty slot without copying gems or requiring the teacher to stay', () => {
  const c = start()
  const lead = c.run.team[0]
  lead.skills = [hidden]
  lead.level = 1
  const moves = normals.filter(k => !ordinaryMoves(index, lead.species, 1).includes(k)).slice(0, 2)
  expect(moves).toHaveLength(2)
  const teacher = createMember(content, 'tutor', { ...lead, skills: moves })
  teacher.gems = { heavy: [moves[0]] }
  c.run.team.push(teacher)
  const item = content.rewards.item('skill-transfer')
  const window = recallWindow(content, item.apply(c, lead.id, content.rewards.benefits(c.run), content))
  window.actions.execute(window.learn(moves[0], null))
  const state = restored(window.actions.checkpoint.state)
  expect(item.validTargets!(state, content)).not.toContain(lead.id)
  expect(() => item.apply(state, lead.id, content.rewards.benefits(state.run), content)).toThrow('No move to transfer')
  const pending = restored({
    ...state,
    run: { ...state.run, recall: { member: lead.id, transfer: true, remaining: 1 } },
  })
  const legacy = recallWindow(content, pending)
  legacy.actions.execute(legacy.learn(moves[1], null))
  const completed = restored(legacy.actions.checkpoint.state)
  expect(completed.run.team[0].skills).toEqual([hidden, ...moves])
  expect(item.validTargets!(completed, content)).not.toContain(lead.id)
  expect(state.run.team[1].gems).toEqual({ heavy: [moves[0]] })
  state.run.team.pop()
  const learner = restored(state).run.team[0]
  expect(learner.skills).toEqual([hidden, moves[0]])
  expect(learner.gems).toEqual({})
})
