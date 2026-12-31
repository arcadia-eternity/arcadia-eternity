import { Category, Gender, StatType, defaultEditorSkillSlots } from '@arcadia-eternity/const'
import type { ExpeditionContent, FusionRule } from '../content'
import { standardPartnerGems } from '../standard/partnerGems'
import { effectiveIvs, climaxLevel, memberMaxHp, type Member } from './member'
import { activePair, findPair, type Pair } from './pairs'
import type { Journey, Run } from './state'

export type FusionSetup = NonNullable<Run['fusion']>
type Choice = FusionSetup['moves'][number]

function movePool(content: ExpeditionContent, pair: readonly Member[]): Choice[] {
  return pair.flatMap(m =>
    m.skills
      .filter(skill => content.index.getSkill(skill).category !== Category.Climax)
      .map(skill => ({ member: m.id, skill })),
  )
}

function usableMoves(pool: Choice[], saved?: FusionSetup) {
  if (!saved) return []
  const moves = saved.moves.filter(m => validMoves(pool, [m]))
  return moves.length ? moves : pool.slice(0, 1)
}

function validMoves(pool: Choice[], moves: Choice[]) {
  return (
    moves.length > 0 &&
    moves.length <= defaultEditorSkillSlots.normalMax &&
    new Set(moves.map(m => m.skill)).size === moves.length &&
    moves.every(m => pool.some(p => p.member === m.member && p.skill === m.skill))
  )
}

export interface FusionOption {
  rule: FusionRule
  pair: Pair
  emblems: string[]
  bonusMark?: string
  pool: Choice[]
  moves: Choice[]
  active: boolean
}

function fusionParts(content: ExpeditionContent, rule: FusionRule, pair: Pair) {
  const emblems = [...new Set(pair.flatMap(m => (m.emblem ? [m.emblem] : [])))]
  const bonus = rule.emblemBonus
  const bonusMark = bonus?.required.every(id => emblems.includes(id)) ? bonus.mark : undefined
  return { rule, pair, emblems, bonusMark, pool: movePool(content, pair) }
}

export function fusionOptions(content: ExpeditionContent, c: Journey): FusionOption[] {
  const { run, profile } = c
  return (profile.unlockedFusions ?? []).flatMap(species => {
    const rule = content.fusions.get(species)
    if (!rule) return []
    const saved = run.fusion?.species === species ? run.fusion : undefined
    const pair = findPair(run.team, rule.partners, saved?.members)
    if (!pair || pair.some(m => !m.hp)) return []
    const parts = fusionParts(content, rule, pair)
    const { pool } = parts
    const moves = usableMoves(pool, saved)
    if (!moves.length) {
      // Alternate the two equipped sets only for the first suggestion.
      for (let i = 0; i < Math.max(...pair.map(m => m.skills.length)); i++) {
        for (const member of pair) {
          const choice = pool.find(p => p.member === member.id && p.skill === member.skills[i])
          if (choice && validMoves(pool, [...moves, choice])) moves.push(choice)
        }
      }
      if (!moves.length && pool.length) moves.push(pool[0])
    }
    return [{ ...parts, moves, active: !!saved?.active }]
  })
}

function resolveFusion(content: ExpeditionContent, run: Run, setup: FusionSetup) {
  const rule = content.fusions.get(setup.species)
  if (!rule) return
  const pair = findPair(run.team, rule.partners, setup.members)
  if (pair) return fusionParts(content, rule, pair)
}

// Follow the source slot, preserving the other partner's binding (and gems) on a duplicate.
export function replaceFusionMove(content: ExpeditionContent, run: Run, member: string, old: string, move: string) {
  const setup = run.fusion
  if (!setup?.members.includes(member)) return setup
  const option = resolveFusion(content, run, setup)
  if (!option) return setup
  const moves = usableMoves(option.pool, setup)
  const slot = moves.findIndex(m => m.member === member && m.skill === old)
  if (slot < 0) return setup
  if (content.index.getSkill(move).category === Category.Climax || moves.some(m => m.skill === move))
    moves.splice(slot, 1)
  else moves[slot] = { member, skill: move }
  return moves.length ? { ...setup, moves } : setup
}

