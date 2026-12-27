import { Category, Gender, defaultEditorSkillSlots } from '@arcadia-eternity/const'
import { kaiyiClimax } from '@arcadia-eternity/expedition-assets/battle/standard/kaiyi'
import type { ExpeditionContent } from '../content'
import { standardPartnerGems } from '../standard/partnerGems'
import { ordinaryMoves } from '../world/roster'
import { memberMaxHp, type Member } from './member'
import { activePair, kaiyiPair } from './kaiyiPair'
import type { Journey, Run } from './state'

export type KaiyiSetup = NonNullable<Run['kaiyi']>
type Choice = KaiyiSetup['moves'][number]

export function kaiyiPool(content: ExpeditionContent, pair: readonly Member[]): Choice[] {
  return pair.flatMap(m => {
    const moves = new Set([...m.skills, ...(m.unequipped ?? []), ...ordinaryMoves(content.index, m.species, m.level)])
    return [...moves]
      .filter(s => !m.forgotten?.includes(s) && content.index.getSkill(s).category !== Category.Climax)
      .map(skill => ({ member: m.id, skill }))
  })
}

function usableMoves(pool: Choice[], saved?: KaiyiSetup) {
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

export function kaiyiOptions(content: ExpeditionContent, c: Journey) {
  if (!c.profile.kaiyiUnlocked) return
  const saved = c.run.kaiyi
  const pair = kaiyiPair(c.run.team, saved?.members)
  if (!pair) return
  const pool = kaiyiPool(content, pair)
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
  return { pair, pool, moves, active: !!activePair(c.run) }
}

export function configureKaiyi(content: ExpeditionContent, c: Journey, setup: KaiyiSetup): Journey | undefined {
  const pair = kaiyiPair(c.run.team, setup.members)
  if (
    !c.profile.kaiyiUnlocked ||
    !pair ||
    !pair.every(m => m.hp > 0) ||
    !validMoves(kaiyiPool(content, pair), setup.moves)
  )
    return
  return { ...c, run: { ...c.run, kaiyi: setup } }
}

export function kaiyiMember(content: ExpeditionContent, pair: [Member, Member], moves: Choice[]): Member {
  const [first, second] = pair
  const skills = [...moves.map(m => m.skill), kaiyiClimax]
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
    name: '凯伊',
    species: 'pet_kaiyi',
    gender: Gender.Fusion,
    level: Math.floor((first.level + second.level) / 2),
    height: first.height,
    weight: first.weight,
    nature: first.nature,
    ivs: first.ivs,
    evs: first.evs,
    hp: (first.hp * a + second.hp * b) / (a + b),
    skills,
    gems,
    partnerGems,
  }
}

export function expeditionTeam(content: ExpeditionContent, run: Run) {
  const pair = activePair(run)
  if (!pair || !run.kaiyi) return run.team
  const pool = kaiyiPool(content, pair)
  const joined = kaiyiMember(content, pair, usableMoves(pool, run.kaiyi))
  return run.team.filter(m => m !== pair[1]).map(m => (m === pair[0] ? joined : m))
}
