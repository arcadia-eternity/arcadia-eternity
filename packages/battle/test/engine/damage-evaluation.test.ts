import { afterEach, expect, it } from 'vitest'
import {
  dealDamage,
  AttackTargetOpinion,
  BaseMark,
  DamageContext,
  DamageType,
  EffectContext,
  EffectTrigger,
  heal,
  HealContext,
  previewEventModifiers,
  TurnContext,
  UseSkillContext,
  effectAuthoring,
  type Battle,
  type baseMarkId,
} from '@arcadia-eternity/battle/engine'
import { makeScenario } from './scenario'

const { actions, compileEffect, contexts, ops, selectFrom } = effectAuthoring
const battles: Battle[] = []
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function setup() {
  const { a, b, battle, debuff } = makeScenario()
  battles.push(battle)
  for (const pet of [...a.team, ...b.team]) {
    pet.marks.splice(0)
    for (const skill of pet.skills) skill.effects.splice(0)
  }
  const skill = a.activePet.skills[0]
  const target = b.activePet
  const mark = new BaseMark('test/damage-cost' as baseMarkId, [], { ...debuff.config, maxStacks: 3 }).createInstance({
    stack: 3,
  })
  mark.setOwner(target, battle.emitter)
  target.marks.push(mark)
  const use = new UseSkillContext(new TurnContext(battle), a, a.activePet, AttackTargetOpinion.opponent, skill)
  const damage = new DamageContext(use, skill, target, 30, DamageType.Physical)
  return { target, skill, mark, damage }
}

it('shares deterministic event modifiers between previews and settlement without replaying hooks', () => {
  const { target, skill, mark, damage } = setup()
  const { battle } = damage
  const { targets } = effectAuthoring
  const incoming = { target: 'self', field: 'amount' } as const
  const healing = { ...incoming, event: 'heal' } as const
  const injury = { ...incoming, event: 'damage' } as const
  mark.effects.push(
    compileEffect({
      id: 'fixture/event-rules',
      triggers: [EffectTrigger.OnBattleStart],
      apply: actions.sequence(
        targets.ownerPet.apply(ops.addEventModifier(injury, 'percent', -20)),
        targets.ownerPet.apply(ops.addEventModifier(healing, 'percent', 50)),
        targets.ownerPet.apply(ops.addEventModifier(healing, 'delta', 1)),
      ),
    }),
  )
  battle.applyEffects(battle, EffectTrigger.OnBattleStart, mark)
  const before = target.currentHp
  const hit = previewEventModifiers(battle, { event: 'damage', field: 'amount', source: skill, target, base: 30 })
  const recovery = previewEventModifiers(battle, { event: 'heal', field: 'amount', source: skill, target, base: 10 })
  expect([hit.value, recovery.value]).toEqual([24, 16])
  expect(target.currentHp).toBe(before)
  dealDamage(damage)
  expect(damage.result?.hpLoss).toBe(hit.value)
  expect(damage.result?.trace).toContainEqual(expect.objectContaining({ id: mark.id, before: 30, after: 24 }))
  const source = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, skill)
  const healingEvent = new HealContext(source, skill, target, 10)
  heal(healingEvent)
  expect(healingEvent.result?.amount).toBe(recovery.value)
  const fixed = new DamageContext(source, skill, target, 10, DamageType.Effect)
  expect(
    previewEventModifiers(battle, {
      event: 'damage',
      field: 'amount',
      source: skill,
      target,
      base: 10,
      skillModifiers: fixed.policy.skillModifiers,
    }),
  ).toEqual({ base: 10, value: 10, modifiers: [] })
  dealDamage(fixed)
  expect(fixed.result?.hpLoss).toBe(10)
})

it('discards a failed numeric rule and its reserved cost before evaluating the next effect', () => {
  const { target, skill, mark, damage } = setup()
  const before = target.currentHp
  mark.effects.push(
    compileEffect({
      id: 'test/failed-rule',
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      priority: 9,
      consumesStacks: 2,
      apply: actions.sequence(
        contexts.damage.apply(ops.modifyDamage({ percent: 0, delta: -15 })),
        selectFrom([target]).property('currentHp').apply(ops.assign(1)),
      ),
    }),
  )
  skill.effects.push(
    compileEffect({
      id: 'test/working-rule',
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      apply: contexts.damage.apply(ops.modifyDamage({ percent: 0, delta: -2 })),
    }),
  )

  effectAuthoring.effectParameters(mark.effects[0]).install(damage.battle.configSystem)
  effectAuthoring.effectParameters(skill.effects[0]).install(damage.battle.configSystem)
  dealDamage(damage)
  expect(target.currentHp).toBe(before - 28)
  expect(mark.stack).toBe(3)
  expect(damage.result?.hpLoss).toBe(28)
})

it('vetoes a numeric effect through its immediate BeforeEffect context without spending its stack cost', () => {
  const { target, skill, mark, damage } = setup()
  const before = target.currentHp
  mark.effects.push(
    compileEffect({
      id: 'test/vetoed',
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      consumesStacks: 1,
      apply: contexts.damage.apply(ops.modifyDamage({ percent: 0, delta: -15 })),
    }),
  )
  skill.effects.push(
    compileEffect({
      id: 'test/meta-veto',
      triggers: [EffectTrigger.BeforeEffect],
      when: contexts.effect.condition((_frame, events) => events.some(event => event.effect?.id === 'test/vetoed')),
      apply: contexts.effect.apply(ops.disableContext()),
    }),
  )

  effectAuthoring.effectParameters(mark.effects[0]).install(damage.battle.configSystem)
  dealDamage(damage)
  expect(target.currentHp).toBe(before - 30)
  expect(mark.stack).toBe(3)
})

