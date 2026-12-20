import { trainingLimits } from '@arcadia-eternity/const'
import type { ExpeditionContent } from '../content'
import type { Benefits } from '../rewards/catalog'
import type { BattleEvidence } from './evidence'
import type { Encounter, Member, Run } from './state'

const cap = trainingLimits.level
// Medium Slow. Integer division avoids rounding down at an integral threshold.
export function experienceAt(n: number) {
  return n <= 1 ? 0 : Math.floor((6 * n ** 3) / 5) - 15 * n * n + 100 * n - 140
}
export function experienceOf(m: Pick<Member, 'level' | 'experience'>) {
  return m.experience ?? experienceAt(m.level)
}
export function experienceProgress(m: Member) {
  if (m.level >= cap) return { current: 0, required: 0 }
  const floor = experienceAt(m.level)
  return { current: experienceOf(m) - floor, required: experienceAt(m.level + 1) - floor }
}
export function raiseLevels(m: Member, amount: number) {
  const level = Math.min(cap, m.level + amount)
  if (level === cap) return experienceAt(cap)
  const { current, required } = experienceProgress(m)
  return experienceAt(level) + Math.floor((current * (experienceAt(level + 1) - experienceAt(level))) / required)
}
export function withExperience(m: Member, total: number): Member {
  const experience = Math.min(experienceAt(cap), total)
  let level = m.level
  while (level < cap && experience >= experienceAt(level + 1)) level++
  return { ...m, level, experience }
}

export function experienceAwards(
  content: ExpeditionContent,
  run: Run,
  e: Encounter,
  facts: BattleEvidence,
  b: Benefits,
) {
  const active = facts.filter(row => run.team.some(m => m.id === row.member))
  if (!active.length) throw Error('Missing expedition participants')
  const share = 70 + b.sharePoints
  // Fade the acceleration over ten battles as the last two regions slow down.
  const pace = 1 - 0.065 * Math.max(0, Math.min(10, run.wins - 36))
  const enemies = e.enemies.map(enemy => {
    const level = e.kind === 'final' ? content.world!.spec.ending[3] : enemy.level
    const world = content.world!
    const base =
      content.experienceYields?.get(enemy.species) ??
      (world.evolution(enemy.species) ? (content.forSpecies(enemy.species)?.starter === enemy.species ? 65 : 95) : 120)
    const owners = active.filter(row => row.defeated?.includes(enemy.id))
    return { level, raw: Math.floor((base * level) / 7), owners }
  })
  return run.team.map(m => {
    const participating = active.some(row => row.member === m.id)
    let total = 0
    for (const { level, raw, owners } of enemies) {
      // Unattributed defeats and captures roll into the participation pool.
      // Count each foe once even if it revived during the battle.
      const split = participating ? (100 - share - (owners.length ? 10 : 0)) / active.length : 0
      const kill = owners.some(row => row.member === m.id) ? 10 / owners.length : 0
      const scaling = ((2 * level + 10) / (level + m.level + 10)) ** 2.5
      // Later chapters need stronger catch-up as the XP cost per level rises.
      // Only trailing members get the bonus, capped at double the normal award.
      const gap = Math.max(0, level - m.level)
      const catchUp = 1 + Math.min(1, 0.003 * level * gap)
      total += ((raw * (share + split + kill)) / 100) * (3 + 0.32 * level) * scaling * catchUp
    }
    const gain = (total / enemies.length ** 0.75) * pace * (1 + b.experiencePercent / 100)
    return Math.floor(content.companions.gain(m, gain, run.wins))
  })
}
