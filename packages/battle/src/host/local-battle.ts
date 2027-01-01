import {
  bindSelectionWindow,
  selectionWindow,
  skinIdPattern,
  BattleMessageType,
  BattlePhase,
  BattleStatus,
  ELEMENT_CHART,
  type BattleMessage,
  type HistoryFilter,
  type PlayerSelection,
  type playerId,
  type Events,
} from '@arcadia-eternity/const'
import type { IBattleSystem, BattleRuntimeSnapshot } from '@arcadia-eternity/interface'
import { assignSkin, petSkin } from '../engine/pet-appearance'
import type { Battle } from '../engine/battle'
import { historyOf } from '../engine/history'
import { pendingOpening } from '../engine/opening'
import type { BattleSnapshot } from '../engine/snapshot'
import { ReconnectGrace, readReconnectWindows, type ReconnectWindow } from './reconnect-grace'
import { NativeTeamSelection, type NativeTeamSelectionOptions } from './team-selection'
import { runTrainingCommand, type TrainingCommand } from './training'

export interface NativeBattleHostOptions {
  training?: boolean
  teamSelection?: NativeTeamSelectionOptions
}

/** The native counter points to the next message; the host protocol exposes the last covered message. */
function hostMessage(message: BattleMessage, view: NativeMessageView | undefined, battle: Battle): BattleMessage {
  let stateDelta = message.stateDelta
  if (stateDelta && typeof stateDelta === 'object' && !Array.isArray(stateDelta) && 'sequenceId' in stateDelta) {
    const sequence = stateDelta.sequenceId
    if (Array.isArray(sequence) && typeof sequence[0] === 'number') {
      if (sequence.length === 1) stateDelta = { ...stateDelta, sequenceId: [sequence[0] - 1] }
      else if (sequence.length === 2 && typeof sequence[1] === 'number')
        stateDelta = { ...stateDelta, sequenceId: [sequence[0] - 1, sequence[1] - 1] }
    }
  }
  if (
    message.type === BattleMessageType.TeamSelectionStart &&
    view?.viewerId &&
    !view.showAll &&
    !message.data.config.showOpponentTeam
  )
    return {
      ...message,
      stateDelta,
      data: {
        ...message.data,
        playerATeam: view.viewerId === battle.playerA.id ? message.data.playerATeam : null,
        playerBTeam: view.viewerId === battle.playerB.id ? message.data.playerBTeam : null,
      },
    }
  return { ...message, stateDelta }
}

export type NativeMessageView = NonNullable<Parameters<Battle['registerListener']>[1]>
type Subscription = { attach: (battle: Battle) => () => void; detach: () => void }
export interface NativeBattleContent {
  snapshot(battle: Battle): BattleSnapshot
  restore(data: unknown): Battle
}

/** Host protocol adapter; all game rules and phase execution remain on the native Battle. */
export class LocalBattleSystem implements IBattleSystem {
  private readonly subscriptions = new Set<Subscription>()
  private readonly inputListeners = new Set<
    (input: { selection: PlayerSelection; turn: number; phase: BattlePhase; window: string }) => void
  >()
  onInputAccepted(
    callback: (input: { selection: PlayerSelection; turn: number; phase: BattlePhase; window: string }) => void,
  ): () => void {
    this.assertOpen()
    this.inputListeners.add(callback)
    return () => {
      this.inputListeners.delete(callback)
    }
  }
  private acceptInput(selection: PlayerSelection, turn: number, phase: BattlePhase, window: string): void {
    for (const listener of this.inputListeners) listener({ selection: structuredClone(selection), turn, phase, window })
  }
  private readonly expectedStops = new WeakSet<Battle>()
  private running?: Promise<void>
  private readiness?: Promise<void>
  private restoring?: Promise<void>
  private cleanupTask?: Promise<void>
  private started = false
  private closed = false
  private resume = false
  private failure?: Error
  private readonly reconnect: ReconnectGrace
  private readonly options: NativeBattleHostOptions
  private preparation?: NativeTeamSelection

