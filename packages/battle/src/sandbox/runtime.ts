import { releaseProxy } from 'comlink'
import type { ContentPrototypeData } from '../engine/content/definition-catalog'
import type { BattleOptions } from '../engine/api'
import type { Battle } from '../engine/battle'
import { AIPlayer } from '../engine/player'
import { LocalBattleSystem, type NativeBattleHostOptions, type NativeMessageView } from '../host/local-battle'
import { prepareSandboxContent, type SandboxContent, type SandboxContentOptions } from './content'
import { SandboxFault, sandboxPolicy, type EffectModuleArtifact } from './contracts'
import type { BattleMessage, Events } from '@arcadia-eternity/const'

export interface SandboxEnvironment {
  readonly revision: string
  readonly data: ContentPrototypeData
  readonly modules: readonly {
    readonly artifact: EffectModuleArtifact
    readonly namespace: string
    readonly role: 'catalog' | 'behaviors'
  }[]
}
export interface SandboxBattleInput {
  readonly opening?: {
    health: readonly number[]
    rage: number
    opponentRage: number
    tactical: boolean
    clearStageEffect?: string
    extraSkills?: readonly (readonly string[])[]
    phases?: string[][]
  }
  readonly environment: SandboxEnvironment
  readonly players: readonly unknown[]
  readonly aiPlayerIds?: readonly string[]
  readonly options?: BattleOptions
  readonly hostOptions?: NativeBattleHostOptions
}
export interface SandboxRuntimeOptions {
  readonly sessionId: number
  readonly reuseContent: boolean
  readonly grouping: 'package' | 'environment'
  readonly maxConcurrentSessions?: number
}
const timerEvents = [
  'timerStart',
  'timerUpdate',
  'timerPause',
  'timerResume',
  'timerTimeout',
  'teamSelectionTimerStart',
  'teamSelectionTimerStop',
  'teamSelectionTimeout',
  'timerSnapshot',
  'timerStateChange',
  'animationStart',
  'animationEnd',
] as const satisfies readonly (keyof Events)[]
export type SandboxEvent =
  | { readonly kind: 'battle'; readonly subscription: number; readonly message: BattleMessage }
  | { readonly kind: 'timer'; readonly type: keyof Events; readonly data: Events[keyof Events] }
  | { readonly kind: 'input'; readonly data: Parameters<Parameters<LocalBattleSystem['onInputAccepted']>[0]>[0] }
const battleMethods = [
  'ready',
  'getState',
  'getAvailableSelection',
  'runTrainingCommand',
  'submitAction',
  'isTimerEnabled',
  'getPlayerTimerState',
  'getAllPlayerTimerStates',
  'getTimerConfig',
  'startAnimation',
  'endAnimation',
  'startReconnectGraceTimer',
  'cancelReconnectGraceTimer',
  'createRuntimeSnapshot',
  'restoreRuntimeSnapshot',
  'getInitialFingerprint',
  'waitForPendingDecision',
  'waitForCompletion',
] as const
export type BattleMethod = (typeof battleMethods)[number]

class SandboxEnvironmentContentCache {
  private key?: string
  private loading?: Promise<SandboxContent>
  private disposed = false

  constructor(private readonly vmOptions: Pick<SandboxContentOptions, 'catalogMs' | 'policy'>) {}

  load(
    input: Pick<SandboxBattleInput, 'environment' | 'options'>,
    grouping: SandboxRuntimeOptions['grouping'],
  ): Promise<SandboxContent> {
    if (this.disposed) throw new SandboxFault('disposed', 'battle', 'Environment worker disposed')
    const key = JSON.stringify([input.environment, input.options?.skillParameters, grouping])
    if (this.key && this.key !== key) throw new SandboxFault('artifact', 'battle', 'Worker environment mismatch')
    this.key = key
    return (this.loading ??= prepareSandboxContent(input.environment, {
      skillParameters: input.options?.skillParameters,
      grouping,
      ...this.vmOptions,
    }))
  }

