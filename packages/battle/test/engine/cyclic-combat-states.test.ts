import { generatedInstantLiteralEffects } from '../../../../packs/base/src/effects/shared/actions/instant-literals.effect'
import { afterEach, beforeAll, expect, it } from 'vitest'
import {
  AttackTargetOpinion,
  BaseMark,
  BaseSkill,
  Category,
  EffectTrigger,
  Element,
  MarkUpdatePhase,
  SkillInstance,
  SkillPhase,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
  UseSkillContext,
  setGlobalLogger,
  type Battle,
  type baseMarkId,
  type baseSkillId,
} from '@arcadia-eternity/battle/engine'
import { CyclicCombatStateEffects } from '../../../../packs/base/src/effects/groups/bogu/cyclic-combat-states.effect'
import { engineEffect, installEffectParameters, makeScenario } from './scenario'

const battles: Battle[] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function fixture() {
  const f = makeScenario()
  const { battle, a, b } = f
  const owner = a.activePet
  battles.push(battle)
  for (const pet of [...a.team, ...b.team]) {
    pet.marks.splice(0)
    for (const skill of pet.skills) skill.effects.splice(0)
  }
  const config = {
    ...f.debuff.config,
    duration: -1,
    persistent: false,
    keepOnSwitchOut: false,
    destroyable: true,
  }
  const chargedId = 'mark_xingfen'
  const steadyId = 'mark_danding'
  const restlessId = 'mark_jiaolv'
  const evasionId = 'mark_kailiu'
  const cycleIds = [chargedId, steadyId, restlessId]
  const sharedMarkIds = [...cycleIds, 'mark_qiji', 'mark_dingwei', 'mark_taobi', 'mark_hunluan']
  const marks = new Map(
    sharedMarkIds.map(id => [
      id,
      new BaseMark(id as baseMarkId, [], { ...config, keepOnSwitchOut: cycleIds.includes(id) }),
    ]),
  )
  marks.set(
    evasionId,
    new BaseMark(evasionId as baseMarkId, [], {
      ...config,
      duration: 1,
      durationClock: { kind: 'globalRound', start: 'nextRound' },
    }),
  )
  const definitions = CyclicCombatStateEffects.build({ marks })
  installEffectParameters(f.battle.configSystem, definitions)
  installEffectParameters(f.battle.configSystem, generatedInstantLiteralEffects)
  const effects = new Map(Object.entries(definitions).map(([id, effect]) => [id, engineEffect(effect)] as const))
  const effect = (id: string) => {
    const found = effects.get(id)
    if (!found) throw new Error(`Missing fixture effect ${id}`)
    return found
  }
  marks.get(chargedId)!.effects.push(effect('effect_mark_increase_outgoing_strike_damage_20_percent'))
  marks
    .get(steadyId)!
    .effects.push(engineEffect(generatedInstantLiteralEffects.effect_emblem_guangming_heal_20_per_turn))
  marks.get(restlessId)!.effects.push(engineEffect(generatedInstantLiteralEffects.effect_mark_add_rage_5_per_turn))
  marks.get(evasionId)!.effects.push(effect('effect_mark_evade_incoming_attacks_next_round_if_steady'))
  const ability = new BaseMark(
    'fixture/cycle' as baseMarkId,
    [
      effect('effect_ability_start_three_state_cycle_on_entry'),
      effect('effect_ability_advance_three_state_cycle_at_turn_end'),
      effect('effect_ability_request_three_state_cycle_reset_on_climax_hit'),
    ],
    { ...config, keepOnSwitchOut: true },
  ).createInstance()
  ability.setOwner(owner, battle.emitter)
  owner.marks.push(ability)
  const skill = (whose: typeof a, id: string, ...effects: string[]) => {
    const caster = whose.activePet
    const instance = new SkillInstance(
      new BaseSkill(
        id as baseSkillId,
        Category.Physical,
        Element.Normal,
        1,
        100,
        0,
        0,
        AttackTargetOpinion.opponent,
        1,
      ),
    )
    instance.setOwner(caster)
    instance.effects.push(...effects.map(effect))
    caster.skills.push(instance)
    return instance
  }
  const cast = (whose: typeof a, instance: SkillInstance) => {
    const context = new UseSkillContext(
      new TurnContext(battle),
      whose,
      whose.activePet,
      AttackTargetOpinion.opponent,
      instance,
    )
    battle.phaseManager.run(new SkillPhase(context))
    return context
  }
  const activePhases = () =>
    owner.marks.filter(mark => mark.isActive && cycleIds.includes(mark.baseId)).map(mark => mark.baseId)
  const end = () => {
    const turn = new TurnContext(battle)
    battle.applyEffects(turn, EffectTrigger.TurnEnd)
    for (const mark of owner.marks) {
      if (mark.isActive) battle.phaseManager.run(new MarkUpdatePhase(battle, turn, mark))
    }
    battle.currentTurn++
  }
  battle.applyEffects(battle, EffectTrigger.OnBattleStart)
  battle.currentTurn = 1
  return {
    a,
    b,
    battle,
    owner,
    skill,
    cast,
    end,
    activePhases,
    chargedId,
    steadyId,
    restlessId,
  }
}

