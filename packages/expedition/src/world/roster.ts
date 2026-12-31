import { formation, soloStars } from '../standard/starRoster'
import { experienceOf, experienceAwards, withExperience, raiseLevels } from '../run/experience'
import { GameRng, type ContentIndex } from '@arcadia-eternity/battle/engine'
import { Category, individualValueSpread, StatType, trainingLimits } from '@arcadia-eternity/const'
import type { ExpeditionContent } from '../content'
import { climaxLevel, evolvedName, meetsMoveLevel } from '../run/member'
import { createMember, identity } from '../run/party'
import type { BattleEvidence } from '../run/evidence'
import { encounter, type Encounter, type Journey, type Member, type Run } from '../run/state'
import { selectLoadout, fits } from './slots'
import { canRecommend } from '../standard/emblem'
import { enemyMoves } from '../standard/enemyMoves'
import type { Stop } from './schedule'
import { breaks } from './registry'

export function ordinaryMoves(index: ContentIndex, species: string, level: number) {
  return [
    ...new Set(
      index
        .getSpecies(species)
        .learnable_skills.filter(m => !m.hidden && m.level <= level && meetsMoveLevel(index, level, m.skill_id))
        .sort((a, b) => a.level - b.level)
        .map(m => m.skill_id),
    ),
  ]
}
export function levelMoves(
  index: ContentIndex,
  { species, level, reservedClimax }: Pick<Member, 'species' | 'level' | 'reservedClimax'>,
) {
  const moves = ordinaryMoves(index, species, level)
  if (!reservedClimax || level < climaxLevel) return moves
  const replaced = new Set(
    index
      .getSpecies(species)
      .learnable_skills.filter(
        m => !m.hidden && m.level === climaxLevel && index.getSkill(m.skill_id).category === Category.Climax,
      )
      .map(m => m.skill_id),
  )
  return [...moves.filter(k => !replaced.has(k)), reservedClimax]
}

function learnOrdinary(index: ContentIndex, m: Member, species: string, level: number) {
  const known = new Set(levelMoves(index, m))
  const pool = levelMoves(index, { species, level, reservedClimax: m.reservedClimax }).filter(
    // A member can already be past the unlock level with an empty climax slot.
    k =>
      (!known.has(k) || index.getSkill(k).category === Category.Climax) &&
      !m.forgotten?.includes(k) &&
      !m.unequipped?.includes(k),
  )
  return selectLoadout(index, pool, m.skills)
}
export function loadout(index: ContentIndex, species: string, level: number) {
  const pool = ordinaryMoves(index, species, level)
  const latest = selectLoadout(index, [...pool].reverse()).reverse()
  const attack = (move: string) => {
    const s = index.getSkill(move)
    return s.power > 0 && s.rage <= 20
  }
  if (!latest.some(attack)) {
    const opener = pool.reverse().find(attack)
    if (opener) return selectLoadout(index, latest.reverse(), [opener])
  }
  if (!latest.length) throw Error('No usable moves: ' + species)
  return latest
}

