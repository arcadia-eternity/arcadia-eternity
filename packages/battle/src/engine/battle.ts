import {
  type BaseBattleMessage,
  type BattleHistoryView,
  type BattleMessage,
  type BattleMessageData,
  BattleMessageType,
  notifyBattleMessage,
  publicBattleMessage,
  BattlePhase,
  type BattleState,
  BattleStatus,
  EffectTrigger,
  type Events,
  type PlayerSelection,
  type SwitchSkillSelection,
  staySkillAction,
  type petId,
  type playerId,
  type skillId,
  type TimerConfig,
} from '@arcadia-eternity/const'
import type { KnockoutAction } from './phase/switchSkill'
import { enableHistory, historyOf, parentSequence, type HistoryOptions } from './history'
import { prepareOpening, type BattleOpening } from './opening'
import { ExecutionBudget } from './execution/budget'
import { GameRng, type BattleRandomSample } from './rng'
import { initializeDecisionRng } from './decision-rng'
import type { RolledHitCount } from './multihit'
import { ConfigSystem } from './config'
import { Context, DamageContext, UseSkillContext, type AllContext, type TriggerContextMap } from './context'
import { type EffectContainer } from './effect'
import { type MarkInstance } from './mark'
import { Pet, type Species } from './pet'
import { Player, sameSelection } from './player'
import { BaseSkill, SkillInstance } from './skill'
import { AttributeSystem } from './attributeSystem'
import * as jsondiffpatch from 'jsondiffpatch'
import { nanoid } from 'nanoid'
import mitt from 'mitt'
import { PhaseManager, BattleStartPhase, BattleLoopPhase, SelectionPhase, BattleSwitchPhase } from './phase'
import { sampleBattleInteger, sampleBattleRandom } from './phase/damage'
import { EffectExecutionPhase } from './phase/effectExecution'
import { SynchronousPhase } from './phase/base'
import { TimerManager } from './timer'
import { TransformationSystem } from './transformation'
import { createChildLogger } from './logger'

/** A host may inject a compatible stream; the default uses the standalone sfc32-v1 stream. */
export interface BattleRng {
  next(): BattleRandomSample
  /** Return an integer inside the inclusive bounds, following GameRng.nextInt. */
  nextInt(min: number, max: number): RolledHitCount
}

export interface BattleActionRecord {
  sequence: number
  turn: number
  phase: BattlePhase
  selection: PlayerSelection
}

interface MessageView {
  viewerId?: playerId
  showHidden?: boolean
  showAll?: boolean
}

interface MessageListener {
  type?: BattleMessageType
  callback: (message: BattleMessage) => void
  view?: MessageView
  readOnly: boolean
  lastState?: BattleState
}

interface ViewProjection {
  state: BattleState
  deltas: Map<BattleState | undefined, BattleMessage['stateDelta']>
}

export class Battle extends Context {
  get history(): BattleHistoryView<'engine'> {
    if (!historyOf(this)) enableHistory(this, true)
    return historyOf(this)!
  }
  private lastStateMessage: BattleState = {} as BattleState
  public id: string = nanoid()
  private readonly logger = createChildLogger('Battle')

  public readonly elementMultipliers?: Record<string, Record<string, number>>
  public readonly individualValueMax: number
  public readonly enhancementActive: boolean
  public readonly multiplicativeDamageBonuses: boolean
  public readonly selfStatusUsesOpponentEvasion: boolean
  public readonly baseEvasion: number
  public readonly combineMultihitPower: boolean
  public simultaneousSwitchSkills: boolean
  /** Cached seat-private options for this particular knockout window. */
  public switchSkillOptions?: KnockoutAction[]
  public lockedSwitchSkills?: KnockoutAction[]
  public allowFaintSwitch: boolean
  public showHidden: boolean

  public readonly parent: null = null
  public readonly battle: Battle = this
  public readonly configSystem: ConfigSystem
  public readonly phaseManager: PhaseManager = new PhaseManager(this)
  public readonly timerManager: TimerManager
  public readonly transformationSystem: TransformationSystem = new TransformationSystem(this)
  public readonly emitter = mitt<Events>()
  get rngSeed() {
    return this.rng instanceof GameRng ? this.rng.getState().seed : undefined
  }
  private readonly rng: BattleRng
  private actionLog: BattleActionRecord[] = []

  public readonly executionBudget = new ExecutionBudget(() => this.stopForExecutionFault())

  public stopForExecutionFault(): void {
    this.timerManager.stopAllTimers()
    this.resolveWaiting()
  }