it('pays the selected Shield rule exactly once', () => {
  const { target, mark, damage } = setup()
  mark.stack = 1
  mark.effects.push(
    compileEffect({
      id: 'test/shield-cost',
      triggers: [EffectTrigger.Shield],
      consumesStacks: 1,
      apply: contexts.damage.apply(ops.preventDamage({ amount: 7 })),
    }),
  )
  effectAuthoring.effectParameters(mark.effects[0]).install(damage.battle.configSystem)
  const hp = target.currentHp
  dealDamage(damage)
  expect(target.currentHp).toBe(hp - 23)
  expect(mark.stack).toBe(0)
})

it('reads the automatic debit from the mark and skips consumption at zero', () => {
  const { mark, damage } = setup()
  const { battle } = damage
  let activations = 0
  const effect = compileEffect({
    id: 'test/activation-cost',
    triggers: [EffectTrigger.TurnStart],
    consumesStacks: 2,
    apply: () => {
      activations++
    },
  })
  mark.effects.push(effect)
  const params = effectAuthoring.effectParameters(effect)
  params.install(battle.configSystem)
  const [cost] = effectAuthoring.parametersOf(mark, { role: 'cost' })
  const turn = new TurnContext(battle)
  battle.applyEffects(turn, EffectTrigger.TurnStart, mark)
  expect([activations, mark.stack]).toEqual([1, 1])
  params.set(battle.configSystem, cost.address, 0, mark)
  battle.applyEffects(turn, EffectTrigger.TurnStart, mark)
  expect([activations, mark.stack]).toEqual([2, 1])
})

it.each(['activation', 'replacement'])('applies free %s costs without reserving a stack', payment => {
  const { mark, damage } = setup()
  const { battle } = damage
  const { targets, parametersOf, effectParameters } = effectAuthoring
  const protection = compileEffect({
    id: 'test/free-protection',
    triggers: [EffectTrigger.OnDamageReplacement],
    consumesStacks: payment === 'activation' ? 1 : undefined,
    apply: contexts.damage.apply(
      ops.preventDamage({ fraction: 0.5, stacks: payment === 'replacement' ? 1 : undefined }),
    ),
  })
  effectParameters(protection).install(battle.configSystem)
  mark.effects.push(
    protection,
    compileEffect({
      id: 'test/discount',
      triggers: [EffectTrigger.OnBattleStart],
      apply: actions.sequence(
        targets.sourceMark.apply(ops.addEffectParameterModifier({ kind: 'mark', role: 'cost' }, 'percent', -100)),
        targets.sourceMark.apply(
          ops.addEffectParameterModifier({ kind: 'mark', role: 'preventionFraction' }, 'percent', 200),
        ),
      ),
    }),
  )
  expect(parametersOf(mark, { role: 'cost' })).toHaveLength(1)
  battle.applyEffects(battle, EffectTrigger.OnBattleStart, mark)
  dealDamage(damage)
  expect(damage.result).toMatchObject({ hpLoss: 0, preventedDamage: 30, payments: [] })
  expect(mark.stack).toBe(3)
})

it('honors a healing veto before committing the conversion cost', () => {
  const { target, skill, mark, damage } = setup()
  target.currentHp -= 10
  const hp = target.currentHp
  mark.effects.push(
    compileEffect({
      id: 'test/absorb',
      triggers: [EffectTrigger.OnDamageReplacement],
      apply: contexts.damage.apply(ops.replaceDamageWithHeal(1, 1)),
    }),
  )
  skill.effects.push(
    compileEffect({
      id: 'test/veto-heal',
      triggers: [EffectTrigger.OnBeforeHeal],
      apply: contexts.heal.apply(ops.disableContext()),
    }),
  )
  effectAuthoring.effectParameters(mark.effects[0]).install(damage.battle.configSystem)
  dealDamage(damage)
  expect(target.currentHp).toBe(hp)
  expect(mark.stack).toBe(3)
})

it('reserves a healing modifier cost from the same ledger as the conversion', () => {
  const { target, mark, damage } = setup()
  target.currentHp -= 60
  const hp = target.currentHp
  mark.effects.push(
    compileEffect({
      id: 'test/conversion',
      triggers: [EffectTrigger.OnDamageReplacement],
      apply: contexts.damage.apply(ops.replaceDamageWithHeal(1, 1)),
    }),
    compileEffect({
      id: 'test/paid-heal-bonus',
      triggers: [EffectTrigger.OnBeforeHeal],
      consumesStacks: 2,
      apply: contexts.heal.apply(ops.modifyHeal({ percent: 0, delta: 10 })),
    }),
  )
  for (const effect of mark.effects) effectAuthoring.effectParameters(effect).install(damage.battle.configSystem)
  dealDamage(damage)
  expect(target.currentHp).toBe(hp + 40)
  expect(damage.result?.payments.map(cost => cost.stacks)).toEqual([1, 2])
  expect(mark.stack).toBe(0)
})

it('rejects HP assignments from an immediate selector callback before committing the proposal', () => {
  const { target, skill, damage } = setup()
  const hp = target.currentHp
  skill.effects.push(
    compileEffect({
      id: 'test/invalid-selector',
      triggers: [EffectTrigger.OnBeforeCalculateDamage],
      apply(frame) {
        frame.read(
          selectFrom([target])
            .select(pet => {
              pet.currentHp = 1
              return pet.currentHp
            })
            .first(),
        )
      },
    }),
  )
  dealDamage(damage)
  expect(target.currentHp).toBe(hp - 30)
})
