import type { BattleEvidence } from '../run/evidence'
import type { objectives } from '../standard/originalTrials.generated'

export type Objective = {
  kind: 'objective'
  task: (typeof objectives)[number][3]
  goal: number
  args: readonly string[]
  label: string
  reason: string
}
type Row = BattleEvidence[number]

export function perMove(trial: { kind: string; task?: string }) {
  return trial.kind === 'objective' && (trial.task === 'eachDirect' || trial.task === 'eachCast')
}

export function objectiveAmount(trial: Objective, row: Row, won: boolean, first: boolean, done: number) {
  const { task, args } = trial
  const [key] = args
  switch (task) {
    case 'blood':
      return Number(!!row.blood)
    case 'bomb':
      return row.finishes?.filter(f => f.flags.includes('bomb')).length ?? 0
    case 'reflect':
      return row.moves.includes(key) ? (row.effects?.filter(id => id === args[1]).length ?? 0) : 0
    case 'victories':
      return Number(first && won)
    case 'castVictories':
      return Number(first && won && row.moves.includes(key))
    case 'sumCasts':
      return args.reduce((n, id) => n + (row.casts?.[id] ?? 0), 0)
    case 'eachCast':
    case 'eachDirect':
      throw Error('Expected individual move counters')
    case 'gain':
      return row.gains?.[key] ?? 0
    case 'bean':
      return Number(first && won && args.some(id => row.endMarks?.includes(id)))
    case 'damage':
      return Number(won && (row.damage ?? 0) >= 1000)
    case 'comeback':
      return done >= 20 ? Number(first && won) : Math.min(20 - done, row.falls?.filter(f => f === 'lost').length ?? 0)
    case 'species':
      return row.finishes?.filter(f => f.flags.includes(key)).length ?? 0
    case 'feat':
      if (key === 'Flying') return Number(first && row.flying)
      if (key === 'initiative') return Number(first && row.initiative)
      if (key === 'lowRage') return Number(row.rage !== undefined && row.rage < 16)
      if (key === 'highRage') return Number(row.rage !== undefined && row.rage > 84)
      if (key.endsWith('Loss')) return row.falls?.filter(id => id === key).length ?? 0
      return row.finishes?.filter(f => f.flags.includes(key)).length ?? 0
  }
  return (
    row.finishes?.filter(f => {
      const casts = row.history?.slice(0, f.at) ?? []
      switch (task) {
        case 'selfMark':
          return args.every(id => f.self.includes(id))
        case 'anyMark':
          return args.some(id => f.self.includes(id))
        case 'foeMark':
          return args.every(id => f.foe.includes(id))
        case 'lowDirect':
          return f.skill === key && f.flags.includes('low')
        case 'firstDirect':
          return f.skill === key && f.flags.includes('first')
        case 'lastDirect':
          return f.skill === key && f.flags.includes('last')
        case 'fear':
          return f.flags.includes('nightmare')
        case 'combo':
          return args.every(id => casts.includes(id))
        case 'without':
          return !args.some(id => casts.includes(id))
        case 'only':
          return casts.length === args.length && casts.every((id, i) => args[i] === id)
        case 'sequence': {
          let i = 0
          for (const id of casts) if (id === args[i]) i++
          return i === args.length
        }
      }
    }).length ?? 0
  )
}