  public status: BattleStatus = BattleStatus.Unstarted
  public currentPhase: BattlePhase = BattlePhase.SelectionPhase
  public currentTurn = 0
  private cleanupPromise?: Promise<void>
  private cancelled = false
  private _isStarting: boolean = false // 防止重复启动的标志
  private messageCallbacks: MessageListener[] = []
  /** Switch reward credit for the most recent active-pet defeat. */
  public lastKiller?: Player
  public get faintSwitchPlayer(): Player | undefined {
    const killer = this.lastKiller
    if (!this.allowFaintSwitch || !killer?.activePet.isAlive) return undefined
    return this.getOpponent(killer).activePet.isAlive ? undefined : killer
  }
  public marks: MarkInstance[] = [] //用于存放天气一类的效果
  public victor?: Player

  // 用于处理同时更换的状态
  public pendingForcedSwitches: Player[] = [] // 待处理的强制更换
  public pendingFaintSwitch?: Player // 待处理的击破奖励更换
  public isInitialSwitchPhase: boolean = false // 标记是否为初始更换阶段（需要同时执行）

  public readonly petMap: Map<string, Pet> = new Map() // ID -> Pet 实例
  public readonly skillMap: Map<string, SkillInstance> = new Map() // ID -> Skill 实例
  /** Runtime content lookup, rebound by the catalog on create and restore. */
  public lookupSkill?: (id: string) => BaseSkill
  public lookupSpecies?: (id: string) => Species
  private readonly unequippedSkills = new Set<SkillInstance>()
  private eventSequence = 0
  private sequenceId = 0

  /** Domain identities are independent of observer messages, phase IDs and battle RNG. */
  allocateEventId(kind: string): string {
    this.eventSequence = (this.eventSequence ?? 0) + 1
    return `${kind}:${this.eventSequence}`
  }

  constructor(
    public readonly playerA: Player,
    public readonly playerB: Player,
    options?: {
      skillParameters?: import('@arcadia-eternity/const').SkillParameterPolicy
      matchups?: import('@arcadia-eternity/const').MatchupPolicy
      elementMultipliers?: Record<string, Record<string, number>>
      individualValueMax?: number
      enhancementActive?: boolean
      multiplicativeDamageBonuses?: boolean
      selfStatusUsesOpponentEvasion?: boolean
      baseEvasion?: number
      combineMultihitPower?: boolean
      simultaneousSwitchSkills?: boolean
      allowFaintSwitch?: boolean
      rngSeed?: number | string
      history?: HistoryOptions
      opening?: BattleOpening
      rng?: BattleRng
      showHidden?: boolean
      timerConfig?: Partial<TimerConfig>
    },
    configSystem?: ConfigSystem,
    resolveMark?: (id: string) => unknown,
  ) {
    super(null)
    if (options?.history !== undefined) enableHistory(this, options.history)
    this.rng = options?.rng ?? new GameRng(options?.rngSeed)
    if (!(this.rng instanceof GameRng) && options?.rngSeed !== undefined) initializeDecisionRng(this, options.rngSeed)
    // Use provided configSystem or create a new instance for this battle
    this.configSystem = configSystem || ConfigSystem.createInstance(this.id)
    ConfigSystem.bindBattle(this)

    this.elementMultipliers = options?.elementMultipliers
    this.individualValueMax = options?.individualValueMax ?? 31
    this.enhancementActive = options?.enhancementActive === true
    this.multiplicativeDamageBonuses = options?.multiplicativeDamageBonuses === true
    this.selfStatusUsesOpponentEvasion = options?.selfStatusUsesOpponentEvasion === true
    this.baseEvasion = options?.baseEvasion ?? 0
    if (!Number.isFinite(this.baseEvasion) || this.baseEvasion < 0 || this.baseEvasion > 100)
      throw new RangeError('Base evasion must be between 0 and 100')
    this.combineMultihitPower = options?.combineMultihitPower === true
    this.simultaneousSwitchSkills = options?.simultaneousSwitchSkills ?? false
    this.allowFaintSwitch = options?.allowFaintSwitch ?? true
    this.showHidden = options?.showHidden ?? false

    // 初始化计时器管理器
    this.timerManager = new TimerManager(this, options?.timerConfig)

    this.playerA.registerBattle(this, this.emitter)
    this.playerB.registerBattle(this, this.emitter)
    ;[...this.playerA.team, ...this.playerB.team].forEach(p => this.petMap.set(p.id, p))
    this.petMap.forEach(p => p.skills.forEach(s => this.skillMap.set(s.id, s)))

    // 初始化玩家计时器
    this.timerManager.initializePlayerTimers([this.playerA.id, this.playerB.id])
    if (options?.opening !== undefined) {
      try {
        prepareOpening(this, options.opening, resolveMark)
      } catch (error) {
        void this.cleanup()
        throw error
      }
    }
  }

