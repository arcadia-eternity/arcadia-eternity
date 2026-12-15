import { expect, it } from 'vitest'
import {
  AttackTargetOpinion,
  BaseMark,
  DamageContext,
  DamageType,
  EffectTrigger,
  TurnContext,
  UseSkillContext,
  dealDamage,
  type baseMarkId,
} from '@arcadia-eternity/battle/engine'
import { conditions, contexts, ops, targets } from '@arcadia-eternity/battle/authoring'
import { compileEffect } from '../../src/engine/content/authoring/runtime'
import { installEffectParameters, makeScenario } from './scenario'

it('holds a paid reaction through a blocked hit and spends it on the first hit with HP loss', async () => {
  const { battle, a, b, debuff } = makeScenario(82)
  try {
    const attacker = a.activePet
    const defender = b.activePet
    const skill = attacker.skills[0]
    const use = new UseSkillContext(new TurnContext(battle), a, attacker, AttackTargetOpinion.opponent, skill)

    const shield = new BaseMark('fixture/one-shot-reaction/shield' as baseMarkId, [], {
      ...debuff.config,
      isShield: true,
      maxStacks: 25,
    }).createInstance({ stack: 25 })
    const react = compileEffect({
      id: 'fixture/one-shot-reaction/return-hp-loss',
      triggers: [EffectTrigger.OnDamage],
      consumesStacks: 1,
      when: conditions.all(
        conditions.selfBeDamaged,
        contexts.damageResult.condition((_, results) =>
          results.some(result => result.origin.trigger === 'skill' && result.hpLoss > 0),
        ),
      ),
      apply: targets.damageOriginPet.apply(
        ops.dealDamage(contexts.damageResult.select(result => Math.floor(result.hpLoss * 0.4)).first()),
      ),
    })
    installEffectParameters(battle.configSystem, { react })
    const reaction = new BaseMark(
      'fixture/one-shot-reaction/mark' as baseMarkId,
      [react],
      debuff.config,
    ).createInstance({ stack: 1 })

    for (const mark of [shield, reaction]) {
      mark.setOwner(defender, battle.emitter)
      defender.marks.push(mark)
    }

    const attack = (amount: number) => {
      const damage = new DamageContext(use, skill, defender, amount, DamageType.Physical)
      dealDamage(damage)
      return damage.result
    }
    const attackerHp = attacker.currentHp

    expect(attack(10)).toMatchObject({ shieldAbsorbed: 10, hpLoss: 0 })
    expect(reaction.stack).toBe(1)
    expect(attacker.currentHp).toBe(attackerHp)

    expect(attack(23)).toMatchObject({ shieldAbsorbed: 15, hpLoss: 8 })
    expect(reaction.isActive).toBe(false)
    expect(attacker.currentHp).toBe(attackerHp - 3)

    expect(attack(20)).toMatchObject({ shieldAbsorbed: 0, hpLoss: 20 })
    expect(attacker.currentHp).toBe(attackerHp - 3)
  } finally {
    await battle.cleanup()
  }
})
