import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import {
  collectEffectMarkRelations,
  createContentCatalog,
  createContentIndex,
  effectAuthoring,
  type TrustedEffectFactory,
} from '@arcadia-eternity/battle/engine'
import { LocalBattleSystem, createHostBattle } from '@arcadia-eternity/battle/host'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import { officialEffectIds, officialEffectMarkRelations } from '@arcadia-eternity/data-pack-base/metadata'
import { BattleMessageType as Event, individualValueSpread } from '@arcadia-eternity/const'
import {
  battleInput,
  collect,
  createMember,
  defineSkillGems,
  depart,
  enterBattle,
  marketWindow,
  registerExpedition,
  registerRewards,
  standardEconomy,
  newProfile,
  standardGems,
  type Member,
} from '../src'
import { config, content, data, groups } from './base'
const gems = defineSkillGems(standardGems(data.marks))
const expanded = gems.extend(data)
const index = createContentIndex(expanded, 'resources', { effectIds: [...officialEffectIds, ...gems.effectIds] })
const catalog = createContentCatalog(expanded, index.revision, gems.effects(createCatalog), ({ marks }) => ({
  nativeExports: createEffects({ sdk, marks, id: k => k }),
}))
const items = gems.rewards(index, officialEffectMarkRelations)
const ivs = individualValueSpread(15)
function party(seed = 'resources') {
  const starter = { family: 'dilan', name: '迪兰', nature: 'Hardy', skills: ['skill_shuipao'] }
  const profile = collect(content, newProfile(seed), { ...starter, ivs }, 'starter')
  return depart(content, { profile, run: null, attempts: 0 }, seed, [starter], {
    level: 55,
    stories: ['joseph'],
    budget: 10,
  })
}
function participant(species: string, skills: string[], level = 55) {
  return createMember(content, species + '-' + level, {
    species: 'pet_' + species,
    name: species,
    nature: 'Hardy',
    ivs,
    level,
    skills: skills.map(s => 'skill_' + s),
  })
}
function duel(p: Member, seed = 'resources', ally?: Member) {
  const c = party(seed)
  c.run.team = ally ? [p, ally] : [p]
  c.run.lead = p.id
  const enemy = participant('laaoye', ['qili'], 100)
  const input = battleInput(enterBattle(c, { id: 'test', kind: 'trainer', enemies: [enemy] }).run)
  return new LocalBattleSystem(createHostBattle(catalog, input), catalog)
}
async function play(host: LocalBattleSystem, slot = 0) {
  const state = (await host.getState(undefined, true)).players
  const user = state[0].team!.find(m => m.id === state[0].activePet)!
  const id = user.skills![slot].id
  const pending = await host.waitForPendingDecision()
  const move = pending.selections[0].find(s => s.type === 'use-skill' && s.skill === id)
  if (!move) throw Error('Missing action for ' + user.skills![slot].baseId)
  const rage: number[] = [],
    hits: number[] = [],
    failed: string[] = [],
    durations: number[] = []
  const stop = host.BattleEvent(e => {
    if (e.type === Event.SkillUseEnd && e.data.user === user.id) hits.push(e.data.landedHitCount!)
    if (e.type === Event.EffectApplyFail && e.data.effect.startsWith('expedition/')) failed.push(e.data.effect)
    if (e.type === Event.RageChange && e.data.player === state[0].id && e.data.reason === 'effect')
      rage.push(e.data.after - e.data.before)
    if (e.type === Event.MarkApply && e.data.baseMarkId === 'mark_shaoshang') durations.push(e.data.mark.duration)
  })
  try {
    await host.submitAction(move)
    await host.waitForPendingDecision()
    const players = (await host.getState(undefined, true)).players
    expect(failed).toEqual([])
    return {
      hits,
      rage,
      durations,
      self: players[0].team!.find(m => m.id === players[0].activePet)!,
      foe: players[1].team![0],
    }
  } finally {
    stop()
  }
}
it('keeps resources owned by the right side, requires real sources and excludes full-stack moves', () => {
  const c = party()
  const m = c.run.team[0]
  const receives = (id: string, move: string) =>
    items
      .find(g => g.id === 'gem.' + id)!
      .targets(c.run)
      .includes(m.id + '/skill_' + move)
  m.skills = ['skill_haixiaolianji', 'skill_shuipao']
  expect(receives('resource-ruodianjihao', 'shuipao')).toBe(true)
  expect(receives('retain-ruodianjihao', 'haixiaolianji')).toBe(false)
  c.run.team.push(participant('qingfeng', ['judafengci']))
  expect(receives('resource-fengwen', 'shuipao')).toBe(true)
  m.gems['resource-ruodianjihao'] = ['skill_shuipao']
  expect(receives('resource-fengwen', 'shuipao')).toBe(false)
  expect(receives('retain-ruodianjihao', 'haixiaolianji')).toBe(true)
  expect(receives('imprint-ruodianjihao', 'shuipao')).toBe(true)
  expect(receives('assist-ruodianjihao', 'haixiaolianji')).toBe(false)
  c.run.team.push(participant('dilante', ['ruodiangongji', 'qianglipenshui']))
  expect(receives('assist-ruodianjihao', 'haixiaolianji')).toBe(true)
  expect(receives('resource-shuiliangchongzu', 'shuipao')).toBe(false)
  m.skills.push('skill_qianglipenshui')
  expect(receives('resource-shuiliangchongzu', 'shuipao')).toBe(true)
  m.skills = ['skill_zhongzinengliang', 'skill_nengliangshifang', 'skill_huoyanzhihuan', 'skill_shabaozhen']
  expect(receives('imprint-zhongzinengliang', 'zhongzinengliang')).toBe(false)
  expect(receives('storage-zhongzinengliang', 'zhongzinengliang')).toBe(true)
  m.gems.ward = ['skill_zhongzinengliang']
  expect(receives('storage-zhongzinengliang', 'zhongzinengliang')).toBe(false)
  expect(receives('imprint-huohuanzhixin', 'huoyanzhihuan')).toBe(true)
  expect(receives('storage-huohuanzhixin', 'huoyanzhihuan')).toBe(true)
  expect(
    items.filter(i => i.gem?.family === 'extend').some(i => i.targets(c.run).includes(m.id + '/skill_shabaozhen')),
  ).toBe(false)
})
it.each([
  ['dilante', 'ruodiangongji', 'haixiaolianji', 'ruodianjihao', 'mark_ruodianjihao', true, 3, 30],
  ['qingfeng', 'fengwenzhike', 'judafengci', 'fengwen', 'mark_fengwen', true, 1, 20],
  ['qingfeng', 'fengwenzhike', 'fengwenxuanwu', 'fengwen', 'mark_fengwen', true, 5, 30],
  ['wuguda', 'xishui', 'qianglipenshui', 'shuiliangchongzu', 'mark_shuiliangchongzu', false, 1, 20],
  ['akanasi', 'shuiwenzhenji', 'hailangzhenji', 'shuiwenzhenji', 'mark_shuiwenzhenji', false, 1, 20],
  ['laaoye', 'zhongzinengliang', 'nengliangshifang', 'zhongzinengliang', 'mark_zhongzinengliang', false, 1, 50],
] as const)(
  'counts only effective debits for %s and restores the same roll',
  async (species, first, next, key, mark, onTarget, hits, rage) => {
    const p = participant(species, [first, next])
    if (onTarget) p.gems['imprint-' + key] = [p.skills[0]]
    p.gems['recycle-' + key] = [p.skills[1]]
    p.gems['retain-' + key] = [p.skills[1]]
    const a = duel(p),
      b = duel(p)
    try {
      await a.ready()
      await a.waitForPendingDecision()
      const start = await play(a)
      const before = onTarget ? start.foe : start.self
      expect(before.marks.find(m => m.baseId === mark)?.stack).toBe(onTarget ? 2 : key === 'zhongzinengliang' ? 4 : 1)
      const snapshot = await a.createRuntimeSnapshot()
      const result = await play(a, 1)
      expect(result.hits).toEqual([hits])
      expect(result.rage).toEqual([rage])
      await a.cleanup()
      await b.restoreRuntimeSnapshot(snapshot)
      await b.ready()
      expect(await play(b, 1)).toEqual(result)
    } finally {
      await a.cleanup()
      await b.cleanup()
    }
  },
)
it.each([
  ['laaoye', 'zhongzinengliang', 'zhongzinengliang'],
  ['dakelaer', 'huoyanzhihuan', 'huohuanzhixin'],
] as const)('only shields when %s produces three new stacks', async (species, move, key) => {
  const member = participant(species, [move])
  member.gems['storage-' + key] = member.skills
  const host = duel(member)
  try {
    await host.ready()
    await host.waitForPendingDecision()
    const result = await play(host)
    expect(result.self.marks.find(m => m.baseId === 'expedition/shield/storage')?.stack).toBe(
      Math.floor(result.self.maxHp / 10),
    )
    // Native 火环 grants a fourth stack. The next application caps at
    // six and only adds two, which must not refresh this shield.
    const source = key === 'zhongzinengliang' ? 'mark_zhongzinengliang' : 'mark_huohuanzhixin'
    expect(result.self.marks.find(m => m.baseId === source)?.stack).toBe(4)
    const second = await play(host)
    expect(second.self.marks.find(m => m.baseId === source)?.stack).toBe(key === 'zhongzinengliang' ? 4 : 6)
    const shield = second.self.marks.find(m => m.baseId === 'expedition/shield/storage')
    expect(shield).toBeUndefined()
  } finally {
    await host.cleanup()
  }
})
it.each([
  ['xiuluosi', 'huohai'],
  ['qiaoni', 'zhuoshao'],
])('extends burn without changing proc conditions for %s', async (species, move) => {
  const member = participant(species, [move])
  member.gems['extend-shaoshang'] = member.skills
  const host = duel(member)
  try {
    await host.ready()
    await host.waitForPendingDecision()
    const result = await play(host)
    expect(result.durations).toEqual([4])
  } finally {
    await host.cleanup()
  }
})
it('tracks the teammate who actually applied weakness before consuming the existing stack', async () => {
  const lead = participant('dilante', ['ruodiangongji'])
  const next = participant('dilan', ['haixiaolianji'])
  const trial = async (activated: boolean) => {
    next.gems = activated ? { 'assist-ruodianjihao': next.skills } : {}
    const host = duel(lead, 'resources', next)
    try {
      await host.ready()
      await host.waitForPendingDecision()
      const opening = await play(host)
      expect(opening.foe.marks.find(m => m.baseId === 'mark_ruodianjihao')?.appliedBy?.petId).toBe(lead.id)
      const swap = (await host.waitForPendingDecision()).selections[0].find(
        s => s.type === 'switch-pet' && s.pet === next.id,
      )!
      await host.submitAction(swap)
      await host.waitForPendingDecision()
      const hit = await play(host)
      expect(hit.hits).toEqual([2])
      expect(hit.foe.marks.some(m => m.baseId === 'mark_ruodianjihao')).toBe(false)
      return opening.foe.currentHp - hit.foe.currentHp
    } finally {
      await host.cleanup()
    }
  }
  expect(await trial(true)).toBeGreaterThan(await trial(false))
})
it.each([
  ['wuguda', 'shuipao', 'qianglipenshui', 'shuiliangchongzu', 'mark_shuiliangchongzu'],
  ['akanasi', 'hailang', 'hailangzhenji', 'shuiwenzhenji', 'mark_shuiwenzhenji'],
])('supplies a single personal resource to %s, without stacking', async (species, move, consume, key, mark) => {
  const member = participant(species, [move, consume])
  member.gems['resource-' + key] = [member.skills[0]]
  const host = duel(member, 'supply')
  try {
    await host.ready()
    await host.waitForPendingDecision()
    let supplied = false
    for (let i = 0; i < 8; i++) {
      const turn = await play(host)
      const stock = turn.self.marks.filter(m => m.baseId === mark)
      if (!stock.length) continue
      expect(stock).toHaveLength(1)
      expect(stock[0].stack).toBe(1)
      if (supplied) return
      supplied = true
    }
    throw Error('No preserved resource')
  } finally {
    await host.cleanup()
  }
})
it('resolves a refund and a fresh exposure independently, never double-counting one resource debit', async () => {
  const m = participant('dilante', ['ruodiangongji', 'haixiaolianji'])
  const attack = m.skills[1]
  m.gems = { 'resource-ruodianjihao': [attack], 'retain-ruodianjihao': [attack], 'recycle-ruodianjihao': [attack] }
  const results = new Set<number>()
  for (let i = 0; i < 32 && results.size < 3; i++) {
    const host = duel(m, 'combo-' + i)
    try {
      await host.ready()
      await host.waitForPendingDecision()
      const initial = await play(host)
      const stacks = initial.foe.marks.find(m => m.baseId === 'mark_ruodianjihao')?.stack ?? 0
      const result = await play(host, 1)
      if (!result.hits[0] || !stacks) {
        expect(result.rage).toEqual([])
        continue
      }
      expect(result.rage).toEqual([20])
      const amount = result.foe.marks.find(m => m.baseId === 'mark_ruodianjihao')?.stack ?? 0
      results.add(amount)
    } finally {
      await host.cleanup()
    }
  }
  expect(results).toEqual(new Set([0, 1, 2]))
})

