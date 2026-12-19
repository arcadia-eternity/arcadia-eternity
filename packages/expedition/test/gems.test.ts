import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createContentCatalog, createContentIndex } from '@arcadia-eternity/battle/engine'
import { LocalBattleSystem, createHostBattle } from '@arcadia-eternity/battle/host'
import { prepareSandboxContent, type SandboxEnvironment } from '@arcadia-eternity/battle/sandbox/effects'
import { BattleMessageType, individualValueSpread } from '@arcadia-eternity/const'
import { createCatalog, createEffects, createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import { officialEffectIds, officialEffectMarkRelations } from '@arcadia-eternity/data-pack-base/metadata'
import {
  battleInput,
  collect,
  createMember,
  defineSkillGems,
  prepareExpedition,
  gemOpening,
  depart,
  enterBattle,
  expeditionExtension,
  gemMark,
  pivotActionId,
  marketWindow,
  newProfile,
  observeBattle,
  journey,
  restore,
  checkpointFor,
  type Journey,
  registerExpedition,
  registerRewards,
  standardEconomy,
  standardGems,
  standardPartnerGems,
} from '../src'
import { config, groups, data } from './base'

const gems = defineSkillGems(standardGems(data.marks))
const expanded = gems.extend(data)
const index = createContentIndex(expanded, 'gems.test', { effectIds: [...officialEffectIds, ...gems.effectIds] })
const catalog = createContentCatalog(expanded, index.revision, gems.effects(createCatalog), ({ marks }) => ({
  nativeExports: createEffects({ sdk, marks, id: k => k }),
}))
const rest = registerRewards({ ...standardEconomy, revision: 'gem-test', items: gems.rewards(index), relics: [] })
const content = registerExpedition(index, groups, config, rest)
const base = {
  name: '迪兰',
  nature: 'Hardy',
  family: 'dilan',
  skills: ['skill_shuipao'],
  ivs: individualValueSpread(15),
}
function party() {
  const profile = collect(content, newProfile('gems'), base, 'starter')
  return depart(content, { profile, attempts: 0, run: null }, 'run', [base], {
    budget: 10,
    level: 15,
    stories: ['joseph', 'satan'],
  })
}
it('applies two native gem modifiers to exactly one skill on one owner, even after snapshot restore', async () => {
  const rewardKeys = new Set(['gem.force', 'gem.heavy'])
  const trainingRewards = registerRewards({
    ...standardEconomy,
    revision: 'battle-reward-integration',
    items: rest.items.filter(item => rewardKeys.has(item.id)),
    relics: [],
  })
  const training = registerExpedition(index, groups, config, trainingRewards)
  let c = party()
  for (const gem of ['force', 'heavy']) {
    const foe = createMember(training, 'foe-' + gem, {
      species: 'pet_xiuxiu',
      name: '休休',
      level: 3,
      skills: ['skill_lizhua'],
      nature: 'Hardy',
      ivs: base.ivs,
    })
    const sent = enterBattle(c, { id: 'training-' + gem, kind: 'trainer', enemies: [foe] })
    const host = new LocalBattleSystem(createHostBattle(catalog, battleInput(sent.run)), catalog)
    const observation = observeBattle(training, sent.run, host)
    try {
      await host.ready()
      const pending = await host.waitForPendingDecision()
      const move = pending.selections[0].find(a => a.type === 'use-skill')
      if (!move) throw Error('Water move unavailable')
      await host.submitAction(move)
      await host.waitForPendingDecision()
      const state = await host.getState(undefined, true)
      expect(state.players[1].teamAlives).toBe(0)
      const outcome = await observation.settle(sent)
      c = outcome.campaign
      expect(c.run.phase.kind).toBe('reward')
    } finally {
      observation.dispose()
      await host.cleanup()
    }
    const m = marketWindow(training, c)
    const key = 'gem.' + gem
    const owner = { platform: 'lamp', account: 'integration' } as const
    const stored = checkpointFor(training, owner, c.run.wins, m.actions.checkpoint.state)
    const recovered: Journey = journey(restore(training, owner, JSON.parse(JSON.stringify(stored))).campaign)
    const phase = recovered.run.phase
    if (phase.kind !== 'reward' || !phase.offers) throw Error('Missing rewards')
    expect(phase.offers.free).toContain(key)
    const target = phase.offers.bound[key]
    expect(target).toBe(c.run.team[0].id + '/skill_shuipao')
    const restored = marketWindow(training, recovered)
    expect(() => restored.actions.execute(restored.take(key, foe.id + '/skill_shuipao'))).toThrow()
    restored.actions.execute(restored.take(key, target))
    expect(trainingRewards.item(key).targets(restored.actions.checkpoint.state.run)).toHaveLength(0)
    restored.actions.execute(restored.pass())
    c = restored.actions.checkpoint.state
  }
  const skills = ['skill_shuipao', 'skill_paida']
  c.run.team[0].skills = skills
  const opponent = createMember(training, 'opponent', {
    species: 'pet_dilan',
    level: 15,
    name: base.name,
    ivs: base.ivs,
    nature: base.nature,
    skills,
  })
  const ready = enterBattle(c, { id: 'mirror', enemies: [opponent], kind: 'trainer' })
  const input = battleInput(ready.run)
  let host = new LocalBattleSystem(createHostBattle(catalog, input), catalog)
  const ordinary = createOfficialContent(data, 'base-control')
  const control = new LocalBattleSystem(
    createHostBattle(ordinary, { ...input, options: { ...input.options, opening: undefined } }),
    ordinary,
  )
  async function moves(system: LocalBattleSystem) {
    await system.ready()
    await system.waitForPendingDecision()
    return (await system.getState(undefined, true)).players.map(p =>
      p.team![0].skills!.map(s => [s.baseId, s.power, s.priority]),
    )
  }
  try {
    const baseState = await moves(control)
    const actual = await moves(host)
    expect(actual[1]).toEqual(baseState[1])
    expect(actual[0][1]).toEqual(baseState[0][1])
    expect(baseState[0][0]).toEqual(['skill_shuipao', 60, 0])
    expect(actual[0][0]).toEqual(['skill_shuipao', 99, -1])
    const snapshot = await host.createRuntimeSnapshot()
    await host.cleanup()
    host = new LocalBattleSystem(createHostBattle(catalog, input), catalog)
    await host.restoreRuntimeSnapshot(snapshot)
    expect(await moves(host)).toEqual(actual)
    expect(await moves(control)).toEqual(baseState)
  } finally {
    await host.cleanup()
    await control.cleanup()
  }
})

const scope = { platform: 'lamp', account: 'gem-board' } as const
function dealFor(seed: string) {
  const c = party()
  c.run.seed = seed
  c.run.wins = 1
  c.run.coins = 2500
  c.run.team[0].skills = ['skill_paida', 'skill_shuipao', 'skill_ruodiangongji']
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  return marketWindow(content, c).actions.checkpoint.state
}
function boardOf(c: Journey) {
  const phase = c.run.phase
  if (phase.kind !== 'reward' || !phase.offers) throw Error('Missing offer board')
  return phase.offers
}
it('locks recipient and move choices across rerolls and restore, disallowing another member or duplicate', () => {
  let freeChoices = 0
  let shelfChoices = 0
  for (let i = 0; i < 48; i++) {
    const seed = 'pick-' + i
    const c = dealFor(seed)
    const board = boardOf(c)
    expect(boardOf(dealFor(seed))).toEqual(board)
    const all = [...board.free, ...board.shelf]
    const effects = all.map(key => rest.item(key).gem!.id)
    expect(new Set(effects).size).toBe(effects.length)
    const save = checkpointFor(content, scope, 1, c)
    const m = marketWindow(content, journey(restore(content, scope, JSON.parse(JSON.stringify(save))).campaign))
    const member = c.run.team[0]
    for (const [key, list] of Object.entries(board.choices ?? {})) {
      expect(m.targets(c, key)).toEqual(list)
      expect(list.length).toBeGreaterThanOrEqual(2)
      expect(list.every(t => t.startsWith(member.id + '/'))).toBe(true)
      if (board.shelf.includes(key)) {
        shelfChoices++
        const again = marketWindow(content, c)
        again.actions.execute(again.reroll())
        const rerolled = again.actions.checkpoint.state
        expect(again.targets(rerolled, key)).toEqual(list)
        expect(boardOf(rerolled).shelf).toEqual(board.shelf)
        expect(again.actions.canExecute(again.buy(key, list[1], 'shop'))).toBe(true)
        again.actions.execute(again.buy(key, list[1], 'shop'))
        expect(again.actions.canExecute(again.buy(key, list[0], 'shop'))).toBe(false)
        expect(checkpointFor(content, scope, 2, again.actions.checkpoint.state).campaign.run?.coins).toBeLessThan(
          c.run.coins,
        )
      } else {
        freeChoices++
        const pick = marketWindow(content, c)
        const fake = '000000000000000000000/skill_shuipao'
        expect(pick.actions.canExecute(pick.take(key, fake))).toBe(false)
        const copy = structuredClone(c)
        boardOf(copy).choices![key][0] = fake
        expect(() => checkpointFor(content, scope, 1, copy)).toThrow(/Invalid reward targets/)
        pick.actions.execute(pick.take(key, list[1]))
        expect(pick.actions.checkpoint.state.run.team[0].gems).toEqual({
          [rest.item(key).gem!.id]: [list[1].split('/')[1]],
        })
        expect(member.gems).toEqual({})
      }
    }
  }
  expect(freeChoices).toBeGreaterThan(0)
  expect(shelfChoices).toBeGreaterThan(0)
})

it('keeps mutually exclusive initiative effects per move and preserves inactive upgrades', () => {
  const c = party()
  const m = c.run.team[0]
  m.skills = ['skill_shuipao', 'skill_paida']
  m.gems = { heavy: ['skill_shuipao'] }
  expect(rest.item('gem.haste').targets(c.run)).toEqual([m.id + '/skill_paida'])
  expect(rest.item('gem.calibrate').targets(c.run)).toEqual([])
  expect(rest.item('gem.efficient').targets(c.run)).toEqual([])
  expect(rest.item('aim.haste').rarity).toBe('legendary')
  expect(rest.item('gem.force').gem!.preview(m, 'skill_shuipao', true)).toMatchObject({ power: 99, priority: -1 })
  m.gems.haste = ['skill_shuipao']
  expect(() => checkpointFor(content, scope, 1, c)).toThrow(/Incompatible skill gem/)
  m.gems.haste = ['skill_paida']
  m.skills = ['skill_paida']
  const loaded = checkpointFor(content, scope, 1, c).campaign.run!.team[0]
  expect(loaded.gems.heavy).toEqual(['skill_shuipao'])
  expect(JSON.stringify(gemOpening(loaded))).not.toContain('heavy')
  loaded.skills.push('skill_shuipao')
  expect(JSON.stringify(gemOpening(loaded))).toContain('heavy')
})

it('rejects conflicting pairs when saving a current run and keeps allowed upgrades', () => {
  const c = party()
  const water = 'skill_shuipao'
  const member = c.run.team[0]
  member.gems = { echo: [water], overload: [water] }
  expect(() => checkpointFor(content, scope, 1, c)).toThrow(/Incompatible skill gem/)
  member.gems = { force: [water], heavy: [water] }
  const save = checkpointFor(content, scope, 2, c)
  const restored = journey(restore(content, scope, JSON.parse(JSON.stringify(save))).campaign)
  expect(restored.run.team[0].gems).toEqual(member.gems)
})

it('applies accuracy, cost, ordered hit-count hooks and one refund per cast after native restore', async () => {
  const c = party()
  const skill = 'skill_feiyesushe'
  const member = createMember(content, 'volley', {
    name: '拉奥叶',
    species: 'pet_laaoye',
    level: 25,
    nature: base.nature,
    ivs: base.ivs,
    skills: [skill, 'skill_paida'],
  })
  member.gems = Object.fromEntries(['calibrate', 'steady', 'salvo', 'reflux', 'efficient'].map(key => [key, [skill]]))
  c.run.team = [member]
  c.run.lead = member.id
  const foe = createMember(content, 'defender', {
    species: 'pet_xiuxiu',
    name: '休咻',
    level: 90,
    skills: ['skill_qili'],
    nature: base.nature,
    ivs: base.ivs,
  })
  const input = battleInput(enterBattle(c, { id: 'six-hits', kind: 'trainer', enemies: [foe] }).run)
  const start = () => new LocalBattleSystem(createHostBattle(catalog, input), catalog)
  const original = start()
  const resume = start()
  async function play(host: LocalBattleSystem) {
    const pending = await host.waitForPendingDecision()
    const action = pending.selections[0].find(a => a.type === 'use-skill')
    if (!action) throw Error('No attack')
    const player = (await host.getState(undefined, true)).players[0]
    const move = player.team![0].skills![0]
    expect(move).toMatchObject({ baseId: skill, accuracy: 100, rage: 10 })
    expect(move).toMatchObject(rest.item('gem.calibrate').gem!.preview(member, skill))
    const hits: number[] = []
    const effects: number[] = []
    const off = host.BattleEvent(event => {
      if (event.type === BattleMessageType.SkillUseEnd && event.data.user === member.id)
        hits.push(event.data.landedHitCount!)
      if (
        event.type === BattleMessageType.RageChange &&
        event.data.player === player.id &&
        event.data.reason === 'effect'
      )
        effects.push(event.data.after - event.data.before)
    })
    try {
      await host.submitAction(action)
      await host.waitForPendingDecision()
      expect(hits).toEqual([6])
      expect(effects).toEqual([20])
    } finally {
      off()
    }
  }
  try {
    await original.ready()
    await original.waitForPendingDecision()
    const snapshot = await original.createRuntimeSnapshot()
    await play(original)
    await original.cleanup()
    await resume.restoreRuntimeSnapshot(snapshot)
    await resume.ready()
    await play(resume)
  } finally {
    await original.cleanup()
    await resume.cleanup()
  }
})

const stacked = defineSkillGems(standardGems(data.marks), standardPartnerGems)
const combinedCatalog = createContentCatalog(
  stacked.extend(data),
  index.revision,
  stacked.effects(createCatalog),
  ({ marks }) => ({
    nativeExports: createEffects({ sdk, marks, id: k => k }),
  }),
)
const combinedRewards = registerRewards({
  ...standardEconomy,
  revision: 'stacked',
  partnerShare: 0.15,
  items: stacked.rewards(index),
  relics: [],
})
const combined = registerExpedition(index, groups, config, combinedRewards)

it('provides roster-independent details for partner gems', () => {
  for (const item of combinedRewards.items.filter(item => item.partnerGem)) {
    expect(item.detail?.trim(), item.id).toBeTruthy()
  }
  expect(combinedRewards.item('partner.flow').detail).toBe('在场时回合末回复 10 怒')
  expect(combinedRewards.item('partner.variety').detail).toContain('每种攻击属性使攻击威力 +10%')
  expect(combinedRewards.item('partner.lightweight').detail).toBe('每空出一个招式槽，速度和攻击威力各 +20%')
})

it('deals bound partner gems and persists repeat acquisitions and records one discovery without changing other profile data', () => {
  const given = party()
  const member = given.run.team[0]
  const reward = combinedRewards.item('partner.flow')
  const only = registerExpedition(
    index,
    groups,
    config,
    registerRewards({
      ...standardEconomy,
      revision: 'flow',
      items: [reward],
      relics: [],
    }),
  )
  let current = given
  for (let n = 1; n <= 2; n++) {
    const c: Journey = {
      ...current,
      run: { ...current.run, wins: n, phase: { kind: 'reward', round: 0, sequence: 0 } },
    }
    const window = marketWindow(only, c)
    const dealt = window.actions.checkpoint.state
    expect(boardOf(dealt).bound[reward.id]).toBe(member.id)
    expect(window.actions.canExecute(window.take(reward.id, 'party'))).toBe(false)
    const saved = checkpointFor(only, scope, n, dealt)
    const reloaded = marketWindow(only, journey(restore(only, scope, JSON.parse(JSON.stringify(saved))).campaign))
    reloaded.actions.execute(reloaded.take(reward.id, member.id))
    current = reloaded.actions.checkpoint.state
    expect(current.run.team[0].partnerGems).toEqual({ flow: n })
    expect(current.profile).toEqual({ ...given.profile, itemDiscoveries: [reward.id] })
  }
  expect(member.partnerGems).toBeUndefined()
  expect(gemOpening(current.run.team[0])).toHaveLength(1)
  current.run.team[0].partnerGems = { unknown: 1 }
  expect(() => checkpointFor(only, scope, 3, current)).toThrow(/Unknown reward/)
  expect(() => defineSkillGems([], [standardPartnerGems[0], standardPartnerGems[0]])).toThrow(/Invalid partner gem/)
})

it('applies focus and variety to the equipped attacks only and adds their power to move-level bonuses', async () => {
  const c = party()
  const m = c.run.team[0]
  const move = 'skill_paida'
  m.skills = [move, 'skill_lizhua']
  m.gems = { force: [move] }
  m.partnerGems = { focus: 2, variety: 1 }
  const focus = combinedRewards.item('partner.focus')
  const variety = combinedRewards.item('partner.variety')
  expect(focus.targets(c.run)).toEqual([m.id])
  expect(variety.targets(c.run)).toEqual([])
  expect(stacked.preview(index, m, move).power).toBe(70)
  m.skills[1] = 'skill_ruodiangongji'
  expect(stacked.preview(index, m, move).power).toBe(78)
  m.skills[1] = 'skill_shuipao'
  expect(focus.targets(c.run)).toEqual([])
  expect(variety.targets(c.run)).toEqual([m.id])
  expect(stacked.preview(index, m, move).power).toBe(54)
  expect(stacked.preview(index, m, 'skill_shuipao').power).toBe(72)
  const foe = createMember(combined, 'peer', {
    name: base.name,
    species: m.species,
    level: m.level,
    skills: m.skills,
    nature: base.nature,
    ivs: base.ivs,
  })
  const ready = enterBattle(c, { id: 'test', kind: 'trainer', enemies: [foe] })
  const host = new LocalBattleSystem(createHostBattle(combinedCatalog, battleInput(ready.run)), combinedCatalog)
  try {
    await host.ready()
    await host.waitForPendingDecision()
    const sides = (await host.getState(undefined, true)).players
    expect(sides.map(p => p.team![0].skills!.slice(0, 2).map(s => s.power))).toEqual([
      [54, 72],
      [40, 60],
    ])
  } finally {
    await host.cleanup()
  }
})

it('settles eight hits once, drains real loss and restores only the active partner on both sides of a snapshot', async () => {
  const c = party()
  const move = 'skill_feiyesushe'
  const pet = createMember(combined, 'volley', {
    name: '拉奥叶',
    species: 'pet_laaoye',
    level: 35,
    skills: [move, 'skill_paida'],
    nature: base.nature,
    ivs: base.ivs,
  })
  pet.hp = 0.35
  pet.gems = Object.fromEntries(['calibrate', 'steady', 'salvo', 'efficient'].map(k => [k, [move]]))
  pet.partnerGems = { flow: 2, renewal: 2, barrage: 2, drain: 2 }
  const bench = c.run.team[0]
  bench.partnerGems = { flow: 3, renewal: 3 }
  bench.hp = 0.5
  c.run.team = [pet, bench]
  c.run.lead = pet.id
  const foe = createMember(combined, 'defender', {
    name: '休咻',
    species: 'pet_xiuxiu',
    level: 90,
    skills: ['skill_qili'],
    nature: base.nature,
    ivs: base.ivs,
  })
  const input = battleInput(enterBattle(c, { id: 'volley', kind: 'trainer', enemies: [foe] }).run)
  const start = () => new LocalBattleSystem(createHostBattle(combinedCatalog, input), combinedCatalog)
  const first = start(),
    restored = start()
  async function turn(host: LocalBattleSystem) {
    const action = (await host.waitForPendingDecision()).selections[0].find(a => a.type === 'use-skill')!
    const before = (await host.getState(undefined, true)).players
    const hits: number[] = [],
      healing: number[] = [],
      rage: number[] = []
    const stop = host.BattleEvent(e => {
      if (e.type === BattleMessageType.SkillUseEnd && e.data.user === pet.id) hits.push(e.data.landedHitCount!)
      if (e.type === BattleMessageType.Heal && e.data.target === pet.id) healing.push(e.data.actualAmount!)
      if (e.type === BattleMessageType.RageChange && e.data.player === before[0].id && e.data.reason === 'effect')
        rage.push(e.data.after - e.data.before)
    })
    try {
      await host.submitAction(action)
      await host.waitForPendingDecision()
      const after = (await host.getState(undefined, true)).players
      const lost = before[1].team![0].currentHp - after[1].team![0].currentHp
      expect(hits).toEqual([8])
      expect(lost).toBeGreaterThanOrEqual(5)
      expect(healing).toEqual([Math.floor(lost / 5), Math.floor(before[0].team![0].maxHp / 10)])
      expect(rage).toEqual([20])
      expect(after[0].team![1].currentHp).toBe(before[0].team![1].currentHp)
      return { healing, rage, hits, lost }
    } finally {
      stop()
    }
  }
  try {
    await first.ready()
    await first.waitForPendingDecision()
    const snapshot = await first.createRuntimeSnapshot()
    const actual = await turn(first)
    await first.cleanup()
    await restored.restoreRuntimeSnapshot(snapshot)
    await restored.ready()
    expect(await turn(restored)).toEqual(actual)
  } finally {
    await first.cleanup()
    await restored.cleanup()
  }
})

it('restores an existing reward board without redealing and refuses a different content revision', () => {
  const economy = registerRewards({
    ...standardEconomy,
    revision: 'current-reward-board',
    items: gems.rewards(index).filter(item => ['gem.force', 'gem.heavy'].includes(item.id)),
    relics: [],
  })
  const current = prepareExpedition({ config, groups, rewards: economy }, data, 'same-base', officialEffectIds)
  const other = prepareExpedition({ config, groups }, data, 'changed-base', officialEffectIds)
  const c = party()
  c.run.wins = 1
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  const prior = marketWindow(current, c).actions.checkpoint.state
  const saved = checkpointFor(current, scope, 4, prior)
  const loaded = restore(current, scope, JSON.parse(JSON.stringify(saved)))
  expect(loaded.revision).toEqual(current.revision)
  expect(loaded.sequence).toBe(4)
  expect(loaded.campaign).toEqual(saved.campaign)
  const resumed = marketWindow(current, journey(loaded.campaign))
  expect(resumed.actions.checkpoint.state).toEqual(prior)
  const target = boardOf(prior).bound['gem.force']
  resumed.actions.execute(resumed.take('gem.force', target))
  expect(resumed.actions.checkpoint.state.run.team[0].gems).toEqual({ force: ['skill_shuipao'] })
  expect(() => restore(other, scope, saved)).toThrow('Content revision mismatch')
})

it('rejects power gem offers and saved bindings for fixed-damage moves', () => {
  const c = party()
  c.run.wins = 1
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  const member = c.run.team[0]
  member.skills = ['skill_xiangyuqie']
  const board = boardOf(marketWindow(content, c).actions.checkpoint.state)
  const keys = [...board.free, ...board.shelf]
  expect(keys).not.toContain('gem.force')
  expect(keys).not.toContain('gem.heavy')
  expect(keys.every(key => key.startsWith('gem.'))).toBe(true)
  member.gems.force = ['skill_xiangyuqie']
  expect(() => checkpointFor(content, scope, 1, c)).toThrow(/Incompatible skill gem: force/)
})

it('keeps a directed reward on its chosen partner even when the other partner has eligible attacks', () => {
  const pool = registerRewards({
    ...standardEconomy,
    revision: 'force-pair',
    items: rest.items.filter(d => d.gem?.id === 'force'),
    relics: [],
  })
  const game = registerExpedition(index, groups, config, pool)
  const water = { ...base, skills: ['skill_shuipao', 'skill_paida'] }
  const fire = { ...base, name: '休咻', family: 'xiuxiu', skills: ['skill_lizhua', 'skill_huoyan'] }
  const profile = collect(game, party().profile, fire, 'starter')
  const c = depart(game, { profile, attempts: 0, run: null }, 'partners', [water, fire], {
    budget: 10,
    level: 15,
    stories: ['joseph', 'satan'],
  })
  c.run.wins = 1
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  const m = marketWindow(game, c)
  const dealt = m.actions.checkpoint.state
  const board = boardOf(dealt)
  expect([...board.free].sort()).toEqual(['aim.force', 'gem.force'])
  const locked = m.targets(dealt, 'aim.force')
  const [direct] = m.targets(dealt, 'gem.force')
  const other = c.run.team.find(p => direct.startsWith(p.id + '/'))!
  const chosen = c.run.team.find(p => p.id !== other.id)!
  expect(locked).toEqual(chosen.skills.map(s => chosen.id + '/' + s))
  expect(pool.item('aim.force').targets(c.run)).toContain(direct)
  expect(m.actions.canExecute(m.take('aim.force', direct))).toBe(false)
  const mixed = structuredClone(dealt)
  boardOf(mixed).choices!['aim.force'][0] = direct
  expect(() => checkpointFor(game, scope, 1, mixed)).toThrow(/Invalid reward targets/)
  m.actions.execute(m.take('aim.force', locked[1]))
  const team = m.actions.checkpoint.state.run.team
  expect(team.find(p => p.id === other.id)?.gems).toEqual({})
  expect(team.find(p => p.id === chosen.id)?.gems).toEqual({ force: [chosen.skills[1]] })
})

function effectBattle(gems: Record<string, string[]>, partners: Record<string, number>, lethal = false) {
  const c = party()
  const pet = c.run.team[0]
  pet.skills = ['skill_miaozhuntuji', 'skill_caomujiebing', 'skill_paida']
  if (lethal) pet.hp = 0.05
  pet.gems = gems
  pet.partnerGems = partners
  const foe = createMember(combined, 'effect-defender', {
    name: '休咻',
    species: 'pet_xiuxiu',
    level: 90,
    skills: [lethal ? 'skill_paida' : 'skill_qili'],
    nature: base.nature,
    ivs: base.ivs,
  })
  const input = battleInput(enterBattle(c, { id: 'effects', kind: 'trainer', enemies: [foe] }).run)
  const start = () => new LocalBattleSystem(createHostBattle(combinedCatalog, input), combinedCatalog)
  const cast = async (host: LocalBattleSystem, index: number) => {
    const actions = (await host.waitForPendingDecision()).selections[0]
    const id = (await host.getState(undefined, true)).players[0].team![0].skills![index].id
    const action = actions.find(a => a.type === 'use-skill' && a.skill === id)
    if (!action) throw Error('Expected usable skill ' + index)
    const costs: number[] = []
    const off = host.BattleEvent(e => {
      if (e.type === BattleMessageType.SkillUse && e.data.user === pet.id) costs.push(e.data.rage)
    })
    try {
      await host.submitAction(action)
      await host.waitForPendingDecision()
      return costs
    } finally {
      off()
    }
  }
  return { start, cast }
}

it('remembers used echo and overload independently through native snapshots', async () => {
  const { start, cast } = effectBattle({ echo: ['skill_miaozhuntuji'], overload: ['skill_caomujiebing'] }, { flow: 3 })
  const a = start(),
    b = start()
  try {
    await a.ready()
    expect(await cast(a, 0)).toEqual([20, 0])
    expect(await cast(a, 1)).toEqual([20])
    const snapshot = await a.createRuntimeSnapshot()
    await a.cleanup()
    await b.restoreRuntimeSnapshot(snapshot)
    await b.ready()
    const actions = (await b.waitForPendingDecision()).selections[0]
    const id = (await b.getState(undefined, true)).players[0].team![0].skills![1].id
    expect(actions.some(o => o.type === 'use-skill' && o.skill === id)).toBe(false)
    expect(await cast(b, 0)).toEqual([20])
  } finally {
    await a.cleanup()
    await b.cleanup()
  }
})

it('pays each lethal hit once even at one HP and restores the remaining survival stack', async () => {
  const { start, cast } = effectBattle({}, { survival: 2, swift: 2 }, true)
  const a = start(),
    b = start()
  try {
    await a.ready()
    await cast(a, 2)
    const state = async (h: LocalBattleSystem) => {
      const pet = (await h.getState(undefined, true)).players[0].team![0]
      return [pet.currentHp, pet.marks?.find(m => m.baseId === 'expedition/skill-gems')?.stack]
    }
    expect(await state(a)).toEqual([1, 2])
    const snapshot = await a.createRuntimeSnapshot()
    await a.cleanup()
    await b.restoreRuntimeSnapshot(snapshot)
    await b.ready()
    expect(await state(b)).toEqual([1, 2])
    await cast(b, 2)
    expect(await state(b)).toEqual([1, 1])
  } finally {
    await a.cleanup()
    await b.cleanup()
  }
})

it('reads native mark relations for team setup, personal resources and burn synergies', () => {
  const pool = gems.rewards(index, officialEffectMarkRelations)
  const c = party()
  const m = c.run.team[0]
  const other = createMember(content, 'second', {
    nature: base.nature,
    ivs: base.ivs,
    name: base.name,
    skills: base.skills,
    species: 'pet_dilan',
    level: 60,
  })
  c.run.team.push(other)
  const offered = (id: string) =>
    pool
      .find(e => e.id === 'gem.' + id)!
      .targets(c.run)
      .includes(m.id + '/skill_shuipao')
  expect(offered('resource-ruodianjihao')).toBe(false)
  other.skills = ['skill_jiliuchuanji', 'skill_hailangzhenji']
  expect(offered('resource-ruodianjihao')).toBe(true)
  expect(offered('resource-shuiwenzhenji')).toBe(false)
  expect(offered('scorch')).toBe(false)
  m.skills.push('skill_hailangzhenji')
  expect(offered('resource-shuiwenzhenji')).toBe(true)
  other.skills = ['skill_feiyesushe']
  other.gems.spark = ['skill_feiyesushe']
  expect(offered('scorch')).toBe(true)
  expect(offered('resource-ruodianjihao')).toBe(false)
})

it('promotes a dealt move without changing its price, then copies once to a different legal member on purchase', () => {
  const rewards = registerRewards({
    ...standardEconomy,
    items: gems.rewards(index).filter(d => d.bind?.mode === 'single'),
  })
  const game = registerExpedition(index, groups, config, rewards)
  const c = party()
  c.run.wins = 1
  c.run.coins = 5000
  c.run.team[0].skills = ['skill_paida', 'skill_shuipao']
  for (const n of [1, 2])
    c.run.team.push(
      createMember(game, 'other-' + n, {
        species: 'pet_dilan',
        name: '迪兰',
        level: 15,
        skills: ['skill_paida', 'skill_shuipao'],
        nature: 'Hardy',
        ivs: base.ivs,
      }),
    )
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  c.run.relics = { resonator: 3, duplicator: 3 }
  for (let i = 0; i < 128; i++) {
    c.run.seed = 'promotion-' + i
    const state = marketWindow(game, c).actions.checkpoint.state
    const board = boardOf(state)
    for (const key of board.shelf) {
      const options = board.choices?.[key]
      if (!options) continue
      const reward = rewards.item(key)
      expect(reward.bind?.mode).toBe('single')
      expect(options).toHaveLength(2)
      expect(new Set(options.map(t => t.split('/')[0])).size).toBe(1)
      const buy = (source: Journey) => {
        const market = marketWindow(game, source)
        const price = market.price(source, key, false)
        expect(price).toBe(standardEconomy.tiers[reward.rarity].price * 100)
        market.actions.execute(market.buy(key, options[1], 'shop'))
        const next = market.actions.checkpoint.state
        expect(next.run.coins).toBe(5000 - price)
        expect(boardOf(next).sold).toEqual([key])
        expect(market.actions.canExecute(market.buy(key, options[1], 'shop'))).toBe(false)
        return next
      }
      const next = buy(state)
      const recipients = next.run.team.filter(m => m.gems[reward.gem!.id])
      if (recipients.length < 2) continue
      expect(recipients).toHaveLength(2)
      expect(recipients.find(m => options[1].startsWith(m.id + '/'))!.gems[reward.gem!.id]).toEqual([
        options[1].split('/')[1],
      ])
      const saved = checkpointFor(game, scope, 1, state)
      expect(buy(journey(restore(game, scope, JSON.parse(JSON.stringify(saved))).campaign))).toEqual(next)
      expect(c.run.team.every(m => !Object.keys(m.gems).length)).toBe(true)
      return
    }
  }
  throw Error('Missing resonant copy')
})

it('rejects a restored echo offer forged for a move that leaves the target at one HP', () => {
  const c = party()
  c.run.wins = 1
  const m = c.run.team[0]
  const echo = 'gem.echo'
  m.skills = ['skill_shuipao', 'skill_shouxialiuqing']
  const game = registerExpedition(
    index,
    groups,
    config,
    registerRewards({ ...standardEconomy, items: [rest.item(echo)], relics: [] }),
  )
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  const scope = { platform: 'lamp', account: 'echo-offer' } as const
  const board = marketWindow(game, c).actions.checkpoint.state
  expect(boardOf(board).bound[echo]).toBe(m.id + '/skill_shuipao')
  const checkpoint = checkpointFor(game, scope, 1, board)
  const tampered = structuredClone(checkpoint)
  boardOf(journey(tampered.campaign)).bound[echo] = m.id + '/skill_shouxialiuqing'
  expect(() => restore(game, scope, tampered)).toThrow(/Invalid reward targets/)
})

it.each([
  ['dilante', 'ruodiangongji', 'shuipao', 'wujindaxuanwo'],
  ['xiuluosi', 'lieyanjuexiji', 'huohai', 'liehuofentianshao'],
] as const)('updates partner offers and power on loadout changes for %s', (species, physical, special, climax) => {
  const c = party()
  const m = createMember(combined, species, {
    name: species,
    species: 'pet_' + species,
    level: 55,
    skills: ['skill_paida', 'skill_' + physical],
    nature: base.nature,
    ivs: base.ivs,
  })
  c.run.team = [m]
  const targets = (id: string) => combinedRewards.item('partner.' + id).targets(c.run)
  expect(targets('focus')).toEqual([m.id])
  expect(targets('variety')).toEqual([m.id])
  expect(targets('mastery')).toEqual([])
  m.partnerGems = { focus: 1, variety: 1, lightweight: 1 }
  const basePower = index.getSkill('skill_paida').power
  expect(stacked.preview(index, m, 'skill_paida').power).toBe(Math.floor(basePower * 1.9))
  m.skills.push('skill_' + special, 'skill_' + climax)
  expect(targets('focus')).toEqual([])
  expect(targets('variety')).toEqual([m.id])
  expect(targets('mastery')).toEqual([m.id])
  expect(stacked.preview(index, m, 'skill_paida').power).toBe(Math.floor(basePower * 1.4))
})

it('installs gem effects only when the Node sandbox host explicitly enables the expedition extension', async () => {
  const environment: SandboxEnvironment = {
    revision: 'gem-isolation',
    data: {
      marks: [{ id: 'community:mark', tags: ['resource:self'], effect: ['community/passive'] }],
      skills: data.skills
        .filter((skill: { id: string }) => base.skills.includes(skill.id))
        .map((skill: object) => ({ ...skill, behaviors: [], effect: [] })),
      species: data.species
        .filter((species: { id: string }) => species.id === 'pet_dilan')
        .map((species: object) => ({
          ...species,
          ability: [],
          emblem: [],
          learnable_skills: base.skills.map(skill_id => ({ skill_id, level: 1, hidden: false })),
        })),
    },
    modules: [
      {
        role: 'catalog',
        namespace: 'community',
        artifact: {
          format: 'arcadia.effect-module',
          version: 1,
          sdkApi: sdk.effectSdkApiVersion,
          packageId: 'community',
          source: `export function createCatalog() {
          const effect = sdk.compileEffect({
            id: 'community/passive',
            triggers: [sdk.EffectTrigger.TurnEnd],
            apply: sdk.targets.ownerPet.apply(sdk.ops.heal(1)),
          });
          return { effects: new Map([[effect.id, effect]]), parameters: new Map() };
        }`,
        },
      },
    ],
  }
  const ordinary = await prepareSandboxContent(environment)
  try {
    const expedition = await prepareSandboxContent(environment, { extension: expeditionExtension })
    try {
      expect(ordinary.content.effects.some(e => e.id === 'community/passive')).toBe(true)
      expect(expedition.content.effects.some(e => e.id === 'community/passive')).toBe(true)
      expect(ordinary.content.effects.some(e => e.id.startsWith('expedition/gem/'))).toBe(false)
      expect(expedition.content.effects.some(e => e.id.startsWith('expedition/gem/'))).toBe(true)
      expect(ordinary.content.marks.some(mark => mark.id === gemMark)).toBe(false)
      expect(expedition.content.marks.some(mark => mark.id === gemMark)).toBe(true)
      expect(expedition.content.effects.some(e => e.id.startsWith('expedition/gem/resource-'))).toBe(true)
      const c = party()
      const foe = createMember(combined, 'isolation-foe', {
        name: base.name,
        skills: base.skills,
        nature: base.nature,
        ivs: base.ivs,
        species: 'pet_dilan',
        level: 20,
      })
      const input = battleInput(enterBattle(c, { kind: 'trainer', id: 'gem-isolation', enemies: [foe] }).run)
      const player = Object.keys(input.options!.opening!.players!)[0]
      const selections = { actions: { [player]: [pivotActionId] } }
      expect(() => ordinary.content.parsePlayers(input.players, selections)).toThrow(/Unknown or duplicate turn action/)
      const [owner] = expedition.content.parsePlayers(input.players, selections)
      expect(owner.turnActions?.has(pivotActionId)).toBe(true)
    } finally {
      expedition.dispose()
    }
  } finally {
    ordinary.dispose()
  }
}, 30_000)
