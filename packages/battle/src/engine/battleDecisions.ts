import {
  BattlePhase,
  BattleStatus,
  staySkillAction,
  type PlayerSelection,
  type SwitchSkillSelection,
  type playerId,
} from '@arcadia-eternity/const'
import { ActionWindow } from '../systems/actionWindow'
import type { Battle, BattleActionRecord } from './battle'
import { SynchronousPhase } from './phase/base'
import { executeSelection } from './phase/battleActions'
import { sameSelection, type Player } from './player'

interface Decision {
  window: ActionWindow<PlayerSelection>
  /** Only replacement prompts have a specific subset of seats to wait for. */
  switches?: readonly Player[]
  ready: boolean
}

/** Runtime only. Selections and the accepted input log remain part of the Battle snapshot. */
export class BattleDecisions {
  private active?: Decision
  private ready?: PromiseWithResolvers<void>

  constructor(
    private readonly battle: Battle,
    private readonly log: BattleActionRecord[],
  ) {}

  private open(switches?: readonly Player[]): Decision {
    const { battle } = this
    const window = new ActionWindow<PlayerSelection>(
      choice => this.accept(choice),
      () =>
        switches ? this.switchSelectionsReady(switches) : !!battle.playerA.selection && !!battle.playerB.selection,
    )
    this.active = { window, switches, ready: false }
    return this.active
  }

  wait(switches?: readonly Player[], prompt?: () => void) {
    this.battle.assertRunning()
    const decision = this.active?.window.isOpen ? this.active : this.open(switches)
    if (!this.matches(switches)) throw new Error('Another decision is already active')
    const { window } = decision
    if (decision.ready && !prompt) return window.done
    try {
      // Controllers and prompt listeners can submit synchronously. Only publish a settled wait to snapshot hosts.
      prompt?.()
      if (window.isOpen && this.battle.isBattleEnded()) window.close()
      if (window.isOpen) {
        decision.ready = true
        this.signalReady()
      }
      return window.done
    } catch (error) {
      window.close()
      throw error
    }
  }

  private matches(players?: readonly Player[]) {
    const expected = this.active?.switches
    if (!expected || !players) return expected === players
    return expected.length === players.length && expected.every((player, index) => player === players[index])
  }

  isWaiting(players?: readonly Player[]) {
    return !!this.active?.ready && this.active.window.isOpen && this.matches(players)
  }

  waitForInputReady() {
    this.battle.assertRunning()
    if ((this.active?.ready && this.active.window.isOpen) || this.battle.isBattleEnded()) return Promise.resolve()
    return (this.ready ??= Promise.withResolvers<void>()).promise
  }

  private signalReady() {
    this.ready?.resolve()
    this.ready = undefined
  }

  close() {
    this.active?.window.close()
    this.signalReady()
  }

  private switchSelectionsReady(players: readonly Player[]): boolean {
    const { battle } = this
    return players.every(player => {
      const type = player.selection?.type
      if (battle.switchSkillOptions) return type === 'switch-skill' || type === 'switch-pet'
      return type === 'switch-pet' || (player === battle.pendingFaintSwitch && type === 'do-nothing')
    })
  }

  clearSelections() {
    const { battle } = this
    battle.playerA.selection = null
    battle.playerB.selection = null

    battle.timerManager.handlePlayerSelectionChange(battle.playerA.id, false)
    battle.timerManager.handlePlayerSelectionChange(battle.playerB.id, false)
  }

  private canChoose(player: Player): boolean {
    const { battle } = this
    if (battle.switchSkillOptions) return !player.selection
    return (
      !battle.simultaneousSwitchSkills || battle.currentPhase !== BattlePhase.SwitchPhase || !!battle.lockedSwitchSkills
    )
  }

  options(playerId: playerId): PlayerSelection[] {
    const { battle } = this
    if (this.active && !this.active.window.isOpen) return []
    const player = [battle.playerA, battle.playerB].find(p => p.id === playerId)
    if (!player || !this.canChoose(player)) return []
    const choices = player.getAvailableSelection()
    // An empty list still means the host has no decision to collect from this seat.
    if (battle.currentPhase === BattlePhase.SwitchPhase && choices.length)
      choices.push({ type: 'surrender', player: playerId })
    return choices
  }

  submit(selection: PlayerSelection): boolean {
    const { battle } = this
    battle.assertRunning()
    // Effects may emit messages before a prompt is ready.
    if (battle.phaseManager.getCurrentPhase() instanceof SynchronousPhase) return false
    if (battle.status !== BattleStatus.OnBattle) return false
    if (battle.currentPhase !== BattlePhase.SelectionPhase && battle.currentPhase !== BattlePhase.SwitchPhase)
      return false
    // A restored checkpoint accepts input immediately, even before the async phase resumes its wait.
    const decision =
      this.active ??
      this.open(battle.currentPhase === BattlePhase.SwitchPhase ? battle.switchDecisionPlayers() : undefined)
    const accepted = decision.window.submit(selection)
    if (accepted && selection.type !== 'surrender')
      battle.timerManager.handlePlayerSelectionChange(selection.player, true)
    return accepted
  }

  private accept(selection: PlayerSelection): boolean {
    const { battle } = this
    const player = [battle.playerA, battle.playerB].find(p => p.id === selection.player)
    if (!player) return false
    // Surrender ends the battle even when this player has already committed a switch or has no switch to make.
    if (selection.type === 'surrender') {
      if (battle.currentPhase !== BattlePhase.SwitchPhase && !player.canSelect(selection)) return false
      this.recordSelection(selection)
      executeSelection(player, selection)
      return true
    }
    if (!this.canChoose(player)) return false
    if (battle.switchSkillOptions && (selection.type === 'switch-skill' || selection.type === 'use-skill')) {
      const { skill } = selection
      const pet = selection.type === 'switch-skill' ? selection.pet : player.activePet.id
      const option = battle.switchSkillOptions.find(
        (s): s is SwitchSkillSelection =>
          s.type === 'switch-skill' && s.player === player.id && s.pet === pet && s.skill === skill,
      )
      if (!option) return false
      if (selection.type === 'use-skill') {
        const direct = staySkillAction(option, player.activePet)
        if (!direct || selection.target !== direct.target) return false
      }
      selection = option
    } else if (selection.type === 'action') {
      // Commit only the offered identity. Extra properties from a caller never reach the phase or log.
      const requested = selection
      const offered = player.getAvailableSelection().find(option => sameSelection(option, requested))
      if (!offered) return false
      selection = offered
    } else if (!player.canSelect(selection)) return false
    executeSelection(player, selection)
    this.recordSelection(selection)
    return true
  }

  private recordSelection(selection: PlayerSelection) {
    const { battle } = this
    this.log.push({
      sequence: this.log.length,
      turn: battle.currentTurn,
      phase: battle.currentPhase,
      selection: JSON.parse(JSON.stringify(selection)) as PlayerSelection,
    })
  }
}