it('lets imprint follow exposure in the same cast, without granting a stack on misses or failed rolls', async () => {
  const m = participant('dilante', ['shuipao', 'haixiaolianji'])
  m.gems = { 'resource-ruodianjihao': [m.skills[0]], 'imprint-ruodianjihao': [m.skills[0]] }
  const host = duel(m, 'expose-imprint')
  try {
    await host.ready()
    await host.waitForPendingDecision()
    for (let i = 0; i < 10; i++) {
      const turn = await play(host)
      const weakness = turn.foe.marks.find(m => m.baseId === 'mark_ruodianjihao')
      if (!weakness) continue
      expect(weakness.stack).toBe(2)
      expect(turn.hits).toEqual([1])
      return
    }
    throw Error('No exposure observed')
  } finally {
    await host.cleanup()
  }
})

it.each([
  [
    'laaoye',
    ['zhongzinengliang', 'nengliangshifang', 'feiyesushe', 'nengliangzhaqu'],
    [
      ['storage-zhongzinengliang', 'zhongzinengliang'],
      ['recycle-zhongzinengliang', 'nengliangshifang'],
      ['spark', 'feiyesushe'],
    ],
    [['imprint-zhongzinengliang', 'zhongzinengliang']],
  ],
  [
    'dilante',
    ['shuipao', 'ruodiangongji', 'haixiaolianji', 'shuiliuhuti'],
    [
      ['resource-ruodianjihao', 'shuipao'],
      ['imprint-ruodianjihao', 'ruodiangongji'],
      ['retain-ruodianjihao', 'haixiaolianji'],
    ],
    [['resource-ruodianjihao', 'ruodiangongji']],
  ],
  [
    'xiuluosi',
    ['yanggong', 'huohai', 'shixue', 'lieyanjuexiji'],
    [
      ['breakthrough', 'yanggong'],
      ['blood-armor', 'shixue'],
      ['reserve-power', 'shixue'],
      ['retain', 'shixue'],
    ],
    [],
  ],
  [
    'fayina',
    ['shouxialiuqing', 'xianfazhiren', 'shouxiawuqing', 'meihuo'],
    [
      ['breakthrough', 'xianfazhiren'],
      ['reflux', 'shouxialiuqing'],
    ],
    [
      ['echo', 'shouxialiuqing'],
      ['overload', 'shouxiawuqing'],
      ['starlight', 'meihuo'],
      ['retry', 'meihuo'],
    ],
  ],
  [
    'acai',
    ['yaoling', 'zhenling', 'feiling', 'bailingji'],
    [
      ['salvo', 'bailingji'],
      ['calibrate', 'feiling'],
    ],
    [],
  ],
  [
    'shayite',
    ['shaxuanwo', 'jisushanji', 'shabaozhen', 'shalieshe'],
    [['substitute-nishui', 'shalieshe']],
    [
      ['starlight', 'shaxuanwo'],
      ['calibrate', 'shalieshe'],
      ['extend-shaoshang', 'shabaozhen'],
    ],
  ],
] as const)(
  'checks the documented level-55 loadout and offer boundaries for %s',
  (species, skills, allowed, denied) => {
    const m = participant(species, [...skills])
    const c = party()
    c.run.team = [m, participant('shuiyite', ['shuimaibo'])]
    c.run.lead = m.id
    const learns = index.getSpecies(m.species).learnable_skills
    for (const skill of m.skills)
      expect(
        learns.some(move => move.skill_id === skill && !move.hidden && move.level <= 55),
        skill,
      ).toBe(true)
    function offered(id: string, skill: string) {
      const reward = items.find(item => item.id === 'gem.' + id)
      expect(reward, id).toBeDefined()
      const target = m.id + '/skill_' + skill
      return reward!.targets(c.run).includes(target) && (reward!.offerWhen?.(target) ?? true)
    }
    for (const [id, skill] of allowed) expect(offered(id, skill), id + '/' + skill).toBe(true)
    for (const [id, skill] of denied) expect(offered(id, skill), id + '/' + skill).toBe(false)
  },
)