  constructor(
    private battle: Battle,
    private readonly content: NativeBattleContent,
    options: NativeBattleHostOptions = {},
  ) {
    if (battle.format === 'doubles' && options.teamSelection?.enabled)
      throw new Error('Doubles requires two preselected starters')
    this.options = structuredClone(options)
    this.preparation = this.createPreparation(battle)
    this.reconnect = new ReconnectGrace(player => {
      if (!this.closed && !this.failure && this.battle.status !== BattleStatus.Ended) this.battle.abandonPlayer(player)
    })
    this.subscribe(battle => {
      const onEnd = (message: BattleMessage) => {
        if (message.type === BattleMessageType.BattleEnd) {
          this.reconnect.clear()
          this.preparation?.cancel()
        }
      }
      battle.registerListener(onEnd)
      return () => battle.unregisterListener(onEnd)
    })
  }

  private createPreparation(battle: Battle): NativeTeamSelection | undefined {
    return this.options.teamSelection?.enabled && battle.status === BattleStatus.Unstarted
      ? new NativeTeamSelection(battle, this.options.teamSelection.config)
      : undefined
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('Native battle system is disposed')
    if (this.restoring) throw new Error('Native battle system is being restored')
    if (this.failure) throw this.failure
  }
  private subscribe(attach: Subscription['attach']): () => void {
    this.assertOpen()
    const subscription = { attach, detach: attach(this.battle) }
    this.subscriptions.add(subscription)
    return () => {
      if (!this.subscriptions.delete(subscription)) return
      subscription.detach()
    }
  }
  async ready(): Promise<void> {
    this.assertOpen()
    if (this.started) return this.readiness
    this.started = true
    const battle = this.battle
    this.running = this.runBattle(battle, this.resume, this.preparation).catch(error => {
      if (this.expectedStops.has(battle)) return
      this.failure = error instanceof Error ? error : new Error('Native battle failed')
      this.reconnect.clear()
    })
    this.resume = false
    this.reconnect.activate()
    this.readiness = this.waitForInputReady()
    await this.readiness.catch(error => {
      if (!this.failure) throw error
    })
  }
  private async runBattle(battle: Battle, resume: boolean, preparation?: NativeTeamSelection): Promise<void> {
    if (preparation) await preparation.run()
    if (this.closed || this.expectedStops.has(battle) || battle.status === BattleStatus.Ended) return
    await (resume ? battle.resumeBattle() : battle.startBattle())
  }
  private async waitForInputReady(): Promise<void> {
    if (this.preparation?.active) return
    await Promise.race([this.battle.waitForInputReady(), this.running])
  }
  /** Observe the current execution without making ready() block the host's action loop. */
  async waitForCompletion(): Promise<void> {
    this.assertOpen()
    const running = this.running
    if (!running) throw new Error('Native battle system has not started')
    await running
    if (this.running === running && this.failure) throw this.failure
  }
  async getState(viewerId?: playerId, showHidden?: boolean) {
    this.assertOpen()
    const state = this.battle.getState(viewerId, showHidden ?? (viewerId ? false : this.battle.showHidden))
    return structuredClone({ ...state, sequenceId: (state.sequenceId ?? 0) - 1 })
  }
  async getHistory(filter?: HistoryFilter) {
    this.assertOpen()
    return historyOf(this.battle)?.read(filter)
  }
  async runTrainingCommand(command: TrainingCommand) {
    this.assertOpen()
    if (!this.options.training) throw new Error('Training is disabled for this battle')
    return runTrainingCommand(this.battle, command)
  }
  private get currentWindow(): string | undefined {
    return this.preparation?.active ? 'team' : this.battle.decisionWindow
  }

  private choicesFor(player: playerId, window?: string) {
    if (!window) return []
    if (this.preparation?.active) return bindSelectionWindow(this.preparation.available(player), window)
    return this.battle.getAvailableSelection(player)
  }

  /** Read metadata and choices together, without waiting for a future prompt. */
  async getDecision(player: playerId) {
    this.assertOpen()
    const window = this.currentWindow
    return { turn: this.battle.currentTurn, window, selections: this.choicesFor(player, window) }
  }

  async getAvailableSelection(playerId: playerId) {
    return (await this.getDecision(playerId)).selections
  }

