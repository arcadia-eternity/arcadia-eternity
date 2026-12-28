import {
  assertPlayableTeam,
  resolveEnvironmentMechanics,
  validateEnvironmentRules,
} from '@arcadia-eternity/content-sdk/environment-rules'
import { setImmediate as nextTick } from 'node:timers/promises'
import { randomBytes } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import {
  BattleMessageType,
  resolveEnvironmentBattleOptions,
  type BattleMessage,
  type BattleState,
  type PlayerSelection,
  type playerId,
  type speciesId,
  type baseSkillId,
  type baseMarkId,
} from '@arcadia-eternity/const'
import { GameRng, ExecutionBudgetExceeded, type ContentIndex } from '@arcadia-eternity/battle/engine'
import { LocalBattleSystem, type BattleHost } from '@arcadia-eternity/battle/host'
import { createNodeBattleWorkerManager } from '@arcadia-eternity/battle/sandbox/node'
import { sandboxEnvironmentFor } from '@arcadia-eternity/pack-loader/node'
import type { NativeContentResult } from '@arcadia-eternity/pack-loader/native'
import type { BattleRuntimeSnapshot } from '@arcadia-eternity/interface'
import { CliError, message } from '../reporting/errors'
import type { RunSpec, RunResult, RecordedInput } from './types'
import { inputCodec } from './inputs'

const freshId = () => randomBytes(16).toString('base64url').slice(0, 21)
export interface RunOptions {
  signal: AbortSignal
  replay?: { initial: BattleRuntimeSnapshot; inputs: RecordedInput[] }
  humans?: number[]
  captureReplay?: boolean
  present?: (system: BattleHost, ids: playerId[]) => Promise<{ cleanup(): void; failure?: Promise<never> }>
}

