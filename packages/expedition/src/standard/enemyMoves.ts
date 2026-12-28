import type { ContentIndex, GameRng } from '@arcadia-eternity/battle/engine'
import { effectiveElements, Category, skillMarkRelationKey } from '@arcadia-eternity/const'
import { officialEffectMarkRelations, officialSkillPresets } from '@arcadia-eternity/data-pack-base/metadata'
import { requiredMarks } from './moveRequirements'
import { fits } from '../world/slots'
import type { Stop } from '../world/schedule'
import { localTrainers } from './trainers'
import { leaderMoves } from './tactics'

const presets = new Map<string, (readonly string[])[]>()
for (const [species, moves] of officialSkillPresets) {
  const list = presets.get(species) ?? []
  list.push(moves)
  presets.set(species, list)
}

export function enemyMoves(
  index: ContentIndex,
  stop: Stop,
  species: string,
  slot: number,
  ordinary: string[],
  rng: GameRng,
  hidden?: string,
) {
  const pet = index.getSpecies(species)
  // Collectors retain their first-slot hidden move privilege even before level 60.
  const signature =
    stop.trainer === 'collector' && slot === 0
      ? pet.learnable_skills.find(s => s.hidden && index.getSkill(s.skill_id).category !== Category.Climax)?.skill_id
      : hidden
  const opening = stop.trainer === 'local' && slot === 0 ? (localTrainers[stop.region]?.opening ?? []) : []
  const templates = stop.trainer || stop.kind === 'champion' ? presets.get(species) : undefined
  const template = templates?.length ? templates[rng.nextInt(0, templates.length - 1)] : []
  const pool = [...new Set(signature ? [signature, ...ordinary] : ordinary)].map(id => {
    const move = index.getSkill(id)
    const rows = [...(move.effect ?? []), skillMarkRelationKey(id)].flatMap(
      key => officialEffectMarkRelations[key] ?? [],
    )
    const adds = new Set<string>(),
      consumes = new Set<string>(),
      checks = new Set<string>()
    for (const row of rows) {
      const target = row.target === 'skillTarget' || row.target === 'hitTarget' ? move.target : row.target
      const key = target + '/' + row.markId
      if (row.relationType === 'adds') adds.add(key)
      if (row.relationType === 'consumes') consumes.add(key)
      if (row.relationType === 'checks') checks.add(key)
    }
    const offense = move.category === Category.Physical ? pet.baseStats.atk : pet.baseStats.spa
    const hits =
      typeof move.multihit === 'number' ? move.multihit : move.multihit ? (move.multihit[0] + move.multihit[1]) / 2 : 1
    const accuracy = move.sureHit ? 1 : Math.min(1, move.accuracy / 100)
    const score =
      (template.includes(id) ? 140 : 0) +
      rng.nextInt(0, 15) +
      (move.power *
        hits *
        accuracy *
        (effectiveElements(pet, index.dualElements).includes(move.element) ? 1.5 : 1) *
        offense) /
        Math.max(1, pet.baseStats.atk, pet.baseStats.spa) +
      (move.category === Category.Status ? 75 : 0) -
      move.rage * 0.35
    return { id, move, adds, consumes, checks, score }
  })
  // createMember equips the first ability. Split produces one sand clone
  // each turn without a skill slot; the corresponding emblem only reduces damage.
  const passive = new Set(pet.ability[0] === 'mark_ability_lulu' ? ['self/mark_shafenshen_lulu'] : [])
  const selected: string[] = []
  type Candidate = (typeof pool)[number]
  const supplies = (move: Candidate, group: readonly string[]) => group.some(key => move.adds.has(key))
  function include(candidate: Candidate, draft: string[], visiting = new Set<string>()): boolean {
    if (visiting.has(candidate.id)) return false
    if (draft.includes(candidate.id)) return true
    if (!fits(index, [...draft, candidate.id])) return false
    draft.push(candidate.id)
    const ancestors = new Set([...visiting, candidate.id])
    const required = requiredMarks(candidate.id)
    // Buried needles deal damage independently but only create the next
    // stage by consuming an implanted needle. Include both in the kit.
    const kit = candidate.id === 'skill_jinzhenfenmo' ? [...required, ['opponent/mark_maimaijinzhen']] : required
    // Hard dependencies must fit as a whole. Never count the consumer's
    // own post-use effects or an ungrounded cycle as an initial source.
    const optional = [...new Set([...candidate.consumes, ...candidate.checks])]
      .filter(key => !kit.some(group => group.includes(key)))
      .map(key => [key])
    for (const group of [...kit, ...optional]) {
      if (group.some(key => passive.has(key))) continue
      const sources = pool.filter(s => !ancestors.has(s.id) && supplies(s, group))
      if (sources.some(s => draft.includes(s.id))) continue
      const found = sources
        .sort((a, b) => a.move.rage - b.move.rage)
        .some(source => {
          const branch = [...draft]
          if (!include(source, branch, ancestors)) return false
          draft.splice(0, draft.length, ...branch)
          return true
        })
      if (!found && kit.includes(group)) return false
    }
    return true
  }
  function take(candidate?: Candidate) {
    if (!candidate) return
    const draft = [...selected]
    if (include(candidate, draft)) selected.splice(0, selected.length, ...draft)
  }
  for (const candidate of pool) {
    if ([...candidate.consumes].some(key => !passive.has(key) && !pool.some(s => s !== candidate && s.adds.has(key))))
      candidate.score -= 45
  }
  pool.sort((a, b) => b.score - a.score)
  const cheap = pool.filter(c => c.move.power > 0 && c.move.rage <= 20 && c.move.target !== 'self')
  const opener = cheap.find(c => !c.consumes.size && !c.checks.size) ?? cheap[0]
  take(opener)
  if (!selected.length)
    for (const c of cheap) {
      take(c)
      if (selected.length) break
    }
  const preferred = signature ? [signature] : stop.kind === 'leader' ? (leaderMoves[species] ?? []) : opening
  for (const id of preferred) take(pool.find(c => c.id === id))
  // Reserve one complete resource cycle before filling independent slots.
  const payoff = pool.find(c => [...c.consumes].some(k => pool.some(s => s.adds.has(k) && s.move.rage <= 20)))
  take(payoff)
  // A climax has its own slot and may still require a normal setup move.
  take(pool.find(c => c.move.category === Category.Climax))
  for (const c of pool) take(c)
  if (!selected.length) throw Error('No usable moves: ' + species)
  return [...new Set([...preferred.filter(id => selected.includes(id)), ...selected])]
}
