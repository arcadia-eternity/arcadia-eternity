import {
  BattleMessageType,
  resolveTeamSelectionConfig,
  BattlePhase,
  BattleStatus,
  type BattleTeamSelection,
  type PlayerSelection,
  type TeamSelectionConfig,
  type playerId,
  type petId,
} from '@arcadia-eternity/const'
import type { Battle } from '../engine/battle'
import { pendingOpening } from '../engine/opening'
import type { Player } from '../engine/player'
import { ActionWindow } from '../systems/actionWindow'

export interface NativeTeamSelectionOptions {
  enabled: boolean
  config?: Partial<TeamSelectionConfig>
}

interface SavedTeamChoice extends BattleTeamSelection {
  player: playerId
}
export interface NativeTeamSelectionSnapshot {
  version: 1
  state: 'idle' | 'waiting'
  timedOut: boolean
  config: Required<TeamSelectionConfig>
  choices: SavedTeamChoice[]
}

function objectWithKeys(value: unknown, keys: string[]): value is Record<string, unknown> {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every(key => Object.hasOwn(value, key))
  )
}

/** Pre-battle input flow. Combat effects and turns still run on the existing Battle. */
export class NativeTeamSelection {
  private readonly config: Required<TeamSelectionConfig>
  private readonly choices = new Map<playerId, BattleTeamSelection>()
  private readonly window: ActionWindow<PlayerSelection>
  private stage: 'idle' | 'restored' | 'running' = 'idle'
  private timedOut = false

  constructor(
    private readonly battle: Battle,
    config: Partial<TeamSelectionConfig> = {},
  ) {
    this.config = resolveTeamSelectionConfig(config)
    const c = this.config
    if (
      !['TEAM_SELECTION', 'FULL_TEAM', 'VIEW_ONLY'].includes(c.mode) ||
      !['FULL', 'BASIC', 'HIDDEN'].includes(c.teamInfoVisibility) ||
      typeof c.allowStarterSelection !== 'boolean' ||
      typeof c.showOpponentTeam !== 'boolean' ||
      !Number.isInteger(c.minTeamSize) ||
      !Number.isInteger(c.maxTeamSize) ||
      c.minTeamSize < 1 ||
      c.maxTeamSize > 6 ||
      c.minTeamSize > c.maxTeamSize ||
      !Number.isFinite(c.timeLimit) ||
      c.timeLimit < 0 ||
      (c.mode === 'TEAM_SELECTION' && this.players.some(player => player.team.length < c.minTeamSize))
    )
      throw new Error('Invalid native team selection configuration')
    this.window = new ActionWindow<PlayerSelection>(
      selection => this.accept(selection),
      () => this.players.every(player => this.choices.has(player.id)),
    )
  }

  private get players(): Player[] {
    return [this.battle.playerA, this.battle.playerB]
  }
  get active(): boolean {
    return this.stage !== 'idle' && this.window.isOpen
  }
  get pending(): boolean {
    return this.window.isOpen
  }

  snapshot(): NativeTeamSelectionSnapshot {
    if (!this.pending) throw new Error('Team selection is no longer pending')
    if (this.timedOut && (!this.active || !this.choices.size))
      throw new Error('Team selection timeout is not at a settled input boundary')
    if (this.active)
      this.battle.timerManager.assertTeamSelectionSnapshotSafe([...this.choices.keys()], this.config.timeLimit)
    else this.battle.timerManager.assertInitialSnapshotSafe()
    return {
      version: 1,
      state: this.active ? 'waiting' : 'idle',
      timedOut: this.timedOut,
      config: { ...this.config },
      choices: [...this.choices].map(([player, choice]) => ({ player, ...structuredClone(choice) })),
    }
  }

