import { fork } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { tacticalPolicy } from './tactics'
import { battlePolicies, setGlobalLogger } from '@arcadia-eternity/battle/engine'
import { readJourney, withExpeditionSolver, type Variant } from './expedition'
import { evaluatePlans, shortlist } from './evaluate'
import { solve, type Edit, type Move } from './solver'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    player: { type: 'string' },
    training: { type: 'string' },
    holdout: { type: 'string' },
    candidates: { type: 'string', default: '3' },
    plans: { type: 'string' },
    depth: { type: 'string', default: '1' },
    width: { type: 'string', default: '3' },
    branches: { type: 'string', default: '0' },
    runs: { type: 'string', default: '1' },
    jobs: { type: 'string', default: '1' },
    seed: { type: 'string' },
    trace: { type: 'boolean' },
    variant: { type: 'string' },
    replay: { type: 'string' },
    'full-events': { type: 'boolean' },
    'max-inputs': { type: 'string', default: '160' },
    help: { type: 'boolean', short: 'h' },
  },
})
if (values.help || !positionals.length) {
  console.error(
    'pnpm battle:solve [--player offensive|tactical] [--branches 36 --depth 3 --width 3] [--training 4 --holdout 12 --candidates 3] [--plans plans.json] [--runs 8] [--jobs 2] [--variant local.ts] [--seed value] [--trace] [--full-events] [--max-inputs 160] [--replay moves.json] journey.json ...',
  )
  process.exit(values.help ? 0 : 1)
}
function count(value: string, min = 1) {
  const n = Number(value)
  if (!Number.isSafeInteger(n) || n < min) throw Error('Invalid integer ' + value)
  return n
}
if (values.player !== undefined && !['offensive', 'tactical'].includes(values.player))
  throw Error('Unknown player policy')
const runs = count(values.runs),
  branches = count(values.branches, 0),
  maxInputs = count(values['max-inputs'])
if (values.seed !== undefined && (!values.seed || runs !== 1)) throw Error('Use --seed with a single run per file')
if (values.replay && (positionals.length !== 1 || runs !== 1 || branches))
  throw Error('Replay requires one battle without search')
const validate = values.training !== undefined || values.holdout !== undefined
if (
  validate &&
  (!values.training || !values.holdout || runs !== 1 || values.replay || values.seed || (!branches && !values.plans))
)
  throw Error('Validation requires training and holdout counts and one original run with search or plans')
if (values.plans && (!validate || branches)) throw Error('Use --plans with validation instead of search')
const jobs = Math.min(availableParallelism(), count(values.jobs), runs * positionals.length)
const worker = process.env.ARCADIA_SOLVER_WORKER
if (jobs > 1 && worker === undefined) {
  // One catalog per process. Never interleave JSON fragments from different jobs.
  const children = Array.from({ length: jobs }, (_, index) =>
    fork(fileURLToPath(import.meta.url), process.argv.slice(2), {
      env: { ...process.env, ARCADIA_SOLVER_WORKER: String(index) },
    }),
  )
  await Promise.all(
    children.map(
      child =>
        new Promise<void>((done, reject) => {
          child.on('message', line => console.log(line))
          child.once('error', reject)
          child.once('exit', code => {
            if (code !== 0) process.exitCode = 1
            done()
          })
        }),
    ),
  )
} else {
  setGlobalLogger({ debug() {}, info() {}, warn: console.warn, error: console.error })
  const variant: Variant = values.variant ? (await import(pathToFileURL(resolve(values.variant)).href)).default : {}
  const bank: Record<string, Edit[][]> | undefined = values.plans
    ? JSON.parse(await readFile(values.plans, 'utf8'))
    : undefined
  const policy =
    values.player === 'tactical'
      ? tacticalPolicy()
      : values.player === 'offensive'
        ? battlePolicies.offensive
        : variant.player
  const tape: Move[] | undefined = values.replay ? JSON.parse(await readFile(values.replay, 'utf8')) : undefined
  if (values.replay && !Array.isArray(tape)) throw Error('Expected JSON action array')
  await withExpeditionSolver(variant, async lab => {
    let previous: { file: string; journey: ReturnType<typeof readJourney> } | undefined
    for (let i = Number(worker ?? 0); i < runs * positionals.length; i += jobs) {
      const file = positionals[Math.floor(i / runs)],
        run = i % runs
      const key = {
        index: i,
        file,
        run,
        player: values.replay ? 'replay' : (values.player ?? (variant.player ? 'variant' : 'offensive')),
        variant: values.variant ?? 'standard',
        digest: lab.digest,
      }
      try {
        if (file !== previous?.file)
          previous = { file, journey: readJourney(lab.content, JSON.parse(await readFile(file, 'utf8'))) }
        const c = previous.journey
        const seed = values.seed ?? (run ? 'sensitivity-' + c.run.seed + '-' + run : undefined)
        const result = await solve(
          lab.scenario(structuredClone(c), seed),
          {
            branches,
            depth: count(values.depth),
            width: count(values.width),
            maxInputs,
            policy,
            trace: values.trace,
            fullEvents: values['full-events'],
          },
          tape,
        )
        const seeds = (group: string, n: string) =>
          Array.from({ length: count(n) }, (_, j) => 'solver-' + group + '-' + c.run.seed + '-' + j)
        if (bank && !Array.isArray(bank[c.run.seed])) throw Error('No plans for ' + c.run.seed)
        const validation = validate
          ? await evaluatePlans(
              seed => lab.scenario(structuredClone(c), seed),
              bank?.[c.run.seed] ?? shortlist(result.attempts, count(values.candidates)),
              seeds('training', values.training!),
              seeds('holdout', values.holdout!),
              { policy, maxInputs, fullEvents: values['full-events'] },
            )
          : undefined
        output({ validation, ...key, story: c.run.story, path: c.run.seed, seed: seed ?? 'original', ...result })
      } catch (error) {
        output({ ...key, error: error instanceof Error ? error.message : 'Unknown solver error' })
        process.exitCode = 1
      }
    }
  })
}
function output(record: unknown) {
  const line = JSON.stringify(record)
  if (process.send) process.send(line)
  else console.log(line)
}