it('advances through exactly one state and pays the previous state reward once per round', () => {
  const f = fixture()
  const startingHp = f.owner.currentHp - 70
  f.owner.currentHp = startingHp
  f.a.currentRage = 0
  expect(f.activePhases()).toEqual([f.chargedId])
  f.end()
  expect(f.activePhases()).toEqual([f.steadyId])
  expect(f.owner.currentHp).toBe(startingHp)
  f.end()
  expect(f.activePhases()).toEqual([f.restlessId])
  expect(f.owner.currentHp).toBe(startingHp + 20)
  f.end()
  expect(f.activePhases()).toEqual([f.chargedId])
  expect(f.a.currentRage).toBe(5)
})

it('pauses the cycle and healing on the bench and resumes on return', () => {
  const f = fixture()
  f.end()
  expect(f.activePhases()).toEqual([f.steadyId])
  const switchTo = (pet: typeof f.owner) =>
    f.battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(new TurnContext(f.battle), f.a, pet)))
  switchTo(f.a.team.find(pet => pet !== f.owner)!)
  const hp = f.owner.currentHp - 50
  f.owner.currentHp = hp
  f.end()
  expect(f.activePhases()).toEqual([f.steadyId])
  expect(f.owner.currentHp).toBe(hp)
  switchTo(f.owner)
  expect(f.activePhases()).toEqual([f.steadyId])
  f.end()
  expect(f.activePhases()).toEqual([f.restlessId])
  expect(f.owner.currentHp).toBe(hp + 20)
})

it('gates attack evasion until the next round and requires the matching state', () => {
  const f = fixture()
  const prepare = f.skill(f.a, 'fixture/prepare-evasion', 'effect_skill_prepare_next_round_evasion_if_steady')
  const attack = f.skill(f.b, 'fixture/basic-attack')
  f.cast(f.a, prepare)
  expect(f.cast(f.b, attack).hitResult).toBe(true)
  f.end()
  expect(f.activePhases()).toEqual([f.steadyId])
  expect(f.cast(f.b, attack).hitResult).toBe(false)
  f.end()
  expect(f.activePhases()).toEqual([f.restlessId])
  f.end()
  f.end()
  expect(f.activePhases()).toEqual([f.steadyId])
  expect(f.cast(f.b, attack).hitResult).toBe(true)
})

it('sets the strike count from the current combat state', () => {
  const f = fixture()
  const attack = f.skill(f.a, 'fixture/cycle-multihit', 'effect_skill_set_multihit_2_3_or_4_by_cycle_state')
  expect(f.cast(f.a, attack).multihitResult).toBe(4)
  f.end()
  expect(f.cast(f.a, attack).multihitResult).toBe(2)
  f.end()
  expect(f.cast(f.a, attack).multihitResult).toBe(3)
})

it('restarts after a reset strike without losing the current round healing', () => {
  const f = fixture()
  f.end()
  const hp = f.owner.currentHp - 50
  f.owner.currentHp = hp
  const reset = f.skill(f.a, 'skill_bogutazhinu')
  f.cast(f.a, reset)
  expect(f.activePhases()).toEqual([f.steadyId])
  f.end()
  expect(f.owner.currentHp).toBe(hp + 20)
  expect(f.activePhases()).toEqual([f.chargedId])
})

it('keeps the pending reset until the next active turn end', () => {
  const f = fixture()
  f.end()
  f.cast(f.a, f.skill(f.a, 'skill_bogutazhinu'))
  const switchTo = (pet: typeof f.owner) =>
    f.battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(new TurnContext(f.battle), f.a, pet)))
  switchTo(f.a.team.find(pet => pet !== f.owner)!)
  f.end()
  switchTo(f.owner)
  expect(f.activePhases()).toEqual([f.steadyId])
  f.end()
  expect(f.activePhases()).toEqual([f.chargedId])
})
