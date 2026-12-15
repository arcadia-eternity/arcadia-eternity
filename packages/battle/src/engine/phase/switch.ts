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
    if (!player.team.includes(context.switchInPet) || !context.switchInPet.isAlive) {
      this.battle.emitMessage(BattleMessageType.Error, {
        message: `${context.switchInPet.name} 无法出战！`,
      })
      return
    }

    // If switching to the same pet, do nothing
    if (player.activePet === context.switchInPet) {
      return
    }

    const battle = this.battle
    const oldPet = player.activePet
    context.switchInPet.appeared = true

    // Apply switch out effects
    battle.applyEffects(context, EffectTrigger.OnSwitchOut)
    battle.phaseManager.run(new MarkSwitchOutPhase(context.battle, context, oldPet))

    // Apply switch in effects
    player.activePet = context.switchInPet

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
    const rage = player.currentRage
    const loss = rage - baseRageAfterSwitch(rage)
    if (loss > 0) {
      changeRage(new RageContext(context, player, 'switch', 'reduce', loss))
    }
  }
}
