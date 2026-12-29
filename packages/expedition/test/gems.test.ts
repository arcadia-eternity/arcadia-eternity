import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createContentCatalog, createContentIndex } from '@arcadia-eternity/battle/engine'
import { LocalBattleSystem, createHostBattle } from '@arcadia-eternity/battle/host'
import { prepareSandboxContent, type SandboxEnvironment } from '@arcadia-eternity/battle/sandbox/effects'
import { BattleMessageType, individualValueSpread } from '@arcadia-eternity/const'
import { createCatalog, createEffects, createOfficialContent } from '@arcadia-eternity/data-pack-base/effects'
import { officialEffectIds } from '@arcadia-eternity/data-pack-base/metadata'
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
  captureActionId,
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
import { auditCampaign, config, groups, data } from './base'

const gems = defineSkillGems(standardGems(data.marks))
const expanded = gems.extend(data)
const index = createContentIndex(expanded, 'gems.test', { effectIds: [...officialEffectIds, ...gems.effectIds] })
const catalog = createContentCatalog(expanded, index.revision, gems.effects(createCatalog), ({ marks }) => ({
  nativeExports: createEffects({ sdk, marks, id: k => k }),
}))
const rest = registerRewards({
  ...standardEconomy,
  shelfSize: 3,
  revision: 'gem-test',
  items: gems.rewards(index),
  relics: [],
})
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
it('applies two compatible gems to exactly one skill on one owner, even after snapshot restore', async () => {
  const rewardKeys = new Set(['aim.echo', 'aim.heavy'])
  const trainingRewards = registerRewards({
    ...standardEconomy,
    revision: 'battle-reward-integration',
    items: rest.items.filter(item => rewardKeys.has(item.id)),
    relics: [],
  })
  const training = registerExpedition(index, groups, config, trainingRewards)
  let c = party()
  for (const gem of ['echo', 'heavy']) {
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
    const key = 'aim.' + gem
    const owner = { platform: 'lamp', account: 'integration' } as const
    const stored = checkpointFor(training, owner, c.run.wins, m.actions.checkpoint.state)
    const recovered: Journey = journey(restore(training, owner, JSON.parse(JSON.stringify(stored))).campaign)
    const phase = recovered.run.phase
    if (phase.kind !== 'reward' || !phase.offers) throw Error('Missing rewards')
    expect(phase.offers.free).toContain(key)
    const target = phase.offers.choices![key][0]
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
    expect(actual[0][0]).toEqual(['skill_shuipao', 90, -1])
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
      expect(list).toEqual(
        rest
          .item(key)
          .targets(c.run)
          .filter(t => rest.item(key).offerWhen?.(t) ?? true),
      )
      const selected = list.at(-1)!
      expect(list.every(t => t.startsWith(member.id + '/'))).toBe(true)
      if (board.shelf.includes(key)) {
        shelfChoices++
        const again = marketWindow(content, c)
        again.actions.execute(again.reroll())
        const rerolled = again.actions.checkpoint.state
        expect(again.targets(rerolled, key)).toEqual(list)
        expect(boardOf(rerolled).shelf).toEqual(board.shelf)
        expect(again.actions.canExecute(again.buy(key, selected, 'shop'))).toBe(true)
        again.actions.execute(again.buy(key, selected, 'shop'))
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
        expect(() => auditCampaign(content, copy)).toThrow(/Invalid reward targets/)
        pick.actions.execute(pick.take(key, selected))
        expect(pick.actions.checkpoint.state.run.team[0].gems).toEqual({
          [rest.item(key).gem!.id]: [selected.split('/')[1]],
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
  expect(rest.item('aim.haste').targets(c.run)).toEqual([m.id + '/skill_paida'])
  expect(rest.item('aim.haste').rarity).toBe('legendary')
  expect(rest.item('aim.heavy').gem!.preview(m, 'skill_shuipao')).toMatchObject({ power: 90, priority: -1 })
  m.gems.haste = ['skill_shuipao']
  expect(() => auditCampaign(content, c)).toThrow(/Incompatible skill gem/)
  m.gems.haste = ['skill_paida']
  m.skills = ['skill_paida']
  const loaded = checkpointFor(content, scope, 1, c).campaign.run!.team[0]
  expect(loaded.gems.heavy).toEqual(['skill_shuipao'])
  expect(JSON.stringify(gemOpening(loaded))).not.toContain('heavy')
  loaded.skills.push('skill_shuipao')
  expect(JSON.stringify(gemOpening(loaded))).toContain('heavy')
})

it('audits conflicting gem pairs and keeps allowed upgrades', () => {
  const c = party()
  const water = 'skill_shuipao'
  const member = c.run.team[0]
  member.gems = { echo: [water], overload: [water] }
  expect(() => auditCampaign(content, c)).toThrow(/Incompatible skill gem/)
  member.gems = { echo: [water], heavy: [water] }
  const save = checkpointFor(content, scope, 2, c)
  const restored = journey(restore(content, scope, JSON.parse(JSON.stringify(save))).campaign)
  expect(restored.run.team[0].gems).toEqual(member.gems)
})

it('offers rare gems across attacks and support moves without wasting capped upgrades', () => {
  const c = party()
  const m = c.run.team[0]
  m.skills = ['skill_shuipao', 'skill_tuoli', 'skill_ruohuadaji']
  const targets = (id: string) => {
    const item = rest.item('aim.' + id)
    expect(item.rarity).toBe('rare')
    return item.targets(c.run).map(t => t.split('/')[1])
  }
  expect(targets('force')).toEqual(['skill_shuipao', 'skill_ruohuadaji'])
  expect(targets('calibrate')).toEqual(['skill_tuoli', 'skill_ruohuadaji'])
  expect(targets('efficient')).toEqual(['skill_tuoli', 'skill_ruohuadaji'])
  expect(targets('reflux')).toEqual(['skill_shuipao'])
  m.gems = { efficient: ['skill_tuoli'] }
  expect(targets('efficient')).toEqual(['skill_ruohuadaji'])
  expect(rest.item('aim.calibrate').gem!.preview(m, 'skill_tuoli', true)).toMatchObject({ accuracy: 100, rage: 5 })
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
    expect(move).toMatchObject(rest.item('aim.calibrate').gem!.preview(member, skill))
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
      expect(effects).toEqual([10])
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
})

it('deals bound partner gems and persists repeat acquisitions and records one discovery without changing other profile data', () => {
  const given = party()
  const member = given.run.team[0]
  const reward = combinedRewards.item('partner.resolve')
  const only = registerExpedition(
    index,
    groups,
    config,
    registerRewards({
      ...standardEconomy,
      revision: 'resolve',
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
    expect(current.run.team[0].partnerGems).toEqual({ resolve: n })
    expect(current.profile).toEqual({ ...given.profile, itemDiscoveries: [reward.id] })
  }
  expect(member.partnerGems).toBeUndefined()
  expect(gemOpening(current.run.team[0])).toHaveLength(1)
  current.run.team[0].partnerGems = { unknown: 1 }
  expect(() => auditCampaign(only, current)).toThrow(/Unknown reward/)
  expect(() => defineSkillGems([], [standardPartnerGems[0], standardPartnerGems[0]])).toThrow(/Invalid partner gem/)
})

it('restores an existing reward board without redealing and refuses a different content revision', () => {
  const economy = registerRewards({
    ...standardEconomy,
    revision: 'current-reward-board',
    items: gems.rewards(index).filter(item => ['aim.echo', 'aim.heavy'].includes(item.id)),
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
  const target = boardOf(prior).choices!['aim.echo'][0]
  resumed.actions.execute(resumed.take('aim.echo', target))
  expect(resumed.actions.checkpoint.state.run.team[0].gems).toEqual({ echo: ['skill_shuipao'] })
  expect(() => restore(other, scope, saved)).toThrow('Content revision mismatch')
})

it('excludes power gems from fixed-damage offers and audits their bindings', () => {
  const c = party()
  c.run.wins = 1
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  const member = c.run.team[0]
  member.skills = ['skill_xiangyuqie']
  const board = boardOf(marketWindow(content, c).actions.checkpoint.state)
  const keys = [...board.free, ...board.shelf]
  expect(keys).not.toContain('aim.force')
  expect(keys).not.toContain('aim.heavy')
  expect(keys.length).toBeGreaterThan(0)
  for (const key of keys) expect(rest.item(key).targets(c.run)).toEqual([member.id + '/skill_xiangyuqie'])
  member.gems.heavy = ['skill_xiangyuqie']
  expect(() => auditCampaign(content, c)).toThrow(/Incompatible skill gem: heavy/)
})

it('keeps a directed reward on its chosen partner even when the other partner has eligible attacks', () => {
  const pool = registerRewards({
    ...standardEconomy,
    revision: 'echo-pair',
    items: rest.items.filter(d => d.gem?.id === 'echo'),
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
  expect([...board.free].sort()).toEqual(['aim.echo'])
  const locked = m.targets(dealt, 'aim.echo')
  const direct = pool
    .item('aim.echo')
    .targets(c.run)
    .find(t => !locked.includes(t))!
  const other = c.run.team.find(p => direct.startsWith(p.id + '/'))!
  const chosen = c.run.team.find(p => p.id !== other.id)!
  expect(locked).toEqual(chosen.skills.map(s => chosen.id + '/' + s))
  expect(pool.item('aim.echo').targets(c.run)).toContain(direct)
  expect(m.actions.canExecute(m.take('aim.echo', direct))).toBe(false)
  const mixed = structuredClone(dealt)
  boardOf(mixed).choices!['aim.echo'][0] = direct
  expect(() => auditCampaign(game, mixed)).toThrow(/Invalid reward targets/)
  m.actions.execute(m.take('aim.echo', locked[1]))
  const team = m.actions.checkpoint.state.run.team
  expect(team.find(p => p.id === other.id)?.gems).toEqual({})
  expect(team.find(p => p.id === chosen.id)?.gems).toEqual({ echo: [chosen.skills[1]] })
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
  const { start, cast } = effectBattle(
    { echo: ['skill_miaozhuntuji'], overload: ['skill_caomujiebing'] },
    { resolve: 3 },
  )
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

const refinerOnly = standardEconomy.relics.filter(r => r.id === 'duplicator').map(r => ({ ...r, fixedOnly: true }))
it.each(['free', 'shelf'] as const)('refines both gem kinds one tier on the %s and persists the actual offer', row => {
  for (const partner of [true, false]) {
    const c = party()
    c.run.wins = 1
    c.run.coins = 5000
    c.run.team[0].skills = ['skill_paida', 'skill_shuipao', 'skill_ruodiangongji']
    c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
    if (row === 'shelf') c.run.modifiers.forfeit = 1
    const choices = combinedRewards.items.filter(d => (partner ? d.partnerGem : d.gem) && d.targets(c.run).length)
    const items = choices.slice(0, 3).map((d, i) => ({ ...d, rarity: (['rare', 'epic', 'legendary'] as const)[i] }))
    expect(items.length).toBeGreaterThanOrEqual(2)
    const rewards = registerRewards({ ...standardEconomy, relics: refinerOnly, shelfSize: 1, items })
    const game = registerExpedition(index, groups, config, rewards)
    for (const n of [1, 2, 3])
      expect(rewards.benefits({ modifiers: { relics: { duplicator: n } } }).gemRefinePercent).toBe(30 * n)
    let upgraded = false
    for (let i = 0; i < 64; i++) {
      c.run.seed = 'refine-' + i
      c.run.modifiers.relics = {}
      const before = boardOf(marketWindow(game, c).actions.checkpoint.state)
      if (before[row][0] !== items[0].id) continue
      c.run.modifiers.relics = { duplicator: 3 }
      const panel = marketWindow(game, c)
      const dealt = panel.actions.checkpoint.state
      const board = boardOf(dealt)
      const key = board[row][0]
      if (!board.refined?.includes(key)) continue
      expect(key).toBe(items[1].id)
      const saved = checkpointFor(game, scope, 1, dealt)
      const restored = journey(restore(game, scope, JSON.parse(JSON.stringify(saved))).campaign)
      expect(boardOf(restored)).toEqual(board)
      const target = board.choices?.[key]?.[0] ?? board.bound[key]
      panel.actions.execute(row === 'free' ? panel.take(key, target) : panel.buy(key, target, 'shop'))
      const next = panel.actions.checkpoint.state
      expect(next.run.coins).toBe(row === 'free' ? 5000 : 5000 - standardEconomy.tiers.epic.price * 100)
      expect(next.run.team[0]).toEqual(items[1].apply(dealt, target, rewards.benefits(dealt.run), game).run.team[0])
      upgraded = true
      break
    }
    expect(upgraded).toBe(true)
  }
})

it('keeps gems when the next tier is missing or already at mythic', () => {
  const c = party()
  c.run.wins = 1
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  const items = ['aim.heavy', 'aim.echo'].map((key, i) => ({
    ...rest.item(key),
    rarity: i ? ('mythic' as const) : ('rare' as const),
  }))
  const game = registerExpedition(
    index,
    groups,
    config,
    registerRewards({ ...standardEconomy, relics: refinerOnly, items }),
  )
  const before = boardOf(marketWindow(game, c).actions.checkpoint.state)
  expect(before.free).toHaveLength(2)
  c.run.modifiers.relics = { duplicator: 3 }
  expect(boardOf(marketWindow(game, c).actions.checkpoint.state)).toEqual(before)
})

it('audits an echo offer for a move that leaves the target at one HP', () => {
  const c = party()
  c.run.wins = 1
  const m = c.run.team[0]
  const echo = 'aim.echo'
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
  expect(boardOf(board).choices![echo][0]).toBe(m.id + '/skill_shuipao')
  const checkpoint = checkpointFor(game, scope, 1, board)
  const tampered = structuredClone(checkpoint)
  boardOf(journey(tampered.campaign)).choices![echo][0] = m.id + '/skill_shouxialiuqing'
  expect(() => restore(game, scope, tampered, 'audit')).toThrow(/Invalid reward targets/)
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
      expect(expedition.content.effects.some(e => e.id === 'expedition/gem/mark-retain')).toBe(true)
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
      const selections = { actions: { [player]: [captureActionId] } }
      expect(() => ordinary.content.parsePlayers(input.players, selections)).toThrow(/Unknown or duplicate turn action/)
      const [owner] = expedition.content.parsePlayers(input.players, selections)
      expect(owner.turnActions?.has(captureActionId)).toBe(true)
    } finally {
      expedition.dispose()
    }
  } finally {
    ordinary.dispose()
  }
}, 30_000)

it('copies a skill gem to exactly one other compatible owner without recursion', () => {
  const c = party()
  const first = c.run.team[0]
  c.run.team.push(...['second', 'third'].map(id => ({ ...first, id })))
  const gem = rest.item('aim.heavy')
  const b = registerRewards(standardEconomy).benefits({ modifiers: { relics: { prism: 1 } } })
  let hits = 0
  for (let i = 0; i < 100; i++) {
    c.run.seed = 'prism-' + i
    const target = first.id + '/skill_shuipao'
    const apply = () => gem.apply(c, target, b).run.team.map(m => m.gems.heavy)
    const result = apply()
    expect(result).toEqual(apply())
    expect(result[0]).toEqual(['skill_shuipao'])
    const copies = result.slice(1).filter(Boolean)
    expect(copies.length).toBeLessThanOrEqual(1)
    hits += copies.length
  }
  expect(hits).toBeGreaterThan(0)
  expect(hits).toBeLessThan(100)
})
