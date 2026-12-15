import { TaggedParametersEffects } from '../../../../packs/base/src/effects/shared/parameters/tagged-parameters.effect'
import {
  removeMark,
  BaseMark,
  BattleMessageType,
  ConfigModifierType,
  EffectContext,
  EffectTrigger,
  SkillInstance,
  effectAuthoring,
  ParameterCatalog,
  RemoveMarkContext,
  SnapshotCatalog,
  TurnContext,
  defineParameter,
  parameterAddress,
  restoreBattle,
  setGlobalLogger,
  snapshotBattle,
  type Battle,
  type baseMarkId,
} from '@arcadia-eternity/battle/engine'

import { z } from 'zod'
import { afterEach, beforeAll, expect, it } from 'vitest'
import { engineEffect, makeScenario } from './scenario'
const battles: Battle[] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

it('discovers declared parameters once per address and forgets expired temporary effects', () => {
  const { skillParameters, numberParam, defineEffect, compileEffect } = effectAuthoring
  const { battle, a } = makeScenario()
  battles.push(battle)
  const skill = a.activePet.skills[0]
  const chance = numberParam({ default: 20, tags: ['skill_effect_probability'] })
  const effect = compileEffect(
    defineEffect({
      id: 'fixture/temporary',
      parameters: { chance },
      triggers: [EffectTrigger.OnHit],
      apply: () => {},
    }),
  )
  skill.temporaryEffects.push({ phaseId: 'first', effect }, { phaseId: 'second', effect })
  expect(skillParameters(skill, 'skill_effect_probability')).toEqual([
    {
      name: 'chance',
      effectId: effect.id,
      defaultValue: 20,
      address: parameterAddress(effect.id, 'parameters', 'chance'),
      tags: ['skill_effect_probability'],
      operations: [ConfigModifierType.delta, ConfigModifierType.override],
    },
  ])
  expect(skillParameters(skill.base, 'skill_effect_probability')).toEqual([])
  skill.temporaryEffects.length = 0
  expect(skillParameters(skill, 'skill_effect_probability')).toEqual([])
})

it('scopes named, tagged and live parameters to one skill instance across a checkpoint', async () => {
  const { targets, ops, compileEffect, defineEffect, actions, registerEffect } = effectAuthoring
  const { battle, a, b, debuff } = makeScenario()
  battles.push(battle)
  const pet = a.activePet
  const first = pet.skills[0]
  const other = new SkillInstance(first.base)
  other.setOwner(pet)
  pet.skills.push(other)
  battle.skillMap.set(other.id, other)
  const key = parameterAddress('fixture/shared', 'parameters', 'chance')
  const tag = 'skill_effect_probability'
  const filter = { tag, markId: 'fixture/orb' }
  const chance = effectAuthoring.numberParam({ default: 20, tags: [tag], markId: filter.markId })
  const unrelated = effectAuthoring.numberParam({ default: 30, tags: [tag] })
  const shared = compileEffect(
    defineEffect({
      id: 'fixture/shared',
      triggers: [EffectTrigger.OnHit],
      parameters: { chance, unrelated },
      apply: targets.ownerPet.apply(ops.heal(chance)),
    }),
  )
  const params = effectAuthoring.effectParameters(shared)
  params.install(battle.configSystem)
  first.effects.push(shared)
  other.effects.push(shared)
  const chosen = targets.selfSkills.where(
    skill => skill.id === first.id && effectAuthoring.skillParameters(skill, tag).length > 0,
  )
  const source = compileEffect(
    defineEffect({
      id: 'fixture/skill-boost',
      triggers: [EffectTrigger.OnBattleStart],
      apply: actions.sequence(
        targets.ownerPet.apply(ops.addTaggedParameterModifier(tag, 'delta', 5)),
        chosen.apply(ops.setParameter(params, key, 30)),
        chosen.apply(ops.addParameterModifier(params, key, 'delta', 3)),
        chosen.apply(ops.addTaggedParameterModifier(filter, 'delta', 10)),
        chosen.apply(
          ops.bindTaggedParameter({
            ...filter,
            key: 'stacks',
            operation: 'delta',
            value: targets.sourceMark.first().attribute('stack').follow({ key: 'value' }),
          }),
        ),
      ),
    }),
  )
  const mark = new BaseMark('fixture/skill-boost' as baseMarkId, [source], {
    ...debuff.config,
    persistent: true,
    maxStacks: 5,
  }).createInstance({ stack: 2 })
  mark.setOwner(pet, battle.emitter)
  pet.marks.push(mark)
  const catalog = new SnapshotCatalog('skill-params/1')
  for (const member of [...a.team, ...b.team])
    for (const skill of member.skills) for (const effect of skill.effects) catalog.registerEffect(effect.id, effect)
  for (const effect of debuff.effects) catalog.registerEffect(effect.id, effect)
  registerEffect(catalog, source)
  const running = battle.startBattle().catch(() => {})
  await battle.waitForInputReady()
  const read = (game: Battle) => game.playerA.activePet.skills.map(skill => params.read(game.configSystem, key, skill))
  expect(read(battle)).toEqual([50, 25])
  const unrelatedKey = parameterAddress('fixture/shared', 'parameters', 'unrelated')
  expect(params.read(battle.configSystem, unrelatedKey, first)).toBe(35)
  expect(params.read(battle.configSystem, key, b.activePet.skills[0])).toBe(20)
  const replacement = b.activePet.skills[0].base
  expect(battle.transformationSystem.applyTransformation(first, replacement, 'temporary', 0, mark)).toBe(true)
  expect(first.baseId).toBe(replacement.id)
  expect(read(battle)).toEqual([50, 25])
  expect(battle.transformationSystem.removeTransformation(first)).toBe(true)
  expect(read(battle)).toEqual([50, 25])
  mark.isSuppressed = true
  expect(read(battle)).toEqual([30, 20])
  mark.isSuppressed = false
  const saved = JSON.parse(JSON.stringify(snapshotBattle(battle, catalog)))
  await battle.cleanup()
  await running
  const restored = restoreBattle(saved, catalog)
  battles.push(restored)
  const holder = restored.playerA.activePet
  expect(effectAuthoring.skillParameters(holder.skills[0], filter).map(entry => entry.address)).toEqual([key])
  expect(restored.configSystem.getConfigKeysByTag(filter)).toEqual([key])
  expect(restored.configSystem.getConfigKeysByTag(tag)).toEqual([key, unrelatedKey])
  const boost = holder.marks.find(entry => entry.id === mark.id)!
  expect(read(restored)).toEqual([50, 25])
  boost.stack = 4
  expect(read(restored)).toEqual([52, 25])
  expect(params.read(restored.configSystem, unrelatedKey, holder.skills[0])).toBe(35)
  removeMark(
    new RemoveMarkContext(new EffectContext(new TurnContext(restored), EffectTrigger.TurnEnd, holder.skills[0]), boost),
  )
  expect(read(restored)).toEqual([30, 20])
  expect(params.read(restored.configSystem, unrelatedKey, holder.skills[0])).toBe(30)
})

