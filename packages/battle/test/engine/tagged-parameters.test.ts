import { TaggedParametersEffects } from '../../../../packs/base/src/effects/shared/parameters/tagged-parameters.effect'
import { stageDelta } from '@arcadia-eternity/battle/authoring'
import {
  addMark,
  AddMarkContext,
  removeMark,
  BaseMark,
  BattleMessageType,
  ConfigDurationType,
  ConfigModifier,
  ConfigModifierType,
  ConfigSystem,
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

it('combines declared and inferred mark operations without evaluating callbacks or mixing their parameters', () => {
  const {
    actions,
    targets,
    ops,
    numberParam,
    compileEffect,
    conditions,
    checks,
    skillMarkRelations,
    skillParameters,
    hasMarkRelation,
  } = effectAuthoring
  const scenario = makeScenario()
  battles.push(scenario.battle)
  const skill = scenario.a.activePet.skills[0]
  const markId = 'fixture/burn'
  const burn = new BaseMark(markId as baseMarkId, [])
  const addChance = numberParam({ default: 30 })
  const removeChance = numberParam({ default: 60 })
  const cost = numberParam({ default: 2 })
  const stack = numberParam({ default: 3 })
  const active = targets.ownerMarks.byMarkId(markId).where(mark => mark.isActive)
  const effect = compileEffect({
    id: 'fixture/mark-operations',
    parameters: { addChance, removeChance, cost, stack },
    triggers: [EffectTrigger.OnHit],
    markRelations: [
      { operation: 'add', markId, parameters: { stack } },
      { operation: 'remove', target: 'self', markId, parameters: { probability: removeChance } },
    ],
    when: conditions.all(conditions.selfUsesSkill, active.condition(checks.exists())),
    apply: actions.sequence(
      active.apply(
        ops.consumeStacks(
          cost,
          actions.choose(conditions.chance(addChance), targets.opponentActive.apply(ops.addMark(burn, { stack }))),
        ),
      ),
      active.apply(ops.refreshMarkDuration()),
      () => {
        throw new Error('Query must not execute the effect')
      },
    ),
  })
  skill.temporaryEffects.push({ phaseId: 'one', effect }, { phaseId: 'two', effect })
  const rows = skillMarkRelations(skill, { markId })
  expect(rows.map(row => row.operation).sort()).toEqual(['add', 'check', 'consume', 'modify', 'remove'])
  expect(hasMarkRelation({ markId, operation: 'add', target: 'opponent' })(skill)).toBe(true)
  expect(hasMarkRelation({ markId, operation: 'add', target: 'self' })(skill)).toBe(false)
  expect(skillParameters(skill, { markId, operation: 'add', role: 'probability' }).map(entry => entry.name)).toEqual([
    'addChance',
  ])
  expect(skillParameters(skill, { markId, operation: 'remove', role: 'probability' }).map(entry => entry.name)).toEqual(
    ['removeChance'],
  )
  expect(skillParameters(skill, { markId, operation: 'consume', role: 'cost' }).map(entry => entry.name)).toEqual([
    'cost',
  ])
  expect(skillParameters(skill, { ofOperation: 'consumeStacks' }).map(entry => entry.name)).toEqual(['cost'])
  expect(skillParameters(skill, { ofOperation: 'addMark', markId, role: 'stack' }).map(entry => entry.name)).toEqual([
    'stack',
  ])
  expect(skillParameters(skill, { ofOperation: 'consumeStacks', markId, role: 'stack' })).toEqual([])
  expect(skillMarkRelations(skill.base, { markId })).toEqual([])
  skill.temporaryEffects.length = 0
  expect(skillMarkRelations(skill, { markId })).toEqual([])
})

it('keeps stage branches and repeated operations bound to their own parameters', () => {
  const { actions, conditions, compileEffect, numberParam, ops, parametersOf, targets, values } = effectAuthoring
  const { battle, a } = makeScenario()
  battles.push(battle)
  const skill = a.activePet.skills[0]!
  const speed = numberParam({ default: 2, role: 'stageDelta' })
  const speedUp = { operation: 'changeStatStage', stat: 'spe', target: 'self', direction: 'up' } as const
  const effect = compileEffect({
    id: 'fixture/operation-branches',
    triggers: [EffectTrigger.OnHit],
    parameters: { speed },
    operations: [speedUp],
    apply: actions.sequence(
      targets.ownerPet.apply(ops.changeStatStage('spe', speed.map(stageDelta))),
      targets.ownerPet.apply(ops.changeStatStage('def', values.choose<1 | -2>(conditions.selfUsesSkill, 1, -2))),
      targets.ownerPet.apply(ops.changeStatStage('def', 3)),
      targets.opponentActive.apply(ops.changeStatStage('def', 4)),
      targets.ownerPet.apply(ops.addRage(-5)),
    ),
  })
  skill.temporaryEffects.push({ phaseId: 'one', effect })
  const defense = { operation: 'changeStatStage', stat: 'def', target: 'self' } as const
  const changes = (direction: 'up' | 'down') =>
    parametersOf(skill, { ofOperation: { ...defense, direction }, role: 'stageDelta' }).map(entry => entry.defaultValue)
  expect(changes('up')).toEqual([1, 3])
  expect(changes('down')).toEqual([-2])
  expect(parametersOf(skill, { ofOperation: speedUp, role: 'stageDelta' })).toMatchObject([{ name: 'speed' }])
  expect(parametersOf(skill, { ofOperation: 'addRage', role: 'rageLoss' })).toMatchObject([{ defaultValue: 5 }])
  skill.temporaryEffects.length = 0
  expect(changes('up')).toEqual([])
})

it('binds declared callback parameters by reference and rejects missing declarations', () => {
  const { compileEffect, defineEffect, numberParam, ops, parametersOf, targets } = effectAuthoring
  const { battle, a } = makeScenario()
  battles.push(battle)
  const skill = a.activePet.skills[0]!
  const amount = numberParam({ default: 12 })
  const other = numberParam({ default: 23, role: 'heal' })
  const ofOperation = { operation: 'heal', target: 'self' } as const
  const parameters = { heal: amount }
  const definition = defineEffect({
    id: 'fixture/operation-callback',
    triggers: [EffectTrigger.OnHit],
    parameters: { amount, other },
    operations: [{ ...ofOperation, parameters }],
    apply(frame) {
      targets.ownerPet.apply(ops.heal(amount))(frame)
    },
  })
  parameters.heal = other
  skill.effects.push(compileEffect(definition))
  expect(parametersOf(skill, { role: 'heal', ofOperation }).map(entry => entry.name)).toEqual(['amount'])
  const undeclared = numberParam({ default: 12 })
  expect(() =>
    compileEffect({ ...definition, operations: [{ ...ofOperation, parameters: { heal: undeclared } }] }),
  ).toThrow(/Invalid heal parameter/)
})

it('unions nested gates and selected amounts without treating the selector as a stack or a gate', () => {
  const { conditions, compileEffect, numberParam, ops, targets, skillParameters, values } = effectAuthoring
  const { battle, a } = makeScenario()
  battles.push(battle)
  const skill = a.activePet.skills[0]!
  const mark = new BaseMark('fixture/wave' as baseMarkId, [])
  const low = numberParam({ default: 10 })
  const high = numberParam({ default: 40 })
  const selector = numberParam({ default: 50 })
  const small = numberParam({ default: 3 })
  const large = numberParam({ default: 8 })
  const gate = conditions.chance(selector)
  const effect = compileEffect({
    id: 'fixture/branching',
    triggers: [EffectTrigger.OnHit],
    parameters: { low, high, selector, small, large },
    when: conditions.any(conditions.all(conditions.selfUsesSkill, conditions.chance(low)), conditions.chance(high)),
    apply: targets.ownerPet.apply(
      ops.addMark(mark, { stack: values.choose(gate, small, values.choose(gate, large, small)) }),
    ),
  })
  skill.temporaryEffects.push({ phaseId: 'branch', effect })
  const names = (role: 'stack' | 'probability') =>
    skillParameters(skill, { markId: mark.id, role }).map(entry => entry.name)
  expect(names('stack')).toEqual(['small', 'large'])
  expect(names('probability')).toEqual(['low', 'high'])
})

it('isolates automatic amounts by effect and unit and retains explicit addresses', () => {
  const { actions, conditions, contexts, defineEffects, numberParam, ops, skillParameters, targets, values } =
    effectAuthoring
  const { battle, a } = makeScenario()
  battles.push(battle)
  const skill = a.activePet.skills[0]!
  const gain = numberParam({ default: 20 })
  const apply = actions.sequence(
    targets.ownerPet.apply(ops.addRage(values.choose(conditions.selfUsesSkill, gain, 30))),
    targets.ownerPet.apply(ops.reduceRage(20)),
    contexts.skillUse.apply(ops.addPower(20)),
    contexts.skillUse.apply(ops.amplifyPower(2)),
    contexts.damage.apply(ops.modifyDamage({ delta: 20, percent: 0 })),
    targets.ownerPet.apply(ops.changeStatStage('atk', 1)),
  )
  const definition = { triggers: [EffectTrigger.OnHit] as const, parameters: { rageGain: gain }, apply }
  const effects = {
    ...defineEffects({ first: definition, second: definition }),
    plain: effectAuthoring.compileEffect({ id: 'plain', ...definition }),
  }
  for (const effect of Object.values(effects)) skill.temporaryEffects.push({ phaseId: 'test', effect })
  const gains = skillParameters(skill, { role: 'rageGain' })
  expect(gains.map(entry => [entry.effectId, entry.name])).toEqual([
    ['first', 'rageGain'],
    ['first', 'rageGain2'],
    ['second', 'rageGain'],
    ['second', 'rageGain2'],
    ['plain', 'rageGain'],
    ['plain', 'rageGain2'],
  ])
  expect(new Set(gains.map(entry => entry.address)).size).toBe(6)
  for (const role of ['rageLoss', 'powerDelta', 'powerMultiplier', 'damageDelta', 'stageDelta'] as const)
    expect(skillParameters(skill, { role })).toHaveLength(3)
  expect(skillParameters(skill, { role: 'damagePercent' })).toEqual([])
  const [stage] = skillParameters(skill, { role: 'stageDelta' })
  expect(() => effectAuthoring.effectParameters(effects.first).set(battle.configSystem, stage!.address, 1.5)).toThrow(
    /Invalid base parameter/,
  )
})

it('keeps transfer sources, conditional reads and probability bindings distinct', () => {
  const { checks, compileEffect, conditions, numberParam, ops, skillMarkRelations, skillParameters, targets, values } =
    effectAuthoring
  const scenario = makeScenario()
  battles.push(scenario.battle)
  const skill = scenario.a.activePet.skills[0]
  const markId = 'fixture/burn'
  const chance = numberParam({ default: 60 })
  const source = values.choose(
    targets.ownerMarks.byMarkId('fixture/gate').condition(checks.exists()),
    targets.ownerMarks.byMarkId(markId).all(),
    targets.hitTargetMarks.byMarkId(markId).all(),
  )
  const filter = { operation: 'transfer', from: 'self', target: 'opponent', markId } as const
  const effect = compileEffect({
    id: 'fixture/transfer',
    triggers: [EffectTrigger.OnHit],
    parameters: { chance },
    when: conditions.chance(chance),
    markRelations: [filter],
    apply: targets.opponentActive.apply(ops.transferMarks(source)),
  })
  skill.temporaryEffects.push({ phaseId: 'one', effect })
  expect(skillMarkRelations(skill).filter(row => row.effectId === effect.id)).toMatchObject([
    { operation: 'check', markId: 'fixture/gate', target: 'self' },
    filter,
    { ...filter, from: 'hitTarget' },
  ])
  expect(skillMarkRelations(skill, filter)).toHaveLength(1)
  expect(skillMarkRelations(skill, { ...filter, from: 'opponent', target: 'self' })).toHaveLength(0)
  expect(skillParameters(skill, { ...filter, role: 'probability' }).map(entry => entry.name)).toEqual(['chance'])
  expect(() => ops.addSkillModifier({ markRelation: filter }, 'rage', 'delta', -5)).not.toThrow()
  expect(() => ops.addSkillModifier({ markRelation: { ...filter, operation: 'add' } }, 'rage', 'delta', -5)).toThrow(
    /Invalid skill mark relation/,
  )
})

it('registers separate units and settles numeric limits after all modifiers', () => {
  const { battle, a } = makeScenario()
  battles.push(battle)
  const { compileEffect, actions, conditions, contexts, ops, targets, parametersOf, effectParameters, values } =
    effectAuthoring
  const effect = compileEffect({
    id: 'fixture/adjustments',
    triggers: [EffectTrigger.OnHit],
    when: conditions.chance(80),
    apply: actions.sequence(
      contexts.damage.apply(ops.setDamageThreshold({ min: 25, max: 100 })),
      contexts.heal.apply(ops.modifyHeal({ delta: -2, percent: 20 })),
      contexts.rage.apply(ops.modifyRage({ delta: 3, percent: -10 })),
      contexts.rage.apply(ops.setMinimumRageBalance(15)),
      contexts.rage.apply(ops.limitRageGain(40)),
      targets.ownerPet.apply(ops.setRage(50)),
      targets.ownerPet.apply(ops.changeStatStage('atk', -3)),
      targets.ownerMarks.apply(ops.addMarkDuration(-2)),
      contexts.addMark.apply(ops.setMarkDuration(values.choose(conditions.selfUsesSkill, 2, -1))),
    ),
  })
  const params = effectParameters(effect)
  const config = battle.configSystem
  params.install(config)
  const skill = a.activePet.skills[0]!
  skill.effects.push(effect)
  const entries = parametersOf(skill).filter(entry => entry.effectId === effect.id)
  expect(Object.fromEntries(entries.map(entry => [entry.roles?.[0], entry.defaultValue]))).toEqual({
    triggerChance: 80,
    damageMin: 25,
    damageMax: 100,
    healDelta: -2,
    healPercent: 20,
    rageDelta: 3,
    ragePercent: -10,
    rageFloor: 15,
    rageGainLimit: 40,
    rage: 50,
    stageDelta: -3,
    durationDelta: -2,
    duration: 2,
  })
  function adjust(role: 'triggerChance' | 'stageDelta' | 'duration', operation: ConfigModifierType, value: number) {
    const [entry] = parametersOf(skill, { role }).filter(candidate => candidate.effectId === effect.id)
    params.modify(
      config,
      entry.address,
      new ConfigModifier(ConfigDurationType.binding, role + operation, value, operation, 0),
      skill,
    )
    return params.read(config, entry.address, skill)
  }
  expect(adjust('triggerChance', ConfigModifierType.percent, 50)).toBe(100)
  expect(adjust('triggerChance', ConfigModifierType.delta, -25)).toBe(95)
  expect(adjust('triggerChance', ConfigModifierType.override, -2)).toBe(0)
  expect(adjust('stageDelta', ConfigModifierType.percent, 50)).toBe(-4)
  expect(adjust('duration', ConfigModifierType.delta, -3)).toBe(0)
  expect(parametersOf(skill, { role: 'duration' }).filter(entry => entry.effectId === effect.id)).toHaveLength(1)
})

it('respects tagged parameter operation restrictions after restoring a snapshot', () => {
  const { battle, a } = makeScenario()
  battles.push(battle)
  const { numberParam, compileEffect, effectParameters, parametersOf, targets, ops, actions } = effectAuthoring
  const tags = ['fixture/recovery']
  const flexible = numberParam({ default: 20, tags })
  const fixed = numberParam({ default: 30, tags, operations: [ConfigModifierType.override] })
  const effect = compileEffect({
    id: 'fixture/tagged-recovery',
    parameters: { flexible, fixed },
    triggers: [EffectTrigger.OnBattleStart],
    apply: actions.sequence(targets.ownerPet.apply(ops.heal(flexible)), targets.ownerPet.apply(ops.heal(fixed))),
  })
  const params = effectParameters(effect)
  params.install(battle.configSystem)
  const skill = a.activePet.skills[0]!
  skill.effects.push(effect)
  const config = ConfigSystem.createInstance()
  try {
    config.restoreSnapshotState(battle.configSystem.exportSnapshotState())
    config.addTaggedConfigModifier(tags[0], ConfigModifierType.percent, 50)
    expect(parametersOf(skill, tags[0]).map(entry => params.read(config, entry.address, skill))).toEqual([30, 30])
  } finally {
    config.cleanup()
  }
})

it('validates skill parameter roles against their mark operations at authoring time', () => {
  const { addSkillParameterModifier } = effectAuthoring.ops
  expect(() => addSkillParameterModifier({ role: 'cost', markRelation: { operation: 'add' } }, 'delta', 1)).toThrow(
    /Invalid skill parameter role/,
  )
  expect(() =>
    addSkillParameterModifier({ role: 'probability', markRelation: { operation: 'transfer' } }, 'delta', 5),
  ).not.toThrow()
  expect(() =>
    addSkillParameterModifier({ role: 'cost', markRelation: { operation: 'consume' } }, 'delta', -1),
  ).not.toThrow()
})

it('shares a frozen group of mark IDs across selections and custom declarations', () => {
  const { actions, checks, compileEffect, defineEffect, ops, targets, selectFrom, skillMarkRelations } = effectAuthoring
  const scenario = makeScenario()
  battles.push(scenario.battle)
  const skill = scenario.a.activePet.skills[0]
  const ids = new Set(['fixture/first', 'fixture/second'])
  const marks = [...ids].map(id => new BaseMark(id as baseMarkId, []))
  const candidates = targets.opponentMarks.byMarkId(ids)
  const definition = defineEffect({
    id: 'fixture/group',
    triggers: [EffectTrigger.OnHit],
    when: candidates.condition(checks.exists()),
    markRelations: [{ operation: 'consume', target: 'self', markId: ids }],
    apply: actions.sequence(
      candidates.byMarkId(['fixture/second', 'fixture/third']).apply(ops.removeMark()),
      targets.ownerPet.apply(ops.addMark(selectFrom(marks).first())),
      targets.opponentActive.apply(ops.addMark(selectFrom(marks).shuffled().first())),
    ),
  })
  ids.clear()
  skill.temporaryEffects.push({ phaseId: 'one', effect: compileEffect(definition) })
  const rows = skillMarkRelations(skill).filter(row => row.effectId === definition.id)
  expect(rows.filter(row => row.operation === 'check').map(row => row.markId)).toEqual([
    'fixture/first',
    'fixture/second',
  ])
  expect(rows.filter(row => row.operation === 'consume')).toHaveLength(2)
  expect(rows.filter(row => row.operation === 'remove').map(row => row.markId)).toEqual(['fixture/second'])
  expect(rows.filter(row => row.operation === 'add' && row.target === 'self').map(row => row.markId)).toEqual([
    'fixture/first',
  ])
  expect(rows.filter(row => row.operation === 'add' && row.target === 'opponent')).toHaveLength(2)
})

it('rejects malformed category filters and undeclared parameters even before a catalog is bound', () => {
  const { targets, compileEffect, numberParam, ops } = effectAuthoring
  for (const mark of [{}, { tag: [] }, { tag: [''] }, { idPrefix: ' ' }]) {
    expect(() => targets.skillTargetMarks.byMark(mark)).toThrow(/Invalid mark filter/)
    expect(() => ops.addSkillModifier({ markRelation: { mark } }, 'power', 'delta', 5)).toThrow(/Invalid mark filter/)
  }
  expect(() =>
    compileEffect({
      id: 'fixture/invalid-category',
      triggers: [EffectTrigger.OnHit],
      markRelations: [
        { operation: 'add', mark: { tag: 'unknown' }, parameters: { stack: numberParam({ default: 1 }) } },
      ],
      apply: () => {},
    }),
  ).toThrow(/undeclared/)
})

it('rejects foreign, incompatible and conflicting parameter bindings at compilation', () => {
  const { numberParam, compileEffect } = effectAuthoring
  const chance = numberParam({ default: 20 })
  const other = numberParam({ default: 80 })
  const definition = {
    id: 'fixture/declarations',
    parameters: { chance, other },
    triggers: [EffectTrigger.OnHit] as const,
    apply: () => {},
  }
  const add = { operation: 'add', markId: 'fixture/burn' } as const
  expect(() =>
    compileEffect({
      ...definition,
      markRelations: [{ ...add, parameters: { probability: numberParam({ default: 1 }) } }],
    }),
  ).toThrow(/undeclared/)
  expect(() => compileEffect({ ...definition, markRelations: [{ ...add, parameters: { cost: chance } }] })).toThrow(
    /invalid cost/,
  )
  expect(() =>
    compileEffect({
      ...definition,
      markRelations: [
        { ...add, parameters: { probability: chance } },
        { ...add, parameters: { probability: other } },
      ],
    }),
  ).toThrow(/conflicting/)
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
      roles: ['triggerChance'],
      operations: [ConfigModifierType.delta, ConfigModifierType.percent, ConfigModifierType.override],
    },
  ])
  expect(skillParameters(skill.base, 'skill_effect_probability')).toEqual([])
  skill.temporaryEffects.length = 0
  expect(skillParameters(skill, 'skill_effect_probability')).toEqual([])
})