  public on<Type extends BattleMessageType>(type: Type, listener: (message: BattleMessage<Type>) => void) {
    const callback = (message: BattleMessage) => notifyBattleMessage(listener, message as BattleMessage<Type>)
    this.messageCallbacks.push({ type, callback, readOnly: false })
    return () => this.unregisterListener(callback)
  }

  /** Read-only observers may share a projection. Ordinary callbacks can synchronously change the battle. */
  public registerListener(callback: (message: BattleMessage) => void, view?: MessageView, readOnly = false) {
    this.messageCallbacks.push({ callback, view, readOnly })
  }

  public unregisterListener(callback: (message: BattleMessage) => void) {
    this.messageCallbacks = this.messageCallbacks.filter(cb => cb.callback !== callback)
  }

  clearListeners() {
    this.messageCallbacks = []
  }

  public random(): number {
    return sampleBattleRandom(this, this.rng)
  }

  public randomInt(min: number, max: number): RolledHitCount {
    return sampleBattleInteger(this, this.rng, min, max)
  }

  public shuffle<T>(array: T[]): T[] {
    const result = [...array]
    for (let i = result.length - 1; i > 0; i--) {
      const j = this.randomInt(0, i)
      ;[result[i], result[j]] = [result[j], result[i]]
    }
    return result
  }

  // 发送消息给所有回调
  public emitMessage<T extends BattleMessageType>(
    type: T,
    data: BattleMessageData[T],
    context = this.phaseManager.getCurrentPhase()?.context,
  ) {
    return this.executionBudget.run(this.currentTurn, () => {
      const currentState = this.toMessage('' as playerId, this.showHidden)
      const stateDelta = jsondiffpatch.diff(this.lastStateMessage, currentState)

      const parentSequenceId = parentSequence(this, context, type, this.sequenceId)
      const message: BaseBattleMessage<T> = {
        battleId: this.id,
        turn: this.currentTurn,
        ...(parentSequenceId !== undefined && { parentSequenceId }),
        type,
        data,
        sequenceId: this.sequenceId++,
        stateDelta: stateDelta,
      }

      // 更新 lastStateMessage 为当前状态
      this.lastStateMessage = currentState
      historyOf(this)?.accept(message as BattleMessage)

      const projections = new Map<string, ViewProjection>()
      this.messageCallbacks.forEach(listener => {
        if (listener.type !== undefined && listener.type !== type) return
        const view = listener.view
        let delivery = message as BattleMessage
        if (view && (view.showAll || view.viewerId || view.showHidden !== undefined)) {
          const viewerId = view.showAll ? undefined : view.viewerId || undefined
          const showHidden = !!(view.showAll || view.showHidden)
          const key = `${showHidden ? 'full' : 'public'}:${viewerId ?? ''}`
          let projection = projections.get(key)
          if (!projection) {
            projection = { state: this.toMessage(viewerId, showHidden), deltas: new Map() }
            projections.set(key, projection)
          }

          // A new subscriber starts from an empty view, even when others already saw the previous event.
          const previous = listener.lastState
          if (!projection.deltas.has(previous)) {
            projection.deltas.set(previous, jsondiffpatch.diff(previous ?? {}, projection.state))
          }
          delivery = { ...delivery, stateDelta: projection.deltas.get(previous) }
          listener.lastState = projection.state
        } else if (view) {
          listener.lastState = this.toMessage('' as playerId, this.showHidden)
        }
        if (view && !view.showAll && !view.showHidden) delivery = publicBattleMessage(delivery)
        listener.callback(jsondiffpatch.clone(delivery) as BattleMessage)
        this.executionBudget.assertActive()
        if (!listener.readOnly) projections.clear()
      })
    })
  }

  public getOpponent(player: Player) {
    if (player === this.playerA) return this.playerB
    return this.playerA
  }

  // Turn rage and mark update logic moved to TurnPhase
  // cleanupMarks logic moved to MarkCleanupPhase

  public getPlayerByID(id: playerId): Player {
    const player = [this.playerA, this.playerB].find(p => p.id === id)
    if (!player) throw new Error('Unknown player')
    return player
  }

  public getPetByID(id: petId): Pet {
    const pet = this.petMap.get(id)
    if (!pet) throw new Error('Unknown pet')
    return pet
  }

  public getSkillByID(id: skillId): SkillInstance {
    const skill = this.skillMap.get(id)
    if (!skill) throw new Error('Unknown skill')
    return skill
  }