  async assertHealthy(): Promise<void> {
    if (this.disposed) throw new SandboxFault('disposed', 'battle', 'Environment worker disposed')
    const content = await this.loading
    content?.assertHealthy()
  }

  async dispose(): Promise<void> {
    this.disposed = true
    const content = await this.loading?.catch(() => undefined)
    content?.dispose()
  }
}

/** One active battle session. Healthy pooled workers retain their immutable executable content. */
export class SandboxBattleRuntime {
  private effects?: SandboxContent
  private readonly subscriptions: (() => void)[] = []
  private system?: LocalBattleSystem
  private battle?: Battle
  private initialized = false
  private sessionId = 0
  private reuseContent = false
  private lifecycle = 0
  private preparing = false
  private effectsSessionActive = false
  private environment?: string
  private grouping?: SandboxRuntimeOptions['grouping']
  private ending = false
  private invocations = 0
  private readonly drained: (() => void)[] = []
  private endingTask?: Promise<void>
  private closed = false
  private failure?: Error
  private revision?: string
  private readonly events: SandboxEvent[] = []
  private sending = false
  private delivery?: Promise<void>
  private emit?: (event: SandboxEvent) => Promise<void>
  private readonly battleSubscriptions = new Map<number, () => void>()
  private preparedSession?: number
  private ownsEffects = false
  constructor(
    private readonly vmOptions: Pick<SandboxContentOptions, 'catalogMs' | 'policy'> = {},
    private readonly environmentContent?: SandboxEnvironmentContentCache,
  ) {}
  private async loadEnvironment(
    input: Pick<SandboxBattleInput, 'environment' | 'options'>,
    grouping: SandboxRuntimeOptions['grouping'],
    reuseContent: boolean,
  ) {
    const environment = JSON.stringify([input.environment, input.options?.skillParameters, grouping])
    if (this.effects && (this.environment !== environment || this.grouping !== grouping))
      throw new SandboxFault('artifact', 'battle', 'Worker environment mismatch')
    if (!this.effects) {
      if (reuseContent && this.environmentContent) {
        this.effects = await this.environmentContent.load(input, grouping)
      } else {
        this.effects = await prepareSandboxContent(input.environment, {
          skillParameters: input.options?.skillParameters,
          grouping,
          ...this.vmOptions,
        })
        this.ownsEffects = true
      }
      this.environment = environment
      this.grouping = grouping
    }
    return this.effects
  }

  async prepareEnvironment(input: Pick<SandboxBattleInput, 'environment' | 'options'>, options: SandboxRuntimeOptions) {
    if (this.initialized || this.preparing || this.closed || this.ending || this.failure)
      throw new SandboxFault('worker', 'battle', 'Worker is unavailable')
    const lifecycle = this.lifecycle
    this.preparing = true
    try {
      await this.loadEnvironment(input, options.grouping, options.reuseContent)
      if (this.lifecycle !== lifecycle || this.closed || this.ending)
        throw new SandboxFault('disposed', 'battle', 'Battle preparation cancelled')
      this.preparedSession = options.sessionId
    } finally {
      if (this.lifecycle === lifecycle) this.preparing = false
    }
  }