  /** Validate against the hydrated roster and clocks without starting intervals or emitting messages. */
  static restore(battle: Battle, input: unknown): NativeTeamSelection {
    const configKeys = [
      'mode',
      'minTeamSize',
      'maxTeamSize',
      'allowStarterSelection',
      'showOpponentTeam',
      'teamInfoVisibility',
      'timeLimit',
    ]
    if (
      !objectWithKeys(input, ['version', 'state', 'timedOut', 'config', 'choices']) ||
      input.version !== 1 ||
      typeof input.timedOut !== 'boolean' ||
      !['idle', 'waiting'].includes(input.state as string) ||
      !objectWithKeys(input.config, configKeys) ||
      typeof input.config.mode !== 'string' ||
      typeof input.config.teamInfoVisibility !== 'string' ||
      typeof input.config.minTeamSize !== 'number' ||
      typeof input.config.maxTeamSize !== 'number' ||
      typeof input.config.timeLimit !== 'number' ||
      typeof input.config.allowStarterSelection !== 'boolean' ||
      typeof input.config.showOpponentTeam !== 'boolean' ||
      !Array.isArray(input.choices) ||
      input.choices.length > 1
    )
      throw new Error('Invalid native team selection snapshot')
    const selection = new NativeTeamSelection(battle, input.config as unknown as Required<TeamSelectionConfig>)
    if (
      battle.status !== BattleStatus.Unstarted ||
      battle.currentPhase !==
        (input.state === 'waiting' ? BattlePhase.TeamSelectionPhase : BattlePhase.SelectionPhase) ||
      (input.state === 'idle' && input.choices.length) ||
      (input.state === 'waiting' && selection.config.mode === 'VIEW_ONLY')
    )
      throw new Error('Invalid native team selection snapshot boundary')
    for (const saved of input.choices) {
      if (
        !objectWithKeys(saved, ['player', 'selectedPets', 'starterPetId']) ||
        typeof saved.player !== 'string' ||
        !Array.isArray(saved.selectedPets) ||
        saved.selectedPets.some(id => typeof id !== 'string') ||
        new Set(saved.selectedPets).size !== saved.selectedPets.length ||
        typeof saved.starterPetId !== 'string'
      )
        throw new Error('Invalid native team selection choice')
      const player = selection.players.find(player => player.id === saved.player)
      if (!player) throw new Error('Invalid native team selection player')
      const selectedPets = saved.selectedPets as petId[],
        starterPetId = saved.starterPetId as petId
      const normalized = selection.validateChoice(player, {
        type: 'team-selection',
        player: player.id,
        selectedPets,
        starterPetId,
      })
      if (
        !normalized ||
        normalized.starterPetId !== saved.starterPetId ||
        normalized.selectedPets.length !== saved.selectedPets.length ||
        normalized.selectedPets.some((id, index) => id !== selectedPets[index])
      )
        throw new Error('Noncanonical native team selection choice')
      selection.choices.set(player.id, normalized)
    }
    if (input.state === 'waiting') selection.stage = 'restored'
    selection.timedOut = input.timedOut
    selection.snapshot()
    return selection
  }

  run(): Promise<void> {
    if (this.stage === 'running') throw new Error('Native team selection has already started')
    const restored = this.stage === 'restored'
    this.stage = 'running'
    // A restored prompt can receive its last choice before the host calls ready().
    if (!this.window.isOpen) return this.window.done
    this.battle.currentPhase = BattlePhase.TeamSelectionPhase
    if (this.config.mode !== 'VIEW_ONLY') {
      const onTimeout = (id: playerId) => {
        if (!this.active) return '选队已结束'
        if (!this.timedOut) {
          this.timedOut = true
          this.battle.emitter.emit('teamSelectionTimeout', { timestamp: Date.now() })
        }
        if (!this.active || this.choices.has(id)) return '选队已结束'
        this.submit({ type: 'team-selection', player: id, ...this.defaultChoice(this.battle.getPlayerByID(id)) })
        return '自动选择队伍'
      }
      if (restored) this.battle.timerManager.resumeTeamSelectionPhase(onTimeout)
      else
        this.battle.timerManager.startTeamSelectionPhase(
          this.players.map(player => player.id),
          this.config.timeLimit,
          onTimeout,
        )
    }
    const teamInfo = (player: Player) =>
      this.config.teamInfoVisibility === 'HIDDEN'
        ? null
        : {
            playerId: player.id,
            playerName: player.name,
            teamSize: player.team.length,
            pets: player.toMessage(undefined, this.config.teamInfoVisibility === 'FULL').team!,
          }
    if (!restored)
      this.battle.emitMessage(BattleMessageType.TeamSelectionStart, {
        config: { ...this.config },
        playerATeam: teamInfo(this.battle.playerA),
        playerBTeam: teamInfo(this.battle.playerB),
      })
    if (!this.active) return this.window.done
    if (this.config.mode === 'VIEW_ONLY') {
      for (const player of this.players) this.choices.set(player.id, this.defaultChoice(player))
      this.window.close()
      this.finish()
    } else {
      for (const player of this.players)
        if (this.active && player.controller && !this.choices.has(player.id))
          this.submit({ type: 'team-selection', player: player.id, ...this.defaultChoice(player) })
    }
    return this.window.done
  }

  available(id: playerId): PlayerSelection[] {
    const player = this.players.find(player => player.id === id)
    if (!this.active || !player || this.choices.has(id) || this.config.mode === 'VIEW_ONLY') return []
    return [
      { type: 'team-selection', player: id, ...this.defaultChoice(player) },
      { type: 'surrender', player: id },
    ]
  }