  public skillForCast(pet: Pet, id: string): SkillInstance {
    const equipped = pet.skills.find(skill => skill.baseId === id)
    if (equipped) return equipped
    for (const skill of this.unequippedSkills) {
      if (skill.owner === pet && skill.baseId === id) return skill
    }
    const base = this.lookupSkill?.(id)
    if (!(base instanceof BaseSkill)) throw new Error(`Unknown content skill: ${id}`)
    const skill = new SkillInstance(base, { id: this.allocateEventId('skill') as skillId })
    skill.setOwner(pet)
    this.skillMap.set(skill.id, skill)
    this.unequippedSkills.add(skill)
    return skill
  }

  private *unequippedSkillEffects(context: AllContext, trigger: EffectTrigger): Generator<SkillInstance> {
    // Streak recorders observe the owner's other attempts. All other triggers belong to the cast or its damage.
    if (trigger === EffectTrigger.OnSkillAttempt && context instanceof UseSkillContext) {
      for (const skill of this.unequippedSkills) if (skill.owner === context.pet) yield skill
      return
    }
    for (let event: AllContext | null = context; event; event = event.parent) {
      if (
        event instanceof UseSkillContext ||
        (event instanceof DamageContext && event.source instanceof SkillInstance)
      ) {
        const skill = event instanceof UseSkillContext ? event.skill : event.source
        if (skill instanceof SkillInstance && this.unequippedSkills.has(skill)) yield skill
        return
      }
    }
  }

  public getAllMarks() {
    const marks = [...this.marks, ...this.playerA.marks, ...this.playerB.marks]
    for (const pet of this.playerA.team) marks.push(...pet.marks)
    for (const pet of this.playerB.team) marks.push(...pet.marks)
    return marks
  }

  public applyEffects<T extends EffectTrigger>(
    context: TriggerContextMap[T],
    trigger: T,
    ...target: EffectContainer[]
  ) {
    return this.executionBudget.dispatch(this.currentTurn, () => {
      let effectContainers = [...target]
      if (target.length == 0) {
        effectContainers = this.getAllMarks()
        for (const pet of this.playerA.team) effectContainers.push(...pet.skills)
        for (const pet of this.playerB.team) effectContainers.push(...pet.skills)
        if (this.unequippedSkills.size) effectContainers.push(...this.unequippedSkillEffects(context, trigger))
      }

      // Use EffectExecutionPhase managed by PhaseManager
      this.phaseManager.run(new EffectExecutionPhase(this, context, trigger, effectContainers))
    })
  }

  // Turn execution logic has been moved to TurnPhase

  public isBattleEnded(): boolean {
    if (this.status === BattleStatus.Ended) return true
    if (this.victor) return true
    // 检查强制换宠失败
    let isBattleEnded = false
    // 检查当前需要强制更换的玩家是否有可用的更换选项
    const currentForcedSwitches = [this.playerA, this.playerB].filter(player => !player.activePet.isAlive)
    for (const player of currentForcedSwitches) {
      const available = player.getAvailableSwitch()
      if (available.length === 0) {
        isBattleEnded = true
      }
    }
    const playerAisDefeat = this.playerA.team.every(p => !p.isAlive)
    const playerBisDefeat = this.playerB.team.every(p => !p.isAlive)
    if (playerAisDefeat || playerBisDefeat) {
      isBattleEnded = true
    }
    if (playerAisDefeat && !playerBisDefeat) this.victor = this.playerB
    if (playerBisDefeat && !playerAisDefeat) this.victor = this.playerA

    if (isBattleEnded) {
      this.status = BattleStatus.Ended
      this.currentPhase = BattlePhase.Ended
      // 停止所有计时器
      this.timerManager.stopAllTimers()
      this.getVictor()
    }

    return isBattleEnded
  }

  // Phase-based battle start (main implementation)
  public async startBattle(): Promise<void> {
    this.assertRunning()
    // 防止重复启动的检查
    if (this._isStarting) {
      this.logger.warn({ battleId: this.id }, 'Battle is already starting, ignoring duplicate startBattle call')
      return
    }

    if (this.status !== BattleStatus.Unstarted) {
      this.logger.warn(
        { battleId: this.id, currentStatus: this.status },
        'Battle has already started, ignoring startBattle call',
      )
      return
    }

    // 设置启动标志
    this._isStarting = true

    try {
      this.timerManager.activateRestoredState(false)
      // Phase 0: Initialize battle
      this.currentPhase = BattlePhase.StartPhase
      await this.phaseManager.runAsync(new BattleStartPhase(this))

      // Phase 1: Main battle loop
      await this.phaseManager.runAsync(new BattleLoopPhase(this))
    } finally {
      // 无论成功还是失败，都要清除启动标志
      this._isStarting = false
      this.resolveInputReady()
    }
  }

