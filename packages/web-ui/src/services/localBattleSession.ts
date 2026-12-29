import { resolveEnvironmentBattleOptions } from '@arcadia-eternity/const'
import { toRaw } from 'vue'
import { drawRandomBattleTeams } from '@arcadia-eternity/battle/engine'
import { assertPlayableTeam, resolveEnvironmentMechanics } from '@arcadia-eternity/content-sdk/environment-rules'
import { isNavigationFailure, type NavigationFailure } from 'vue-router'
import type { IBattleSystem } from '@arcadia-eternity/interface'
import type { useBattleStore } from '@/stores/battle'
import type { useGameDataStore } from '@/stores/gameData'
import {
  createSandboxWebBattleSession,
  type NativeWebPlayer,
  type NativeWebBattleConfig,
  type WebBattleHost,
} from './nativeBattleFactory'
import type { SandboxEnvironment, WorkerBattleSystem } from '@arcadia-eternity/battle/sandbox'
import { getBattleWorkers } from './sandboxBattleWorkers'
import { readExplicitWebRuntime } from './preparedWebEnvironment'
import { acquireLocalContent, type LocalBattleContent as Content } from './localContent'
import { attachTrainingKit, trainingKitId, trainingOpponent } from './trainingKit'

type SessionState = 'configuring' | 'starting' | 'routing' | 'active' | 'disposed'
type BattleStore = Pick<
  ReturnType<typeof useBattleStore>,
  'battleInterface' | 'initBattle' | 'resetBattleWithoutSurrender'
>
interface Destination {
  data: ReturnType<typeof useGameDataStore>
  battle: BattleStore
  navigate(): Promise<void | NavigationFailure>
}
type Prepared = Awaited<ReturnType<typeof createSandboxWebBattleSession>>
export type LocalBattleEnvironment = Pick<Content, 'gameplayRevision' | 'draftRevision' | 'rules'> & {
  dummyIssue?: string
}
interface Attempt {
  native: Prepared['system']
  system: IBattleSystem & Pick<WebBattleHost, 'runTrainingCommand'>
  stopped?: Promise<void>
}
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

function teamError(rules: Content['rules'], data: Destination['data'], player: NativeWebPlayer, label: string) {
  try {
    assertPlayableTeam(
      rules,
      player.team,
      data.getSpecies,
      data.getNature,
      data.getEnhancement,
      data.getSkill,
      data.getMark,
    )
  } catch (error) {
    let reason = error instanceof Error ? error.message : '队伍不符合环境规则'
    if (
      error instanceof Error &&
      'code' in error &&
      error.code === 'ENVIRONMENT_TEAM_REJECTED' &&
      'detail' in error &&
      typeof error.detail === 'string'
    ) {
      reason = error.detail
    }
    return new Error(`${label}：${reason}`, { cause: error })
  }
}

/** Owns one configuration → battle handoff and every temporary object it creates.
 * Failed launches can retry while the configuration is open. Disposal is terminal.
 */