it('restores tagged modifiers with a fresh catalog and keeps source cleanup working', async () => {
  function freshCatalog(
    f = makeScenario(752),
    effect = engineEffect(TaggedParametersEffects.build().effect_emblem_increase_skill_trigger_rate_5_percent),
  ) {
    if (!battles.includes(f.battle)) battles.push(f.battle)
    const catalog = new SnapshotCatalog('tagged-parameters/1')
    for (const pet of [...f.a.team, ...f.b.team])
      for (const skill of pet.skills)
        for (const item of [...skill.base.effects, ...skill.effects]) catalog.registerEffect(item.id, item)
    for (const effect of f.debuff.effects) catalog.registerEffect(effect.id, effect)
    catalog.registerEffect(effect.id, effect)
    return catalog
  }
  const fixture = makeScenario(753)
  const { battle, a, b, debuff } = fixture
  battles.push(battle)
  for (const pet of [...a.team, ...b.team]) {
    pet.marks.splice(0)
    for (const skill of pet.skills) skill.effects.splice(0)
  }
  const source = new BaseMark(
    'fixture/saved-tag-source' as baseMarkId,
    [engineEffect(TaggedParametersEffects.build().effect_emblem_increase_skill_trigger_rate_5_percent)],
    { ...debuff.config, persistent: true, keepOnSwitchOut: true },
  ).createInstance()
  source.setOwner(a.activePet, battle.emitter)
  a.activePet.marks.push(source)
  const parameter = () =>
    defineParameter({
      address: parameterAddress('saved', 'first', 'chance'),
      schema: z.number(),
      effectiveSchema: z.number(),
      value: 40,
      operations: [ConfigModifierType.delta],
      aliases: ['saved.chance'],
      tags: ['skill_effect_probability'],
    })
  const params = new ParameterCatalog([parameter()])
  params.install(battle.configSystem)
  const ready = new Promise<void>(resolve =>
    battle.registerListener(message => {
      if (message.type === BattleMessageType.TurnAction) resolve()
    }),
  )
  const running = battle.startBattle().catch(() => {})
  await ready
  expect(params.read(battle.configSystem, 'saved.chance', a.activePet.skills[0])).toBe(45)
  const saved = JSON.parse(JSON.stringify(snapshotBattle(battle, freshCatalog(fixture, source.effects[0]))))
  await battle.cleanup()
  await running
  const restored = restoreBattle(saved, freshCatalog())
  battles.push(restored)
  const freshParams = new ParameterCatalog([parameter()]),
    pet = restored.playerA.activePet
  expect(freshParams.read(restored.configSystem, 'saved.chance', pet.skills[0])).toBe(45)
  const mark = pet.marks.find(mark => mark.baseId === 'fixture/saved-tag-source')!
  removeMark(
    new RemoveMarkContext(new EffectContext(new TurnContext(restored), EffectTrigger.TurnEnd, pet.skills[0]), mark),
  )
  expect(freshParams.read(restored.configSystem, 'saved.chance', pet.skills[0])).toBe(40)
})