  /** Continue a hydrated input checkpoint without replaying completed start/turn effects. */
  public async resumeBattle(): Promise<void> {
    this.assertRunning()
    if (
      this._isStarting ||
      this.status !== BattleStatus.OnBattle ||
      ![BattlePhase.SelectionPhase, BattlePhase.SwitchPhase].includes(this.currentPhase) ||
      !this.restoredSelection
    )
      throw new Error('Battle is not a restored selection/switch checkpoint')
    this.restoredSelection = false
    this._isStarting = true
    try {
      const loop = new BattleLoopPhase(
        this,
        undefined,
        this.currentPhase as BattlePhase.SelectionPhase | BattlePhase.SwitchPhase,
      )
      await this.phaseManager.runAsync(loop)
    } catch (error) {
      this.assertRunning()
      throw error
    } finally {
      this._isStarting = false
      this.resolveInputReady()
    }
  }
  private restoredSelection = false
  public isInitialSnapshotBoundary(): boolean {
    return this.isPrestartSnapshotBoundary(BattlePhase.SelectionPhase)
  }
  public isTeamSelectionSnapshotBoundary(): boolean {
    return this.isPrestartSnapshotBoundary(BattlePhase.TeamSelectionPhase)
  }
  private isPrestartSnapshotBoundary(phase: BattlePhase): boolean {
    return (
      !this.cancelled &&
      !this._isStarting &&
      !this.executionBudget.fault &&
      this.status === BattleStatus.Unstarted &&
      this.currentPhase === phase &&
      this.currentTurn === 0 &&
      this.actionLog.length === 0 &&
      !this.playerA.selection &&
      !this.playerB.selection &&
      !this.victor &&
      !this.lastKiller &&
      this.pendingForcedSwitches.length === 0 &&
      !this.pendingFaintSwitch &&
      !this.isInitialSwitchPhase &&
      this.phaseManager.getAllPhases().length === 0
    )
  }
  public isSnapshotBoundary(): boolean {
    if (this.executionBudget.fault || this.cancelled || this.status !== BattleStatus.OnBattle) return false
    if (this.currentPhase === BattlePhase.SelectionPhase)
      return (
        this.restoredSelection ||
        (!!this.waitingResolvers.bothPlayersReady && this.phaseManager.getCurrentPhase() instanceof SelectionPhase)
      )
    if (this.currentPhase === BattlePhase.SwitchPhase) {
      try {
        this.assertSwitchSnapshotState()
      } catch {
        return false
      }
      const waiting = this.waitingResolvers.switchSelections
      const required = this.switchDecisionPlayers()
      return (
        this.restoredSelection ||
        (!!waiting &&
          this.phaseManager.getCurrentPhase() instanceof BattleSwitchPhase &&
          waiting.players.length === required.length &&
          waiting.players.every((player, index) => player === required[index]))
      )
    }
    return false
  }

  public canCommitTurnSwitch(player: Player): boolean {
    return (
      this.simultaneousSwitchSkills &&
      !this.allowFaintSwitch &&
      !this.lockedSwitchSkills &&
      this.pendingForcedSwitches.length > 0 &&
      player.activePet.isAlive
    )
  }

  public switchDecisionPlayers(): Player[] {
    if (this.switchSkillOptions) return [this.playerA, this.playerB]
    return [...this.pendingForcedSwitches, ...(this.pendingFaintSwitch ? [this.pendingFaintSwitch] : [])]
  }

