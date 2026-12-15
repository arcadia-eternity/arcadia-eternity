import { DynamicContributionsGeneratedEffects } from '../../../../packs/base/src/effects/shared/attributes/dynamic-contributions.effect'
import { afterEach, expect, it } from 'vitest'
import {
  addMark,
  AddMarkContext,
  AttackTargetOpinion,
  BaseMark,
  BaseSkill,
  Category,
  DamageContext,
  DamageType,
  dealDamage,
  Element,
  EffectContext,
  EffectTrigger,
  IgnoreStageStrategy,
  SkillInstance,
  SkillPhase,
  StackStrategy,
  TurnContext,
  UseSkillContext,
  type Battle,
  type baseMarkId,
  type baseSkillId,
} from '@arcadia-eternity/battle/engine'
import { RelativeMassEffects } from '../../../../packs/base/src/effects/groups/hongwei/relative-mass.effect'
import { DamageThresholdsGeneratedEffects } from '../../../../packs/base/src/effects/shared/damage/damage-thresholds.effect'
import { engineEffect, installEffectParameters, makeScenario } from './scenario'

const battles: Battle[] = []
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function fixture() {
  const { battle, a, b, debuff } = makeScenario()
  battles.push(battle)
  const attacker = a.activePet
  const defender = b.activePet
  const turn = new TurnContext(battle)
  for (const pet of [attacker, defender]) {
    pet.marks.splice(0)
    for (const skill of pet.skills) skill.effects.splice(0)
  }

  const mark = (id: string, maxStacks = 1) =>
    new BaseMark(id as baseMarkId, [], {
      ...debuff.config,
      duration: -1,
      persistent: true,
      maxStacks,
      stackable: true,
      stackStrategy: StackStrategy.extend,
    })
  const mass = mark('mark_tizhongzengjia', 3)
  const charge = mark('mark_tiaoyue')
  const effects = RelativeMassEffects.build({
    marks: new Map([
      [mass.id, mass],
      [charge.id, charge],
    ]),
  })
  installEffectParameters(battle.configSystem, effects)
  mass.effects.push(engineEffect(DynamicContributionsGeneratedEffects.build().effect_mark_add_weight_stack_x50))
  charge.effects.push(engineEffect(effects.effect_mark_double_next_physical_skill_power))

  function skill(category: Category, tags: string[] = []) {
    const instance = new SkillInstance(
      new BaseSkill(
        'fixture/mass-check' as baseSkillId,
        category,
        Element.Normal,
        20,
        100,
        0,
        0,
        AttackTargetOpinion.opponent,
        1,
        true,
        false,
        false,
        IgnoreStageStrategy.none,
        tags,
      ),
    )
    instance.setOwner(attacker)
    attacker.skills.push(instance)
    return instance
  }

  function applyMark(baseMark: BaseMark, target = attacker) {
    const setup = new EffectContext(turn, EffectTrigger.TurnStart, attacker.skills[0])
    addMark(new AddMarkContext(setup, target, baseMark, 1))
  }

  function strike(type: DamageType, effectiveness = 1, source = skill(Category.Physical)) {
    const use = new UseSkillContext(turn, a, attacker, AttackTargetOpinion.opponent, source)
    const event = new DamageContext(use, source, defender, 40, type, false, effectiveness)
    dealDamage(event)
    defender.currentHp = defender.stat.maxHp
    return event.result?.modifiedDamage
  }

  return { battle, a, attacker, defender, turn, mass, charge, effects, skill, strike, mark, applyMark }
}

it('selects damage by current relative weight and caps added mass at three stacks', () => {
  const f = fixture()
  const ability = f.mark('fixture/mass-ability')
  ability.effects.push(engineEffect(f.effects.effect_ability_amplify_physical_vs_heavier_else_special_10_percent))
  f.applyMark(ability)
  expect(f.strike(DamageType.Physical)).toBe(40)
  expect(f.strike(DamageType.Special)).toBe(44)

  const startingWeight = f.defender.stat.weight
  for (let i = 0; i < 4; i++) f.applyMark(f.mass, f.defender)
  expect(f.defender.stat.weight).toBe(startingWeight + 150)
  expect(f.strike(DamageType.Physical)).toBe(44)
  expect(f.strike(DamageType.Special)).toBe(40)
})

it.each([
  { tagged: true, effectiveness: 1, expected: 100 },
  { tagged: true, effectiveness: 2, expected: 150 },
  { tagged: false, effectiveness: 2, expected: 40 },
])(
  'sets the damage floor for tagged=$tagged and effectiveness=$effectiveness',
  ({ tagged, effectiveness, expected }) => {
    const f = fixture()
    const emblem = f.mark('fixture/advantage-floor')
    emblem.effects.push(engineEffect(f.effects.effect_emblem_set_tagged_skill_damage_floor_150_on_element_advantage))
    f.applyMark(emblem)
    const skill = f.skill(Category.Special, tagged ? ['raise_damage_floor_on_element_advantage'] : [])
    if (tagged) {
      const floor = DamageThresholdsGeneratedEffects.build().effect_skill_min_damage_100
      installEffectParameters(f.battle.configSystem, { floor })
      skill.effects.push(engineEffect(floor))
    }

    expect(f.strike(DamageType.Special, effectiveness, skill)).toBe(expected)
  },
)

it('preserves the charge through a special use and spends it on one physical use', () => {
  const f = fixture()
  f.applyMark(f.charge)
  const use = (category: Category) => {
    const skill = f.skill(category)
    const context = new UseSkillContext(f.turn, f.a, f.attacker, AttackTargetOpinion.opponent, skill)
    const phase = new SkillPhase(context)
    phase.initialize()
    phase.execute()
    return context.power
  }
  expect(use(Category.Special)).toBe(20)
  expect(use(Category.Physical)).toBe(40)
  expect(use(Category.Physical)).toBe(20)
})
