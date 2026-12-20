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
  newProfile,
  standardGems,
  type Member,
} from '../src'
import { content, data } from './base'
const gems = defineSkillGems(standardGems(data.marks))
const expanded = gems.extend(data)
const index = createContentIndex(expanded, 'resources', { effectIds: [...officialEffectIds, ...gems.effectIds] })
const catalog = createContentCatalog(expanded, index.revision, gems.effects(createCatalog), ({ marks }) => ({
  nativeExports: createEffects({ sdk, marks, id: k => k }),
}))
it('offers generic imprint and retain only on appropriate moves', () => {
  const c = party()
  const m = c.run.team[0]
  m.skills = ['skill_ruodiangongji', 'skill_haixiaolianji', 'skill_shuipao']
  const items = gems.rewards(index, officialEffectMarkRelations)
  const targets = (id: string) => items.find(d => d.id === 'aim.' + id)!.targets(c.run)
  expect(targets('imprint')).toEqual([m.id + '/skill_ruodiangongji'])
  expect(targets('mark-retain')).toEqual([m.id + '/skill_haixiaolianji'])
  m.skills.shift()
  expect(targets('mark-retain')).toEqual([])
})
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
it.each([
  ['dilante', 'ruodiangongji', 'haixiaolianji', 'ruodianjihao', 'mark_ruodianjihao', true, 3],
  ['qingfeng', 'fengwenzhike', 'judafengci', 'fengwen', 'mark_fengwen', true, 1],
  ['qingfeng', 'fengwenzhike', 'fengwenxuanwu', 'fengwen', 'mark_fengwen', true, 5],
  ['wuguda', 'xishui', 'qianglipenshui', 'shuiliangchongzu', 'mark_shuiliangchongzu', false, 1],
  ['akanasi', 'shuiwenzhenji', 'hailangzhenji', 'shuiwenzhenji', 'mark_shuiwenzhenji', false, 1],
  ['laaoye', 'zhongzinengliang', 'nengliangshifang', 'zhongzinengliang', 'mark_zhongzinengliang', false, 1],
] as const)(
  'counts only effective debits for %s and restores the same roll',
  async (species, first, next, key, mark, onTarget, hits) => {
    const p = participant(species, [first, next])
    if (onTarget) p.gems.imprint = [p.skills[0]]
    p.gems['mark-retain'] = [p.skills[1]]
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
      expect(result.rage).toEqual([])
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
  const imprint = rewards.find(item => item.id === 'aim.imprint')!

  const c = party()
  const p = c.run.team[0]
  p.skills = [move]
  expect(imprint.targets(c.run)).toEqual([p.id + '/' + move])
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
