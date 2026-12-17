import type { Member, Run } from './state'
export interface Companion {
  ability: string
  gain?: (base: number, wins: number) => number
  incomePercent?: number
  dream?: boolean
}
export function registerCompanions(entries: readonly Companion[]) {
  const byAbility = new Map(entries.map(e => [e.ability, Object.freeze({ ...e })]))
  if (byAbility.size !== entries.length) throw Error('Duplicate companion effect')
  const active = (run: Run) =>
    [...new Set(run.team.map(m => m.ability))].flatMap(a => (a && byAbility.has(a) ? [byAbility.get(a)!] : []))
  return Object.freeze({
    income: (run: Run) => active(run).reduce((value, def) => value + (def.incomePercent ?? 0), 0),
    dream: (run: Run) => active(run).some(e => e.dream),
    gain: (m: Member, base: number, wins: number) => byAbility.get(m.ability ?? '')?.gain?.(base, wins) ?? base,
  })
}