  /** Validate the settled switch wait independently of runtime promises before publishing a restored Battle. */
  public assertSwitchSnapshotState(allowCompletedInput = false): void {
    const players = [this.playerA, this.playerB]
    const forced = players.filter(player => !player.activePet.isAlive)
    const reward = this.faintSwitchPlayer
    if (
      this.status !== BattleStatus.OnBattle ||
      this.currentPhase !== BattlePhase.SwitchPhase ||
      !this.isInitialSwitchPhase ||
      !Array.isArray(this.pendingForcedSwitches) ||
      forced.length !== this.pendingForcedSwitches.length ||
      forced.some((player, index) => player !== this.pendingForcedSwitches[index]) ||
      this.pendingFaintSwitch !== reward ||
      (this.lastKiller && !players.includes(this.lastKiller)) ||
      players.some(player => !player.team.includes(player.activePet) || !player.team.some(pet => pet.isAlive))
    )
      throw new Error('Invalid switch snapshot pending players')
    if (this.simultaneousSwitchSkills && !this.switchSkillOptions && !this.lockedSwitchSkills)
      throw new Error('Missing combined switch input')
    if (
      this.lockedSwitchSkills &&
      (!this.simultaneousSwitchSkills ||
        this.switchSkillOptions ||
        !Array.isArray(this.lockedSwitchSkills) ||
        this.lockedSwitchSkills.length !== players.length ||
        players.some(
          player =>
            !this.lockedSwitchSkills!.some(
              plan =>
                plan.player === player.id &&
                player.team.some(pet => pet.id === plan.pet) &&
                (plan.type === 'switch-pet'
                  ? !this.allowFaintSwitch
                  : plan.type === 'switch-skill' && (plan.skill === null || this.skillMap.has(plan.skill))),
            ),
        ))
    )
      throw new Error('Invalid committed switch actions')
    const required = this.switchDecisionPlayers()
    if (
      !required.length ||
      new Set(required).size !== required.length ||
      (!allowCompletedInput && required.every(player => !!player.selection))
    )
      throw new Error('Invalid switch snapshot input wait')
    if (this.switchSkillOptions) {
      const options = this.switchSkillOptions
      if (
        !this.simultaneousSwitchSkills ||
        this.lockedSwitchSkills ||
        !Array.isArray(options) ||
        players.some(player => !options.some(option => option.player === player.id)) ||
        options.some(option => {
          const player = players.find(p => p.id === option.player)
          const pet = player?.team.find(p => p.id === option.pet)
          if (!player || !pet?.isAlive) return true
          if (option.type === 'switch-pet') return pet === player.activePet || !this.canCommitTurnSwitch(player)
          return (
            option.type !== 'switch-skill' ||
            (pet !== player.activePet && player !== reward && !forced.includes(player)) ||
            (option.skill !== null && !pet.skills.some(s => s.id === option.skill)) ||
            (option.rage !== undefined && (!Number.isSafeInteger(option.rage) || option.rage < 0))
          )
        })
      )
        throw new Error('Invalid combined switch options')
    }
    for (const player of players) {
      const choice = player.selection
      if (!choice) continue
      if (!required.includes(player) || choice.player !== player.id)
        throw new Error('Invalid switch snapshot selection player')
      if (this.switchSkillOptions) {
        if (this.switchSkillOptions.some(option => sameSelection(option, choice))) continue
        throw new Error('Invalid combined switch selection')
      }
      if (choice.type === 'do-nothing' && player === reward && !forced.includes(player)) continue
      if (
        choice.type === 'switch-pet' &&
        player.team.some(pet => pet.id === choice.pet && pet !== player.activePet && pet.isAlive)
      )
        continue
      throw new Error('Invalid switch snapshot selection')
    }
  }

  // Legacy generator method removed - use startBattlePhased() instead

  public getPendingSwitchPlayer(): Player | undefined {
    // 查找需要强制更换但还没有做出选择的玩家
    return this.switchDecisionPlayers().find(player => !player.selection)
  }

  public clearSelections() {
    this.playerA.selection = null
    this.playerB.selection = null

    // 通知TimerManager选择状态已清理
    this.timerManager.handlePlayerSelectionChange(this.playerA.id, false)
    this.timerManager.handlePlayerSelectionChange(this.playerB.id, false)
  }

  public setSelection(selection: PlayerSelection): boolean {
    this.assertRunning()
    // Effect messages are observable while the input window is still being prepared.
    const phase = this.phaseManager.getCurrentPhase()
    if (phase instanceof SynchronousPhase) return false
    const player = [this.playerA, this.playerB].find(p => p.id === selection.player)
    if (!player) return false
    // Surrender ends the battle even when this player has already committed a switch or has no switch to make.
    if (selection.type === 'surrender') {
      if (this.status !== BattleStatus.OnBattle) return false
      if (this.currentPhase !== BattlePhase.SwitchPhase && !player.canSelect(selection)) return false
      this.recordSelection(selection)
      this.abandonPlayer(player.id)
      return true
    }
    if (this.switchSkillOptions && player.selection) return false
    if (
      this.simultaneousSwitchSkills &&
      this.currentPhase === BattlePhase.SwitchPhase &&
      !this.switchSkillOptions &&
      !this.lockedSwitchSkills
    )
      return false
    if (this.switchSkillOptions && (selection.type === 'switch-skill' || selection.type === 'use-skill')) {
      const { skill } = selection
      const pet = selection.type === 'switch-skill' ? selection.pet : player.activePet.id
      const option = this.switchSkillOptions.find(
        (s): s is SwitchSkillSelection =>
          s.type === 'switch-skill' && s.player === player.id && s.pet === pet && s.skill === skill,
      )
      if (!option) return false
      if (selection.type === 'use-skill') {
        const direct = staySkillAction(option, player.activePet)
        if (!direct || selection.target !== direct.target) return false
      }
      selection = option
    } else if (!player.canSelect(selection)) return false
    player.selection = { ...selection }
    this.recordSelection(selection)
    this.checkWaitingResolvers()

    // 通知TimerManager玩家选择状态变化
    this.timerManager.handlePlayerSelectionChange(selection.player, true)
    return true
  }

