import { removeMark } from './RemoveMarkPhase'
import { EffectTrigger } from '@arcadia-eternity/const'
import type { Battle } from '../battle'
import { RemoveMarkContext, type SwitchPetContext } from '../context'
import type { Pet } from '../pet'
import { SynchronousPhase } from './base'
import { transferMarks } from './MarkTransferPhase'
import { isMarkBeingRemoved } from '../markClock'
import { markSwitchConfig } from '../eventModifiers'

export class MarkSwitchOutPhase extends SynchronousPhase<SwitchPetContext> {
  constructor(
    battle: Battle,
    switchContext: SwitchPetContext,
    private readonly pet: Pet,
    id?: string,
  ) {
    super(battle, id)
    this._context = switchContext
  }

  protected createContext(): SwitchPetContext {
    return this._context!
  }

  protected executeOperation(): void {
    const context = this._context!
    const pet = this.pet
    const battle = this.battle

    if (pet.marks.length) battle.applyEffects(context, EffectTrigger.OnOwnerSwitchOut, ...pet.marks)
    // A hook may remove, transfer, or add other marks during this traversal.
    for (const mark of [...pet.marks]) {
      if (isMarkBeingRemoved(mark) || !pet.marks.includes(mark)) continue
      const config = markSwitchConfig(battle, mark)
      if (config.transferOnSwitch && context.switchInPet) {
        transferMarks(context, context.switchInPet, mark)
      } else if (!config.keepOnSwitchOut) {
        removeMark(new RemoveMarkContext(context, mark))
        const index = pet.marks.indexOf(mark)
        if (index !== -1) pet.marks.splice(index, 1)
      }
    }
  }
}