  /** Current settled input boundary, including restored waits without re-emitting prompts. */
  async waitForPendingDecision() {
    this.assertOpen()
    if (!this.preparation?.active) await this.waitForInputReady()
    this.assertOpen()
    const { currentTurn: turn, currentPhase: phase, playerA, playerB } = this.battle
    const window = this.currentWindow
    const selections = [playerA, playerB].map(player => this.choicesFor(player.id, window))
    return { turn, phase, window, selections }
  }

  async canExecute(selection: PlayerSelection, expectedWindow?: string): Promise<boolean> {
    this.assertOpen()
    expectedWindow ??= selectionWindow(selection)
    if (expectedWindow !== undefined && expectedWindow !== this.currentWindow) return false
    return this.preparation?.active
      ? this.preparation.canExecute(selection)
      : this.battle.canExecute(selection, expectedWindow)
  }

  async submitAction(selection: PlayerSelection, expectedWindow?: string): Promise<void> {
    this.assertOpen()
    expectedWindow ??= selectionWindow(selection)
    // Never queue input while the previous decision is settling.
    const window = this.currentWindow
    if (this.battle.status === BattleStatus.Ended) throw new Error('Native battle has ended')
    if (!window || (expectedWindow !== undefined && expectedWindow !== window)) throw new Error('Stale battle decision')
    const { currentTurn: turn, currentPhase: phase } = this.battle
    if (selection.type === 'action') {
      const { type, player, action, option } = selection
      selection = { type, player, action, option }
    } else if (selection.type === 'team-selection')
      selection = { ...selection, selectedPets: [...selection.selectedPets] }
    else selection = { ...selection }
    if (this.preparation?.active) this.preparation.submit(selection)
    else if (!this.battle.setSelection(selection, window)) throw new Error('Invalid native battle selection')
    this.acceptInput(selection, turn, phase, window)
  }
  BattleEvent(callback: (message: BattleMessage) => void, options?: NativeMessageView, readOnly = false): () => void {
    // Each registration gets a distinct identity, even when the callback is reused across views.
    return this.subscribe(battle => {
      const forward = (message: BattleMessage) => callback(hostMessage(message, options, battle))
      battle.registerListener(forward, { showHidden: battle.showHidden, ...options }, readOnly)
      return () => battle.unregisterListener(forward)
    })
  }
  async isTimerEnabled() {
    this.assertOpen()
    return this.battle.isTimerEnabled()
  }
  async getPlayerTimerState(playerId: playerId) {
    this.assertOpen()
    return this.battle.getPlayerTimerState(playerId)
  }
  async getAllPlayerTimerStates() {
    this.assertOpen()
    return this.battle.getAllPlayerTimerStates()
  }
  async getTimerConfig() {
    this.assertOpen()
    return this.battle.getTimerConfig()
  }
  async startAnimation(source: string, expectedDuration: number, ownerId: playerId) {
    this.assertOpen()
    return this.battle.startAnimation(source, expectedDuration, ownerId)
  }
  async endAnimation(animationId: string, actualDuration?: number): Promise<void> {
    this.assertOpen()
    this.battle.endAnimation(animationId, actualDuration)
  }
  async startReconnectGraceTimer(player: playerId, seconds: number): Promise<void> {
    this.assertOpen()
    if (![this.battle.playerA.id, this.battle.playerB.id].includes(player)) throw new Error('Unknown reconnect player')
    if (this.battle.status === BattleStatus.Ended) return
    this.reconnect.start(player, seconds)
  }
  async cancelReconnectGraceTimer(player: playerId): Promise<void> {
    this.assertOpen()
    if (![this.battle.playerA.id, this.battle.playerB.id].includes(player)) throw new Error('Unknown reconnect player')
    this.reconnect.cancel(player)
  }

