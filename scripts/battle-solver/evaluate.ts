import { solve, type Edit, type Scenario, type SearchOptions } from './solver'

export interface Trial {
  seed: string
  result: 'win' | 'draw' | 'loss' | 'timeout'
  applied: number
  turns: number
  playerHp: number[]
  opponentHp: number[]
}

function total(hp: number[]) {
  return hp.reduce((a, b) => a + b, 0)
}

// Compare policies on the same seeds. Timeouts never count as wins or
// improve the tiebreak. Keep the baseline in the comparison on every seed.
function rank(rows: Trial[]) {
  const count = (result: Trial['result']) => rows.filter(row => row.result === result).length
  return {
    wins: count('win'),
    draws: count('draw'),
    timeouts: count('timeout'),
    remaining: rows.reduce((sum, r) => sum + total(r.opponentHp), 0),
  }
}

export function shortlist(attempts: Awaited<ReturnType<typeof solve>>['attempts'], limit: number) {
  const sorted = attempts
    .filter(a => a.result !== 'timeout')
    .sort(
      (a, b) =>
        Number(b.result === 'win') - Number(a.result === 'win') ||
        total(a.opponentHp) - total(b.opponentHp) ||
        a.edits.length - b.edits.length,
    )
  return sorted.slice(0, limit).map(a => a.edits)
}

export async function evaluatePlans(
  scenario: (seed: string) => Scenario,
  plans: readonly Edit[][],
  training: readonly string[],
  holdout: readonly string[],
  options: Pick<SearchOptions, 'maxInputs' | 'policy' | 'signal' | 'fullEvents'> = {},
) {
  const seeds = [...training, ...holdout]
  if (!training.length || !holdout.length || new Set(seeds).size !== seeds.length)
    throw Error('Expected nonempty disjoint seed sets')
  async function trial(seed: string, plan: Edit[]): Promise<Trial> {
    const { baseline, stats } = await solve(scenario(seed), { ...options, plan, branches: 0 })
    const { result, turns, playerHp, opponentHp } = baseline
    return { seed, result, turns, playerHp, opponentHp, applied: stats.applied }
  }
  async function evaluate(plan: Edit[], group: readonly string[]) {
    const rows: Trial[] = []
    for (const seed of group) rows.push(await trial(seed, plan))
    return { plan, rows, ...rank(rows) }
  }
  const control = await evaluate([], training)
  const candidates = []
  for (const plan of plans) candidates.push(await evaluate(plan, training))
  candidates.sort(
    (a, b) =>
      b.wins - a.wins ||
      a.timeouts - b.timeouts ||
      b.draws - a.draws ||
      a.remaining - b.remaining ||
      a.plan.length - b.plan.length,
  )
  // Freeze the strongest challenger before running either holdout arm. Report
  // negative results too, even when training would have kept the baseline.
  const selected = candidates[0]
  const baseline = await evaluate([], holdout)
  const challenger = selected ? await evaluate(selected.plan, holdout) : undefined
  return { training: { control, candidates }, holdout: { baseline, challenger } }
}
