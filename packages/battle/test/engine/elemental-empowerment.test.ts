import { afterEach, beforeAll, expect, it } from 'vitest'
import {
  AttackTargetOpinion,
  BaseMark,
  DamageContext,
  DamageType,
  EffectTrigger,
  SkillInstance,
  TurnContext,
  UseSkillContext,
  dealDamage,
  setGlobalLogger,
  type Battle,
  type baseMarkId,
} from '@arcadia-eternity/battle/engine'
import { ElementalEmpowermentEffects } from '../../../../packs/base/src/effects/groups/fenni/elemental-empowerment.effect'
import { RecordConsecutiveUses } from '../../../../packs/base/src/effects/shared/skills/record-consecutive-uses.effect'
import { engineEffect, installEffectParameters, makeScenario } from './scenario'

const battles: Battle[] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function fixture() {
  const f = makeScenario()
  battles.push(f.battle)
  for (const pet of [...f.a.team, ...f.b.team]) {
    pet.marks.splice(0)
    for (const skill of pet.skills) skill.effects.splice(0)
  }
  const makeMark = (id: string) => new BaseMark(id as baseMarkId, [], f.debuff.config)
  const attach = (base: BaseMark, pet = f.b.activePet) => {
    const mark = base.createInstance()
    mark.setOwner(pet, f.battle.emitter)
    pet.marks.push(mark)
    return mark
  }
  const empowerment = makeMark('mark_yanhua')
  const marks = new Map([empowerment, makeMark('mark_shaoshang'), makeMark('mark_hunmi')].map(mark => [mark.id, mark]))
  const effects = ElementalEmpowermentEffects.build({ marks })
  installEffectParameters(f.battle.configSystem, effects)
  const cast = (player = f.a, skill = player.activePet.skills[0]) =>
    new UseSkillContext(new TurnContext(f.battle), player, player.activePet, AttackTargetOpinion.opponent, skill)
  return { ...f, empowerment, effects, makeMark, attach, cast }
}

it.each([
  { empowered: true, damage: 99, type: DamageType.Physical, expected: 1 },
  { empowered: true, damage: 100, type: DamageType.Physical, expected: 0 },
  { empowered: false, damage: 99, type: DamageType.Physical, expected: 0 },
  { empowered: true, damage: 99, type: DamageType.Effect, expected: 0 },
])('applies the lethal strike threshold to remaining HP ($empowered, $damage, $type)', input => {
  const f = fixture()
  const rule = engineEffect(f.effects.effect_ability_survive_lethal_strike_below_twice_current_hp_if_fire_empowered)
  f.attach(f.makeMark('fixture/survival')).effects.push(rule)
  if (input.empowered) f.attach(f.empowerment)
  f.b.activePet.currentHp = 50
  const use = f.cast()
  dealDamage(new DamageContext(use, use.skill, f.b.activePet, input.damage, input.type))
  expect(f.b.activePet.currentHp).toBe(input.expected)
})

it('adds priority at one HP until the next consecutive attempt and resets after another skill', () => {
  const f = fixture()
  const skill = f.a.activePet.skills[0]
  const otherSkill = new SkillInstance(f.a.team[1].skills[0].base)
  otherSkill.setOwner(f.a.activePet)
  f.a.activePet.skills.push(otherSkill)
  const record = RecordConsecutiveUses.build().effect_skill_record_consecutive_attempts
  skill.effects.push(
    engineEffect(record),
    engineEffect(f.effects.effect_skill_add_2_priority_at_one_hp_if_not_consecutive),
  )
  const priorityBonus = () => {
    const use = f.cast()
    const base = use.priority
    f.battle.applyEffects(use, EffectTrigger.BeforeSort)
    return use.priority - base
  }
  f.a.activePet.currentHp = 2
  expect(priorityBonus()).toBe(0)
  f.a.activePet.currentHp = 1
  expect(priorityBonus()).toBe(2)
  f.battle.applyEffects(f.cast(), EffectTrigger.OnSkillAttempt)
  expect(priorityBonus()).toBe(0)
  f.battle.applyEffects(f.cast(f.a, otherSkill), EffectTrigger.OnSkillAttempt)
  expect(priorityBonus()).toBe(2)
})