it('rolls a resource gem family once and requires two moves for the same variant', () => {
  const c = party()
  const m = c.run.team[0]
  m.skills = ['skill_shuipao']
  c.run.team.push(participant('dilante', ['haixiaolianji']), participant('qingfeng', ['judafengci']))
  c.run.wins = 1
  c.run.phase = { kind: 'reward', round: 0, sequence: 0 }
  c.run.relics = { resonator: 3 }
  const oneTarget = (id: string) => {
    const item = items.find(d => d.id === id)!
    return { ...item, targets: (run: typeof c.run) => item.targets(run).filter(t => t.startsWith(m.id + '/')) }
  }
  const weakness = oneTarget('gem.resource-ruodianjihao')
  const honeycomb = oneTarget('gem.resource-fengwen')
  const competitor = oneTarget('gem.haste')
  const aimed = [oneTarget('aim.resource-ruodianjihao'), oneTarget('aim.resource-fengwen')]
  const game = (variants: typeof aimed) =>
    registerExpedition(
      index,
      groups,
      config,
      registerRewards({
        ...standardEconomy,
        items: [weakness, competitor, ...variants],
        relics: standardEconomy.relics.filter(r => r.id === 'resonator'),
      }),
    )
  const control = game([])
  const varied = game([honeycomb, ...aimed])
  const target = m.id + '/skill_shuipao'
  expect(weakness.targets(c.run)).toEqual([target])
  expect(honeycomb.targets(c.run)).toEqual([target])
  expect(weakness.bind!.group(target)).toBe(honeycomb.bind!.group(target))
  const deal = (game: typeof control) => {
    const { phase } = marketWindow(game, c).actions.checkpoint.state.run
    if (phase.kind !== 'reward' || !phase.offers) throw Error('Missing board')
    return phase.offers
  }
  const seen = new Set<string>()
  for (let seed = 0; seed < 32; seed++) {
    c.run.seed = 'resource-board-' + seed
    const flat = deal(control)
    const multiple = deal(varied)
    const cards = [...multiple.free, ...multiple.shelf]
    const exposure = cards.filter(id => id === weakness.id || id === honeycomb.id)
    expect(exposure).toHaveLength(1)
    expect(cards.some(id => id.startsWith('aim.'))).toBe(false)
    expect(multiple.choices?.[exposure[0]]).toBeUndefined()
    expect(multiple.bound[exposure[0]]).toBe(target)
    expect(multiple.free[0] === competitor.id).toBe(flat.free[0] === competitor.id)
    seen.add(exposure[0])
  }
  expect(seen).toEqual(new Set([weakness.id, honeycomb.id]))
})

