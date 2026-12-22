import {
  AttackTargetOpinion,
  AddMarkContext,
  BaseMark,
  BaseSkill,
  Category,
  DamageContext,
  DamageType,
  EffectContext,
  EffectTrigger,
  Element,
  SkillInstance,
  SkillPhase,
  StackStrategy,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
  UseSkillContext,
  addMark,
  dealDamage,
  type baseMarkId,
  type baseSkillId,
} from '@arcadia-eternity/battle/engine'
import { compileEffect, ops, targets } from '@arcadia-eternity/battle/authoring'
import { expect, it } from 'vitest'
import { GuardStanceEffects } from '../../../../packs/base/src/effects/groups/bifu/guard-stance.effect'
import { engineEffect, installEffectParameters, makeScenario } from './scenario'

function fixture() {
  const { battle, a, b, debuff } = makeScenario(488)
  const config = {
    ...debuff.config,
    persistent: true,
    keepOnSwitchOut: true,
    duration: -1,
  }
  const marks = new Map(
    ['mark_kaiping', 'mark_yanzhan', 'mark_quezhiaige', 'mark_queling', 'mark_hunluan'].map(
      id => [id, new BaseMark(id as baseMarkId, [], config)] as const,
    ),
  )
  const effects = GuardStanceEffects.build({ marks })
  installEffectParameters(battle.configSystem, effects)
  marks
    .get('mark_kaiping')!
    .effects.push(engineEffect(effects.effect_mark_reduce_incoming_direct_attack_damage_17_8_percent))
  const offenseLock = marks.get('mark_yanzhan')!
  offenseLock.effects.push(engineEffect(effects.effect_mark_block_positive_attack_and_special_attack_stages))
  const ability = new BaseMark(
    'fixture/guard-ability' as baseMarkId,
    [engineEffect(effects.effect_ability_grant_guard_stance_if_opponent_has_positive_stage)],
    { ...config, stackStrategy: StackStrategy.refresh },
  ).createInstance()
  const subject = a.activePet
  const caster = b.activePet
  ability.setOwner(subject, battle.emitter)
  subject.marks.push(ability)
  const turn = new TurnContext(battle)
  function raise(stat: 'atk' | 'def' | 'spa' | 'spd' | 'spe') {
    const effect = compileEffect({
      id: `fixture/raise-stage/${stat}`,
      triggers: [EffectTrigger.TurnStart],
      apply: targets.ownerPet.apply(ops.changeStatStage(stat, 1)),
    })
    installEffectParameters(battle.configSystem, { effect })
    const mark = new BaseMark('fixture/raise-stage' as baseMarkId, [engineEffect(effect)], config).createInstance()
    mark.setOwner(caster, battle.emitter)
    caster.marks.push(mark)
    battle.applyEffects(turn, EffectTrigger.TurnStart, mark)
    caster.marks.splice(caster.marks.indexOf(mark), 1)
  }
  return { battle, a, b, subject, caster, turn, raise, marks, effects }
}

it('grants guard exactly once when switching in against an already boosted opponent', async () => {
  const { battle, a, subject, raise } = fixture()
  const switchTo = (pet: typeof subject) => {
    const phase = new SwitchPetPhase(new SwitchPetContext(new TurnContext(battle), a, pet))
    phase.initialize()
    expect(phase.execute().success).toBe(true)
  }
  const guards = () => subject.marks.filter(mark => mark.baseId === 'mark_kaiping' && mark.isActive)
  try {
    switchTo(a.team[1]!)
    raise('atk')
    expect(guards()).toHaveLength(0)
    switchTo(subject)
    expect(guards()).toHaveLength(1)
    raise('spa')
    expect(guards()).toHaveLength(1)
  } finally {
    await battle.cleanup()
  }
})