export function configureFusion(content: ExpeditionContent, c: Journey, setup: FusionSetup): Journey | undefined {
  const option = resolveFusion(content, c.run, setup)
  if (
    !option ||
    !c.profile.unlockedFusions?.includes(setup.species) ||
    option.pair.some(m => !m.hp) ||
    !validMoves(option.pool, setup.moves)
  )
    return
  return { ...c, run: { ...c.run, fusion: setup } }
}

export function validateFusion(content: ExpeditionContent, run: Run, unlocked: readonly string[]) {
  const setup = run.fusion
  if (!setup) return
  const option = resolveFusion(content, run, setup)
  if (!option || !unlocked.includes(setup.species)) throw Error('Unavailable fusion pair')
  for (const move of setup.moves) {
    // A partner can remove or replace a selected move during the run.
    const source = option.pair.find(m => m.id === move.member)
    if (
      !source ||
      content.index.getSkill(move.skill).category === Category.Climax ||
      (!source.forgotten?.includes(move.skill) &&
        !source.unequipped?.includes(move.skill) &&
        !validMoves(option.pool, [move]))
    )
      throw Error('Invalid fusion move')
  }
}

export function fusionMember(
  content: ExpeditionContent,
  { rule, pair, emblems }: Pick<FusionOption, 'rule' | 'pair' | 'emblems'>,
  moves: Choice[],
): Member {
  const [first, second] = pair
  const ivs = { ...effectiveIvs(first) }
  const other = effectiveIvs(second)
  for (const stat of Object.values(StatType)) ivs[stat] = Math.max(first.ivs[stat], other[stat])
  const level = Math.floor((first.level + second.level) / 2)
  const skills = moves.map(m => m.skill)
  if (level >= climaxLevel) skills.push(rule.climax)
  const gems: Member['gems'] = {}
  for (const { member, skill } of moves) {
    const source = member === first.id ? first : second
    for (const [key, bindings] of Object.entries(source.gems))
      if (bindings.includes(skill)) (gems[key] ??= []).push(skill)
  }
  const partnerGems: Record<string, number> = {}
  const exclusive = new Set<string>()
  const attacks = skills.map(id => content.index.getSkill(id))
  // A selected move keeps its own gems. For mutually exclusive partner effects party order breaks ties.
  for (const member of pair) {
    for (const [key, count] of Object.entries(member.partnerGems ?? {})) {
      const gem = standardPartnerGems.find(g => g.id === key)
      if (!gem || !gem.accepts(attacks) || gem.excludesSkills?.some(k => gems[k]?.length)) continue
      if (gem.exclusive && exclusive.has(gem.exclusive) && !partnerGems[key]) continue
      if (gem.exclusive) exclusive.add(gem.exclusive)
      partnerGems[key] = Math.max(partnerGems[key] ?? 0, count)
    }
  }
  const a = memberMaxHp(content.index, first),
    b = memberMaxHp(content.index, second)
  return {
    id: first.id,
    name: rule.name,
    species: rule.species,
    gender: Gender.Fusion,
    level,
    height: first.height,
    weight: first.weight,
    nature: first.nature,
    emblem: emblems[0],
    ivs,
    evs: first.evs,
    hp: (first.hp * a + second.hp * b) / (a + b),
    skills,
    gems,
    partnerGems,
  }
}

// Battle setup and route previews must replace the same slot. Restricted parties
// supply their own participants and skip this projection.
export function deployParty(run: Run, content?: ExpeditionContent) {
  if (!run.fusion || !activePair(run)) return { team: run.team }
  if (!content) throw Error('Missing expedition content for fusion')
  const option = resolveFusion(content, run, run.fusion)
  if (!option) throw Error('Unavailable fusion pair')
  const joined = fusionMember(content, option, usableMoves(option.pool, run.fusion))
  const [first, second] = option.pair
  const team = run.team.filter(m => m !== second).map(m => (m === first ? joined : m))
  // The host equips the first emblem itself. Only additional marks belong in the opening.
  const openingMarks = [option.rule.openingMark, ...option.emblems.slice(1)]
  if (option.bonusMark) openingMarks.push(option.bonusMark)
  return { team, joined, openingMarks }
}

export function expeditionTeam(content: ExpeditionContent, run: Run) {
  return deployParty(run, content).team
}