  async initialize(
    input: SandboxBattleInput,
    emit: (event: SandboxEvent) => Promise<void>,
    options: SandboxRuntimeOptions = { sessionId: 0, reuseContent: false, grouping: 'package' },
  ): Promise<void> {
    if (this.initialized || this.closed || this.ending || this.failure)
      throw new SandboxFault('worker', 'battle', 'Worker is unavailable')
    if (
      !Number.isSafeInteger(options.sessionId) ||
      options.sessionId < 0 ||
      typeof options.reuseContent !== 'boolean' ||
      (options.maxConcurrentSessions !== undefined &&
        (!Number.isSafeInteger(options.maxConcurrentSessions) || options.maxConcurrentSessions <= 0)) ||
      !['package', 'environment'].includes(options.grouping)
    )
      throw new SandboxFault('artifact', 'battle', 'Invalid runtime options')
    const lifecycle = this.lifecycle
    this.sessionId = options.sessionId
    this.reuseContent = options.reuseContent
    this.endingTask = undefined
    this.initialized = true
    this.emit = emit
    try {
      if (
        !input ||
        !input.environment ||
        !Array.isArray(input.environment.modules) ||
        input.environment.modules.length > sandboxPolicy.packagesPerBattle ||
        !Array.isArray(input.players) ||
        input.players.length !== 2
      )
        throw new SandboxFault('artifact', 'battle', 'Invalid battle input')
      if (this.effects && !options.reuseContent && this.preparedSession !== options.sessionId)
        throw new SandboxFault('artifact', 'battle', 'Worker environment mismatch')
      const effects = await this.loadEnvironment(input, options.grouping, options.reuseContent)
      if (this.lifecycle !== lifecycle || this.closed || this.ending)
        throw new SandboxFault('disposed', 'battle', 'Battle initialization cancelled')
      this.preparedSession = undefined
      this.revision = effects.content.revision
      effects.beginSession(options.maxConcurrentSessions ?? 1)
      this.effectsSessionActive = true
      const { content } = effects
      this.health()
      const [first, second] = content.parsePlayers(input.players, {
        aiPlayerIds: input.aiPlayerIds,
        individualValueMax: input.options?.individualValueMax,
        enhancementActive: input.options?.enhancementActive === true,
      })
      if (input.opening) {
        const { health, rage, opponentRage, tactical, extraSkills } = input.opening
        if (
          !(second instanceof AIPlayer) ||
          health.length !== first.team.length ||
          !health.every(value => value > 0 && value <= 1) ||
          ![rage, opponentRage].every(value => Number.isInteger(value) && value >= 0 && value <= 100)
        )
          throw new Error('Invalid local battle opening')
        extraSkills?.forEach((skills, index) => {
          const pet = second.team[index]
          if (!pet || skills.length > 12) throw new Error('Invalid opponent loadout')
          for (const id of skills) {
            const skill = content.skills.find(entry => entry.id === id)
            if (!skill || pet.baseSkills.includes(skill)) throw new Error('Invalid opponent skill')
            pet.baseSkills.push(skill)
          }
        })
        first.currentRage = rage
        second.currentRage = opponentRage
        if (tactical) {
          second.tactical = { clearStageEffect: input.opening.clearStageEffect }
          const phases = input.opening.phases
          if (phases) {
            const ids = new Set<string>(second.team[0].baseSkills.map(skill => skill.id))
            if (
              phases.length < 2 ||
              phases.length > 5 ||
              phases.some(pattern => !pattern.length || pattern.length > 20 || pattern.some(id => !ids.has(id)))
            )
              throw Error('Invalid boss pattern')
            second.tactical.boss = { phases, phase: 0, actions: 0 }
          }
        }
      }
      this.battle = content.createBattle(first, second, input.options)
      input.opening?.health.forEach((fraction, index) => {
        const pet = first.team[index]
        pet.currentHp = Math.max(1, Math.round(pet.stat.maxHp * fraction))
      })
      this.observe(this.battle)
      this.system = new LocalBattleSystem(
        this.battle,
        {
          snapshot: content.snapshot,
          restore: value => {
            const restored = content.restore(value)
            this.observe(restored)
            this.battle = restored
            return restored
          },
        },
        input.hostOptions,
      )
      this.subscriptions.push(this.system.onInputAccepted(data => this.enqueue({ kind: 'input', data }, emit)))
      for (const type of timerEvents)
        this.subscriptions.push(
          this.system.onTimerEvent(type, data => this.enqueue({ kind: 'timer', type, data }, emit)),
        )
    } catch (error) {
      await this.dispose()
      throw error
    }
  }
  subscribeBattle(id: number, options?: NativeMessageView, sessionId?: number): void {
    this.assertSession(sessionId)
    this.health(sessionId)
    if (
      !this.system ||
      !Number.isSafeInteger(id) ||
      id < 1 ||
      this.battleSubscriptions.has(id) ||
      this.battleSubscriptions.size >= 128
    )
      throw new SandboxFault('permission', 'battle', 'Invalid battle subscription')
    this.battleSubscriptions.set(
      id,
      this.system.BattleEvent(
        message => this.enqueue({ kind: 'battle', subscription: id, message }, this.emit!),
        options,
        true, // Worker subscribers enqueue detached messages and cannot mutate this battle during dispatch.
      ),
    )
  }
  unsubscribeBattle(id: number, sessionId?: number): void {
    this.assertSession(sessionId)
    this.battleSubscriptions.get(id)?.()
    this.battleSubscriptions.delete(id)
  }
  private observe(battle: Battle) {
    this.subscriptions.push(
      battle.executionBudget.observe(() => {
        this.effects?.assertHealthy()
      }),
    )
  }
  private enqueue(event: SandboxEvent, emit: (event: SandboxEvent) => Promise<void>): void {
    if (this.closed || this.ending || this.failure) return
    if (
      this.events.length >= 4096 ||
      new TextEncoder().encode(JSON.stringify(event)).byteLength > sandboxPolicy.outputBytes
    ) {
      this.failure = new SandboxFault('budget', 'battle', 'Battle event queue or size limit exceeded')
      this.battle?.executionBudget.fail(this.failure)
      throw this.failure
    }
    this.events.push(event)
    if (this.sending) return
    this.sending = true
    this.delivery = (async () => {
      try {
        while (!this.closed && !this.ending && this.events.length) await emit(this.events.shift()!)
      } catch (error) {
        this.failure = new SandboxFault(
          'worker',
          'battle',
          error instanceof Error ? error.message : 'Event delivery failed',
        )
      } finally {
        this.sending = false
      }
    })()
  }
  private assertSession(sessionId?: number): void {
    if (!this.initialized || this.ending || (sessionId !== undefined && sessionId !== this.sessionId))
      throw new SandboxFault('disposed', 'battle', 'Battle session expired')
  }
  health(sessionId?: number): { packages: number; vms: number; state: 'ready' } {
    if (sessionId !== undefined) this.assertSession(sessionId)
    if (this.closed) throw new SandboxFault('disposed', 'battle', 'Worker disposed')
    if (this.failure) throw this.failure
    this.effects?.assertHealthy()
    this.battle?.executionBudget.assertActive()
    return { packages: this.effects?.packageCount ?? 0, vms: this.effects?.vmCount ?? 0, state: 'ready' }
  }
  async invoke(method: BattleMethod, args: unknown[], sessionId?: number): Promise<unknown> {
    this.assertSession(sessionId)
    this.health(sessionId)
    if (!this.system || !battleMethods.includes(method) || !Array.isArray(args) || args.length > 4)
      throw new SandboxFault('permission', 'battle', 'Unknown battle operation')
    if (method === 'restoreRuntimeSnapshot') {
      const snapshot = args[0] as { payload?: unknown } | undefined
      if (
        typeof snapshot?.payload !== 'string' ||
        new TextEncoder().encode(snapshot.payload).byteLength > sandboxPolicy.outputBytes
      )
        throw new Error('Invalid or oversized runtime snapshot')
      const payload = JSON.parse(snapshot.payload) as { battle?: { catalog?: unknown } } | null
      if (payload?.battle?.catalog !== this.revision) throw new Error('Snapshot content revision mismatch')
    }
    const session = this.sessionId
    const system = this.system
    const fn = system[method] as (...args: unknown[]) => unknown
    this.invocations++
    try {
      const value: unknown = await fn.apply(system, args)
      if (method === 'ready')
        void system.waitForCompletion().catch(error => {
          if (this.closed || this.ending || session !== this.sessionId) return
          this.failure = error instanceof Error ? error : new SandboxFault('execution', 'battle', String(error))
        })
      this.assertSession(session)
      this.health(session)
      await this.delivery
      this.assertSession(session)
      this.health(session)
      if (new TextEncoder().encode(JSON.stringify(value)).byteLength > sandboxPolicy.outputBytes)
        throw new SandboxFault('budget', 'battle', 'Battle output limit')
      return value
    } catch (error) {
      this.assertSession(session)
      this.health(session)
      throw error
    } finally {
      this.invocations--
      if (!this.invocations) for (const resolve of this.drained.splice(0)) resolve()
    }
  }
  endSession(sessionId?: number): Promise<void> {
    if (sessionId !== undefined && sessionId !== this.sessionId)
      return Promise.reject(new SandboxFault('disposed', 'battle', 'Battle session expired'))
    if (this.endingTask) return this.endingTask
    if (!this.initialized && !this.preparing && !this.effectsSessionActive) return Promise.resolve()
    this.lifecycle++
    this.ending = true
    return (this.endingTask = (async () => {
      for (const detach of this.battleSubscriptions.values()) detach()
      this.battleSubscriptions.clear()
      for (const detach of this.subscriptions.splice(0)) detach()
      this.events.length = 0
      let failure: unknown = this.failure
      let cleanupFailure: unknown
      try {
        this.effects?.assertHealthy()
      } catch (error) {
        cleanupFailure ??= error
      }
      try {
        this.battle?.executionBudget.assertActive()
      } catch (error) {
        failure ??= error
      }
      try {
        if (this.system) await this.system.cleanup()
        else await this.battle?.cleanup()
      } catch (error) {
        cleanupFailure ??= error
      }
      try {
        await this.delivery
        if (this.invocations) await new Promise<void>(resolve => this.drained.push(resolve))
      } catch (error) {
        cleanupFailure ??= error
      }
      if (this.effectsSessionActive && !cleanupFailure) {
        try {
          this.effects?.assertHealthy()
          this.effects?.endSession()
          this.effectsSessionActive = false
        } catch (error) {
          cleanupFailure ??= error
        }
      }
      this.system = undefined
      this.battle = undefined
      this.delivery = undefined
      this.sending = false
      if (this.emit) (this.emit as typeof this.emit & { [releaseProxy](): void })[releaseProxy]()
      this.emit = undefined
      this.initialized = false
      this.preparing = false
      this.ending = false
      failure ??= this.failure
      if (failure && !this.failure) {
        this.failure =
          failure instanceof Error
            ? failure
            : new SandboxFault(
                'worker',
                'battle',
                typeof failure === 'string' ? failure : 'Battle session cleanup failed',
              )
      }
      if (cleanupFailure) {
        this.failure =
          cleanupFailure instanceof Error
            ? cleanupFailure
            : new SandboxFault(
                'worker',
                'battle',
                typeof cleanupFailure === 'string' ? cleanupFailure : 'Battle session cleanup failed',
              )
        throw this.failure
      }
      if (!this.reuseContent) {
        if (this.ownsEffects) this.effects?.dispose()
        this.effects = undefined
        this.ownsEffects = false
        this.closed = true
      }
    })())
  }
  async dispose(): Promise<void> {
    if (this.closed && !this.effects) return
    this.closed = true
    try {
      await this.endSession()
    } finally {
      if (this.ownsEffects) this.effects?.dispose()
      this.effects = undefined
      this.ownsEffects = false
    }
  }
}