it('combines outgoing and incoming mark modifiers by priority before application hooks', () => {
  const { actions, targets, ops, compileEffect, defineEffect } = effectAuthoring
  const { battle, a, b, debuff } = makeScenario()
  battles.push(battle)
  const markId = 'fixture/orb'
  const orb = new BaseMark(markId as baseMarkId, [], { ...debuff.config, stackable: true, maxStacks: 5 })
  const applied = { event: 'addMark', source: 'self', markId } as const
  const received = { event: 'addMark', target: 'self', markId } as const
  const install = (player: typeof a, id: string, apply: ReturnType<typeof actions.sequence>) => {
    const effect = compileEffect(defineEffect({ id, triggers: [EffectTrigger.OnBattleStart], apply }))
    const mark = new BaseMark(id as baseMarkId, [effect], debuff.config).createInstance()
    mark.setOwner(player.activePet, battle.emitter)
    player.activePet.marks.push(mark)
    battle.applyEffects(battle, EffectTrigger.OnBattleStart, mark)
  }
  install(
    a,
    'fixture/grant',
    actions.sequence(
      targets.ownerPet.apply(ops.addEventModifier({ ...applied, field: 'duration' }, 'delta', 2)),
      targets.ownerPet.apply(ops.addEventModifier({ ...applied, field: 'maxStacks' }, 'delta', 3)),
    ),
  )
  install(
    b,
    'fixture/receive',
    actions.sequence(
      targets.ownerPet.apply(ops.addEventModifier({ ...received, field: 'duration' }, 'override', 4, 1)),
      targets.ownerPet.apply(ops.addEventModifier({ ...received, field: 'duration' }, 'override', 8, 0)),
      targets.ownerPet.apply(ops.addEventModifier({ ...received, field: 'stack' }, 'delta', 2)),
    ),
  )
  const give = (from: typeof a, to: typeof b) => {
    const source = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, from.activePet.skills[0]!)
    addMark(new AddMarkContext(source, to.activePet, orb, 6, 3))
    return to.activePet.marks.find(mark => mark.baseId === markId)
  }
  expect(give(a, b)).toMatchObject({ duration: 6, stack: 8, config: { maxStacks: 8 } })
  expect(give(b, a)).toMatchObject({ duration: 3, stack: 5, config: { maxStacks: 5 } })
  expect(orb.config.maxStacks).toBe(5)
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
