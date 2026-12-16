import { generatedSkillNumericReferences } from '../../../../packs/base/src/effects/shared/skills/skill-numeric-references.effect'
import {
  AttackTargetOpinion,
  BaseMark,
  BaseSkill,
  BattleStartPhase,
  Category,
  Element,
  EffectTrigger,
  SkillPhase,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
  UseSkillContext,
  executeTurnOperation,
  setGlobalLogger,
  type Battle,
  type baseMarkId,
  type baseSkillId,
} from '@arcadia-eternity/battle/engine'
import { afterEach, beforeAll, expect, it } from 'vitest'
import { InitiativeWindowEffects } from '../../../../packs/base/src/effects/groups/niao/initiative-window.effect'
import { engineEffect, installEffectParameters, makeScenario } from './scenario'

const battles: Battle[] = []
beforeAll(() => setGlobalLogger({ debug() {}, info() {}, warn() {}, error() {} }))
afterEach(async () => {
  for (const battle of battles.splice(0)) await battle.cleanup()
})

function scenario() {
  const windowId = 'mark_linghunchuqiao'
  const ability = new BaseMark('fixture/window-tradeoff' as baseMarkId, [])
  const window = new BaseMark(windowId as baseMarkId, [], {
    ...ability.config,
    duration: 5,
    persistent: false,
    destroyable: true,
  })
  const marks = new Map<string, BaseMark>([[window.id, window]])
  for (const id of ['mark_xukongdun', 'mark_guibu', 'mark_xuwu', 'mark_hunluan']) {
    const mark = new BaseMark(id as baseMarkId, [])
    marks.set(id, mark)
  }
  const entry = new BaseMark('mark_guhuo' as baseMarkId, [], {
    ...ability.config,
    duration: -1,
    keepOnSwitchOut: true,
    transferOnSwitch: true,
  })
  marks.set(entry.id, entry)
  const effects = InitiativeWindowEffects.build({ marks })
  entry.effects.push(engineEffect(effects.effect_mark_deal_100_damage_on_owner_switch_in_and_consume))
  ability.effects.push(
    engineEffect(effects.effect_ability_heal_quarter_or_lower_spa_and_spe_on_initiative_window_expiry),
  )
  window.effects.push(engineEffect(generatedSkillNumericReferences.effect_skill_priority_plus_1))
  const skill = new BaseSkill(
    'fixture/apply-window' as baseSkillId,
    Category.Status,
    Element.Normal,
    0,
    100,
    0,
    0,
    AttackTargetOpinion.self,
    1,
    true,
    false,
    false,
    undefined,
    [],
    [engineEffect(effects.effect_skill_add_mark_self_initiative_window)],
  )
  const { battle, a, b } = makeScenario(282, undefined, false, ability, undefined, undefined, skill)
  installEffectParameters(battle.configSystem, effects)
  battles.push(battle)
  expect(battle.phaseManager.run(new BattleStartPhase(battle)).success).toBe(true)

  function probePriority() {
    const pet = a.activePet
    const context = new UseSkillContext(new TurnContext(battle), a, pet, AttackTargetOpinion.self, pet.skills[0])
    battle.applyEffects(context, EffectTrigger.BeforeSort)
    return context.priority
  }

  function cast() {
    const pet = a.activePet
    const context = new UseSkillContext(new TurnContext(battle), a, pet, AttackTargetOpinion.self, pet.skills[0])
    expect(battle.phaseManager.run(new SkillPhase(context)).success).toBe(true)
  }

  function waitRound() {
    for (const player of [a, b]) player.selection = { player: player.id, type: 'do-nothing' }
    executeTurnOperation(new TurnContext(battle), battle)
  }

  return { a, b, battle, cast, effects, entry, probePriority, waitRound, windowId }
}

it.each([true, false])('resolves the five-round initiative tradeoff below the threshold: %s', belowThreshold => {
  const { a, b, cast, probePriority, waitRound, windowId } = scenario()
  const holder = a.activePet
  holder.currentHp = Math.floor(holder.stat.maxHp / 2)
  const initial = holder.currentHp
  const threshold = Math.ceil((b.activePet.stat.maxHp * 17) / 100)
  b.activePet.currentHp = belowThreshold ? threshold - 1 : threshold
  expect(probePriority()).toBe(0)
  cast()
  expect(probePriority()).toBe(1)
  expect(holder.marks.some(mark => mark.baseId === windowId)).toBe(true)
  for (let round = 0; round < 4; round++) waitRound()
  expect(holder.currentHp).toBe(initial)
  expect(holder.marks.some(mark => mark.baseId === windowId)).toBe(true)
  waitRound()
  expect(probePriority()).toBe(0)
  expect(holder.marks.some(mark => mark.baseId === windowId)).toBe(false)
  expect(holder.currentHp).toBe(initial + (belowThreshold ? Math.floor(holder.stat.maxHp / 4) : 0))
  for (const stat of ['spa', 'spe']) {
    expect(holder.marks.find(mark => mark.baseId === `stat_stage_${stat}_down`)?.stack).toBe(
      belowThreshold ? undefined : 1,
    )
  }
})

it('charges the incoming opponent exactly 100 HP once after a marked outgoing fighter leaves', () => {
  const { a, b, battle, effects, entry } = scenario()
  const outgoing = a.activePet
  const incoming = a.team[1]
  const initial = incoming.currentHp
  const skill = b.activePet.skills[0]
  skill.effects.push(engineEffect(effects.effect_skill_add_mark_target_next_entry_damage_100))
  b.currentRage = b.maxRage
  const turn = new TurnContext(battle)
  const cast = new UseSkillContext(turn, b, b.activePet, AttackTargetOpinion.opponent, skill)
  expect(battle.phaseManager.run(new SkillPhase(cast)).success).toBe(true)
  expect(outgoing.marks.some(mark => mark.baseId === entry.id)).toBe(true)
  expect(incoming.currentHp).toBe(initial)
  for (const pet of [incoming, outgoing, incoming]) {
    expect(battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(turn, a, pet))).success).toBe(true)
    expect(pet.marks.some(mark => mark.baseId === entry.id)).toBe(false)
    expect(incoming.currentHp).toBe(initial - 100)
  }
})
