import { drawRandomBattleTeams } from '@arcadia-eternity/battle/engine'
import type { CliPreparedContent } from './prepare'
import type { RunOptions } from './run'
import { runBattle } from './run'
import type { RunSpec, Replay, RunResult } from './types'

export async function simulate(loaded: CliPreparedContent, spec: RunSpec, runs: number, options: RunOptions) {
  const results: RunResult[] = [],
    replays: Replay[] = []
  for (let index = 0; index < runs; index++) {
    const effective = { ...structuredClone(spec), seed: runs === 1 ? spec.seed : `${spec.seed}/run/${index}` }
    if (runs > 1 && effective.rules?.team?.randomPool) {
      const [firstTeam, secondTeam] = drawRandomBattleTeams(effective.rules, effective.seed)
      effective.teams[0].team = firstTeam
      effective.teams[1].team = secondTeam
    }
    const run = await runBattle(loaded.content, effective, options)
    results.push(run.result)
    if (options.captureReplay && run.initial)
      replays.push({
        format: 'arcadia.cli.replay',
        version: 1,
        environment: {
          build: loaded.build,
          revision: loaded.revision,
          packs: loaded.packs,
          data: structuredClone(loaded.data),
          ...(loaded.works ? { works: structuredClone(loaded.works) } : {}),
          ...(loaded.npm ? { npm: structuredClone(loaded.npm) } : {}),
          ...(loaded.playerLibrary ? { playerLibrary: loaded.playerLibrary } : {}),
        },
        spec: effective,
        initial: run.initial,
        inputs: run.inputs,
        expected: run.result,
      })
    if (run.result.status === 'cancelled') break
  }
  const counts = { completed: 0, truncated: 0, failed: 0, cancelled: 0 }
  for (const result of results) counts[result.status]++
  return {
    report: {
      format: 'arcadia.cli.results',
      version: 1,
      seed: spec.seed,
      revision: loaded.revision,
      ...(loaded.playerLibrary ? { playerLibrary: loaded.playerLibrary } : {}),
      build: loaded.build,
      requested: runs,
      counts,
      results,
    },
    replays,
    exitCode: counts.cancelled ? 130 : counts.failed || counts.truncated ? 1 : 0,
  }
}
