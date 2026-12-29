import {
  bindSelectionWindow,
  selectionWindow,
  BattlePhase,
  BattleStatus,
  staySkillAction,
  type PlayerSelection,
  type playerId,
} from '@arcadia-eternity/const'
import { ActionWindow } from '../systems/actionWindow'
import type { Battle, BattleActionRecord } from './battle'
import { SynchronousPhase } from './phase/base'
import { executeSelection } from './phase/battleActions'
import { sameSelection, type Player } from './player'
import { chooseAllyAction } from './controller'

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
    for (const player of [battle.playerA, battle.playerB]) {
      player.selection = null
      if (player.doubles) player.doubles.firstSelection = undefined
    }

    battle.timerManager.handlePlayerSelectionChange(battle.playerA.id, false)
    battle.timerManager.handlePlayerSelectionChange(battle.playerB.id, false)
  }

  private allyPending(player: Player): boolean {
    return (
      !!player.doubles?.ally &&
      !player.selection &&
      this.battle.currentPhase === BattlePhase.SelectionPhase &&
      player.selectionPet === player.doubles.ally
    )
  }

  // Front order changes after each attack. Fill the allied slot either before the
  // prompt or immediately after the human's choice, never opening it to input.
  collectAllyAction(player: Player, now = Date.now()) {
    if (!this.allyPending(player)) return
    if (player.battle !== this.battle || !this.active?.window.submit(chooseAllyAction(player)))
      throw new Error('Allied selection rejected')
    if (player.selection) this.battle.timerManager.handlePlayerSelectionChange(player.id, true, now)
  }

  private canChoose(player: Player): boolean {
    const { battle } = this
    if (player.selection || this.allyPending(player)) return false
    if (battle.switchSkillOptions) return true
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
    return bindSelectionWindow(choices, this.windowId)
  }

  /** Both seats see the same key. A partial checkpoint already includes the locked seat in its log. */
  get windowId(): string | undefined {
    const { battle } = this
    if (this.active && !this.active.window.isOpen) return
    if (battle.status !== BattleStatus.OnBattle) return
    if (battle.currentPhase !== BattlePhase.SelectionPhase && battle.currentPhase !== BattlePhase.SwitchPhase) return
    const committed = [battle.playerA, battle.playerB].reduce(
      (count, player) => count + Number(!!player.selection) + Number(!!player.doubles?.firstSelection),
      0,
    )
    return `${battle.currentTurn}/${battle.currentPhase}/${this.log.length - committed}`
  }

  canExecute(selection: PlayerSelection, expectedWindow?: string): boolean {
    return this.resolve(selection, expectedWindow) !== undefined
  }

  submit(selection: PlayerSelection, expectedWindow?: string): boolean {
    const { battle } = this
    battle.assertRunning()
    const now = Date.now()
    if (!battle.timerManager.settleDeadlines(now, selection.player)) return false
    const choice = this.resolve(selection, expectedWindow)
    if (!choice) return false
    // A restored checkpoint accepts input immediately, even before the async phase resumes its wait.
    const decision =
      this.active ??
      this.open(battle.currentPhase === BattlePhase.SwitchPhase ? battle.switchDecisionPlayers() : undefined)
    const accepted = decision.window.submit(choice)
    if (accepted && choice.type !== 'surrender') {
      const player = battle.getPlayerByID(choice.player)
      if (player.selection) battle.timerManager.handlePlayerSelectionChange(choice.player, true, now)
      else if (player.doubles?.ally) this.collectAllyAction(player, now)
    }
    return accepted
  }

  private resolve(selection: PlayerSelection, expectedWindow?: string): PlayerSelection | undefined {
    const { battle } = this
    const window = this.windowId
    expectedWindow ??= selectionWindow(selection)
    if (!window || (expectedWindow !== undefined && expectedWindow !== window)) return
    if (battle.phaseManager.getCurrentPhase() instanceof SynchronousPhase) return
    const player = [battle.playerA, battle.playerB].find(p => p.id === selection.player)
    if (!player) return
    if (selection.type === 'surrender') {
      if (battle.currentPhase !== BattlePhase.SwitchPhase && !player.canSelect(selection)) return
      return { type: 'surrender', player: player.id }
    }
    if (!this.canChoose(player)) return
    if (battle.switchSkillOptions && selection.type === 'use-skill') {
      return battle.switchSkillOptions.find(option => {
        if (option.type !== 'switch-skill' || option.player !== player.id) return false
        const direct = staySkillAction(option, player.activePet)
        return direct && sameSelection(direct, selection)
      })
    }
    // Commit the canonical option, never caller-supplied previews or extra properties.
    return player.getAvailableSelection().find(option => sameSelection(option, selection))
  }

  private accept(choice: PlayerSelection): boolean {
    const player = this.battle.getPlayerByID(choice.player)
    // A surrender emits BattleEnd synchronously; listeners must already see the input.
    if (choice.type === 'surrender') this.recordSelection(choice)
    // Team actions lock the seat immediately. Otherwise collect both slots in front-to-rear order.
    if (
      player.doubles &&
      !player.doubles.firstSelection &&
      player.decisionPets.length === 2 &&
      choice.type !== 'action' &&
      choice.type !== 'surrender'
    )
      player.doubles.firstSelection = { ...choice }
    else executeSelection(player, choice)
    if (choice.type !== 'surrender') this.recordSelection(choice)
    return true
  }

  replaceControllerSelection(player: Player, choice: PlayerSelection): boolean {
    this.battle.assertRunning()
    if (
      player.doubles ||
      !player.controller ||
      player.battle !== this.battle ||
      !player.selection ||
      !this.windowId ||
      this.battle.switchSkillOptions ||
      choice.type === 'surrender' ||
      choice.type === 'team-selection'
    )
      return false
    const offered = player.getAvailableSelection().find(option => sameSelection(option, choice))
    const record = this.log.findLast(entry => entry.selection.player === player.id)
    if (
      !offered ||
      !record ||
      record.turn !== this.battle.currentTurn ||
      record.phase !== this.battle.currentPhase ||
      !sameSelection(player.selection, record.selection)
    )
      return false
    executeSelection(player, offered)
    record.selection = { ...offered }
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
