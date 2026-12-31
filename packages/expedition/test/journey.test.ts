import { createContentCatalog, effectAuthoring } from '@arcadia-eternity/battle/engine'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { emblemReward } from '../src/standard/emblem'
import { marketWindow, registerRewards, standardEconomy } from '../src'
import { expect, it } from 'vitest'
import { createHostBattle, LocalBattleSystem } from '@arcadia-eternity/battle/host'
import { BattleStatus, individualValueSpread } from '@arcadia-eternity/const'
import { createCatalog, createEffects, createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import {
  addCapsules,
  archiveJourney,
  battleInput,
  captureWindow,
  recordCapture,
  registerExpedition,
  checkpointFor,
  collect,
  commitCheckpoint,
  createMember,
  depart,
  enterBattle,
  expeditionSlots,
  readCheckpoint,
  selectExpedition,
  journey,
  moveMember,
  newProfile,
  observeBattle,
  runSchema,
  standardLength,
  starterRibbons,
  restore,
  type Journey,
  type Checkpoint,
  type SaveStore,
  type Reward,
} from '../src'
import { content, data, index, groups, config } from './base'

const catalog = createOfficialContent(data, 'base-integration')
const scope = { platform: 'lamp', account: 'test-user' } as const
const start = { family: 'dilan', name: '迪兰', nature: 'Hardy', skills: ['skill_paida', 'skill_shuipao'] }
const rules = { budget: 10, level: 20, stories: ['joseph', 'satan'] }
function fresh(seed = 'first') {
  const initial = collect(content, newProfile('collection'), { ...start, ivs: individualValueSpread(24) }, 'starter')
  return depart(content, { attempts: 0, profile: initial, run: null }, seed, [start], rules)
}
it('does not grant hidden moves on first or repeated non-egg recruitment', () => {
  const game = registerExpedition(index, groups, {
    ...config,
    families: config.families.map(f => (f.id === 'dilan' ? { ...f, egg: undefined } : f)),
  })
  const f = game.family('dilan')
  const allowed = [...f.common, ...f.rare]
  let c = fresh()
  for (let i = 0; i <= allowed.length; i++) {
    c.run.wins++
    const target = createMember(game, 'invited-' + i, {
      skills: start.skills,
      name: start.name,
      nature: start.nature,
      species: f.starter,
      level: 20,
      ivs: individualValueSpread(15),
    })
    const next = recordCapture(game, c, target, 0)
    expect(recordCapture(game, c, target, 0)).toEqual(next)
    expect(next.run.phase).toMatchObject({ kind: 'recruit', target })
    const entry = next.profile.collection.dilan
    expect(entry.hidden).toEqual([])
    expect(next.run.phase).not.toHaveProperty('hidden')
    const save = checkpointFor(game, scope, i, next)
    const bad = structuredClone(save)
    Object.assign(bad.campaign.run!.phase, { hidden: f.trial[0] })
    expect(() => restore(game, scope, bad, 'audit')).toThrow('Invalid recruitment move')
    const window = captureWindow(game, journey(restore(game, scope, save).campaign))
    window.actions.execute(window.recruit('keep'))
    c = window.actions.checkpoint.state
  }
  expect(c.run.team).toEqual(fresh().run.team)
  expect(c.profile.collection.dilan.hidden).toEqual([])
})

function wild(c: Journey) {
  const enemy = createMember(content, 'wild-' + c.run.wins, {
    name: '休休',
    species: 'pet_xiuxiu',
    level: 5,
    nature: 'Hardy',
    skills: ['skill_lizhua'],
    ivs: individualValueSpread(15),
  })
  return enterBattle(c, { kind: 'wild', id: 'field', enemies: [enemy], capture: { baseChance: 0.05 } })
}
function host(c: Journey) {
  return new LocalBattleSystem(createHostBattle(catalog, battleInput(c.run)), catalog)
}

async function finish(c: Journey, restoreAtWindow = false, switchTo?: string) {
  let system = host(c)
  let watch = observeBattle(content, c.run, system)
  try {
    await system.ready()
    await system.waitForPendingDecision()
    if (restoreAtWindow) {
      const snapshot = await system.createRuntimeSnapshot()
      watch.dispose()
      await system.cleanup()
      system = host(c)
      watch = observeBattle(content, c.run, system)
      await system.restoreRuntimeSnapshot(snapshot)
      await system.ready()
    }
    for (let i = 0; i < 20; i++) {
      const pending = await system.waitForPendingDecision()
      const state = await system.getState(undefined, true)
      if (state.status === BattleStatus.Ended) break
      const player = state.players[0]
      const active = player.team!.find(p => p.id === player.activePet)!
      if (i === 0 && switchTo) {
        const action = pending.selections[0].find(s => s.type === 'switch-pet' && s.pet === switchTo)
        if (!action) throw Error('Missing switch action')
        await system.submitAction(action)
        continue
      }
      const moves = pending.selections[0].filter(s => s.type === 'use-skill')
      const water = moves.find(m => active.skills!.some(s => s.id === m.skill && s.baseId === 'skill_shuipao'))
      await system.submitAction(water ?? moves[0])
    }
    expect((await system.getState()).status).toBe(BattleStatus.Ended)
    if (switchTo) expect((await system.getState(undefined, true)).players[0].activePet).toBe(switchTo)
    const result = await watch.settle(c)
    await expect(watch.settle(result.campaign)).rejects.toThrow()
    await expect(watch.settle(c)).rejects.toThrow('Stale battle result')
    return result
  } finally {
    watch.dispose()
    await system.cleanup()
  }
}
it('restores a native decision and resolves identical wins before offering a capture', async () => {
  const c = wild(fresh())
  const direct = await finish(c)
  expect(direct.campaign.run.phase.kind).toBe('capture')
  expect(direct.campaign.profile.wins).toBe(1)
  expect(await finish(c, true)).toEqual(direct)
})
it('pays candy to the final party including fainted recruits, keeping ribbons tied to departure', async () => {
  const c = twoMembers()
  c.run.wins = standardLength - 1
  const recruit = createMember(content, 'late', {
    name: '奇鲁',
    species: 'pet_qilu',
    level: 20,
    nature: 'Hardy',
    ivs: individualValueSpread(18),
    skills: [index.getSpecies('pet_qilu').learnable_skills[0].skill_id],
  })
  c.profile = collect(content, c.profile, { family: 'qilu', nature: recruit.nature, ivs: recruit.ivs }, 'capture')
  c.run.team[1] = { ...recruit, hp: 0 }
  const opponent = wild(fresh()).run.phase
  if (opponent.kind !== 'battle') throw Error('Missing opponent')
  const battle = enterBattle(c, { kind: 'final', id: 'final', enemies: opponent.encounter.enemies })
  const { campaign } = await finish(battle, true)
  expect(campaign.run.phase.kind).toBe('cleared')
  expect(campaign.run.report?.candyPerMember).toBe(1)
  expect(campaign.profile.collection.dilan.candy).toBe(1)
  expect(campaign.profile.collection.qilu.candy).toBe(2)
  expect(campaign.profile.collection.xiuxiu.candy).toBe(c.profile.collection.xiuxiu.candy)
  expect(campaign.profile.ribbons).toEqual(['dilan', 'xiuxiu'])
  expect(campaign.run.report?.newRibbons).toEqual(['dilan', 'xiuxiu'])
  expect([...starterRibbons(campaign.profile)]).toEqual([
    ['dilan', { count: 1 }],
    ['xiuxiu', { count: 1 }],
  ])
  expect(campaign.profile.tickets.plus).toBe(2)
  const saved = checkpointFor(content, scope, 1, campaign)
  const restored = restore(content, scope, JSON.parse(JSON.stringify(saved))).campaign
  expect(restored.profile).toEqual(campaign.profile)
  expect(restored.run?.report?.newRibbons).toEqual(['dilan', 'xiuxiu'])
  const replay = twoMembers()
  replay.run.serial = replay.attempts
  replay.attempts++
  replay.run.wins = standardLength - 1
  replay.profile = campaign.profile
  const again = await finish(enterBattle(replay, { kind: 'final', id: 'final', enemies: opponent.encounter.enemies }))
  expect(again.campaign.run.report?.newRibbons).toBeUndefined()
  expect(again.campaign.profile.tickets.plus).toBe(2)
  expect(starterRibbons(again.campaign.profile).get('xiuxiu')).toEqual({ count: 2 })
})
it('reports hatches once through capture, reload and the market, and clears the report on departure', async () => {
  const c = wild(fresh())
  c.profile.serial = 1
  c.profile.eggs = [{ tier: 'rare', source: 'candy', serial: 0, remaining: 1, target: 'dilan' }]
  const { campaign, hatched } = await finish(c, true)
  expect(hatched).toHaveLength(1)
  expect(campaign.run.report).toEqual({
    income: 100,
    tickets: {},
    growth: [],
    hatched: [{ family: 'dilan', hidden: hatched[0].hidden, nature: hatched[0].nature }],
  })
  const window = captureWindow(content, campaign)
  window.actions.execute(window.pass())
  const saved = checkpointFor(content, scope, 1, window.actions.checkpoint.state)
  const loaded = journey(restore(content, scope, JSON.parse(JSON.stringify(saved))).campaign)
  expect(loaded.run.report).toEqual(campaign.run.report)
  expect(loaded.profile.collection.dilan.hatched).toBe(1)
  const market = marketWindow(content, loaded)
  market.actions.execute(market.pass())
  const next = wild(market.actions.checkpoint.state)
  expect(next.run.report).toBeUndefined()
  expect(next.profile).toEqual(loaded.profile)
})
it('settles consecutive victories with unavailable targets and hatches only the eligible egg once', async () => {
  const c = wild(fresh())
  const paused = [
    { tier: 'rare', source: 'candy', serial: 0, remaining: 1, target: 'absent' },
    { tier: 'common', source: 'trainer', serial: 1, remaining: 1, target: 'dilan' },
  ] satisfies Journey['profile']['eggs']
  c.profile.serial = 3
  c.profile.eggs = [...paused, { tier: 'rare', source: 'candy', serial: 2, remaining: 1, target: 'dilan' }]
  let save = checkpointFor(content, scope, 0, c)
  expect(() => restore(content, scope, save, 'audit')).toThrow('Invalid egg target')
  for (let wins = 1; wins <= 2; wins++) {
    const loaded = journey(readCheckpoint(content, scope, save).save.campaign)
    const { campaign, hatched } = await finish(loaded)
    expect(hatched.map(pet => pet.family)).toEqual(wins === 1 ? ['dilan'] : [])
    expect(campaign.run.report?.hatched).toHaveLength(hatched.length)
    expect(campaign.run.statistics?.battles).toBe(wins)
    expect(campaign.run.report?.income).toBe(content.rewards.base(wins))
    expect(campaign.run.coins).toBe(loaded.run.coins + content.rewards.base(wins))
    expect(campaign.profile.wins).toBe(wins)
    expect(campaign.profile.eggs).toEqual(paused)
    expect(campaign.profile.collection.dilan).toMatchObject({ candy: 2, hatched: 1 })
    const capture = captureWindow(content, campaign)
    capture.actions.execute(capture.pass())
    const market = marketWindow(content, capture.actions.checkpoint.state)
    market.actions.execute(market.pass())
    save = checkpointFor(content, scope, wins, wild(market.actions.checkpoint.state))
  }
  const migrated = readCheckpoint({ ...content, revision: 'updated' }, scope, save)
  expect(migrated.save.campaign.profile.eggs).toEqual([paused[0], { ...paused[1], tier: 'rare' }])
  const recovered = await finish(journey(migrated.save.campaign))
  expect(recovered.hatched.map(pet => pet.family)).toEqual(['dilan'])
  expect(recovered.campaign.profile.eggs).toEqual([paused[0]])
})
it('keeps the battlefield result separate from catching, recruitment and the next battle', async () => {
  const c = wild(addCapsules(fresh(), 'master'))
  const { campaign } = await finish(c)
  const { actions, throwBall, recruit } = captureWindow(content, campaign)
  expect(() => actions.execute(throwBall('ultra'))).toThrow()
  actions.execute(throwBall('master'))
  const caught = actions.checkpoint.state
  expect(caught.run.capsules.master).toBe(0)
  expect(caught.profile.collection.xiuxiu.captured).toBe(1)
  expect(caught.run.team).toHaveLength(1)
  expect(() => actions.execute(throwBall('regular'))).toThrow()
  actions.execute(recruit('append'))
  const after = actions.checkpoint.state
  expect(after.run.team).toHaveLength(2)
  expect(after.run.phase.kind).toBe('reward')
  const replay = captureWindow(content, campaign)
  for (const record of actions.records) replay.actions.replay(record)
  expect(replay.actions.checkpoint).toEqual(actions.checkpoint)
  expect(() => replay.actions.replay(actions.records[0])).toThrow()
})
it('keeps the selected lead after winning with a different pet on the field', async () => {
  const team = twoMembers()
  const [dilan, xiuxiu] = team.run.team
  team.run.team = [xiuxiu, dilan]
  team.run.lead = xiuxiu.id
  const { campaign } = await finish(wild(team), false, dilan.id)
  expect(campaign.run.wins).toBe(1)
  expect(campaign.run.lead).toBe(xiuxiu.id)
  expect(campaign.run.previousLead).toBe(xiuxiu.id)
  const next = battleInput(wild({ ...campaign, run: { ...campaign.run, phase: { kind: 'road' } } }).run)
  expect(Object.values(next.options?.opening?.players ?? {})[0]?.activePet).toBe(xiuxiu.id)
})

function twoMembers() {
  const c = fresh()
  const other = collect(
    content,
    c.profile,
    { family: 'xiuxiu', nature: 'Hardy', ivs: individualValueSpread(18) },
    'capture',
  )
  return depart(
    content,
    { profile: other, attempts: 0, run: null },
    'carry',
    [start, { family: 'xiuxiu', nature: 'Hardy', name: '休休', skills: ['skill_lizhua'] }],
    rules,
  )
}

it('opens with the first party member even when an old save names another lead', () => {
  const c = twoMembers()
  const [first, second] = c.run.team
  c.run.lead = second.id
  expect(runSchema.parse(c.run).lead).toBe(first.id)
  const input = battleInput(wild(c).run)
  expect(Object.values(input.options?.opening?.players ?? {})[0]?.activePet).toBe(first.id)
})

it('uses a living substitute for a fainted lead and restores the preference after revival', () => {
  const team = twoMembers()
  const [lead, substitute] = team.run.team
  lead.hp = 0
  const sent = wild(team)
  expect(runSchema.parse(JSON.parse(JSON.stringify(sent.run))).lead).toBe(lead.id)
  const opening = () => {
    const input = battleInput(sent.run)
    return Object.values(input.options?.opening?.players ?? {})[0]?.activePet
  }
  expect(opening()).toBe(substitute.id)
  lead.hp = 1
  expect(opening()).toBe(lead.id)
})

it('applies opening health ratios while retaining fainted members, and leaves eggs alone on defeat', async () => {
  const team = twoMembers()
  team.run.team[0].hp = 0
  team.run.team[1].hp = 0.4
  team.run.wildDoubles = 1
  team.run.modifiers = { relics: { dew: 1 }, 'potion.rage': 2, 'nectar.sweet': 2, rally: true, fatigue: true }
  const sent = wild(team)
  const system = host(sent)
  const watch = observeBattle(content, sent.run, system)
  try {
    await system.ready()
    await system.waitForPendingDecision()
    const player = (await system.getState(undefined, true)).players[0]
    const [fainted, active] = player.team!
    expect(player.team!.map(member => member.id)).toEqual(team.run.team.map(member => member.id))
    expect(fainted.currentHp).toBe(0)
    expect(player.activePet).toBe(active.id)
    expect(active.currentHp).toBe(Math.round(active.maxHp * 0.4))
    const actions = await system.getAvailableSelection(player.id)
    expect(actions.some(action => action.type === 'switch-pet' && action.pet === fainted.id)).toBe(false)
    await system.submitAction({ type: 'surrender', player: player.id })
    const result = await watch.settle(sent)
    expect(result.campaign.run.phase.kind).toBe('failed')
    expect(result.campaign.run.modifiers).toEqual({ relics: { dew: 1 }, 'potion.rage': 1, 'nectar.sweet': 2 })
    expect(result.campaign.run.previousLead).toBe(active.id)
    const { history, ...unchanged } = result.campaign.profile
    expect({ ...unchanged, history: sent.profile.history }).toEqual(sent.profile)
    expect(history).toHaveLength(1)
    const [record] = history
    for (const field of ['serial', 'seed', 'story', 'wins', 'starters', 'team'] as const)
      expect(record[field]).toEqual(result.campaign.run[field])
    expect(record.relics).toEqual(result.campaign.run.modifiers.relics)
    expect(record.path).toEqual(sent.run.path ?? [])
    expect(record.cleared).toBe(false)
    expect(record.statistics?.battles).toBe(1)
    expect(record.statistics?.turns).toBe(0)
    expect(Object.keys(record.statistics!.fighters!)).toEqual([active.id])
    expect(record.statistics!.fighters![active.id].damage).toBe(0)
    expect(result.campaign.profile.history[0].team).not.toBe(result.campaign.run.team)
    expect(result.campaign.run.team[0].hp).toBe(0)
    const again = depart(content, result.campaign, 'new', [start], rules)
    expect(again.run.team[0].hp).toBe(1)
    expect(again.run.wins).toBe(0)
    expect(again.run.modifiers).toEqual({ relics: {} })
    expect(again.profile.collection.xiuxiu).toEqual(team.profile.collection.xiuxiu)
  } finally {
    watch.dispose()
    await system.cleanup()
  }
})
it('rejects another owner, platform, old content, incomplete checkpoints and duplicate awards', async () => {
  const c = fresh()
  let disk: Checkpoint | null = null
  const store: SaveStore = {
    owner: scope,
    async read() {
      return disk
    },
    async compareAndSet(expected, next) {
      if (expected !== (disk?.sequence ?? null)) return false
      disk = structuredClone(next)
      return true
    },
  }
  const first = await commitCheckpoint(store, content, null, c)
  const next = await commitCheckpoint(store, content, first, wild(c))
  await expect(commitCheckpoint(store, content, first, c)).rejects.toThrow(/Stale/)
  expect(restore(content, scope, await store.read())).toEqual(next)
  expect(() => restore(content, { ...scope, platform: 'toy' }, first)).toThrow()
  expect(() => restore(content, { ...scope, account: 'other' }, first)).toThrow()
  expect(() => restore(content, scope, { ...first, version: 2 })).toThrow()
  expect(() => restore(content, scope, { ...first, revision: 'other' })).toThrow()
  expect(() => restore(content, scope, { ...first, campaign: { run: null } })).toThrow()
})
it('derives stories from seeds and refuses unearned moves or excess departure costs', () => {
  const stories = Array.from({ length: 50 }, (_, n) => fresh(String(n)).run.story)
  expect(new Set(stories)).toEqual(new Set(rules.stories))
  expect(fresh('x')).toEqual(fresh('x'))
  const init = { profile: fresh().profile, attempts: 0, run: null }
  expect(() => depart(content, init, 'x', [{ ...start, skills: ['skill_dixiulazhinu'] }], rules)).toThrow()
  expect(() => depart(content, init, 'x', [start], { ...rules, budget: 1 })).toThrow()
})
it('continues the original sequence after a failed throw without replaying a spent capsule', async () => {
  const { campaign } = await finish(wild(fresh('retry')))
  const first = captureWindow(content, campaign)
  first.actions.execute(first.throwBall('regular'))
  const spent = first.actions.checkpoint.state
  expect(spent.run.phase.kind).toBe('capture')
  expect(spent.run.capsules.regular).toBe(4)
  const save = checkpointFor(content, scope, 1, spent)
  const restored = captureWindow(content, journey(restore(content, scope, JSON.parse(JSON.stringify(save))).campaign))
  expect(() => restored.actions.replay(first.actions.records[0])).toThrow(/sequence/)
  restored.actions.execute(restored.pass())
  expect(restored.actions.checkpoint.state.run.phase.kind).toBe('reward')
  expect(restored.actions.checkpoint.state.profile).toEqual(campaign.profile)
})

function reward(c: Journey) {
  const p = c.run.phase
  if (p.kind !== 'reward' || !p.offers) throw Error('Missing offers')
  return p.offers
}
async function won() {
  const { campaign } = await finish(wild(fresh()))
  const capture = captureWindow(content, campaign)
  capture.actions.execute(capture.pass())
  return capture.actions.checkpoint.state
}
it('keeps dealt targets while preparing after a win and counts only the final free choices', async () => {
  const { campaign } = await finish(wild(twoMembers()))
  const capture = captureWindow(content, campaign)
  capture.actions.execute(capture.pass())
  const first = capture.actions.checkpoint.state
  expect(first.run.phase).toEqual({ kind: 'reward', round: 0, sequence: 0 })
  first.run.team[0].hp = 0.95
  first.run.team[1].hp = 1
  const game = registerExpedition(
    index,
    groups,
    config,
    registerRewards({
      ...standardEconomy,
      weights: { ...standardEconomy.weights, emblem: 8 },
      relics: [],
      items: [
        emblemReward(index),
        content.rewards.item('capsule.regular'),
        content.rewards.item('capsule.great'),
        content.rewards.item('potion'),
      ],
    }),
  )
  const reorder = (market: ReturnType<typeof marketWindow>) => {
    const road = market.previewRoad()
    const next = market.changeRoad({ ...road, run: moveMember(road.run, road.run.lead, 1) })
    const saved = checkpointFor(game, scope, 1, next)
    return journey(restore(game, scope, JSON.parse(JSON.stringify(saved))).campaign)
  }
  const market = marketWindow(game, first)
  const original = reward(market.actions.checkpoint.state)
  expect(original.free).toHaveLength(4)
  expect(original.bound.emblem).toBeDefined()
  const swapped = reorder(market)
  expect(swapped.run.lead).toBe(first.run.team[1].id)
  expect(swapped.run.statistics?.choices).toBeUndefined()
  expect(reward(swapped)).toEqual(original)
  const shop = marketWindow(game, swapped)
  shop.actions.execute(shop.buy('potion', first.run.team[0].id, 'supply'))
  const restored = reorder(shop)
  expect(restored.run.lead).toBe(first.run.lead)
  expect(restored.run.statistics?.purchases).toBe(1)
  expect(restored.run.statistics?.choices).toBeUndefined()
  expect(reward(restored).free).toEqual(original.free.filter(key => key !== 'potion'))
  expect(reward(restored).bound.emblem).toBe(original.bound.emblem)
  for (const claim of [false, true]) {
    const final = marketWindow(game, restored)
    if (claim) final.actions.execute(final.take('emblem', original.bound.emblem))
    const battle = final.changeRoad(wild(final.previewRoad()))
    expect(battle.run.phase.kind).toBe('battle')
    expect(battle.run.statistics?.choices).toEqual({
      emblem: { shown: 1, picked: Number(claim) },
      'capsule.regular': { shown: 1, picked: 0 },
      'capsule.great': { shown: 1, picked: 0 },
    })
    final.actions.execute(final.pass())
    expect(wild(final.actions.checkpoint.state)).toEqual(battle)
  }
})
it('settles consecutive native battles with a durable reward window and independent ability state', async () => {
  const c = await won()
  expect(c.run.coins).toBe(400)
  const market = marketWindow(content, c)
  const first = market.actions.checkpoint.state
  const board = reward(first)
  expect(board.free).toHaveLength(4)
  expect(board.shelf).toHaveLength(1)
  expect(new Set([...board.free, ...board.shelf]).size).toBe(5)
  market.actions.execute(market.reroll())
  const paid = market.actions.checkpoint.state
  expect(paid.run.coins).toBe(250)
  expect(market.rerollPrice(paid)).toBe(300)
  expect(reward(paid).shelf).toEqual(board.shelf)
  expect(() => market.actions.execute(market.reroll())).toThrow()
  const cp = checkpointFor(content, scope, 2, paid)
  const resume = marketWindow(content, journey(restore(content, scope, JSON.parse(JSON.stringify(cp))).campaign))
  expect(resume.actions.checkpoint).toEqual(market.actions.checkpoint)
  expect(() => resume.actions.replay(market.actions.records[0])).toThrow(/sequence/)
  const key = reward(paid).free[0]
  const target = content.rewards.item(key).targets(paid.run)[0]
  resume.actions.execute(resume.take(key, target))
  expect(() => resume.actions.execute(resume.take(key, target))).toThrow()
  const claimed = resume.actions.checkpoint.state
  expect(reward(claimed).shelf).toEqual(reward(paid).shelf)
  expect(reward(claimed).resolvedFree?.map(row => row.key)).toEqual(reward(paid).free)
  const afterClaim = marketWindow(
    content,
    journey(restore(content, scope, checkpointFor(content, scope, 3, claimed)).campaign),
  )
  expect(afterClaim.actions.canExecute(afterClaim.reroll())).toBe(false)
  afterClaim.actions.execute(afterClaim.pass())
  const next = afterClaim.actions.checkpoint.state
  const { campaign } = await finish(wild(next))
  expect(campaign.profile.wins).toBe(2)
  expect(campaign.run.wins).toBe(2)
  expect(campaign.run.coins - next.run.coins).toBe(
    Math.floor((110 * (100 + content.rewards.benefits(next.run).incomePercent)) / 100),
  )
  expect(campaign.run.team[0].id).toBe(c.run.team[0].id)
  expect(campaign.profile.collection.dilan).toEqual({ ...c.profile.collection.dilan, friendship: 2 })
})
it('expands after the first chapter and keeps a card and its targets through a paid reroll', () => {
  const c = fresh('keep-and-reroll')
  c.run.wins = 10
  c.run.coins = 5000
  c.run.modifiers.relics = { 'gold-capsule': 2, extension: 1 }
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  const market = marketWindow(content, c)
  const first = market.actions.checkpoint.state
  const board = reward(first)
  expect(board.free).toHaveLength(7)
  expect(board.shelf).toHaveLength(3)
  const key = board.free[0]
  const targets = market.targets(first, key)
  expect(market.actions.canExecute(market.keepAndReroll(board.shelf[0]))).toBe(false)
  market.actions.execute(market.keepAndReroll(key))
  const next = market.actions.checkpoint.state
  expect(next.run.coins).toBe(c.run.coins - 250)
  expect(market.rerollPrice(next)).toBe(500)
  expect(reward(next).free).toHaveLength(7)
  expect(reward(next).free[0]).toBe(key)
  expect(market.targets(next, key)).toEqual(targets)
  expect(reward(next).shelf).toEqual(board.shelf)
  expect(marketWindow(content, next).actions.checkpoint.state).toEqual(next)
})

it('draws eligible upgrades without reserving a free slot', () => {
  const c = fresh('mixed-upgrades')
  c.run.wins = 1
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  const key = 'gem.market-test'
  const target = c.run.team[0].id + '/' + start.skills[0]
  const gem: Reward = {
    id: key,
    category: 'gem',
    rarity: 'common',
    gem: {
      id: key,
      family: key,
      validate: () => {},
      preview: () => {
        throw Error('Unused preview')
      },
    },
    bind: { mode: 'single', group: t => t, accepts: (_, t) => t === target },
    targets: run => (run.team[0].skills.includes(start.skills[0]) ? [target] : []),
    apply: state => state,
  }
  const mixed = registerExpedition(
    index,
    groups,
    config,
    registerRewards({ ...standardEconomy, items: [...standardEconomy.items, gem] }),
  )
  const outcomes = new Set<boolean>()
  for (let i = 0; i < 32; i++) {
    c.run.seed = 'mixed-upgrades-' + i
    const board = reward(marketWindow(mixed, c).actions.checkpoint.state)
    expect(board.free).toHaveLength(4)
    outcomes.add(board.free.includes(key))
    if (board.free.includes(key)) {
      expect(board.bound[key]).toBe(target)
      expect(board.shelf).not.toContain(key)
    }
  }
  expect(outcomes).toEqual(new Set([true, false]))
  c.run.team[0].skills = [start.skills[1]]
  const fallback = reward(marketWindow(mixed, c).actions.checkpoint.state)
  expect(fallback.free).toHaveLength(4)
  expect(fallback.free).not.toContain(key)
})

it('does not charge for invalid targets, renew stock by rerolling or use discounts for rerolls', async () => {
  const c = await won()
  c.run.team[0].hp = 0.8
  c.run.modifiers.relics = { 'guild-card': 2 }
  const market = marketWindow(content, c)
  const key = c.run.team[0].id
  const before = market.actions.checkpoint
  expect(market.price(c, 'potion', true)).toBe(18)
  expect(() => market.actions.execute(market.buy('potion', 'missing', 'supply'))).toThrow()
  expect(market.actions.checkpoint).toEqual(before)
  market.actions.execute(market.buy('potion', key, 'supply'))
  const paid = market.actions.checkpoint.state
  expect(paid.run.team[0].hp).toBe(1)
  expect(paid.run.coins).toBe(382)
  expect(() => market.actions.execute(market.buy('potion', key, 'supply'))).toThrow()
  expect(market.rerollPrice(paid)).toBe(150)
  market.actions.execute(market.reroll())
  expect(reward(market.actions.checkpoint.state).shelf).toEqual(reward(before.state).shelf)
  expect(market.actions.checkpoint.state.run.coins).toBe(232)
})
it('enforces shop unlocks on purchase and restocks fixed medicines without a reroll', () => {
  const c = fresh('supply')
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  c.run.team[0].hp = 0.1
  c.run.coins = 5000
  c.run.wins = 6
  const market = marketWindow(content, c)
  expect(market.actions.canExecute(market.buy('potion.large', c.run.lead, 'supply'))).toBe(false)
  const purchase = market.buy('potion', c.run.lead, 'supply')
  market.actions.execute(purchase)
  market.actions.execute(purchase)
  expect(market.actions.checkpoint.state.run.coins).toBe(4924)
  const unlocked = marketWindow(content, { ...c, run: { ...c.run, wins: 7 } })
  expect(unlocked.actions.canExecute(unlocked.buy('potion.large', c.run.lead, 'supply'))).toBe(true)
})

it('keeps the mid-sized potion purchasable after every win from seven onward', () => {
  const c = fresh()
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  c.run.coins = 10000
  c.run.team[0].hp = 0.1
  for (let wins = 7; wins < 60; wins++) {
    c.run.wins = wins
    const items = content.rewards.supplies(wins)
    expect(items).toContain('potion.large')
    const shop = marketWindow(content, c)
    shop.actions.execute(shop.reroll())
    expect(shop.actions.canExecute(shop.buy('potion.large', c.run.lead, 'supply'))).toBe(true)
    expect(content.rewards.supplies(shop.actions.checkpoint.state.run.wins)).toEqual(items)
  }
})

it('offers party revival on random shelves from win 31 even with one fainted member', () => {
  const c = twoMembers()
  c.run.team[1].hp = 0
  c.run.coins = 10000
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  const potion = content.rewards.item('revive.party')
  const game = registerExpedition(
    index,
    groups,
    config,
    registerRewards({
      ...standardEconomy,
      items: [potion],
      relics: [],
      drawWeight: () => 0,
    }),
  )
  c.run.wins = 30
  expect(reward(marketWindow(game, c).actions.checkpoint.state).shelf).toEqual([])
  c.run.wins = 31
  const shop = marketWindow(game, c)
  expect(reward(shop.actions.checkpoint.state).shelf).toEqual([potion.id])
  shop.actions.execute(shop.buy(potion.id, 'party', 'shop'))
  const after = shop.actions.checkpoint.state
  expect(after.run.coins).toBe(10000 - game.rewards.base(31) * 10)
  expect(after.run.team[1].hp).toBe(1)
  expect(reward(after).sold).toEqual([potion.id])
})

it('keeps paid supplies available after consuming the free pick', async () => {
  const c = await won()
  c.run.team[0].hp = 0.8
  c.run.phase = {
    kind: 'reward',
    round: 0,
    sequence: 0,
    offers: { free: ['capsule.master', 'potion.large'], shelf: [], sold: [], bound: {} },
  }
  const market = marketWindow(content, c)
  const target = market.targets(c, 'capsule.master')[0]
  market.actions.execute(market.take('capsule.master', target))
  expect(market.actions.canExecute(market.take('potion.large', c.run.lead))).toBe(false)
  const purchase = market.buy('potion', c.run.lead, 'supply')
  expect(market.actions.canExecute(purchase)).toBe(true)
  market.actions.execute(purchase)
  const purchased = market.actions.checkpoint.state
  expect(purchased.run.team[0].hp).toBe(1)
  expect(reward(purchased).resolvedFree?.map(row => row.key)).toEqual(['capsule.master', 'potion.large'])
})

it('combines registered relics in priority order and applies milestone rewards after income', () => {
  const extra = registerRewards({
    ...standardEconomy,
    revision: 'test',
    relics: [
      ...standardEconomy.relics,
      {
        id: 'double',
        limit: 1,
        priority: -1,
        rarity: 'rare',
        contribute: v => {
          v.incomePercent *= 2
        },
      },
    ],
  })
  const run = fresh().run
  run.wins = 20
  run.modifiers.relics = { double: 1, 'treasure-bowl': 1 }
  const next = extra.victory(run, 'leader')
  expect(next.run.coins).toBe(300 + 310 * 3 * 1.4)
  expect(next.run.modifiers.relics['treasure-bowl']).toBe(2)
  expect(extra.benefits(next.run).incomePercent).toBe(80)
  expect(() =>
    registerRewards({ ...standardEconomy, relics: [...standardEconomy.relics, ...standardEconomy.relics] }),
  ).toThrow()
  expect(() => content.rewards.benefits(run, 'audit')).toThrow()
})

it('keeps each free and unsold shelf tier, leaving irreplaceable rewards untouched and uncharged', async () => {
  const c = await won()
  c.run.coins = 50000
  expect(marketWindow(content, c).qualityPrice(c)).toBeUndefined()
  c.run.wins = 40
  const milestone = content.rewards.victory(c.run, 'leader')
  c.run = milestone.run
  expect(c.run.modifiers.relics.hourglass).toBe(1)
  expect(content.rewards.victory(c.run, 'leader').run.coins).toBe(c.run.coins + 6 * 710)
  c.run.phase = {
    kind: 'reward',
    sequence: 0,
    round: 0,
    offers: {
      free: ['training.10', 'training.15', 'training.40', 'capsule.master'],
      shelf: ['revive', 'potion.full', 'training.iv.supreme'],
      sold: ['revive'],
      bound: {},
    },
  }
  const original = reward(c)
  expect(marketWindow(content, c).qualityPrice(c)).toBe(710 * 21.5)
  // Exhaust mythic relics so the shelf reserves the only remaining alternative.
  for (const relic of content.rewards.relics)
    if (relic.rarity === 'mythic') c.run.modifiers.relics[relic.id] = relic.limit
  const market = marketWindow(content, c)
  expect(market.qualityPrice(c)).toBeGreaterThan(710 * 3.5)
  const roll = () => {
    const m = marketWindow(content, c)
    m.actions.execute(m.lockQuality())
    return m.actions.checkpoint.state
  }
  const next = roll()
  expect(next).toEqual(roll())
  expect(next.run.coins).toBe(c.run.coins - market.qualityPrice(c)!)
  expect(market.rerollPrice(next)).toBe(850 * 2)
  const board = reward(next)
  expect(board.free.map(key => content.rewards.item(key).rarity)).toEqual(['common', 'rare', 'epic', 'mythic'])
  expect(board.free[3]).toBe('capsule.master')
  expect(board.free.slice(0, 3).every(key => !original.free.includes(key))).toBe(true)
  expect(board.shelf.map(key => content.rewards.item(key).rarity)).toEqual(
    original.shelf.map(key => content.rewards.item(key).rarity),
  )
  expect(board.shelf.filter(key => original.sold.includes(key))).toEqual(
    original.shelf.filter(key => original.sold.includes(key)),
  )
  expect(board.shelf.some(key => !original.shelf.includes(key))).toBe(true)
  expect(board.sold).toEqual(original.sold)
  expect(
    journey(restore(content, scope, JSON.parse(JSON.stringify(checkpointFor(content, scope, 1, next)))).campaign),
  ).toEqual(next)
  const stuckState = {
    ...c,
    run: {
      ...c.run,
      phase: {
        ...c.run.phase,
        offers: { ...reward(c), free: ['capsule.master'], shelf: [] as string[] },
      },
    },
  }
  const stuckBoard = stuckState.run.phase.kind === 'reward' ? stuckState.run.phase.offers! : undefined
  if (!stuckBoard) throw Error('Missing reward offers')
  const tier = content.rewards.item('capsule.master').rarity
  stuckBoard.shelf = content.rewards.items
    .filter(item => item.rarity === tier && item.id !== 'capsule.master')
    .map(item => item.id)
  const stuck = marketWindow(content, stuckState)
  expect(stuck.qualityPrice(stuckState)).toBeUndefined()
  expect(stuck.actions.canExecute(stuck.lockQuality())).toBe(false)
  expect(stuck.actions.checkpoint.state.run.coins).toBe(stuckState.run.coins)
})

it('refreshes rage potion rewards to three battles and excludes them at full duration', async () => {
  const c = await won()
  const potion = content.rewards.item('potion.rage')
  const game = registerExpedition(
    index,
    groups,
    config,
    registerRewards({
      ...standardEconomy,
      relics: [],
      shelfSize: 1,
      items: [potion],
    }),
  )
  for (const remaining of [1, 2, 3]) {
    const shop = marketWindow(game, {
      ...c,
      run: { ...c.run, modifiers: { ...c.run.modifiers, 'potion.rage': remaining } },
    })
    expect(reward(shop.actions.checkpoint.state).free).toEqual(remaining === 3 ? [] : [potion.id])
    if (remaining === 3) continue
    shop.actions.execute(shop.take(potion.id, 'party'))
    expect(shop.actions.checkpoint.state.run.modifiers['potion.rage']).toBe(3)
  }
  const shelf = marketWindow(game, {
    ...c,
    run: { ...c.run, modifiers: { ...c.run.modifiers, forfeit: c.run.wins, 'potion.rage': 2 } },
  })
  expect(reward(shelf.actions.checkpoint.state).shelf).toEqual([potion.id])
  shelf.actions.execute(shelf.buy(potion.id, 'party', 'shop'))
  expect(shelf.actions.checkpoint.state.run.modifiers['potion.rage']).toBe(3)
  expect(reward(shelf.actions.checkpoint.state).sold).toEqual([potion.id])
})

it('grants opening rage for three battles across saves and native snapshot restores', async () => {
  const c = await won()
  c.run.coins = 2000
  c.run.team[0].hp = 0.8
  if (c.run.phase.kind !== 'reward') throw Error('Missing reward')
  c.run.phase.offers = { free: ['potion.rage'], shelf: [], sold: [], bound: {} }
  const market = marketWindow(content, c)
  market.actions.execute(market.buy('potion', c.run.lead, 'supply'))
  expect(market.actions.checkpoint.state.run.team[0].hp).toBe(1)
  expect(content.rewards.supplies(c.run.wins)).not.toContain('potion.rage')
  const coins = market.actions.checkpoint.state.run.coins
  market.actions.execute(market.take('potion.rage', 'party'))
  expect(market.actions.checkpoint.state.run.coins).toBe(coins)
  for (let i = 0; i < 2; i++) {
    const view = market.previewRoad()
    expect(view.run.modifiers['potion.rage']).toBe(3)
    expect(market.targets(market.actions.checkpoint.state, 'potion.rage')).toEqual([])
    expect(Object.values(battleInput(wild(view).run).options!.opening!.players!)[0].rage).toBe(50)
  }
  market.actions.execute(market.pass())
  const battle = wild(market.actions.checkpoint.state)
  const system = host(battle)
  try {
    await system.ready()
    await system.waitForPendingDecision()
    const state = await system.getState(undefined, true)
    expect(state.players.find(p => p.activePet === battle.run.lead)?.rage).toBe(50)
  } finally {
    await system.cleanup()
  }
  let current = battle
  for (const remaining of [2, 1, 0]) {
    const { campaign } = await finish(current, true)
    expect(campaign.run.modifiers['potion.rage']).toBe(remaining || undefined)
    expect(campaign.run.modifiers.rally).toBeUndefined()
    const capture = captureWindow(content, campaign)
    capture.actions.execute(capture.pass())
    const save = checkpointFor(content, scope, campaign.run.wins, capture.actions.checkpoint.state)
    const loaded = journey(restore(content, scope, JSON.parse(JSON.stringify(save))).campaign)
    const shop = marketWindow(content, loaded)
    expect(shop.targets(shop.actions.checkpoint.state, 'potion.rage')).toEqual(['party'])
    shop.actions.execute(shop.pass())
    current = wild(shop.actions.checkpoint.state)
    if (remaining === 2) current.run.modifiers.rally = true
    const input = battleInput(current.run)
    const rage = Object.values(input.options?.opening?.players ?? {})[0]?.rage
    expect(rage ?? 20).toBe(remaining === 2 ? 80 : remaining ? 50 : 20)
  }
})

it('credits a confirmed native 生财 finishing blow once per chapter, including through a capture decision', async () => {
  const c = fresh()
  c.run.team[0].skills = ['skill_shengcai']
  const victory = await finish(wild(c), true)
  const capture = captureWindow(content, victory.campaign)
  capture.actions.execute(capture.pass())
  const market = marketWindow(content, capture.actions.checkpoint.state)
  const first = market.actions.checkpoint.state
  expect(first.run.modifiers.preserve).toEqual({ wins: 1, used: false })
  const old = reward(first)
  const retained = old.free[1]
  const preserve = market.preserve(retained)
  expect(market.actions.canExecute(preserve)).toBe(true)
  const loaded = journey(restore(content, scope, checkpointFor(content, scope, 1, first)).campaign)
  expect(marketWindow(content, loaded).actions.canExecute(preserve)).toBe(true)
  market.actions.execute(preserve)
  const next = market.actions.checkpoint.state
  expect(first.run.modifiers.preserve).toEqual({ wins: 1, used: false })
  expect(next.run.modifiers.preserve).toEqual({ wins: 1, used: true })
  expect(() => market.actions.execute(preserve)).toThrow()
  expect(reward(next).free).toContain(retained)
  expect(reward(next).shelf).toEqual(old.shelf)
  expect(next.run.coins).toBe(first.run.coins)
  expect(market.rerollPrice(next)).toBe(market.rerollPrice(first))
  expect(market.actions.canExecute(market.preserve(retained))).toBe(false)
  market.actions.execute(market.pass())
  const road = market.actions.checkpoint.state
  const again = await finish(wild(road))
  expect(again.campaign.run.modifiers.preserve).toEqual({ wins: 1, used: true })
  const following = await finish(wild({ ...road, run: { ...road.run, wins: 10 } }))
  expect(following.campaign.run.modifiers.preserve).toEqual({ wins: 11, used: false })
})

it('applies training relics at the item boundary, extends only the next shelf and credits confirmed wins', async () => {
  const c = await won()
  c.run.modifiers.relics = { extension: 2, 'effort-amplifier': 2, 'experience-amplifier': 1, 'coin-bell': 2 }
  const market = marketWindow(content, c)
  expect(reward(market.actions.checkpoint.state).shelf).toHaveLength(3)
  const bonuses = content.rewards.benefits(c.run)
  const m = c.run.team[0]
  const raised = content.rewards.item('training.10').apply(c, m.id + '/atk', bonuses)
  expect(raised.run.team[0].evs.atk).toBe(m.evs.atk + 120)
  const level = content.rewards.item('training.level').apply(raised, m.id, bonuses)
  expect(level.run.team[0].level).toBe(m.level + 2)
  const evs = m.evs
  const originalLevel = m.level
  m.evs = { ...m.evs, atk: 250, def: 255, hp: 2 }
  const capped = content.rewards.item('training.40').apply(c, m.id + '/atk', bonuses)
  expect(capped.run.team[0].evs.atk).toBe(253)
  m.level = 99
  expect(content.rewards.item('training.level').apply(c, m.id, bonuses).run.team[0].level).toBe(100)
  m.evs = evs
  m.level = originalLevel
  const victory = await finish(wild({ ...c, run: { ...c.run, phase: { kind: 'road' } } }))
  expect(victory.campaign.run.coins - c.run.coins).toBe(165)
  expect(content.rewards.victory({ ...c.run, wins: 2 }, 'wild').run.coins - c.run.coins).toBe(110)
})

it('keeps relic labels in the gameplay catalog, separates treasure from bell income and audits excessive stacks', () => {
  for (const def of standardEconomy.relics) {
    expect(def.label).toBeTruthy()
    if (!def.fixedOnly) expect(content.rewards.item(def.id).title).toBe(def.label)
    expect(() => content.rewards.benefits({ modifiers: { relics: { [def.id]: def.limit + 1 } } }, 'audit')).toThrow(
      /stack/,
    )
  }
  const c = fresh()
  const member = c.run.team[0].id
  const facts = [{ member, defeats: 2, direct: ['skill_paida'], indirect: 0, shieldDamage: 0, moves: ['skill_paida'] }]
  const run = { ...c.run, wins: 3, modifiers: { relics: { 'coin-bell': 1, 'treasure-bowl': 1 } } }
  expect(content.rewards.victory(run, 'wild', 20, facts).run.coins - run.coins).toBe(168 + 36)
  expect(content.rewards.victory(run, 'wild', 20, []).run.coins - run.coins).toBe(168)
  const fractional = { ...run, wins: 2, modifiers: { relics: { 'coin-bell': 1 } } }
  expect(content.rewards.victory(fractional, 'trainer', 12, facts).run.coins - run.coins).toBe(246 + 27)
})

it('grants golden capsules at victories 10 and 30 and still consumes the whole free pick', () => {
  const c = fresh()
  for (const [wins, slots] of [
    [9, 4],
    [10, 6],
    [30, 7],
  ] as const) {
    c.run.wins = wins
    c.run = content.rewards.victory(c.run, 'wild').run
    c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
    const market = marketWindow(content, c)
    const dealt = market.actions.checkpoint.state
    const { free } = reward(dealt)
    expect(new Set(free).size).toBe(slots)
    const [key, second] = free
    market.actions.execute(market.take(key, market.targets(dealt, key)[0]))
    expect(reward(market.actions.checkpoint.state).free).toEqual([])
    expect(reward(market.actions.checkpoint.state).resolvedFree?.find(row => row.claimed)?.key).toBe(key)
    expect(() => market.actions.execute(market.take(second, 'party'))).toThrow()
  }
  expect(c.run.modifiers.relics['gold-capsule']).toBe(2)
})

it('refunds only the paid fee, advances its round and retains the expanded shelf', () => {
  const c = fresh('refunds')
  c.run.wins = 11
  c.run.coins = 5000
  c.run.modifiers.relics = { 'lucky-coin': 3, 'treasure-bowl': 5, 'guild-card': 3 }
  const board = {
    free: ['training.10', 'training.15', 'capsule.master'],
    shelf: ['extension', 'training.level'],
    bound: {},
    sold: [],
  }
  c.run.phase = { kind: 'reward', round: 0, sequence: 0, offers: board }
  const m = marketWindow(content, c)
  m.actions.execute(m.buy('extension', 'party', 'shop'))
  const bought = m.actions.checkpoint.state
  expect(bought.run.coins).toBe(4230)
  expect(reward(bought).shelf).toEqual(board.shelf)
  const cases = new Set<number>()
  for (let i = 0; i < 64; i++) {
    const state = { ...bought, run: { ...bought.run, seed: 'refund-' + i } }
    const attempt = marketWindow(content, state)
    attempt.actions.execute(attempt.reroll())
    const after = attempt.actions.checkpoint.state
    cases.add(state.run.coins - after.run.coins)
    expect(attempt.rerollPrice(after)).toBe(700)
    expect(reward(after).shelf).toEqual(board.shelf)
    expect(reward(after).sold).toEqual(['extension'])
  }
  expect([...cases].sort()).toEqual([0, 350])
  const next = {
    ...bought,
    run: { ...bought.run, wins: 12, phase: { kind: 'reward' as const, round: 0, sequence: 0 } },
  }
  expect(reward(marketWindow(content, next).actions.checkpoint.state).shelf).toHaveLength(2)
})

it('refills invalid free slots at the same rarity after a purchase', () => {
  const c = fresh()
  c.run.wins = 11
  c.run.coins = 5000
  c.run.team[0].hp = 0.8
  c.run.modifiers.relics = { 'gold-capsule': 1 }
  c.run.phase = {
    kind: 'reward',
    round: 0,
    sequence: 0,
    offers: { free: ['potion', 'potion.large', 'potion.full', 'capsule.master'], shelf: [], bound: {}, sold: [] },
  }
  const m = marketWindow(content, c)
  m.actions.execute(m.buy('potion', c.run.lead, 'supply'))
  const { free } = reward(m.actions.checkpoint.state)
  expect(free.map(key => content.rewards.item(key).rarity)).toEqual(['common', 'rare', 'epic', 'mythic'])
  expect(free[3]).toBe('capsule.master')
  expect(free.some(key => key.startsWith('potion') && key !== 'potion.rage')).toBe(false)
})

it('releases invalid shelf bindings before refilling free options', () => {
  const item = (id: string, rarity: Reward['rarity'], binding: string, injured: boolean): Reward => ({
    id,
    rarity,
    category: 'training',
    bind: { mode: 'single', group: () => binding, accepts: () => true },
    targets: run => (run.team[0].hp < 1 === injured ? [run.lead] : []),
    apply: c => c,
  })
  const rewards = registerRewards({
    ...standardEconomy,
    relics: [],
    items: [
      content.rewards.item('potion'),
      item('old-free', 'rare', 'old', true),
      item('old-shelf', 'common', 'shared', true),
      item('new-free', 'rare', 'shared', false),
    ],
  })
  const game = registerExpedition(index, groups, config, rewards)
  const c = twoMembers()
  c.run.wins = 1
  c.run.team[0].hp = 0.8
  c.run.phase = {
    kind: 'reward',
    sequence: 0,
    round: 0,
    offers: {
      free: ['old-free'],
      shelf: ['old-shelf'],
      sold: [],
      bound: { 'old-free': c.run.lead, 'old-shelf': c.run.lead },
    },
  }
  const m = marketWindow(game, c)
  const preview = m.previewRoad()
  const swapped = m.changeRoad({ ...preview, run: moveMember(preview.run, preview.run.lead, 1) })
  expect(reward(swapped)).toEqual({
    free: ['new-free'],
    shelf: [],
    sold: [],
    bound: { 'new-free': c.run.team[1].id },
  })
  m.actions.execute(m.buy('potion', c.run.lead, 'supply'))
  expect(reward(m.actions.checkpoint.state)).toEqual({
    free: ['new-free'],
    shelf: [],
    sold: [],
    bound: { 'new-free': c.run.lead },
  })
})

it('increases the emblem category weight per sensor without introducing an invalid emblem', () => {
  const emblem = emblemReward(index)
  const rewards = registerRewards({
    ...standardEconomy,
    weights: { ...standardEconomy.weights, emblem: 8 },
    items: [emblem],
  })
  const game = registerExpedition(index, groups, config, rewards)
  const c = fresh()
  const target = c.run.lead + '/mark_emblem_zhuiji'
  expect(emblem.targets(c.run)).toContain(target)
  c.run.wins = 12
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  const counts = [0, 1, 2].map(n => {
    const relics: Record<string, number> = n ? { 'emblem-sensor': n } : {}
    expect(rewards.weight(emblem, rewards.benefits({ modifiers: { relics } }))).toBe([8, 12, 16][n])
    return Array.from({ length: 128 }, (_, i) => {
      const market = marketWindow(game, { ...c, run: { ...c.run, seed: 'sensor-' + i, modifiers: { relics } } })
      return reward(market.actions.checkpoint.state)
    }).filter(board => {
      if (!board.free.includes('emblem')) return false
      expect(board.bound.emblem).toBe(target)
      return true
    }).length
  })
  expect(counts[1]).toBeGreaterThan(counts[0])
  expect(counts[2]).toBeGreaterThan(counts[1])
})

it('opens all three Toy runs when IndexedDB retained obsolete battle fields', () => {
  const owner = { platform: 'toy', account: 'player' } as const
  const first = wild(fresh())
  const second = wild(depart(content, { ...first, run: null }, 'second', [start], rules))
  const third = depart(content, { ...second, run: null }, 'third', [start], rules)
  const current = checkpointFor(content, owner, 5, third, [{ run: first.run }, { run: second.run }])
  // IndexedDB retains explicit undefined properties that a JSON round trip drops.
  const parked = current.parked!.map(({ run }) => ({
    battle: undefined,
    run: { ...run, phase: { ...run.phase, extra: true }, capsules: { ...run.capsules, extra: 1 } },
  }))
  const stored = structuredClone({ ...current, extra: true, parked })
  expect(() => restore(content, owner, stored, 'audit')).toThrow(/unrecognized_keys/)
  for (const revision of [stored.revision, 'previous']) {
    const { save, losses } = readCheckpoint(content, owner, { ...stored, revision })
    expect(losses).toEqual([])
    expect(save).toHaveProperty('extra', true)
    expect(save.parked![0]).toHaveProperty('battle')
    expect(save.parked![0].run.phase).toHaveProperty('extra', true)
    expect(save.parked![0].run.capsules).toEqual(first.run.capsules)
    const resumed = selectExpedition(save, first.run.serial)
    const saved = checkpointFor(content, owner, 6, resumed.campaign, resumed.parked)
    expect(expeditionSlots(saved)).toStrictEqual(expeditionSlots(current))
  }
})

it('keeps exploration checkpoints separate while sharing profile and history', () => {
  const first = wild(fresh())
  const initial = checkpointFor(content, scope, 0, first)
  expect(initial.parked).toBeUndefined()

  const paused = selectExpedition(initial, null)
  const second = depart(content, paused.campaign, 'second', [start], rules)
  const both = checkpointFor(content, scope, 1, second, paused.parked)
  expect(expeditionSlots(both).map(slot => slot.run.serial)).toEqual([0, 1])
  const settled = checkpointFor(
    content,
    scope,
    2,
    archiveJourney({ ...second, run: { ...second.run, phase: { kind: 'failed' } } }),
    both.parked,
  )
  const resumed = selectExpedition(settled, 0)
  expect(resumed.campaign.run).toEqual(first.run)
  expect(resumed.campaign.profile.history.map(row => row.serial)).toEqual([1])

  const firstSettled = checkpointFor(
    content,
    scope,
    3,
    archiveJourney({ ...resumed.campaign, run: { ...first.run, phase: { kind: 'failed' } } }),
    resumed.parked,
  )
  expect(firstSettled.campaign.profile.history.map(row => row.serial)).toEqual([1, 0])

  const surviving = checkpointFor(content, scope, 4, { ...firstSettled.campaign, run: null }, resumed.parked)
  expect(expeditionSlots(surviving).map(slot => slot.run.serial)).toEqual([1])
  expect(surviving.campaign.profile).toEqual(firstSettled.campaign.profile)
  expect(() => checkpointFor(content, scope, 5, second, [{ run: second.run }])).toThrow('Invalid expedition slots')
})

it('keeps an actual captured move and does not grant another on a repeated non-egg catch', () => {
  const game = registerExpedition(index, groups, {
    ...config,
    families: config.families.map(f => (f.id === 'dilan' ? { ...f, egg: undefined } : f)),
  })
  const move = game.family('dilan').common[0]
  const c = fresh()
  const target = createMember(game, 'wild-hidden', {
    name: start.name,
    nature: start.nature,
    species: 'pet_dilante',
    level: 40,
    skills: [move],
    ivs: individualValueSpread(15),
  })
  const first = recordCapture(game, c, target, 1, move)
  expect(first.profile.collection.dilan.hidden).toEqual([move])
  const again = recordCapture(game, first, { ...target, skills: ['skill_paida'] }, 1)
  expect(again.profile.collection.dilan.hidden).toEqual([move])
  expect(again.run.phase).not.toHaveProperty('hidden')
})

it('keeps the chest pick through restore without rerolling or chaining', async () => {
  const c = await won()
  c.run.modifiers.relics = { 'greedy-chest': 1, hourglass: 1 }
  c.run.coins = 50000
  c.run.phase = {
    kind: 'reward',
    round: 0,
    sequence: 0,
    offers: { free: ['capsule.regular', 'capsule.great', 'capsule.ultra'], shelf: [], bound: {}, sold: [] },
  }
  let hits = 0
  for (let i = 0; i < 100; i++) {
    c.run.seed = 'chest-' + i
    const m = marketWindow(content, c)
    m.actions.execute(m.take('capsule.regular', 'party'))
    const next = m.actions.checkpoint.state
    if (!reward(next).free.length) continue
    hits++
    const loaded = journey(
      restore(content, scope, JSON.parse(JSON.stringify(checkpointFor(content, scope, 1, next)))).campaign,
    )
    expect(reward(loaded).free).toEqual(['capsule.great', 'capsule.ultra'])
    const extra = marketWindow(content, loaded)
    const preview = extra.previewRoad()
    expect(preview.run.statistics?.choices).toEqual({ 'capsule.regular': { shown: 1, picked: 1 } })
    expect(extra.changeRoad(wild(preview)).run.statistics?.choices).toEqual({
      'capsule.regular': { shown: 1, picked: 1 },
      'capsule.great': { shown: 1, picked: 0 },
      'capsule.ultra': { shown: 1, picked: 0 },
    })
    expect(extra.actions.canExecute(extra.reroll())).toBe(false)
    expect(extra.actions.canExecute(extra.lockQuality())).toBe(false)
    extra.actions.execute(extra.take('capsule.great', 'party'))
    const done = extra.actions.checkpoint.state
    expect(reward(done).free).toEqual([])
    expect(done.run.statistics?.choices?.['capsule.regular']).toEqual({ shown: 1, picked: 1 })
    expect(done.run.statistics?.choices?.['capsule.great']).toEqual({ shown: 1, picked: 1 })
  }
  expect(hits).toBeGreaterThan(0)
  expect(hits).toBeLessThan(100)
})

it('settles a temporary fusion to its original members and credits its initiator once', async () => {
  const c = wild(twoMembers())
  const definitions = structuredClone(data)
  const [lead, other] = c.run.team
  lead.skills = ['skill_paida']
  other.hp = 0.5
  const form = 'pet_test_joined'
  definitions.species.push({
    ...definitions.species.find((p: { id: string }) => p.id === lead.species),
    id: form,
    battleOnly: true,
    ability: [],
    emblem: [],
  })
  const move = definitions.skills.find((s: { id: string }) => s.id === 'skill_paida')
  Object.assign(move, {
    sureHit: true,
    power: 1,
    effect: ['test_join'],
  })
  const joined = createContentCatalog(
    definitions,
    'test-fusion',
    marks => {
      const base = createCatalog(marks)
      const join = effectAuthoring.compileEffect({
        id: 'test_join',
        triggers: [sdk.EffectTrigger.SkillUseEnd],
        when: effectAuthoring.conditions.selfUsesSkill,
        apply: effectAuthoring.targets.ownerPet.apply(
          effectAuthoring.ops.fuse(
            effectAuthoring.targets.selfTeam.where(p => p.id === other.id && p.isAlive).first(),
            form,
            { skills: ['skill_shuipao'] },
          ),
        ),
      })
      return { ...base, effects: new Map([...base.effects, [join.id, join] as const]) }
    },
    context => ({ nativeExports: createEffects({ sdk, marks: context.marks, id: local => local }) }),
  )
  const input = battleInput(c.run)
  const system = new LocalBattleSystem(createHostBattle(joined, input), joined)
  const watch = observeBattle(content, c.run, system)
  try {
    await system.ready()
    for (let i = 0; i < 10; i++) {
      const pending = await system.waitForPendingDecision()
      if ((await system.getState()).status === BattleStatus.Ended) break
      const move = pending.selections[0].find(s => s.type === 'use-skill')
      expect(move).toBeDefined()
      await system.submitAction(move!)
    }
    const state = await system.getState(undefined, true)
    const [result] = state.players[0].team!
    expect(result.fusion?.members).toEqual([lead.id, other.id])
    expect(watch.checkpoint().find(row => row.member === lead.id)?.defeats).toBe(1)
    const { campaign } = await watch.settle(c)
    expect(campaign.run.team.map(m => m.id)).toEqual([lead.id, other.id])
    for (const member of campaign.run.team) expect(member.hp).toBeCloseTo(result.currentHp / result.maxHp)
  } finally {
    watch.dispose()
    await system.cleanup()
  }
})

it('pays once at 15 victories, including switched participants but excluding reserves', async () => {
  const c = wild(twoMembers())
  c.profile.collection.dilan.friendship = 14
  const solo = (await finish(c)).campaign
  expect(solo.profile.collection.dilan).toMatchObject({ friendship: 15, candy: 1 })
  expect(solo.run.report?.friendshipCandy).toEqual(['dilan'])
  expect(solo.profile.collection.xiuxiu.friendship).toBeUndefined()
  const switched = (await finish(c, false, c.run.team[1].id)).campaign
  expect(switched.profile.collection.dilan).toMatchObject({ friendship: 15, candy: 1 })
  expect(switched.profile.collection.xiuxiu).toMatchObject({ friendship: 1, candy: 1 })
  const restored = restore(content, scope, checkpointFor(content, scope, 1, switched)).campaign
  expect(restored.profile.collection).toEqual(switched.profile.collection)
  expect(c.profile.collection.dilan.friendship).toBe(14)
})
