import { BattleMessageType, EffectTrigger } from '@arcadia-eternity/const'
import { ContextPhase, InteractivePhase } from './base'
import { Context, DetermineSelectionsContext } from '../context'
import type { Battle } from '../battle'
import type { Player } from '../player'
import { collectDecisions } from '../controller'

export class DetermineSelectionsPhase extends ContextPhase<DetermineSelectionsContext> {
  constructor(battle: Battle, player: Player) {
    super(new DetermineSelectionsContext(battle, player, player.getSelectionCandidates()))
  }

  protected executeOperation(): void {
    this.battle.applyEffects(this.event, EffectTrigger.OnDetermineSelections)
    this.event.player.setDisabledSelections(this.event.disabledOptions)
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
        this.battle.phaseManager.run(new DetermineSelectionsPhase(this.battle, player))
        if (this.battle.victor) return
      }

      this.battle.timerManager.startNewTurn([this.battle.playerA.id, this.battle.playerB.id])
      collectDecisions([this.battle.playerA, this.battle.playerB])

      // Emit turn action message
      this.battle.emitMessage(BattleMessageType.TurnAction, {
        player: [this.battle.playerA.id, this.battle.playerB.id],
      })
    } else {
      this.battle.timerManager.activateRestoredState()
    }
    // Wait for both players to make selections
    await this.battle.waitForBothPlayersReady()
    this.battle.timerManager.finishDecisionPhase()
  }
}