/** Drive only the host's settled decisions. Native Battle remains the sole phase executor. */
export async function runBattle(
  content: NativeContentResult['content'] | ContentIndex,
  spec: RunSpec,
  options: RunOptions,
) {
  const teams = spec.teams.map(team => ({
    ...structuredClone(team),
    id: freshId(),
    team: team.team.map(pet => ({ ...structuredClone(pet), id: freshId() })),
  }))
  const environment = sandboxEnvironmentFor(content)
  const rules = validateEnvironmentRules(spec.rules)
  for (const player of teams) {
    assertPlayableTeam(
      rules,
      player.team,
      id => content.getSpecies(id as speciesId),
      content.getNature,
      content.getEnhancement,
      id => content.getSkill(id as baseSkillId),
      id => content.getMark(id as baseMarkId),
    )
  }
  const { timerConfig, teamSelection, ...battleMechanics } = resolveEnvironmentBattleOptions(rules)
  const battleOptions = {
    rngSeed: spec.seed,
    showHidden: !rules.team?.randomPool,
    skillParameters: rules.skillParameters,
    matchups: rules.matchups,
    individualValueMax: resolveEnvironmentMechanics(rules).individualValues.max,
    enhancementActive: rules.mechanics?.enhancement?.mode === 'active',
    ...battleMechanics,
    allowFaintSwitch: resolveEnvironmentMechanics(rules).allowFaintSwitch,
    timerConfig: timerConfig ?? { enabled: false },
  }
  const native =
    !environment && 'parsePlayers' in content ? await content.withSkillParameters(rules.skillParameters) : undefined
  if (!environment && !native) throw new Error('Battle environment has no executable recipe')
  const [a, b] = environment ? [] : native!.parsePlayers(teams, battleOptions)
  const battle = environment ? undefined : native!.createBattle(a, b, battleOptions)
  const workers = environment ? createNodeBattleWorkerManager() : undefined
  const aiSeeds = [0, 1].map(seat => `${spec.seed}/ai/${seat}`)
  const rngs = aiSeeds.map(seed => new GameRng(seed))
  let status: RunResult['status'], reason: string, failure: RunResult['error']
  let end: Extract<BattleMessage, { type: BattleMessageType.BattleEnd }>['data'] | undefined
  let presentation: { cleanup(): void; failure?: Promise<never> } | undefined
  let wake = () => {}
  const cancelled = new Promise<'cancelled'>(resolve => {
    wake = () => resolve('cancelled')
    options.signal.addEventListener('abort', wake, { once: true })
  })
  const inputs: RecordedInput[] = []
  let actions = 0
  let initial: BattleRuntimeSnapshot | undefined
  let completion: Promise<'finished'> | undefined
  let initialState: BattleState
  let finalState: BattleState
  const hostOptions = { teamSelection: teamSelection ?? { enabled: spec.teamSelection, config: { timeLimit: 0 } } }
  let runtime: BattleHost
  try {
    runtime =
      workers && environment
        ? await workers.create({ environment, players: teams, options: battleOptions, hostOptions }, options.signal)
        : new LocalBattleSystem(battle!, native!, hostOptions)
    initialState = await runtime.getState(undefined, true)
  } catch (error) {
    options.signal.removeEventListener('abort', wake)
    await workers?.dispose()
    if (options.signal.aborted)
      return {
        result: {
          seed: spec.seed,
          aiSeeds,
          strategy: 'legal-skills-v1',
          status: 'cancelled',
          turns: 0,
          actions: 0,
          winner: null,
          reason: 'INTERRUPTED',
          players: [],
        } satisfies RunResult,
        initial: undefined,
        inputs,
      }
    throw error
  }
  let codec = inputCodec(initialState)
  let rosterChanged = false
  const unsubscribe = runtime.BattleEvent(event => {
    if (event.type === BattleMessageType.PetSwitch) {
      // Count every arrival, even if a fusion ends the battle or separates before the next prompt.
      codec.register(
        initialState.players.findIndex(player => player.id === event.data.player),
        event.data.toPet,
      )
      rosterChanged = true
    }
    if (event.type === BattleMessageType.TeamSelectionComplete) rosterChanged = true
    if (event.type === BattleMessageType.BattleEnd) end = event.data
  })
  try {
    if (options.replay) {
      const expected = await runtime.getInitialFingerprint()
      await runtime.restoreRuntimeSnapshot(options.replay.initial)
      if (!isDeepStrictEqual(expected, await runtime.getInitialFingerprint()))
        throw new CliError(
          'REPLAY_INITIAL',
          'Saved checkpoint does not match effective initial teams, configuration or seed',
          3,
        )
      initialState = await runtime.getState(undefined, true)
      codec = inputCodec(initialState)
    }
    if (options.captureReplay || options.replay) initial = await runtime.createRuntimeSnapshot()
    runtime.onInputAccepted(({ selection, turn, phase, window }) => {
      actions++
      if (!initial) return
      const input = codec.encode(selection, turn, phase)
      // Preserve the shape of legacy recordings when replaying them.
      if (!options.replay || options.replay.inputs[inputs.length]?.window !== undefined) input.window = window
      inputs.push(input)
    })
    presentation = await options.present?.(
      runtime,
      initialState.players.filter((_, seat) => options.humans?.includes(seat)).map(player => player.id),
    )
    if (options.signal.aborted) {
      status = 'cancelled'
      reason = 'INTERRUPTED'
    } else {
      await runtime.ready()
      completion = runtime.waitForCompletion().then(() => 'finished' as const)
      // Attach immediately: failures can arrive while waiting for human input or the next boundary.
      void completion.catch(() => undefined)
      while (true) {
        await nextTick()
        if (options.signal.aborted) {
          status = 'cancelled'
          reason = 'INTERRUPTED'
          break
        }
        const outcome = await Promise.race([
          runtime.waitForPendingDecision(),
          completion,
          cancelled,
          ...(presentation?.failure ? [presentation.failure] : []),
        ])
        if (outcome === 'cancelled') {
          status = 'cancelled'
          reason = 'INTERRUPTED'
          break
        }
        if (outcome === 'finished' || end) {
          status = 'completed'
          reason = end?.reason ?? 'finished'
          break
        }
        if (outcome.turn >= spec.maxTurns || actions >= spec.maxActions) {
          status = 'truncated'
          reason = outcome.turn >= spec.maxTurns ? 'MAX_TURNS' : 'MAX_ACTIONS'
          break
        }
        if (initial && rosterChanged) {
          codec.update(await runtime.getState(undefined, true))
          rosterChanged = false
        }
        const pending = outcome.selections
          .map((choices, seat) => ({ choices, seat }))
          .filter(entry => entry.choices.length > 0)
        if (options.replay) {
          const input = options.replay.inputs[inputs.length]
          if (!input)
            throw new CliError(
              'REPLAY_INPUT_MISSING',
              `Missing input at action ${inputs.length}, turn ${outcome.turn}`,
              3,
            )
          if (
            input.turn !== outcome.turn ||
            input.phase !== outcome.phase ||
            (input.window !== undefined && input.window !== outcome.window) ||
            !Number.isInteger(input.seat) ||
            !outcome.selections[input.seat]
          )
            throw new CliError(
              'REPLAY_BOUNDARY',
              `Input ${inputs.length} does not match pending turn ${outcome.turn} / ${outcome.phase}`,
              3,
            )
          const action = codec.decode(input)
          if (!(await runtime.canExecute(action, outcome.window)))
            throw new CliError('REPLAY_ACTION', `Illegal input at action ${inputs.length}`, 3)
          await runtime.submitAction(action, outcome.window)
        } else {
          let submitted = false
          for (const { choices, seat } of pending) {
            if (options.humans?.includes(seat)) continue
            if (actions >= spec.maxActions) break
            const skills = choices.filter(choice => choice.type === 'use-skill')
            const candidates = skills.length ? skills : choices.filter(choice => choice.type !== 'surrender')
            if (!candidates.length) throw new Error('No non-surrender legal action')
            const action: PlayerSelection = candidates[rngs[seat].nextInt(0, candidates.length - 1)]
            await runtime.submitAction(action, outcome.window)
            submitted = true
          }
          if (!submitted) {
            // Human controllers own the current input. Wake on the next native prompt/end or cancellation.
            let stop = () => {}
            const event = new Promise<void>(resolve => {
              const stopEvent = runtime.BattleEvent(() => resolve())
              const stopInput = runtime.onInputAccepted(() => resolve())
              stop = () => {
                stopEvent()
                stopInput()
              }
            })
            try {
              await Promise.race([
                event,
                completion,
                cancelled,
                ...(presentation?.failure ? [presentation.failure] : []),
              ])
            } finally {
              stop()
            }
          }
        }
      }
      await nextTick()
      if (status === 'completed') await completion
      if (options.replay && status !== 'cancelled' && inputs.length !== options.replay.inputs.length)
        throw new CliError('REPLAY_INPUT_UNUSED', `Unused inputs after action ${inputs.length}`, 3)
    }
  } catch (error) {
    if (options.signal.aborted) {
      status = 'cancelled'
      reason = 'INTERRUPTED'
    } else {
      if (error instanceof CliError && options.replay) throw error
      status = 'failed'
      reason = error instanceof ExecutionBudgetExceeded ? 'KERNEL_BUDGET' : 'RUNTIME_FAILED'
      failure = { code: reason, message: message(error) }
    }
  } finally {
    unsubscribe()
    options.signal.removeEventListener('abort', wake)
    presentation?.cleanup()
    finalState = await runtime.getState(undefined, true).catch(() => initialState)
    await runtime.cleanup()
    await workers?.dispose()
    await completion?.catch(() => undefined)
  }
  codec.update(finalState)
  const state = finalState
  const result: RunResult = {
    seed: spec.seed,
    aiSeeds,
    strategy: 'legal-skills-v1',
    status,
    turns: state.currentTurn,
    actions,
    winner:
      status === 'completed' && end?.winner
        ? initialState.players.findIndex(player => player.id === end!.winner)
        : null,
    reason,
    ...(failure ? { error: failure } : {}),
    players: state.players.map((player, seat) => ({
      seat,
      rage: player.rage,
      active: player.activePet ? codec.slot(seat, player.activePet) : -1,
      team: (player.team ?? []).map(pet => ({
        slot: codec.slot(seat, pet.id),
        species: pet.speciesID,
        hp: pet.currentHp,
        maxHp: pet.maxHp,
      })),
    })),
  }
  return { result, initial, inputs }
}