export class LocalBattleSession {
  #state: SessionState = 'configuring'
  #configurationGone = false
  #preparing?: Promise<Attempt>
  #launch?: AbortController
  #attempt?: Attempt
  #battle?: BattleStore
  #disposing?: Promise<void>
  #content?: Content
  #contentReady?: Promise<LocalBattleEnvironment | undefined>
  readonly #configurationAbort = new AbortController()
  #runtime?: SandboxEnvironment
  #preparedWorker?: WorkerBattleSystem
  #restoreDisplay?: () => void
  constructor(private readonly create = createSandboxWebBattleSession) {}
  get state() {
    return this.#state
  }
  /** The configuration and its eventual battle share one successful selection. */
  prepareContent(
    data: Destination['data'],
    environmentId?: string,
    packages: string[] = [],
  ): Promise<LocalBattleEnvironment | undefined> {
    this.#contentReady ??= (async () => {
      const { signal } = this.#configurationAbort
      const kit = packages.includes(trainingKitId)
      let content: Content | undefined = await acquireLocalContent(
        environmentId,
        packages.filter(id => id !== trainingKitId),
        signal,
      )
      if (this.state === 'disposed') {
        await content?.release()
        return
      }
      if (!content) {
        if (packages.length) throw Error('请先选择本地环境')
        return
      }
      try {
        if (kit) content = await attachTrainingKit(content, signal)
        if (signal.aborted) {
          await content.release()
          return
        }
        const { rules, effectMarkRelations } = content
        this.#restoreDisplay = data.useLocalBattleContent(content.content, {
          environmentId: content.environmentId,
          environmentVersion: content.environmentVersion,
          packages: content.packages,
          pinned: true,
          rules,
          effectMarkRelations,
        })
      } catch (error) {
        await content.release()
        throw error
      }
      this.#content = content
      const { rules, draftRevision, gameplayRevision } = content
      const dummyIssue = kit ? teamError(rules, data, trainingOpponent(), '训练沙包')?.message : undefined
      return { rules, draftRevision, gameplayRevision, dummyIssue }
    })().catch(error => {
      this.#contentReady = undefined
      throw error
    })
    return this.#contentReady
  }
  async prepareSandbox(onFault: (message: string) => void): Promise<void> {
    if (this.#preparedWorker?.status().state === 'preparing') return
    const { signal } = this.#configurationAbort
    signal.throwIfAborted()
    const environment = this.#runtime ?? (await (this.#content?.readRuntime(signal) ?? readExplicitWebRuntime(signal)))
    signal.throwIfAborted()
    this.#runtime = environment
    const worker = await getBattleWorkers().prepareEnvironment(
      environment,
      this.#content?.rules?.skillParameters,
      signal,
    )
    if (signal.aborted) {
      await worker.cleanup()
      signal.throwIfAborted()
    }
    this.#preparedWorker = worker
    worker.onClosed(() => {
      const fault = worker.status().fault
      if (fault && this.#preparedWorker === worker && this.#state === 'configuring') onFault(fault)
    })
  }
  async #releaseContent() {
    const content = this.#content
    this.#content = undefined
    this.#restoreDisplay?.()
    this.#restoreDisplay = undefined
    await content?.release()
  }

  async start(
    first: NativeWebPlayer,
    second: NativeWebPlayer,
    config: NativeWebBattleConfig,
    target: Destination,
  ): Promise<boolean> {
    if (this.#state !== 'configuring') throw new Error('当前对战会话无法重复启动，请重新准备对战')
    this.#state = 'starting'
    const launch = new AbortController()
    this.#launch = launch
    let attempt: Attempt | undefined
    let activated = false
    try {
      const options = structuredClone(toRaw(config))
      const firstInput = copy(first),
        secondInput = copy(second)
      this.#preparing = (async () => {
        await this.prepareContent(target.data)
        launch.signal.throwIfAborted()
        const rules = this.#content?.rules
        // Only the captured environment can opt into doubles. Legacy rules are singles.
        Object.assign(options, { format: 'singles' }, resolveEnvironmentBattleOptions(rules))
        if (options.format === 'doubles') {
          options.showHidden = false
          options.teamSelection = undefined
        }
        if (rules?.team?.randomPool) {
          options.showHidden = false
          ;[firstInput.team, secondInput.team] = drawRandomBattleTeams(rules, options.rngSeed)
        }
        for (const [player, label] of [
          [firstInput, '玩家1'],
          [secondInput, '玩家2'],
        ] as const) {
          if (options.format === 'doubles' && (player.team.length < 2 || player.team.length > 6))
            throw new Error(`${label}的双打队伍需要 2 到 6 只精灵`)
          const issue = teamError(rules, target.data, player, `${label}队伍`)
          if (issue) throw issue
        }
        const environment = this.#runtime ?? (await this.#content?.readRuntime(launch.signal))
        launch.signal.throwIfAborted()
        const mechanics = resolveEnvironmentMechanics(rules)
        const worker = this.#preparedWorker
        const prepared = await this.create(
          firstInput,
          secondInput,
          target.data,
          {
            ...options,
            training: options.format !== 'doubles',
            skillParameters: rules?.skillParameters,
            matchups: rules?.matchups,
            individualValueMax: mechanics.individualValues.max,
            enhancementActive: mechanics.enhancement.mode === 'active',
            allowFaintSwitch: mechanics.allowFaintSwitch,
            ...(environment ? { environment } : {}),
          },
          launch.signal,
          undefined,
          worker,
        )
        this.#preparedWorker = undefined
        return this.#manage(prepared)
      })()
      attempt = await this.#preparing
      this.#preparing = undefined
      if (this.state === 'disposed') return false
      this.#attempt = attempt
      this.#battle = target.battle
      const current = () => this.#attempt === attempt && this.#state !== 'disposed'
      const initial = await attempt.system.getState(undefined, true)
      if (!current()) return false
      const player = initial.players[0]?.id
      if (!player) throw new Error('战斗初始化失败：无法解析玩家 ID')
      await target.battle.initBattle(attempt.system, player, 'local', current)
      if (!current()) return false
      this.#state = 'routing'
      const navigation = await target.navigate()
      if (isNavigationFailure(navigation)) throw new Error('未能进入战斗界面，请重试')
      if (!current()) return false
      this.#state = 'active'
      activated = true
      return true
    } catch (error) {
      if (launch.signal.aborted) return false
      throw error
    } finally {
      if (this.#launch === launch) this.#launch = undefined
      if (!activated) {
        if (this.#attempt === attempt) this.#attempt = undefined
        try {
          if (attempt) {
            try {
              await this.#stop(attempt)
            } finally {
              if (target.battle.battleInterface === attempt.system) await target.battle.resetBattleWithoutSurrender()
            }
          }
        } finally {
          this.#preparing = undefined
          if (this.state !== 'disposed') this.#state = 'configuring'
          if (this.#configurationGone) await this.dispose()
        }
      }
    }
  }

  /** Configuration unmount may be the intended transfer into /battle. */
  releaseConfiguration(): Promise<void> {
    this.#configurationGone = true
    return this.#state === 'routing' || this.#state === 'active' ? Promise.resolve() : this.dispose()
  }
  #invalidate() {
    this.#state = 'disposed'
    this.#configurationAbort.abort()
    this.#runtime = undefined
    this.#launch?.abort()
    this.#attempt = undefined
    this.#battle = undefined
  }
  dispose(): Promise<void> {
    if (this.#disposing) return this.#disposing
    const attempt = this.#attempt,
      preparing = this.#preparing,
      battle = this.#battle
    this.#invalidate()
    this.#preparing = undefined
    const stopped = attempt ? this.#stop(attempt) : Promise.resolve()
    this.#disposing = (async () => {
      try {
        await this.#preparedWorker?.cleanup()
        this.#preparedWorker = undefined
        await stopped
        if (preparing)
          await preparing.then(
            value => this.#stop(value),
            () => {},
          )
      } finally {
        if (attempt && battle?.battleInterface === attempt.system) await battle.resetBattleWithoutSurrender()
        await this.#contentReady?.catch(() => {})
        await this.#releaseContent()
      }
    })()
    return this.#disposing
  }
  #stop(attempt: Attempt): Promise<void> {
    if (attempt.stopped) return attempt.stopped
    attempt.stopped = Promise.resolve().then(() => attempt.native.cleanup())
    return attempt.stopped
  }
  #manage(prepared: Prepared): Attempt {
    const native = prepared.system
    const attempt: Attempt = {
      native,
      system: {
        ready: native.ready.bind(native),
        runTrainingCommand: command => native.runTrainingCommand(command),
        getState: native.getState.bind(native),
        getAvailableSelection: native.getAvailableSelection.bind(native),
        submitAction: native.submitAction.bind(native),
        BattleEvent: native.BattleEvent.bind(native),
        isTimerEnabled: native.isTimerEnabled.bind(native),
        getPlayerTimerState: native.getPlayerTimerState.bind(native),
        getAllPlayerTimerStates: native.getAllPlayerTimerStates.bind(native),
        getTimerConfig: native.getTimerConfig.bind(native),
        startAnimation: native.startAnimation.bind(native),
        endAnimation: native.endAnimation.bind(native),
        startReconnectGraceTimer: native.startReconnectGraceTimer.bind(native),
        cancelReconnectGraceTimer: native.cancelReconnectGraceTimer.bind(native),
        onTimerEvent: native.onTimerEvent.bind(native),
        offTimerEvent: native.offTimerEvent.bind(native),
        createRuntimeSnapshot: native.createRuntimeSnapshot.bind(native),
        restoreRuntimeSnapshot: native.restoreRuntimeSnapshot.bind(native),
        cleanup: () => {
          // Battle-store cleanup ends this session without recursively resetting the store.
          const current = this.#attempt === attempt
          if (current) this.#invalidate()
          return this.#stop(attempt).finally(() => (current ? this.#releaseContent() : undefined))
        },
      },
    }
    return attempt
  }
}