it('gains persistent guard from an opposing positive stage and reduces only direct strikes', async () => {
  const { battle, b, subject, caster, turn, raise } = fixture()
  const stage = caster.skills[0]
  const cast = new UseSkillContext(turn, b, caster, AttackTargetOpinion.opponent, stage)
  const hit = (amount: number, type: DamageType) => {
    const damage = new DamageContext(cast, stage, subject, amount, type)
    dealDamage(damage)
    return damage.result?.hpLoss
  }
  try {
    expect(hit(100, DamageType.Physical)).toBe(100)
    subject.currentHp = subject.stat.maxHp
    raise('def')
    expect(subject.marks.some(mark => mark.baseId === 'mark_kaiping')).toBe(true)
    expect(hit(100, DamageType.Physical)).toBe(82)
    expect(hit(100, DamageType.Effect)).toBe(100)
  } finally {
    await battle.cleanup()
  }
})

it('blocks only offensive stage gains and gives the opposing guard no trigger on cancellation', async () => {
  const { battle, subject, caster, turn, raise, marks } = fixture()
  try {
    const setup = new EffectContext(turn, EffectTrigger.TurnStart, subject.skills[0])
    addMark(new AddMarkContext(setup, caster, marks.get('mark_yanzhan')!, 1))
    raise('atk')
    raise('spa')
    expect(caster.marks.some(mark => mark.baseId === 'stat_stage_atk_up')).toBe(false)
    expect(caster.marks.some(mark => mark.baseId === 'stat_stage_spa_up')).toBe(false)
    expect(subject.marks.some(mark => mark.baseId === 'mark_kaiping')).toBe(false)
    raise('spd')
    expect(caster.marks.some(mark => mark.baseId === 'stat_stage_spd_up')).toBe(true)
    expect(subject.marks.some(mark => mark.baseId === 'mark_kaiping')).toBe(true)
  } finally {
    await battle.cleanup()
  }
})

it('uses three quarters of the completed opposing cast loss as the return strike damage floor', async () => {
  const { battle, a, b, subject, caster, turn, effects } = fixture()
  function skill(id: string, owner: typeof caster, power: number) {
    const instance = new SkillInstance(
      new BaseSkill(
        id as baseSkillId,
        Category.Physical,
        Element.Normal,
        power,
        100,
        0,
        0,
        AttackTargetOpinion.opponent,
        1,
        true,
      ),
    )
    instance.setOwner(owner)
    owner.skills.push(instance)
    return instance
  }
  const opening = skill('fixture/opening-strike', caster, 60)
  const returnStrike = skill('fixture/return-strike', subject, 1)
  returnStrike.effects.push(
    engineEffect(effects.effect_skill_floor_damage_at_75_percent_of_prior_opposing_cast_hp_loss),
  )
  const openingCast = new UseSkillContext(turn, b, caster, AttackTargetOpinion.opponent, opening)
  const returnCast = new UseSkillContext(turn, a, subject, AttackTargetOpinion.opponent, returnStrike)
  turn.contexts.push(returnCast, openingCast)
  try {
    battle.phaseManager.run(new SkillPhase(openingCast))
    const openingLoss = openingCast.damageSummary?.totalHpLoss ?? 0
    expect(openingLoss).toBeGreaterThan(10)
    battle.phaseManager.run(new SkillPhase(returnCast))
    expect(returnCast.damageSummary?.totalHpLoss).toBe(Math.floor(openingLoss * 0.75))
  } finally {
    await battle.cleanup()
  }
})

it('selects the ignore-defense policy before the strike calculates damage', async () => {
  const { battle, a, subject, turn, raise, effects } = fixture()
  const skill = subject.skills[0]
  skill.effects.splice(
    0,
    skill.effects.length,
    engineEffect(effects.effect_skill_ignore_positive_defense_stages_while_guarding),
  )
  function policy() {
    const cast = new UseSkillContext(turn, a, subject, AttackTargetOpinion.opponent, skill)
    cast.updateActualTarget()
    battle.applyEffects(cast, EffectTrigger.BeforeHit, skill)
    return cast.ignoreStageStrategy
  }
  try {
    expect(policy()).toBe('none')
    raise('def')
    expect(policy()).toBe('positive')
  } finally {
    await battle.cleanup()
  }
})
