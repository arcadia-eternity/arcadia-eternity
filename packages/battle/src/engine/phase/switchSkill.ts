import {
  BattleMessageType,
  type UseSkillSelection,
  type SwitchPetSelection,
  type SwitchSkillSelection,
} from '@arcadia-eternity/const'
import type { Battle } from '../battle'
import { DetermineSelectionsPhase } from './selection'
import { baseRageAfterSwitch } from './switch'

export type KnockoutAction = SwitchSkillSelection | SwitchPetSelection

export function prepareSwitchSkills(battle: Battle): KnockoutAction[] {
  return [battle.playerA, battle.playerB].flatMap(player => {
    if (battle.victor) return []
    battle.phaseManager.run(new DetermineSelectionsPhase(battle, player))
    const available = player.getAvailableSelection()
    const switches = available.filter(action => action.type === 'switch-pet')
    const ordinary = battle.canCommitTurnSwitch(player)
    const pets = ordinary ? [] : switches.map(action => battle.getPetByID(action.pet))
    if (
      player.activePet.isAlive &&
      (player !== battle.pendingFaintSwitch || available.some(a => a.type === 'do-nothing'))
    ) {
      pets.unshift(player.activePet)
    }
    const switchRage = baseRageAfterSwitch(player.currentRage)
    const skillOptions = pets.flatMap(pet => {
      const rage = pet === player.activePet ? player.currentRage : switchRage
      const options: SwitchSkillSelection[] = pet.skills.map(skill => ({
        type: 'switch-skill',
        player: player.id,
        pet: pet.id,
        skill: skill.id,
        rage,
      }))
      if (!pet.skills.some(skill => skill.rage <= rage)) {
        options.push({ type: 'switch-skill', player: player.id, pet: pet.id, skill: null, rage })
      }
      return options
    })
    return ordinary ? [...skillOptions, ...switches] : skillOptions
  })
}

export function applyLockedSwitchSkills(battle: Battle, plans: KnockoutAction[]): void {
  for (const plan of plans) {
    const player = battle.getPlayerByID(plan.player)
    battle.phaseManager.run(new DetermineSelectionsPhase(battle, player))
    if (battle.victor) return
    if (plan.type === 'switch-pet') {
      if (player.canSelect(plan)) player.selection = plan
      else {
        player.selection = { type: 'do-nothing', player: player.id }
        battle.emitMessage(BattleMessageType.InvalidAction, {
          player: player.id,
          action: plan.type,
          reason: battle.getPetByID(plan.pet).isAlive ? 'invalid_action' : 'dead_pet',
        })
      }
      continue
    }
    const skill = player.activePet.skills.find(skill => skill.id === plan.skill)
    const action: UseSkillSelection | undefined = skill && {
      type: 'use-skill',
      player: player.id,
      skill: skill.id,
      target: skill.target,
    }
    if (action && player.activePet.id === plan.pet && !player.isSelectionDisabled(action)) player.selection = action
    else {
      player.selection = { type: 'do-nothing', player: player.id }
      if (plan.skill)
        battle.emitMessage(BattleMessageType.SkillUseFail, {
          user: plan.pet,
          skill: plan.skill,
          reason: battle.getPetByID(plan.pet).isAlive ? 'disabled' : 'faint',
        })
    }
  }
  battle.lockedSwitchSkills = undefined
}