  private recordSelection(selection: PlayerSelection) {
    this.actionLog.push({
      sequence: this.actionLog.length,
      turn: this.currentTurn,
      phase: this.currentPhase,
      selection: JSON.parse(JSON.stringify(selection)) as PlayerSelection,
    })
  }

  /** Inputs accepted through setSelection only; runtime IDs are local to this Battle. */
  public getActionLog(): BattleActionRecord[] {
    return JSON.parse(JSON.stringify(this.actionLog)) as BattleActionRecord[]
  }

  public getAvailableSelection(playerId: playerId): PlayerSelection[] {
    const player = [this.playerA, this.playerB].find(p => p.id === playerId)
    if (!player || this.status === BattleStatus.Ended || (this.switchSkillOptions && player.selection)) return []
    if (
      this.simultaneousSwitchSkills &&
      this.currentPhase === BattlePhase.SwitchPhase &&
      !this.switchSkillOptions &&
      !this.lockedSwitchSkills
    )
      return []
    const choices = player.getAvailableSelection()
    // An empty list still means the host has no decision to collect from this seat.
    if (this.currentPhase === BattlePhase.SwitchPhase && choices.length)
      choices.push({ type: 'surrender', player: playerId })
    return choices
  }

  /**
   * 获取玩家计时器状态
   */
  public getPlayerTimerState(playerId: playerId) {
    return this.timerManager.getPlayerState(playerId)
  }

  /**
   * 获取所有玩家计时器状态
   */
  public getAllPlayerTimerStates() {
    return this.timerManager.getAllPlayerStates()
  }

  /**
   * 检查计时器是否启用
   */
  public isTimerEnabled(): boolean {
    return this.timerManager.isEnabled()
  }

  /**
   * 获取计时器配置
   */
  public getTimerConfig() {
    return this.timerManager.getConfig()
  }

  /**
   * 开始动画追踪
   */
  public startAnimation(source: string, expectedDuration: number, ownerId: playerId): string {
    return this.timerManager.startAnimation(source, expectedDuration, ownerId)
  }

  /**
   * 结束动画追踪
   */
  public endAnimation(animationId: string, actualDuration?: number): void {
    this.timerManager.endAnimation(animationId, actualDuration)
  }

  /**
   * 监听计时器事件
   */
  public onTimerEvent<K extends keyof Events>(eventType: K, handler: (data: Events[K]) => void): () => void {
    this.emitter.on(eventType, handler)
    return () => this.emitter.off(eventType, handler)
  }

  /**
   * 移除计时器事件监听器
   */
  public offTimerEvent<K extends keyof Events>(eventType: K, handler: (data: Events[K]) => void): void {
    this.emitter.off(eventType, handler)
  }

  private bothPlayersReady(): boolean {
    return !!this.playerA.selection && !!this.playerB.selection
  }

  public getVictor(surrender = false, reason?: 'surrender' | 'total_time_timeout') {
    if (surrender && this.victor) {
      this.resolveWaiting()
      const battleEndReason = reason || 'surrender'
      this.emitMessage(BattleMessageType.BattleEnd, { winner: this.victor.id, reason: battleEndReason })
      return this.victor
    }
    if (this.status != BattleStatus.Ended && this.isBattleEnded()) throw '战斗未结束'

    const playerAloose = this.playerA.team.every(pet => !pet.isAlive)
    const playerBloose = this.playerB.team.every(pet => !pet.isAlive)

    if (playerAloose && playerBloose) {
      this.emitMessage(BattleMessageType.BattleEnd, { winner: null, reason: 'all_pet_fainted' })
      return undefined
    } else if (playerAloose) {
      this.emitMessage(BattleMessageType.BattleEnd, { winner: this.playerB.id, reason: 'all_pet_fainted' })
      return this.playerB
    } else if (playerBloose) {
      this.emitMessage(BattleMessageType.BattleEnd, { winner: this.playerA.id, reason: 'all_pet_fainted' })
      return this.playerA
    }

    throw '不存在胜利者'
  }

  public abandonPlayer(playerId: playerId) {
    this.assertRunning()
    const abandonPlayer = [this.playerA, this.playerB].find(v => v.id === playerId)
    if (!abandonPlayer) return
    this.victor = this.getOpponent(abandonPlayer)
    this.status = BattleStatus.Ended
    this.currentPhase = BattlePhase.Ended
    // 停止所有计时器
    this.timerManager.stopAllTimers()
    this.getVictor(true)
  }

  toMessage(viewerId?: playerId, showHidden = false): BattleState {
    showHidden = showHidden || this.showHidden
    return {
      status: this.status,
      currentPhase: this.currentPhase,
      currentTurn: this.currentTurn,
      marks: this.marks.map(m => m.toMessage()),
      sequenceId: this.sequenceId, // 包含当前的序列ID
      players: [this.playerA, this.playerB].map(p => p.toMessage(viewerId, showHidden)),
    }
  }