export function encounterFor(
  content: ExpeditionContent,
  run: Pick<Run, 'seed' | 'wins' | 'wildNatures'> & Partial<Pick<Run, 'modifiers' | 'themedTrainers'>>,
  stop: Stop,
) {
  const world = content.world!
  const hidden: string[] = []
  const enemies = stop.roster.map((species, i) => {
    const seed = identity(run.seed, 'enemy', run.wins, stop.region, stop.location, species, i)
    const rng = new GameRng(seed)
    const ivs = individualValueSpread(0)
    for (const k of Object.values(StatType)) ivs[k] = rng.nextInt(0, 31)
    const level = stop.level
    const fixed =
      stop.moves ??
      (stop.kind === 'champion' && soloStars.has(species)
        ? formation[i]
        : stop.kind === 'wild' || stop.invitation
          ? soloStars.get(species)
          : undefined)
    const tactical = (run.themedTrainers || stop.trainer) && !fixed
    let skills = fixed ?? (tactical ? [] : loadout(content.index, species, level))
    let bonusMove: string | undefined
    const catchable = stop.kind === 'wild' && stop.capture && !fixed
    if (catchable) {
      const family = content.forSpecies(species)!
      const natural = content.index
        .getSpecies(species)
        .learnable_skills.filter(s => s.hidden)
        .map(s => s.skill_id)
      const draw = new GameRng(identity(seed, 'hidden'))
      const choice = draw.shuffle(
        family.common.filter(s => !content.trial(s)?.exclusive && natural.includes(s) && !skills.includes(s)),
      )[0]
      const bonus = run.modifiers
        ? content.rewards.benefits({ modifiers: run.modifiers, wins: run.wins }).hiddenChance
        : 0
      if (choice && (bonus ? draw.next() < (1 + bonus) / 3 : draw.nextInt(1, 3) === 1)) {
        if (tactical) bonusMove = choice
        else {
          const slot = fits(content.index, [...skills, choice])
            ? skills.length
            : skills.findIndex(
                (_, i) =>
                  fits(
                    content.index,
                    skills.map((v, j) => (i === j ? choice : v)),
                  ) &&
                  skills.some(
                    (id, j) => j !== i && content.index.getSkill(id).power > 0 && content.index.getSkill(id).rage <= 20,
                  ),
              )
          if (slot >= 0) {
            skills[slot] = choice
            hidden[i] = choice
          }
        }
      }
    }
    if (tactical) {
      skills = enemyMoves(
        content.index,
        stop,
        species,
        i,
        ordinaryMoves(content.index, species, level),
        new GameRng(identity(seed, 'moves')),
        bonusMove,
      )
      if (bonusMove && skills.includes(bonusMove)) hidden[i] = bonusMove
    }
    let natures = content.natures
    if (run.wildNatures && stop.kind === 'wild' && stop.ordinary) {
      const { regular, doubleBoost } = content.wildNaturePools
      if (regular.length && doubleBoost.length) natures = rng.nextInt(1, 100) === 1 ? doubleBoost : regular
    }
    const enemy = createMember(content, seed, {
      name: world.name(species),
      species,
      // The policy applies the boss level in battle. Captured members keep legal training levels.
      level: Math.min(level, trainingLimits.level),
      ivs,
      nature: natures[rng.nextInt(0, natures.length - 1)],
      skills,
    })
    if (catchable) {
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
    ...(stop.capture && {
      capture: {
        baseChance: stop.capture,
        ...(hidden[0] && { hidden: hidden[0] }),
        ...(hidden[1] && { secondHidden: hidden[1] }),
      },
    }),
    ...(stop.invitation ? { invitation: true } : {}),
  })
}

export function learnable(content: ExpeditionContent, c: Journey, m: Member) {
  const family = content.forSpecies(m.species)
  if (!family) throw Error('Unknown team member')
  const hidden = c.profile.collection[family.id].hidden.filter(id => content.canInherit(m.species, id))
  const extras = [...(m.unequipped ?? []), ...newlyLearnedMoves(c.run, m).filter(move => hidden.includes(move))]
  return [...new Set([...levelMoves(content.index, m), ...extras])].filter(
    move => meetsMoveLevel(content.index, m.level, move) && !m.skills.includes(move) && !m.forgotten?.includes(move),
  )
}

export function newlyLearnedMoves(run: Run, member: Member) {
  return [
    ...new Set(
      run.report?.growth
        .filter(
          growth => growth.member === member.id && growth.species === member.species && growth.level === member.level,
        )
        .flatMap(growth => growth.moves),
    ),
  ]
}

export function regionRecovery(content: ExpeditionContent, run: Run): Run {
  if (!content.world || !run.wins) return run
  if (breaks.includes(run.wins as (typeof breaks)[number])) {
    const { recovery } = content.world.spec.training
    return { ...run, team: run.team.map(m => ({ ...m, hp: Math.min(1, m.hp + recovery) })) }
  }
  if (!breaks.some((end, i) => i > 0 && run.wins * 2 === breaks[i - 1] + end)) return run
  let remaining = content.rewards.benefits(run).revivals
  if (!remaining) return run
  const team = run.team.map(m => {
    if (m.hp || !remaining) return m
    remaining--
    return { ...m, hp: 0.3 }
  })
  return { ...run, team }
}

// Level-up items and battles use exactly the same evolution and move rules.
export function advanceMember(content: ExpeditionContent | undefined, m: Member, total: number): Member {
  const updated = withExperience(m, total)
  return content?.world ? applyGrowth(content, m, updated) : updated
}

// Keep the encounter and collection target intact until a party slot is chosen.
export function joiningMember(content: ExpeditionContent, target: Member): Member {
  const skills = target.skills.filter(k => meetsMoveLevel(content.index, target.level, k))
  if (skills.length !== target.skills.length)
    target = { ...target, skills: skills.length ? skills : loadout(content.index, target.species, target.level) }
  const next = content.world?.evolution(target.species)
  if (!next || target.level < next.level) return target
  return applyGrowth(content, target, { ...target })
}

function applyGrowth(content: ExpeditionContent, m: Member, updated: Member): Member {
  const world = content.world!
  const { level } = updated
  const species = world.grow(m.species, level)
  const skills = learnOrdinary(content.index, m, species, level)
  const form = content.index.getSpecies(species)
  if (species !== m.species) {
    updated.name = evolvedName(m, world.name(species))
    delete updated.blessing
    if (form.ability[0]) updated.ability = form.ability[0]
    else delete updated.ability
    if (updated.emblem && !form.emblem.includes(updated.emblem)) delete updated.emblem
  }
  return { ...updated, species, skills }
}

// Custom itineraries without experience data retain their configured level increments.
function fixedGrowth(content: ExpeditionContent, r: Run, m: Member) {
  const world = content.world!
  const { north, south, catchUpGap } = world.spec.training
  const pace = Math.min(
    trainingLimits.level,
    world.spec.startLevel + Math.min(breaks[4], r.wins) * north + Math.max(0, r.wins - breaks[4]) * south,
  )

  const base = (r.wins <= breaks[4] ? north : south) + Number(m.level < pace - catchUpGap)
  const gain = Math.floor(content.companions.gain(m, base, r.wins))
  return raiseLevels(m, gain)
}
export function grow(content: ExpeditionContent, r: Run, facts?: BattleEvidence, battle?: Encounter): Run {
  if (!content.world) return r
  const bonuses = content.rewards.benefits(r)
  const awards =
    content.experienceYields && battle ? experienceAwards(content, r, battle, facts ?? [], bonuses) : undefined
  const team = r.team.map((m, i) => {
    const total = awards ? experienceOf(m) + awards[i] : fixedGrowth(content, r, m)
    const updated = advanceMember(content, m, total)
    const rested = facts && !facts.some(row => row.member === m.id)
    const hp = rested && m.hp > 0 ? Math.min(1, m.hp + bonuses.restPercent / 100) : m.hp
    return { ...updated, hp }
  })
  return regionRecovery(content, { ...r, team })
}