/** One environment worker routes concurrent battle sessions over one prepared content catalog. */
export class SandboxBattleWorkerRuntime {
  private readonly sessions = new Map<number, SandboxBattleRuntime>()
  private readonly environmentContent: SandboxEnvironmentContentCache
  private disposed = false

  constructor(private readonly vmOptions: Pick<SandboxContentOptions, 'catalogMs' | 'policy'> = {}) {
    this.environmentContent = new SandboxEnvironmentContentCache(vmOptions)
  }

  private session(sessionId: number, reuseContent: boolean): SandboxBattleRuntime {
    if (this.disposed) throw new SandboxFault('disposed', 'battle', 'Environment worker disposed')
    if (!Number.isSafeInteger(sessionId) || sessionId < 0)
      throw new SandboxFault('artifact', 'battle', 'Invalid battle session')
    let runtime = this.sessions.get(sessionId)
    if (!runtime) {
      runtime = new SandboxBattleRuntime(this.vmOptions, reuseContent ? this.environmentContent : undefined)
      this.sessions.set(sessionId, runtime)
    }
    return runtime
  }

  async prepareEnvironment(
    input: Pick<SandboxBattleInput, 'environment' | 'options'>,
    options: SandboxRuntimeOptions,
  ): Promise<void> {
    const runtime = this.session(options.sessionId, options.reuseContent)
    try {
      await runtime.prepareEnvironment(input, options)
    } catch (error) {
      this.sessions.delete(options.sessionId)
      await runtime.dispose()
      throw error
    }
  }

