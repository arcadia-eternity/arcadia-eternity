import { expect, it } from 'vitest'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createContentCatalog, createContentIndex } from '@arcadia-eternity/battle/engine'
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
  newProfile,
  standardGems,
  type Member,
} from '../src'
import { content, data } from './base'
const gems = defineSkillGems(standardGems)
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
  expect(receives('weakness', 'shuipao')).toBe(true)
  expect(receives('retain-weakness', 'haixiaolianji')).toBe(false)
  c.run.team.push(participant('qingfeng', ['judafengci']))
  expect(receives('honeycomb', 'shuipao')).toBe(true)
  m.gems.weakness = ['skill_shuipao']
  expect(receives('honeycomb', 'shuipao')).toBe(false)
  expect(receives('retain-weakness', 'haixiaolianji')).toBe(true)
  expect(receives('imprint-weakness', 'shuipao')).toBe(true)
  expect(receives('assist-weakness', 'haixiaolianji')).toBe(false)
  c.run.team.push(participant('dilante', ['ruodiangongji', 'qianglipenshui']))
  expect(receives('assist-weakness', 'haixiaolianji')).toBe(true)
  expect(receives('water', 'shuipao')).toBe(false)
  m.skills.push('skill_qianglipenshui')
  expect(receives('water', 'shuipao')).toBe(true)
  m.skills = ['skill_zhongzinengliang', 'skill_nengliangshifang', 'skill_huoyanzhihuan', 'skill_shabaozhen']
  expect(receives('imprint-seed', 'zhongzinengliang')).toBe(false)
  expect(receives('storage-seed', 'zhongzinengliang')).toBe(true)
  m.gems.ward = ['skill_zhongzinengliang']
  expect(receives('storage-seed', 'zhongzinengliang')).toBe(false)
  expect(receives('imprint-ring', 'huoyanzhihuan')).toBe(true)
  expect(receives('storage-ring', 'huoyanzhihuan')).toBe(true)
  expect(
    items.filter(i => i.gem?.family === 'extend').some(i => i.targets(c.run).includes(m.id + '/skill_shabaozhen')),
  ).toBe(false)
})
it.each([
  ['dilante', 'ruodiangongji', 'haixiaolianji', 'weakness', 'mark_ruodianjihao', true, 3, 30],
  ['qingfeng', 'fengwenzhike', 'judafengci', 'honeycomb', 'mark_fengwen', true, 1, 20],
  ['qingfeng', 'fengwenzhike', 'fengwenxuanwu', 'honeycomb', 'mark_fengwen', true, 5, 30],
  ['wuguda', 'xishui', 'qianglipenshui', 'water', 'mark_shuiliangchongzu', false, 1, 20],
  ['akanasi', 'shuiwenzhenji', 'hailangzhenji', 'ripple', 'mark_shuiwenzhenji', false, 1, 20],
  ['laaoye', 'zhongzinengliang', 'nengliangshifang', 'seed', 'mark_zhongzinengliang', false, 1, 50],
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
      expect(before.marks.find(m => m.baseId === mark)?.stack).toBe(onTarget ? 2 : key === 'seed' ? 4 : 1)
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
  ['laaoye', 'zhongzinengliang', 'seed'],
  ['dakelaer', 'huoyanzhihuan', 'ring'],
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
    const source = key === 'seed' ? 'mark_zhongzinengliang' : 'mark_huohuanzhixin'
    expect(result.self.marks.find(m => m.baseId === source)?.stack).toBe(4)
    const second = await play(host)
    expect(second.self.marks.find(m => m.baseId === source)?.stack).toBe(key === 'seed' ? 4 : 6)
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
    next.gems = activated ? { 'assist-weakness': next.skills } : {}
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
  ['wuguda', 'shuipao', 'qianglipenshui', 'water', 'mark_shuiliangchongzu'],
  ['akanasi', 'hailang', 'hailangzhenji', 'ripple', 'mark_shuiwenzhenji'],
])('supplies a single personal resource to %s, without stacking', async (species, move, consume, key, mark) => {
  const member = participant(species, [move, consume])
  member.gems[key] = [member.skills[0]]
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
  m.gems = { weakness: [attack], 'retain-weakness': [attack], 'recycle-weakness': [attack] }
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
  m.gems = { weakness: [m.skills[0]], 'imprint-weakness': [m.skills[0]] }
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
