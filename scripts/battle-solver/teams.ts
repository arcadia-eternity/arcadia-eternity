import { parseArgs } from 'node:util'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { journeyBattleInput } from '../../packages/expedition/src'
import { withExpeditionSolver, readJourney } from './expedition'
import { teamGenerator } from './generate'
const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    count: { type: 'string', default: '1' },
    seed: { type: 'string', default: 'baseline' },
    boss: { type: 'string', default: 'both' },
  },
})
const count = Number(values.count)
const out = values.out
if (!out || !Number.isSafeInteger(count) || count < 1 || !['both', 'satan', 'joseph'].includes(values.boss))
  throw Error('Use --out DIR [--count N] [--seed KEY] [--boss both|satan|joseph]')
await mkdir(out, { recursive: true })
await withExpeditionSolver({}, async lab => {
  const generate = teamGenerator(lab.content, lab.presets)
  for (let n = 0; n < count; n++)
    for (const boss of values.boss === 'both' ? ['satan', 'joseph'] : [values.boss]) {
      const key = values.seed + '-' + n
      const c = readJourney(lab.content, generate(key, boss))
      journeyBattleInput(lab.content, c)
      const file = join(out, boss + '-' + c.run.seed + '.json')
      await writeFile(file, JSON.stringify(c) + '\n', { flag: 'wx' })
      console.log(JSON.stringify({ file, boss, key, seed: c.run.seed, team: c.run.team.map(m => m.name) }))
    }
})
