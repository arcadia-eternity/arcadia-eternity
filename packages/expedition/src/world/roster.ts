import { GameRng, type ContentIndex } from '@arcadia-eternity/battle/engine'
import { individualValueSpread, maxEquippedSkills, StatType, trainingLimits } from '@arcadia-eternity/const'
import type { ExpeditionContent } from '../content'
import { createMember, identity } from '../run/party'
import { encounter, type Journey, type Member, type Run } from '../run/state'
import { selectLoadout, fits } from './slots'
import { canRecommend } from '../standard/emblem'
import { trainerLoadout } from '../standard/trainers'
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
function learnOrdinary(index: ContentIndex, m: Member, species: string, level: number) {
  const known = new Set(ordinaryMoves(index, m.species, m.level))
  const pool = ordinaryMoves(index, species, level).filter(
    k => !known.has(k) && !m.forgotten?.includes(k) && !m.unequipped?.includes(k),
  )
  return selectLoadout(index, pool, m.skills)
}
export function loadout(index: ContentIndex, species: string, level: number, strict: boolean) {
  const pool = ordinaryMoves(index, species, level)
  const latest = strict ? selectLoadout(index, [...pool].reverse()).reverse() : pool.slice(-maxEquippedSkills)
  const attack = (move: string) => {
    const s = index.getSkill(move)
    return s.power > 0 && s.rage <= 20
  }
  if (!latest.some(attack)) {
    const opener = pool.reverse().find(attack)
    if (opener) {
      if (strict) return selectLoadout(index, latest.slice().reverse(), [opener])
      latest[0] = opener
    }
  }
  if (!latest.length) throw Error('No usable moves: ' + species)
  return latest
}

export function encounterFor(
  content: ExpeditionContent,
  run: Pick<Run, 'seed' | 'wins' | 'wildMoves' | 'slotRules'> & Partial<Pick<Run, 'relics'>>,
  stop: Stop,
) {
  const world = content.world!
  let hidden: string | undefined
  const enemies = stop.roster.map((species, i) => {
    const seed = identity(run.seed, 'enemy', run.wins, stop.region, stop.location, species, i)
    const rng = new GameRng(seed)
    const ivs = individualValueSpread(0)
    for (const k of Object.values(StatType)) ivs[k] = rng.nextInt(0, 31)
    const level = stop.level
    const skills =
      stop.moves ??
      trainerLoadout(content.index, stop, species, i, loadout(content.index, species, level, !!run.slotRules))
    if (run.wildMoves && stop.kind === 'wild' && stop.capture && !stop.moves) {
      const family = content.forSpecies(species)!
      const natural = content.index
        .getSpecies(species)
        .learnable_skills.filter(s => s.hidden)
        .map(s => s.skill_id)
      const draw = new GameRng(identity(seed, 'hidden'))
      const choice = draw.shuffle(
        family.common.filter(s => !content.trial(s)?.exclusive && natural.includes(s) && !skills.includes(s)),
      )[0]
      const bonus = run.relics ? content.rewards.benefits({ relics: run.relics }).hiddenChance : 0
      if (choice && (bonus ? draw.next() < (1 + bonus) / 3 : draw.nextInt(1, 3) === 1)) {
        const slot =
          skills.length < maxEquippedSkills && (!run.slotRules || fits(content.index, [...skills, choice]))
            ? skills.length
            : skills.findIndex(
                (_, i) =>
                  (!run.slotRules ||
                    fits(
                      content.index,
                      skills.map((v, j) => (i === j ? choice : v)),
                    )) &&
                  skills.some(
                    (id, j) => j !== i && content.index.getSkill(id).power > 0 && content.index.getSkill(id).rage <= 20,
                  ),
              )
        if (slot >= 0) {
          skills[slot] = choice
          hidden = choice
        }
      }
    }
    const enemy = createMember(content, seed, {
      name: world.name(species),
      species,
      level,
      ivs,
      nature: content.natures[rng.nextInt(0, content.natures.length - 1)],
      skills,
    })
    if (run.slotRules && stop.kind === 'wild' && stop.capture && !stop.moves) {
      const eligible = content.index.getSpecies(species).emblem.filter(k => canRecommend(k))
      const draw = new GameRng(identity(seed, 'wild-emblem'))
      if (eligible.length && draw.nextInt(1, 4) === 1) enemy.emblem = eligible[draw.nextInt(0, eligible.length - 1)]
    }
    return enemy
  })
  return encounter.parse({
    kind: stop.kind,
    ...(stop.trainer ? { trainer: stop.trainer } : {}),
    id: stop.id,
    region: stop.region,
    location: stop.location,
    enemies,
    ...(stop.capture ? { capture: { baseChance: stop.capture, ...(hidden ? { hidden } : {}) } } : {}),
    ...(stop.invitation ? { invitation: true } : {}),
  })
}

export function learnable(content: ExpeditionContent, c: Journey, m: Member) {
  const family = content.forSpecies(m.species)
  if (!family) throw Error('Unknown team member')
  const extras = c.run.slotRules ? (m.unequipped ?? []) : c.profile.collection[family.id].hidden
  return [...new Set([...ordinaryMoves(content.index, m.species, m.level), ...extras])].filter(
    move => !m.skills.includes(move) && !m.forgotten?.includes(move),
  )
}

export function newlyLearnedMoves(run: Run, member: Member) {
  return [
    ...new Set(
      run.report?.growth
        .filter(
          growth =>
            growth.species === member.species &&
            growth.level === member.level &&
            (growth.member === member.id ||
              (!growth.member &&
                run.team.filter(m => m.species === growth.species && m.level === growth.level).length === 1)),
        )
        .flatMap(growth => growth.moves),
    ),
  ]
}

// Automatic changes preserve member id, HP fraction, fainted state and gem bindings.
// Never evict an equipped skill. The road window offers replacement with newly learned moves.
export function grow(content: ExpeditionContent, r: Run, facts?: import('../run/evidence').BattleEvidence): Run {
  const world = content.world
  if (!world) return r
  const bonuses = content.rewards.benefits(r)
  let revivals = bonuses.revivals
  const chapterEnd = breaks.includes(r.wins as (typeof breaks)[number])
  const { north, south, recovery, catchUpGap } = world.spec.training
  const pace = Math.min(
    trainingLimits.level,
    world.spec.startLevel + Math.min(breaks[4], r.wins) * north + Math.max(0, r.wins - breaks[4]) * south,
  )
  const team = r.team.map(m => {
    const base = (r.wins <= breaks[4] ? north : south) + Number(m.level < pace - catchUpGap)
    const gain = content.companions.gain(m, base, r.wins)
    const level = Math.min(trainingLimits.level, m.level + gain)
    let species = m.species
    let next = world.evolution(species)
    while (next && level >= next.level) {
      species = next.to
      next = world.evolution(species)
    }
    const skills = learnOrdinary(content.index, m, species, level)
    const form = content.index.getSpecies(species)
    const changes =
      species === m.species
        ? {}
        : {
            name: world.name(species),
            blessing: undefined,
            ability: form.ability[0],
            emblem: m.emblem && form.emblem.includes(m.emblem) ? m.emblem : undefined,
          }
    const rested = facts && !facts.some(row => row.member === m.id)
    let hp = m.hp > 0 ? Math.min(1, m.hp + (chapterEnd ? recovery : 0) + (rested ? bonuses.restPercent / 100 : 0)) : 0
    if (chapterEnd && !hp && revivals > 0) {
      hp = 0.3
      revivals--
    }
    return { ...m, ...changes, species, level, skills, hp }
  })
  return { ...r, team }
}
