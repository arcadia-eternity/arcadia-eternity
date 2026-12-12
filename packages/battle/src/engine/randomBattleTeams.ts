import {
  individualValueSpread,
  randomBattlePoolIssue,
  resolveEnvironmentMechanics,
  teamConstraintIssues,
  type EnvironmentRules,
} from '@arcadia-eternity/const'
import { nanoid } from 'nanoid'
import { GameRng } from './rng'

type Entry = NonNullable<NonNullable<EnvironmentRules['team']>['randomPool']>[number]
type Build = NonNullable<Entry['sets']>[number]

function chooseSet(entry: Entry, rng: GameRng) {
  if (!entry.sets?.length) throw new Error(`随机配置尚未准备：${entry.species}`)
  const roles = new Map<string | Build, Build[]>()
  for (const set of entry.sets) {
    const key = set.role ?? set
    const variants = roles.get(key) ?? []
    variants.push(set)
    roles.set(key, variants)
  }
  const variants = [...roles.values()][rng.nextInt(0, roles.size - 1)]
  let ticket: number = rng.nextInt(
    1,
    variants.reduce((sum, set) => sum + (set.weight ?? 1), 0),
  )
  return variants.find(set => (ticket -= set.weight ?? 1) <= 0)!
}

function fits(entries: Entry[]) {
  const groups = new Set<string>()
  const elements = new Map<string, number>()
  const weaknesses = new Map<string, number>()
  const count = (totals: Map<string, number>, key: string) => {
    const next = (totals.get(key) ?? 0) + 1
    totals.set(key, next)
    return next
  }
  for (const entry of entries) {
    const group = entry.group ?? entry.species
    if (groups.has(group)) return false
    groups.add(group)
    if (entry.element && count(elements, entry.element) > 2) return false
    for (const attack of entry.weaknesses ?? []) if (count(weaknesses, attack) > 3) return false
  }
  return true
}

export function drawRandomBattleTeams(rules: EnvironmentRules, seed: string | number = nanoid()) {
  const pool = rules.team?.randomPool
  if (!pool) throw new Error('环境未配置随机精灵池')
  const issue = randomBattlePoolIssue(rules.team)
  if (issue) throw new Error(issue)
  const size = rules.team?.maxSize ?? 6
  const iv = resolveEnvironmentMechanics(rules).individualValues.defaultValue
  const draw = (seat: number) => {
    const rng = new GameRng(`${seed}/random-teams/v1/${seat}`)
    for (let attempt = 0; attempt < 32; attempt++) {
      const entries = rng.shuffle(pool).slice(0, size)
      if (!fits(entries)) continue
      let best: (Build & { species: string })[] | undefined
      let bestScore = -1
      for (let variant = 0; variant < 4; variant++) {
        const team = entries.map(entry => {
          const set = chooseSet(entry, rng)
          return {
            ...set,
            name: set.name ?? entry.name,
            species: entry.species,
            level: entry.level ?? set.level ?? 100,
          }
        })
        if (teamConstraintIssues(rules.constraints, team, 'team').length) continue
        const score = Number(team.some(set => set.physical)) + Number(team.some(set => set.special))
        if (score > bestScore) {
          bestScore = score
          best = team
        }
        if (score === 2) break
      }
      if (!best) continue
      const lead = best.findIndex(set => set.physical || set.special)
      if (lead > 0) [best[0], best[lead]] = [best[lead], best[0]]
      return best.map(
        ({ preset: _preset, role: _role, weight: _weight, physical: _physical, special: _special, ...set }) => ({
          ...set,
          id: nanoid(),
          name: set.name ?? set.species,
          level: set.level ?? 100,
          skills: [...set.skills],
          ivs: { ...(set.ivs ?? individualValueSpread(iv)) },
          evs: { ...(set.evs ?? individualValueSpread(0)) },
        }),
      )
    }
    throw new Error('无法组成符合环境限制的随机队伍')
  }
  return [draw(0), draw(1)] as const
}