  public getState(viewerId?: playerId, showHidden = false): BattleState {
    return this.toMessage(viewerId, showHidden)
  }

  // Phase handler methods for the new phase-based battle system

  // Event-driven waiting methods (no timers)
  private waitingResolvers: {
    switchSelections?: { players: Player[]; resolve: () => void }
    bothPlayersReady?: { resolve: () => void }
    inputReady?: Set<() => void>
  } = {}

  /** Wait for a decision phase to establish its input wait, or for execution to end. */
  public async waitForInputReady(): Promise<void> {
    this.assertRunning()
    if (this.waitingResolvers.bothPlayersReady || this.waitingResolvers.switchSelections || this.isBattleEnded()) return
    return new Promise<void>(resolve => {
      ;(this.waitingResolvers.inputReady ??= new Set()).add(resolve)
    })
  }

  private resolveInputReady(): void {
    const resolvers = this.waitingResolvers.inputReady
    delete this.waitingResolvers.inputReady
    for (const resolve of resolvers ?? []) resolve()
  }

  private switchSelectionsReady(players: Player[]): boolean {
    return players.every(player => {
      const type = player.selection?.type
      if (this.switchSkillOptions) return type === 'switch-skill' || type === 'switch-pet'
      return type === 'switch-pet' || (player === this.pendingFaintSwitch && type === 'do-nothing')
    })
  }

  public async waitForSwitchSelections(players: Player[]): Promise<void> {
    this.assertRunning()
    const allReady = this.switchSelectionsReady(players)

    if (allReady) {
      return
    }

    // 检查战斗是否已结束，避免无限等待
    if (this.isBattleEnded()) {
      this.logger.warn({ battleId: this.id }, 'Battle ended while waiting for switch selections')
      return
    }

    return new Promise<void>(resolve => {
      this.waitingResolvers.switchSelections = {
        players,
        resolve,
      }
      this.resolveInputReady()
    })
  }

  public async waitForBothPlayersReady(): Promise<void> {
    this.assertRunning()
    // Check if already ready
    if (this.bothPlayersReady()) {
      return
    }

    // 检查战斗是否已结束，避免无限等待
    if (this.isBattleEnded()) {
      this.logger.warn({ battleId: this.id }, 'Battle ended while waiting for players ready')
      return
    }

    return new Promise<void>(resolve => {
      this.waitingResolvers.bothPlayersReady = {
        resolve,
      }
      this.resolveInputReady()
    })
  }

  // Called when a player makes a selection to check if any waiting promises should resolve
  private checkWaitingResolvers(): void {
    // Check switch selections
    if (this.waitingResolvers.switchSelections) {
      const { players, resolve } = this.waitingResolvers.switchSelections

      const allReady = this.switchSelectionsReady(players)

      if (allReady) {
        this.waitingResolvers.switchSelections = undefined
        resolve()
      }
    }

    // Check both players ready
    if (this.waitingResolvers.bothPlayersReady) {
      const { resolve } = this.waitingResolvers.bothPlayersReady
      if (this.bothPlayersReady()) {
        this.waitingResolvers.bothPlayersReady = undefined
        resolve()
      }
    }
  }

  public assertRunning(): void {
    this.executionBudget.assertActive()
    if (this.cancelled) throw new Error('Battle cancelled')
  }

  private resolveWaiting(): void {
    this.resolveInputReady()
    const waiting = this.waitingResolvers
    this.waitingResolvers = {}
    waiting.bothPlayersReady?.resolve()
    waiting.switchSelections?.resolve()
  }

  public cleanup(): Promise<void> {
    this.cleanupPromise ??= this.performCleanup()
    return this.cleanupPromise
  }
  private async performCleanup(): Promise<void> {
    this.cancelled = true
    this.resolveWaiting()
    this.clearListeners()
    await this.phaseManager.cleanup()

    // Clean up timer manager
    this.timerManager.cleanup()

    // Clean up all AttributeSystem instances associated with this battle
    const attributeCleanedCount = AttributeSystem.cleanupBattle(this.id)
    if (attributeCleanedCount > 0) {
      this.logger.info(`Battle ${this.id} cleanup: removed ${attributeCleanedCount} AttributeSystem instances`)
    }

    // Clean up all ConfigSystem instances associated with this battle
    const configCleanedCount = ConfigSystem.cleanupBattle(this.id)
    if (configCleanedCount > 0) {
      this.logger.info(`Battle ${this.id} cleanup: removed ${configCleanedCount} ConfigSystem instances`)
    }
  }
}
