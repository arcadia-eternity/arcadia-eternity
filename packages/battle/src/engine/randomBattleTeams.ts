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
type Draft = NonNullable<NonNullable<EnvironmentRules['team']>['randomDraft']>
type Member = Build & { entry: Entry; species: string }

function weight(variants: Build[]) {
  return variants.reduce((sum, set) => sum + (set.weight ?? 1), 0)
}

function weighted(variants: Build[], rng: GameRng) {
  let ticket: number = rng.nextInt(1, weight(variants))
  return variants.find(set => (ticket -= set.weight ?? 1) <= 0)!
}

function chooseSet(sets: Build[], rng: GameRng) {
  const roles = new Map<string | Build, Build[]>()
  for (const set of sets) {
    const key = set.role ?? set
    const variants = roles.get(key) ?? []
    variants.push(set)
    roles.set(key, variants)
  }
  return weighted([...roles.values()][rng.nextInt(0, roles.size - 1)], rng)
}

function checkEntries(entries: Entry[]) {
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
    if (groups.has(group)) return
    groups.add(group)
    for (const element of entry.elements ?? (entry.element ? [entry.element] : []))
      if (count(elements, element) > 2) return
    for (const attack of entry.weaknesses ?? []) if (count(weaknesses, attack) > 3) return
  }
  return { elements, weaknesses }
}

function coversWeaknesses(team: Member[], draft: Draft) {
  const entries = team.map(member => member.entry)
  const counts = checkEntries(entries)
  if (!counts || counts.elements.size < draft.minDistinctElements) return false
  for (const [attack, total] of counts.weaknesses) {
    if (total < 2) continue
    const resists = entries.filter(entry => entry.resistances!.includes(attack))
    if (total >= 3 && !resists.length) return false
    if (resists.some(entry => !(entry.elements ?? [entry.element]).includes(attack))) continue
    if (!team.some(member => !member.entry.weaknesses!.includes(attack) && member.draft!.counters.includes(attack)))
      return false
  }
  return true
}

function arrangeLead(team: Member[]) {
  const required = team.findIndex(member => member.entry.leadOnly)
  if (required >= 0 && team.some((member, index) => index !== required && member.entry.leadOnly)) return false
  const lead = required >= 0 ? required : team.findIndex(member => member.physical || member.special)
  if (lead > 0) [team[0], team[lead]] = [team[lead], team[0]]
  return true
}

function missingConditions(team: Member[]) {
  const missing = new Set<string>()
  for (const member of team) {
    for (const id of member.draft!.needs) {
      if (!team.some(other => other !== member && other.draft!.offers.includes(id))) missing.add(id)
    }
  }
  return [...missing]
}

function support(original: Member[], pool: Entry[], draft: Draft, rules: EnvironmentRules, rng: GameRng) {
  let team = original
  function replace(previous: Member, entry: Entry, set: Build) {
    const others = team.filter(member => member !== previous)
    const before = previous.draft!
    const after = set.draft!
    for (const { mark, mutexGroup } of draft.conditions) {
      if (!mutexGroup || !after.offers.includes(mark) || before.offers.includes(mark)) continue
      const conflicts = draft.conditions.filter(rule => rule.mutexGroup === mutexGroup && rule.mark !== mark)
      if (others.some(other => conflicts.some(rule => other.draft!.offers.includes(rule.mark)))) return false
    }
    for (const other of others) {
      if (other.draft!.needs.some(id => before.offers.includes(id) && !after.offers.includes(id))) return false
      if (other.draft!.offers.some(id => before.needs.includes(id) && !after.needs.includes(id))) return false
    }
    const next = { ...set, entry, species: entry.species }
    const candidate = team.map(member => (member === previous ? next : member))
    if (!coversWeaknesses(candidate, draft)) return false
    if (teamConstraintIssues(rules.constraints, candidate, 'team').length) return false
    if (previous.physical && !candidate.some(member => member.physical)) return false
    if (previous.special && !candidate.some(member => member.special)) return false
    if (!arrangeLead(candidate)) return false
    team = candidate
    return true
  }
  for (const member of original) {
    if (!member.role) continue
    const variants = member.entry.sets!.filter(set => set.role === member.role)
    if (variants.length < 2) continue
    const wanted = missingConditions(team.filter(other => other !== member))
    const helps = (set: Build) => set.draft!.offers.some(id => wanted.includes(id))
    if (helps(member)) continue
    const helpful = variants.filter(helps)
    if (helpful.length && rng.next() < weight(helpful) / (weight(variants) + weight(helpful))) {
      replace(member, member.entry, weighted(helpful, rng))
    }
  }
  if (rng.next() >= draft.supportAttemptChance) return team
  const missing = missingConditions(team)
  if (!missing.length) return team
  const present = (entry: Entry) => team.some(member => member.entry === entry)
  const provides = (entry: Entry, mark: string) => entry.sets!.some(set => set.draft!.reliable.includes(mark))
  const eligible = missing.filter(mark => pool.some(entry => provides(entry, mark) && !present(entry)))
  if (!eligible.length) return team
  const condition = eligible[rng.nextInt(0, eligible.length - 1)]
  const protectedEntries = new Set(
    original.filter(member => member.preset && draft.retain.includes(member.preset)).map(member => member.entry),
  )
  const replaceable = team.filter(
    member => !protectedEntries.has(member.entry) && !member.draft!.needs.includes(condition),
  )
  for (const entry of rng.shuffle(pool.filter(entry => provides(entry, condition)))) {
    if (present(entry)) continue
    const partner = chooseSet(
      entry.sets!.filter(set => set.draft!.reliable.includes(condition)),
      rng,
    )
    for (const member of rng.shuffle(replaceable)) if (replace(member, entry, partner)) return team
  }
  return team
}