  async initialize(
    input: SandboxBattleInput,
    emit: (event: SandboxEvent) => Promise<void>,
    options: SandboxRuntimeOptions,
  ): Promise<void> {
    const runtime = this.session(options.sessionId, options.reuseContent)
    try {
      await runtime.initialize(input, emit, options)
    } catch (error) {
      this.sessions.delete(options.sessionId)
      await runtime.dispose()
      if (options.reuseContent) {
        try {
          await this.environmentContent.assertHealthy()
        } catch (cacheError) {
          const detail =
            cacheError instanceof Error ? cacheError.message : 'Shared environment content could not be prepared'
          const failure = new SandboxFault(
            'worker',
            'battle',
            `Shared environment worker initialization failed: ${detail}`,
          )
          Object.defineProperty(failure, 'name', { value: 'SandboxWorkerFatalFault' })
          throw failure
        }
      }
      throw error
    }
  }

  health(sessionId: number): ReturnType<SandboxBattleRuntime['health']> {
    const runtime = this.sessions.get(sessionId)
    if (!runtime) throw new SandboxFault('disposed', 'battle', 'Battle session expired')
    return runtime.health(sessionId)
  }

  invoke(method: BattleMethod, args: unknown[], sessionId: number): Promise<unknown> {
    const runtime = this.sessions.get(sessionId)
    if (!runtime) throw new SandboxFault('disposed', 'battle', 'Battle session expired')
    return runtime.invoke(method, args, sessionId)
  }

