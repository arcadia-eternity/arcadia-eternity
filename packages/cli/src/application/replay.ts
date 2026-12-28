import { isDeepStrictEqual } from 'node:util'
import { NativePlayerSchema } from '@arcadia-eternity/battle/engine'
import { createLoader, prepareContent, type CliPreparedContent } from './prepare'
import { runBattle } from './run'
import { CliError, message } from '../reporting/errors'
import type { Replay, RunResult } from './types'

function validate(value: unknown): asserts value is Replay {
  const r = value as Replay | null
  if (
    !r ||
    r.format !== 'arcadia.cli.replay' ||
    r.version !== 1 ||
    !r.environment ||
    !r.spec ||
    !r.initial ||
    !Array.isArray(r.inputs) ||
    !r.expected
  )
    throw new CliError('REPLAY_FORMAT', 'Unsupported or incomplete CLI replay', 3)
  if (
    !Array.isArray(r.spec.teams) ||
    r.spec.teams.length !== 2 ||
    typeof r.spec.seed !== 'string' ||
    typeof r.spec.teamSelection !== 'boolean' ||
    ![r.spec.maxTurns, r.spec.maxActions].every(n => Number.isSafeInteger(n) && n > 0)
  )
    throw new CliError('REPLAY_SPEC', 'Invalid replay inputs or limits', 3)
  r.spec.teams.forEach(team => NativePlayerSchema.parse(team))
  if (
    !Array.isArray(r.environment.packs) ||
    r.environment.packs.some(pack => !pack || typeof pack.id !== 'string' || typeof pack.version !== 'string')
  )
    throw new CliError('REPLAY_ENVIRONMENT', 'Invalid replay pack identities', 3)
  if (!['completed', 'truncated'].includes(r.expected.status))
    throw new CliError('REPLAY_INCOMPLETE', 'Only completed or deterministically truncated runs can be verified', 3)
}
function firstDifference(actual: unknown, expected: unknown, path = 'result'): string | undefined {
  if (isDeepStrictEqual(actual, expected)) return undefined
  if (actual && expected && typeof actual === 'object' && typeof expected === 'object') {
    for (const key of new Set([...Object.keys(actual), ...Object.keys(expected)])) {
      const difference = firstDifference(
        (actual as Record<string, unknown>)[key],
        (expected as Record<string, unknown>)[key],
        `${path}.${key}`,
      )
      if (difference) return difference
    }
  }
  return path
}

// Early v1 recordings could end on the fusion hit, before a new skill was used.
// Their result used -1 for every pet outside the original roster.
function matchesLegacyResult(actual: RunResult, saved: Pick<Replay, 'spec' | 'inputs' | 'expected'>) {
  const legacy = structuredClone(actual)
  for (const player of legacy.players) {
    const length = saved.spec.teams[player.seat].team.length
    if (
      saved.inputs.some(
        input =>
          input.seat === player.seat &&
          [input.actor, input.pet, input.skill?.pet].some(slot => slot !== undefined && slot >= length),
      )
    )
      return false
    if (player.active >= length) player.active = -1
    for (const pet of player.team) if (pet.slot >= length) pet.slot = -1
  }
  return isDeepStrictEqual(legacy, saved.expected)
}

export function verifyReplayResult(result: RunResult, saved: Pick<Replay, 'spec' | 'inputs' | 'expected'>) {
  const difference = firstDifference(result, saved.expected)
  if (difference && !matchesLegacyResult(result, saved))
    throw new CliError('REPLAY_RESULT', `Replay differs at ${difference}`, 3)
}

async function prepareRecordedContent({ works, data, packs, revision }: Replay['environment']) {
  if (!works && packs.length > 1 && revision.startsWith('arcadia.work-environment/')) {
    const shipped = await prepareContent('builtin:workspace', process.cwd())
    if (
      revision !== shipped.revision ||
      !isDeepStrictEqual(packs, shipped.packs) ||
      !isDeepStrictEqual(data, JSON.parse(JSON.stringify(shipped.data)))
    )
      throw new CliError('REPLAY_ENVIRONMENT', 'Replay does not match the shipped content', 3)
    return shipped
  }
  const loader = await createLoader()
  return works
    ? loader.fromWorks(works.base, works.selected, works.installed)
    : loader.fromMetadata(data, { packs, revision })
}

export async function replay(value: unknown, signal: AbortSignal, selected?: CliPreparedContent) {
  try {
    validate(value)
    if (!isDeepStrictEqual(value.environment.playerLibrary, selected?.playerLibrary))
      throw new CliError(
        'REPLAY_ENVIRONMENT',
        'Select the recorded player-library environment and revision with --environment',
        3,
      )
    if (
      selected?.playerLibrary &&
      (selected.revision !== value.environment.revision ||
        !isDeepStrictEqual(selected.build, value.environment.build) ||
        !isDeepStrictEqual(selected.packs, value.environment.packs) ||
        !selected.rules ||
        !isDeepStrictEqual(JSON.parse(JSON.stringify(selected.rules)), value.spec.rules))
    )
      throw new CliError(
        'REPLAY_ENVIRONMENT',
        'The installed environment content or rules differ from the recording',
        3,
      )
    if (value.environment.npm && (!selected || !isDeepStrictEqual(value.environment.npm, selected.npm)))
      throw new CliError(
        'REPLAY_NPM',
        'Replay requires the original separately installed and approved npm environment',
        3,
      )
    if (!value.environment.npm && selected)
      throw new CliError('REPLAY_NPM', 'This replay does not use an npm environment', 3)
    const loaded = selected ?? (await prepareRecordedContent(value.environment))
    if (
      (value.environment.works || selected) &&
      (!('data' in loaded) || !isDeepStrictEqual(loaded.data, value.environment.data))
    )
      throw new CliError('REPLAY_ENVIRONMENT', 'Replay compiled data mismatch', 3)
    const run = await runBattle(loaded.content, value.spec, {
      signal,
      replay: { initial: value.initial, inputs: value.inputs },
    })
    if (run.result.status === 'cancelled')
      return {
        report: { format: 'arcadia.cli.replay-result', version: 1, verified: false, result: run.result },
        exitCode: 130,
      }
    verifyReplayResult(run.result, value)
    return {
      report: { format: 'arcadia.cli.replay-result', version: 1, verified: true, result: run.result },
      exitCode: 0,
    }
  } catch (error) {
    if (error instanceof CliError) throw error
    throw new CliError('REPLAY_INVALID', message(error), 3)
  }
}