export function drawRandomBattleTeams(rules: EnvironmentRules, seed: string | number = nanoid()) {
  const pool = rules.team?.randomPool
  if (!pool) throw new Error('环境未配置随机精灵池')
  const issue = randomBattlePoolIssue(rules.team)
  if (issue) throw new Error(issue)
  const size = rules.team?.maxSize ?? 6
  const draft = rules.team?.randomDraft
  for (const entry of pool) {
    if (
      !entry.sets?.length ||
      (draft && (!entry.element || !entry.weaknesses || !entry.resistances || entry.sets.some(set => !set.draft)))
    )
      throw new Error(`随机配置尚未准备：${entry.species}`)
  }
  const iv = resolveEnvironmentMechanics(rules).individualValues.defaultValue
  const candidate = (seat: number, attemptSeed: string | number) => {
    const rng = new GameRng(`${attemptSeed}/random-teams/v1/${seat}`)
    for (let attempt = 0; attempt < 32; attempt++) {
      const entries: Entry[] = []
      for (const entry of rng.shuffle(pool)) {
        if (entry.leadOnly && entries.some(other => other.leadOnly)) continue
        entries.push(entry)
        if (entries.length === size) break
      }
      if (!checkEntries(entries)) continue
      let best: Member[] | undefined
      let bestScore = -1
      for (let variant = 0; variant < 4; variant++) {
        const team = entries.map(entry => ({ ...chooseSet(entry.sets!, rng), entry, species: entry.species }))
        if (teamConstraintIssues(rules.constraints, team, 'team').length) continue
        const score = Number(team.some(set => set.physical)) + Number(team.some(set => set.special))
        if (score > bestScore) {
          bestScore = score
          best = team
        }
        if (score === 2) break
      }
      if (best && arrangeLead(best)) return best
    }
    throw new Error('无法组成符合环境限制的随机队伍')
  }
  const draw = (seat: number) => {
    for (let attempt = 0; attempt < 32; attempt++) {
      const team = candidate(seat, attempt ? `${seed}/retry/${attempt}` : seed)
      if (draft && !coversWeaknesses(team, draft)) continue
      const final = draft?.conditions.length
        ? support(team, pool, draft, rules, new GameRng(`${seed}/support/${seat}`))
        : team
      return final.map(
        ({
          preset: _preset,
          role: _role,
          weight: _weight,
          physical: _physical,
          special: _special,
          draft: _draft,
          entry,
          ...set
        }) => ({
          ...set,
          id: nanoid(),
          name: set.name ?? entry.name ?? set.species,
          level: entry.level ?? set.level ?? 100,
          skills: [...set.skills],
          ivs: { ...(set.ivs ?? individualValueSpread(iv)) },
          evs: { ...(set.evs ?? individualValueSpread(0)) },
        }),
      )
    }
    throw new Error('无法组成符合联防要求的随机队伍')
  }
  return [draw(0), draw(1)] as const
}