  subscribeBattle(id: number, options: NativeMessageView | undefined, sessionId: number): void {
    const runtime = this.sessions.get(sessionId)
    if (!runtime) throw new SandboxFault('disposed', 'battle', 'Battle session expired')
    runtime.subscribeBattle(id, options, sessionId)
  }

  unsubscribeBattle(id: number, sessionId: number): void {
    const runtime = this.sessions.get(sessionId)
    if (!runtime) throw new SandboxFault('disposed', 'battle', 'Battle session expired')
    runtime.unsubscribeBattle(id, sessionId)
  }

  async endSession(sessionId: number): Promise<void> {
    const runtime = this.sessions.get(sessionId)
    if (!runtime) return
    await runtime.endSession(sessionId)
    this.sessions.delete(sessionId)
  }

  async dispose(): Promise<void> {
    if (this.disposed) return
    this.disposed = true
    const sessions = [...this.sessions.values()]
    this.sessions.clear()
    await Promise.allSettled(sessions.map(runtime => runtime.dispose()))
    await this.environmentContent.dispose()
  }
}

export type SandboxWorkerRemote = Pick<
  SandboxBattleWorkerRuntime,
  | 'prepareEnvironment'
  | 'initialize'
  | 'health'
  | 'invoke'
  | 'endSession'
  | 'dispose'
  | 'subscribeBattle'
  | 'unsubscribeBattle'
>