  submit(selection: PlayerSelection): void {
    const now = Date.now()
    if (
      !this.active ||
      !this.battle.timerManager.settleDeadlines(now, selection.player) ||
      !this.window.submit(selection)
    )
      throw new Error('Invalid native team selection player or phase')
    if (selection.type !== 'team-selection') return
    // Timer listeners can synchronously submit for the other seat. Only the last input applies the rosters.
    const complete = !this.window.isOpen
    this.battle.timerManager.handlePlayerSelectionChange(selection.player, true, now)
    if (complete) this.finish()
  }

  canExecute(selection: PlayerSelection): boolean {
    return this.resolve(selection) !== undefined
  }

  private resolve(selection: PlayerSelection) {
    if (!this.active) return
    const player = this.players.find(player => player.id === selection.player)
    if (!player) return
    // Surrender stays available even after this seat has committed.
    if (selection.type === 'surrender') return { player, choice: null }
    if (selection.type !== 'team-selection' || this.config.mode === 'VIEW_ONLY' || this.choices.has(player.id)) return
    const choice = this.validateChoice(player, selection)
    if (choice) return { player, choice }
  }

  private accept(selection: PlayerSelection): boolean {
    const resolved = this.resolve(selection)
    if (!resolved) return false
    const { player, choice } = resolved
    if (choice) this.choices.set(player.id, choice)
    else {
      this.battle.abandonPlayer(player.id)
      this.cancel()
    }
    return true
  }

  private validateChoice(
    player: Player,
    selection: Extract<PlayerSelection, { type: 'team-selection' }>,
  ): BattleTeamSelection | undefined {
    if (!Array.isArray(selection.selectedPets)) return
    const fullTeam = player.team.map(pet => pet.id)
    const selectedPets = this.config.mode === 'FULL_TEAM' ? fullTeam : [...new Set(selection.selectedPets)]
    if (
      this.config.mode === 'TEAM_SELECTION' &&
      (selectedPets.length < this.config.minTeamSize || selectedPets.length > this.config.maxTeamSize)
    )
      return
    if (selectedPets.some(id => !fullTeam.includes(id))) return
    const starterPetId = this.config.allowStarterSelection
      ? selection.starterPetId
      : this.defaultStarter(player, selectedPets)
    if (!selectedPets.includes(starterPetId)) return
    return { selectedPets, starterPetId }
  }

  private defaultChoice(player: Player): BattleTeamSelection {
    const selectedPets = player.team
      .slice(0, this.config.mode === 'TEAM_SELECTION' ? this.config.maxTeamSize : undefined)
      .map(pet => pet.id)
    return { selectedPets, starterPetId: this.defaultStarter(player, selectedPets) }
  }

  private defaultStarter(player: Player, selectedPets: petId[]): petId {
    const starter = pendingOpening(this.battle)?.players?.[player.id]?.activePet
    return selectedPets.find(id => id === starter) ?? selectedPets[0]
  }

  private finish(): void {
    // Validate both choices before changing either team. Keep the actual selected instances and their IDs.
    for (const player of this.players) {
      const choice = this.choices.get(player.id)!
      const selected = choice.selectedPets.map(id => player.team.find(pet => pet.id === id)!)
      for (const pet of player.team) {
        pet.appeared = pet.id === choice.starterPetId
        if (!selected.includes(pet)) {
          this.battle.petMap.delete(pet.id)
          for (const skill of pet.skills) this.battle.skillMap.delete(skill.id)
        }
      }
      player.team.splice(0, player.team.length, ...selected)
      player.activePet = selected.find(pet => pet.id === choice.starterPetId)!
      const setup = pendingOpening(this.battle)?.players?.[player.id]
      if (setup) delete setup.activePet
    }
    this.stopTimers()
    this.battle.emitMessage(BattleMessageType.TeamSelectionComplete, {
      playerASelection: structuredClone(this.choices.get(this.battle.playerA.id)!),
      playerBSelection: structuredClone(this.choices.get(this.battle.playerB.id)!),
    })
  }

  cancel(): void {
    if (!this.pending) return
    const wasActive = this.active
    this.window.close()
    if (wasActive) this.stopTimers()
  }

  private stopTimers(): void {
    this.battle.timerManager.finishDecisionPhase()
    if (this.battle.isTimerEnabled() && this.config.mode !== 'VIEW_ONLY')
      this.battle.emitter.emit('teamSelectionTimerStop', { timestamp: Date.now() })
  }
}