it('discovers a new native resource and uses fixed stack semantics without a separate gem registry', async () => {
  const markId = 'fixture:charge'
  const effectId = 'fixture:charge-three'
  const move = 'skill_qili'
  const custom = {
    ...data,
    marks: [
      ...data.marks,
      {
        id: markId,
        scope: 'pet',
        config: { stackable: true, maxStacks: 4, stackStrategy: 'stack' },
      },
    ],
    skills: data.skills.map((skill: { id: string }) => (skill.id === move ? { ...skill, effect: [effectId] } : skill)),
  }
  const factory: typeof createCatalog = marks => {
    const original = createCatalog(marks)
    const mark = marks.get(markId)
    if (!mark) throw Error('Missing test mark')
    original.effects.set(
      effectId,
      effectAuthoring.compileEffect({
        id: effectId,
        triggers: [sdk.EffectTrigger.AfterUseSkillCheck],
        when: sdk.conditions.selfUsesSkill,
        apply: effectAuthoring.targets.ownerPet.apply(effectAuthoring.ops.addMark(mark, { stack: 3 })),
      }),
    )
    return original
  }
  const make = (prototype: typeof custom, effects: TrustedEffectFactory) =>
    createContentCatalog(prototype, 'new-resource', effects, ({ marks }) => ({
      nativeExports: createEffects({ sdk, marks, id: k => k }),
    }))
  const authored = make(custom, factory as TrustedEffectFactory)
  const metadata = collectEffectMarkRelations(authored.skills)
  expect(metadata[effectId]).toContainEqual({
    markId,
    target: 'self',
    relationType: 'adds',
    stackAmounts: [3],
  })
  const kit = defineSkillGems(standardGems(custom.marks, id => (id === markId ? '试验蓄能' : id)))
  const markIndex = createContentIndex(kit.extend(custom), 'new-resource', {
    effectIds: [...officialEffectIds, effectId, ...kit.effectIds],
  })
  const rewards = kit.rewards(markIndex, metadata)
  const imprint = rewards.find(item => item.title === '加印·试验蓄能宝石')!
  const storage = rewards.find(item => item.title === '储能·试验蓄能宝石')!
  const c = party()
  const p = c.run.team[0]
  p.skills = [move]
  for (const item of [imprint, storage]) expect(item.targets(c.run)).toEqual([p.id + '/' + move])
  p.gems[imprint.gem!.id] = [move]
  const opponent = participant('laaoye', ['qili'], 100)
  const input = battleInput(enterBattle(c, { id: 'new-resource', kind: 'trainer', enemies: [opponent] }).run)
  // The opponent need not apply a second copy of the fixture effect to prove the owner's binding.
  const compiled = make(kit.extend(custom), kit.effects(factory as TrustedEffectFactory))
  const host = new LocalBattleSystem(createHostBattle(compiled, input), compiled)
  try {
    await host.ready()
    await host.waitForPendingDecision()
    const result = await play(host)
    expect(result.self.marks.find(m => m.baseId === markId)?.stack).toBe(4)
    expect(result.foe.marks.find(m => m.baseId === markId)?.stack).toBe(3)
  } finally {
    await host.cleanup()
  }
})
