import { BattleMessageType, EffectTrigger } from '@arcadia-eternity/const'
import { ContextPhase, InteractivePhase } from './base'
import { Context, DetermineSelectionsContext } from '../context'
import type { Battle } from '../battle'
import type { Player } from '../player'
import { collectDecisions } from '../controller'

export class DetermineSelectionsPhase extends ContextPhase<DetermineSelectionsContext> {
  constructor(battle: Battle, player: Player, pet = player.activePet) {
    super(new DetermineSelectionsContext(battle, player, player.getSelectionCandidates(pet), pet))
  }

  protected executeOperation(): void {
    const reservations = this.event.player.doubles?.fusionPartners
    if (reservations) for (const skill of this.event.pet.skills) reservations.delete(skill.id)
    this.battle.applyEffects(this.event, EffectTrigger.OnDetermineSelections)
    this.event.player.setDisabledSelections(this.event.disabledOptions, this.event.pet)
  }
}

/**
 * SelectionContext for player selection phase
 */
export class SelectionContext extends Context {
  readonly type = 'selection'
  public readonly battle: Battle

  constructor(battle: Battle) {
    super(null)
    this.battle = battle
  }
}

/**
 * SelectionPhase handles player selection operations
 * This is an interactive phase that waits for player input
 */
export class SelectionPhase extends InteractivePhase<SelectionContext> {
  constructor(
    battle: Battle,
    id?: string,
    private readonly restored = false,
  ) {
    super(battle, id)
  }

  protected createContext(): SelectionContext {
    return new SelectionContext(this.battle)
  }

  protected async executeOperation(): Promise<void> {
    if (!this.restored) {
      // Clear previous selections
      this.battle.clearSelections()
      for (const player of [this.battle.playerA, this.battle.playerB]) {
        player.doubles?.fusionPartners?.clear()
        for (const pet of player.activePets) {
          this.battle.phaseManager.run(new DetermineSelectionsPhase(this.battle, player, pet))
          if (this.battle.victor) return
        }
      }
    }

    await this.battle.waitForBothPlayersReady(() => {
      if (this.restored) return this.battle.timerManager.activateRestoredState()
      const players = [this.battle.playerA, this.battle.playerB]
      const seats = players.map(player => player.id)
      this.battle.timerManager.startNewTurn(seats)
      if (this.battle.isBattleEnded()) return
      collectDecisions(players)
      if (this.battle.isBattleEnded()) return
      this.battle.emitMessage(BattleMessageType.TurnAction, { player: seats })
    })
    this.battle.timerManager.finishDecisionPhase()
  }
}
