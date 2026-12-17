import { GameRng, type ContentIndex } from '@arcadia-eternity/battle/engine'
import { individualValueSpread, maxEquippedSkills, StatType, trainingLimits } from '@arcadia-eternity/const'
import type { ExpeditionContent } from '../content'
import { createMember, identity } from '../run/party'
import { encounter, type Journey, type Member, type Run } from '../run/state'
import type { Stop } from './schedule'
import { breaks } from './registry'

export function ordinaryMoves(index: ContentIndex, species: string, level: number) {
  return [
    ...new Set(
      index
        .getSpecies(species)
        .learnable_skills.filter(m => !m.hidden && m.level <= level)
        .sort((a, b) => a.level - b.level)
        .map(m => m.skill_id),
    ),
  ]
}
function loadout(index: ContentIndex, species: string, level: number) {
  const pool = ordinaryMoves(index, species, level)
  const latest = pool.slice(-maxEquippedSkills)
  const attack = (move: string) => {
    const s = index.getSkill(move)
    return s.power > 0 && s.rage <= 20
  }
  if (!latest.some(attack)) {
    const opener = pool.reverse().find(attack)
    if (opener) latest[0] = opener
  }
  if (!latest.length) throw Error('No usable moves: ' + species)
  return latest
}

export function encounterFor(content: ExpeditionContent, run: Pick<Run, 'seed' | 'wins'>, stop: Stop) {
  const world = content.world!
  const enemies = stop.roster.map((species, i) => {
    const seed = identity(run.seed, 'enemy', run.wins, stop.region, stop.location, species, i)
    const rng = new GameRng(seed)
    const ivs = individualValueSpread(0)
    for (const k of Object.values(StatType)) ivs[k] = rng.nextInt(0, 31)
    const level = stop.level
    return createMember(content, seed, {
      name: world.name(species),
      species,
      level,
      ivs,
      nature: content.natures[rng.nextInt(0, content.natures.length - 1)],
      skills: stop.moves ?? loadout(content.index, species, level),
    })
  })
  return encounter.parse({
    kind: stop.kind,
    id: stop.id,
    region: stop.region,
    location: stop.location,
    enemies,
    ...(stop.capture ? { capture: { baseChance: stop.capture } } : {}),
    ...(stop.invitation ? { invitation: true } : {}),
  })
}

export function learnable(content: ExpeditionContent, c: Journey, m: Member) {
  const family = content.forSpecies(m.species)
  if (!family) throw Error('Unknown team member')
  return [
    ...new Set([...ordinaryMoves(content.index, m.species, m.level), ...c.profile.collection[family.id].hidden]),
  ].filter(move => !m.skills.includes(move))
}

// Automatic changes preserve member id, HP fraction, fainted state and gem bindings.
// Never evict an equipped skill. The road window offers explicit replacement.
export function grow(content: ExpeditionContent, r: Run): Run {
  const world = content.world
  if (!world) return r
  const chapterEnd = breaks.includes(r.wins as (typeof breaks)[number])
  const { north, south, recovery, catchUpGap } = world.spec.training
  const pace = Math.min(
    trainingLimits.level,
    world.spec.startLevel + Math.min(breaks[4], r.wins) * north + Math.max(0, r.wins - breaks[4]) * south,
  )
  const team = r.team.map(m => {
    const gain = (r.wins <= breaks[4] ? north : south) + Number(m.level < pace - catchUpGap)
    const level = Math.min(trainingLimits.level, m.level + gain)
    let species = m.species
    let next = world.evolution(species)
    while (next && level >= next.level) {
      species = next.to
      next = world.evolution(species)
    }
    const skills = [...m.skills]
    for (const move of ordinaryMoves(content.index, species, level)) {
      if (skills.length >= maxEquippedSkills) break
      if (!skills.includes(move)) skills.push(move)
    }
    const form = content.index.getSpecies(species)
    const changes = species === m.species ? {} : { name: world.name(species), ability: form.ability[0] }
    const hp = chapterEnd && m.hp > 0 ? Math.min(1, m.hp + recovery) : m.hp
    return { ...m, ...changes, species, level, skills, hp }
  })
  return { ...r, team }
}
