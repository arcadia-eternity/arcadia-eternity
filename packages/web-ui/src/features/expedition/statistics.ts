import { standardLength, type Profile, type Run } from '@arcadia-eternity/expedition'
export type Result = Profile['history'][number]
export function duration(ms?: number) {
  if (ms === undefined) return '—'
  const n = Math.floor(ms / 1000)
  return [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60].map(v => String(v).padStart(2, '0')).join(':')
}
export function date(ms: number) {
  return new Date(ms).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}
export function score(r: Result) {
  const route = Math.round((70 * r.wins) / standardLength)
  const clear = r.cleared ? 20 : 0
  const survivors = r.cleared ? Math.round((10 * r.team.filter(m => m.hp > 0).length) / r.team.length) : 0
  return { route, clear, survivors, total: route + clear + survivors }
}
export function sum(values: number[]) {
  return values.reduce((a, b) => a + b, 0)
}
export function battles(r: Result | Run) {
  return r.wins - (r.peacefulStops ?? 0)
}
export function fighters(r: Result | Run) {
  return Object.values(r.statistics?.fighters ?? {})
}
export function streak(records: Result[]) {
  let best = 0,
    current = 0,
    previous: number | undefined
  for (const r of records) {
    if (previous !== undefined && previous !== r.serial + 1) current = 0
    current = r.cleared ? current + 1 : 0
    best = Math.max(current, best)
    previous = r.serial
  }
  return best
}
