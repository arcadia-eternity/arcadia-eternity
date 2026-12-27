import { canSwitchOut, completeSeparation } from '../fusion'
import { changeRage } from './rage'
import { EffectTrigger, BattleMessageType } from '@arcadia-eternity/const'
import { ContextPhase } from './base'
import { SwitchPetContext, TurnContext, RageContext } from '../context'
import { MarkSwitchOutPhase } from './MarkSwitchOutPhase'

export function baseRageAfterSwitch(rage: number): number {
  return Number((BigInt(rage) * 4n) / 5n)
}

export class SwitchPetPhase extends ContextPhase<SwitchPetContext> {
  protected executeOperation(): void {
    const context = this.event
    if (context.parent instanceof TurnContext) context.parent.appledContexts.push(context)

    const player = context.origin

    // Check if new pet is available
    const oldPet = context.switchOutPet ?? player.activePet
    if (!canSwitchOut(oldPet) || (oldPet === player.doubles?.ally && oldPet.isAlive)) return
    if (
      !player.team.includes(context.switchInPet) ||
      !context.switchInPet.isAlive ||
      !player.fieldPets.includes(oldPet)
    ) {
      this.battle.emitMessage(BattleMessageType.Error, {
        message: `${context.switchInPet.name} 无法出战！`,
      })
      return
    }

    // Neither occupied slot is a valid replacement.
    if (player.fieldPets.includes(context.switchInPet)) {
      return
    }

    const battle = this.battle
    context.switchInPet.appeared = true

    // Apply switch out effects
    battle.applyEffects(context, EffectTrigger.OnSwitchOut)
    battle.phaseManager.run(new MarkSwitchOutPhase(context.battle, context, oldPet))

    // Apply switch in effects
    const field = oldPet.fusionData?.field
    if (field && (context.pendingSeparation || oldPet.isAlive)) {
      completeSeparation(context.pendingSeparation ?? { joined: oldPet, options: {} }, context.switchInPet)
      delete context.pendingSeparation
    } else if (player.doubles) {
      const slots = player.doubles.slots
      slots[field?.primary ?? slots.indexOf(oldPet)] = context.switchInPet
      // After a KO the remaining position can be filled in the next replacement window.
      if (field) delete oldPet.fusionData!.field
    }
    if (player.activePet === oldPet) player.activePet = context.switchInPet

    if (context.pendingSeparation) {
      completeSeparation(context.pendingSeparation)
      delete context.pendingSeparation
    }

    // Emit switch message
    battle.emitMessage(BattleMessageType.PetSwitch, {
      player: player.id,
      fromPet: oldPet.id,
      toPet: context.switchInPet.id,
      currentHp: context.switchInPet.currentHp,
    })

    battle.applyEffects(context, EffectTrigger.OnSwitchIn)
    if (context.switchInPet.marks.length)
      battle.applyEffects(context, EffectTrigger.OnOwnerSwitchIn, ...context.switchInPet.marks)

    // Reduce rage to 80% after switching
    const rage = context.switchInPet.currentRage
    const loss = rage - baseRageAfterSwitch(rage)
    if (loss > 0) {
      changeRage(new RageContext(context, context.switchInPet, 'switch', 'reduce', loss))
    }
  }
}
