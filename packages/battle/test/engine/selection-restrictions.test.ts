import { expect, it } from 'vitest'
import { BaseMark, BattlePhase, DetermineSelectionsPhase, type baseMarkId } from '@arcadia-eternity/battle/engine'
import { LocalBattleSystem } from '@arcadia-eternity/battle/host'
import { SelectionRestrictionEffects } from '../../../../packs/base/src/effects/selection-restrictions.effect'
import { createPetBattle, officialMark, petBattle, restorePetBattle, snapshotPetBattle } from './original-pet-battle'
import { engineEffect } from './scenario'

it('rejects restricted and foreign actions at submission without replacing an accepted choice', async () => {
  const member = { species: 'pet_dilan', skills: ['skill_paida', 'skill_jianying'] }
  const { battle, owner, opponent } = createPetBattle(
    member.species,
    member.skills,
    undefined,
    undefined,
    [member],
    [member, member],
  )
  for (const id of ['mark_chenmo', 'mark_shufu', 'mark_ability_caiying']) {
    const mark = officialMark(id).createInstance()
    mark.setOwner(owner.activePet, battle.emitter)
    owner.activePet.marks.push(mark)
  }
  const system = new LocalBattleSystem(battle, { snapshot: snapshotPetBattle, restore: restorePetBattle })
  try {
    await system.ready()
    const [attack, status] = owner.getAvailableSkills()
    await system.submitAction(attack)
    for (const invalid of [
      status,
      owner.getAvailableSwitch()[0],
      opponent.getAvailableSwitch()[0],
      {
        ...opponent.getAvailableSkills()[0],
        player: owner.id,
      },
    ]) {
      await expect(system.submitAction(invalid)).rejects.toThrow('Invalid native battle selection')
    }
    expect(owner.selection).toEqual(attack)
    expect(opponent.selection).toBeNull()
    expect(battle.getActionLog().map(entry => entry.selection)).toEqual([attack])
    await system.submitAction(opponent.getAvailableSkills()[0])
  } finally {
    await system.cleanup()
  }
})

function fixture() {
  const member = { species: 'pet_dilan', skills: ['skill_paida', 'skill_jianying'] }
  const { battle, owner, opponent } = petBattle(
    member.species,
    member.skills,
    undefined,
    undefined,
    [member],
    [member, member, member],
  )
  function prepare() {
    for (const player of [owner, opponent]) battle.phaseManager.run(new DetermineSelectionsPhase(battle, player))
  }
  function attach(mark: BaseMark) {
    const instance = mark.createInstance()
    instance.setOwner(owner.activePet, battle.emitter)
    owner.activePet.marks.push(instance)
    return instance
  }
  return { battle, owner, opponent, prepare, attach }
}

it('silence and a named skill restriction disable different choices on the marked pet', () => {
  const { battle, owner, opponent, prepare, attach } = fixture()
  const [attack, status] = owner.getAvailableSkills()
  const silence = attach(officialMark('mark_chenmo'))
  prepare()
  expect(battle.setSelection(status)).toBe(false)
  expect(owner.canSelect(attack)).toBe(true)
  expect(opponent.getAvailableSelection()).toEqual(opponent.getSelectionCandidates())

  silence.isActive = false
  const effects = SelectionRestrictionEffects.build()
  attach(
    new BaseMark('fixture/block-paida' as baseMarkId, [engineEffect(effects.effect_mark_disable_skill_by_base_id)]),
  )
  prepare()
  expect(owner.canSelect(status)).toBe(true)
  expect(battle.setSelection(attack)).toBe(false)
})

it('binding traps the holder and shadow tag traps the opponent only while its holder is active', () => {
  const { battle, owner, opponent, prepare, attach } = fixture()
  const bound = attach(officialMark('mark_shufu'))
  const ownerSwitch = owner.getAvailableSwitch()[0]
  const opponentSwitch = opponent.getAvailableSwitch()[0]
  prepare()
  expect(owner.canSelect(ownerSwitch)).toBe(false)
  expect(opponent.canSelect(opponentSwitch)).toBe(true)

  bound.isActive = false
  attach(officialMark('mark_ability_caiying'))
  prepare()
  expect(owner.canSelect(ownerSwitch)).toBe(true)
  expect(opponent.canSelect(opponentSwitch)).toBe(false)
  owner.activePet = owner.team[1]
  prepare()
  expect(opponent.canSelect(opponentSwitch)).toBe(true)

  owner.activePet = owner.team[0]
  opponent.activePet.isAlive = false
  battle.currentPhase = BattlePhase.SwitchPhase
  battle.pendingForcedSwitches = [opponent]
  prepare()
  expect(opponent.getAvailableSelection()).toEqual(opponent.getAvailableSwitch())
  expect(opponent.getAvailableSelection()).toHaveLength(2)
})