  private readonly timerSubscriptions = new Map<() => void, { type: keyof Events; handler: unknown }>()
  onTimerEvent<K extends keyof Events>(type: K, handler: (data: Events[K]) => void): () => void {
    const detach = this.subscribe(battle => battle.onTimerEvent(type, handler))
    const unsubscribe = () => {
      this.timerSubscriptions.delete(unsubscribe)
      detach()
    }
    this.timerSubscriptions.set(unsubscribe, { type, handler })
    return unsubscribe
  }
  offTimerEvent<K extends keyof Events>(type: K, handler: (data: Events[K]) => void): void {
    for (const [unsubscribe, subscription] of this.timerSubscriptions)
      if (subscription.type === type && subscription.handler === handler) unsubscribe()
  }
  /** Compare effective initial inputs without exposing live engine objects or random instance IDs. */
  async getInitialFingerprint(): Promise<Record<string, unknown>> {
    const runtime = await this.createRuntimeSnapshot()
    const saved = JSON.parse(runtime.payload) as { battle: BattleSnapshot; teamSelection: unknown; reconnect: unknown }
    const root = saved.battle.root as { ref: number }
    const fields = saved.battle.nodes[root.ref].fields
    const rng = fields.rngState as { ref: number }
    const controllers = [fields.playerA, fields.playerB].map(
      player => saved.battle.nodes[(player as { ref: number }).ref].fields.controller,
    )
    const battle = this.battle
    const opening = pendingOpening(battle)
    const chart: Record<string, Record<string, number>> = battle.elementMultipliers ?? ELEMENT_CHART
    return {
      ...(opening && {
        opening: structuredClone({
          marks: opening.marks,
          players: [battle.playerA, battle.playerB].map(player => {
            const setup = opening.players?.[player.id]
            return {
              ...setup,
              activePet: player.team.findIndex(pet => pet.id === setup?.activePet),
              team: player.team.map(pet => opening.pets?.[pet.id]),
            }
          }),
        }),
      }),
      boundary: saved.battle.boundary,
      status: battle.status,
      phase: battle.currentPhase,
      turn: battle.currentTurn,
      ...(battle.format === 'doubles' && { format: battle.format }),
      allowFaintSwitch: battle.allowFaintSwitch,
      ...(battle.multiplicativeDamageBonuses && { multiplicativeDamageBonuses: true }),
      ...(battle.selfStatusUsesOpponentEvasion && { selfStatusUsesOpponentEvasion: true }),
      ...(battle.baseEvasion && { baseEvasion: battle.baseEvasion }),
      ...(battle.scaleStatPenaltiesByLevel && { scaleStatPenaltiesByLevel: true }),
      ...(battle.dualElements && { dualElements: true }),
      ...(battle.combineMultihitPower && { combineMultihitPower: true }),
      ...(battle.simultaneousSwitchSkills && { simultaneousSwitchSkills: true }),
      showHidden: battle.showHidden,
      individualValueMax: battle.individualValueMax,
      enhancementActive: battle.enhancementActive === true,
      // Missing cells are neutral. Ignore insertion order and prototype changes across JSON/Worker boundaries.
      elementMultipliers: Object.keys(chart)
        .sort()
        .map(attack => [
          attack,
          Object.keys(chart[attack])
            .sort()
            .filter(defense => chart[attack][defense] !== 1)
            .map(defense => [defense, chart[attack][defense]]),
        ]),
      rng: saved.battle.nodes[rng.ref],
      timer: battle.getTimerConfig(),
      teamSelection: saved.teamSelection,
      reconnect: saved.reconnect,
      players: [battle.playerA, battle.playerB].map((player, index) => ({
        ...(controllers[index] && { controller: controllers[index] }),
        ...(player.doubles?.ally && { alliedPet: player.team.indexOf(player.doubles.ally) }),
        name: player.name,
        rage: player.currentRage,
        active: player.team.indexOf(player.activePet),
        team: player.team.map(pet => ({
          name: pet.name,
          species: pet.originalSpecies.id,
          level: pet.level,
          evs: { ...pet.evs },
          ivs: { ...pet.ivs },
          nature: pet.nature,
          ...(pet.natureMultipliers && { natureMultipliers: { ...pet.natureMultipliers } }),
          ...(battle.enhancementActive && pet.enhancementBonus && { enhancementBonus: { ...pet.enhancementBonus } }),
          gender: pet.gender,
          weight: pet.weight,
          height: pet.height,
          maxHp: pet.maxHp,
          hp: pet.currentHp,
          ability: pet.ability?.id,
          emblem: pet.emblem?.id,
          skills: pet.baseSkills.map(skill => skill.id),
        })),
      })),
    }
  }
  async createRuntimeSnapshot(): Promise<BattleRuntimeSnapshot> {
    this.assertOpen()
    const appearances = [...this.battle.playerA.team, ...this.battle.playerB.team].flatMap(pet => {
      const skinId = petSkin(pet)
      return skinId ? [[pet.id, skinId]] : []
    })
    const teamSelection = this.preparation?.pending ? this.preparation.snapshot() : null
    return {
      format: 'arcadia.battle.native.v4',
      version: 3,
      payload: JSON.stringify({
        battle: this.content.snapshot(this.battle),
        ...(appearances.length && { appearances: Object.fromEntries(appearances) }),
        reconnect: this.reconnect.snapshot(),
        teamSelection,
      }),
    }
  }
  async restoreRuntimeSnapshot(snapshot: BattleRuntimeSnapshot): Promise<void> {
    this.assertOpen()
    if (snapshot.format !== 'arcadia.battle.native.v4' || snapshot.version !== 3)
      return Promise.reject(new Error('Unsupported native runtime snapshot'))
    const task = this.replaceBattle(snapshot)
    this.restoring = task
    await task.finally(() => {
      if (this.restoring === task) this.restoring = undefined
    })
  }
  private async replaceBattle(snapshot: BattleRuntimeSnapshot): Promise<void> {
    // Validate and hydrate before changing the live battle or its subscriptions.
    const payload = JSON.parse(snapshot.payload)
    if (
      !payload ||
      typeof payload !== 'object' ||
      Array.isArray(payload) ||
      Object.keys(payload).length !== (Object.hasOwn(payload, 'appearances') ? 4 : 3) ||
      !Object.hasOwn(payload, 'battle') ||
      !Object.hasOwn(payload, 'reconnect') ||
      !Object.hasOwn(payload, 'teamSelection')
    )
      throw new Error('Invalid native runtime payload')
    const restored = this.content.restore(payload.battle)
    const previous = this.battle
    try {
      if (
        previous.playerA.doubles?.ally?.id !== restored.playerA.doubles?.ally?.id ||
        previous.playerB.doubles?.ally?.id !== restored.playerB.doubles?.ally?.id
      )
        throw new Error('Mismatched allied pet')
      for (const pet of [...restored.playerA.team, ...restored.playerB.team]) {
        const id = payload.appearances?.[pet.id]
        if (typeof id === 'string' && id.length <= 257 && skinIdPattern.test(id)) assignSkin(pet, id)
      }
      if (payload.teamSelection === null && restored.currentPhase === BattlePhase.TeamSelectionPhase)
        throw new Error('Team selection runtime snapshot requires saved host choices')
      const preparation =
        payload.teamSelection === null ? undefined : NativeTeamSelection.restore(restored, payload.teamSelection)
      const windows: ReconnectWindow[] = readReconnectWindows(payload.reconnect, [
        restored.playerA.id,
        restored.playerB.id,
      ])
      this.reconnect.suspend()
      this.expectedStops.add(previous)
      this.preparation?.cancel()
      await previous.cleanup()
      await this.running
      if (this.closed) throw new Error('Native battle system is disposed')
      for (const subscription of this.subscriptions) subscription.detach()
      this.battle = restored
      this.preparation = preparation
      this.reconnect.restore(windows)
      this.running = undefined
      this.readiness = undefined
      this.failure = undefined
      this.started = false
      this.resume = restored.status === BattleStatus.OnBattle
      for (const subscription of this.subscriptions) subscription.detach = subscription.attach(restored)
    } catch (error) {
      await restored.cleanup()
      throw error
    }
  }
  cleanup(): Promise<void> {
    if (this.cleanupTask) return this.cleanupTask
    this.closed = true
    this.cleanupTask = this.dispose()
    return this.cleanupTask
  }
  private async dispose(): Promise<void> {
    this.reconnect.clear()
    await this.restoring?.catch(() => undefined)
    this.preparation?.cancel()
    for (const subscription of this.subscriptions) subscription.detach()
    this.subscriptions.clear()
    this.timerSubscriptions.clear()
    this.inputListeners.clear()
    this.expectedStops.add(this.battle)
    await this.battle.cleanup()
    await this.running
  }
}
