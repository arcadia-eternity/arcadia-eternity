import type { BattlePolicy, DecisionContext, DecisionSkill } from '@arcadia-eternity/battle/engine'
import { Category, ELEMENT_CHART, elementMultiplier } from '@arcadia-eternity/const'
import { marksReady, requiredMarks } from './moveRequirements'
import type { Encounter } from '../run/state'

type Fighter = DecisionContext['self']['active']
type Style = NonNullable<Encounter['trainer']> | 'wild' | 'leader' | 'champion'
export const tacticsId = (style: Style) => 'expedition/tactics/' + style
const has = (pet: Fighter, id: string) => pet.marks.some(m => m.isActive && m.baseId === id)
const health = (p: Fighter) => p.currentHp / Math.max(1, p.maxHp)
const affinity = (p: Fighter, foe: Fighter) => elementMultiplier(ELEMENT_CHART, p.element, foe.element)

function matchup(p: Fighter, foe: Fighter) {
  const coverage = Math.max(
    0,
    ...(p.skills ?? [])
      .filter(s => s.power > 0 && s.rage <= 40)
      .map(s => elementMultiplier(ELEMENT_CHART, s.element, foe.element)),
  )
  return health(p) * 35 + Math.max(coverage, affinity(p, foe)) * 25 - affinity(foe, p) * 30
}

// Opponent stats are private. Estimate neutral defense from level and visible stages.
function estimate(user: Fighter, foe: Fighter, skill: DecisionSkill) {
  const physical =
    skill.category === Category.Physical ||
    (skill.category === Category.Climax && (user.stats?.atk ?? 0) > (user.stats?.spa ?? 0))
  const offense = user.stats?.[physical ? 'atk' : 'spa'] ?? user.level * 2 + 5
  const stat = physical ? 'def' : 'spd'
  const stage = foe.marks.find(m => m.isActive && m.baseId.startsWith('stat_stage_' + stat + '_'))
  const factor = 1 + Math.min(6, Math.abs(stage?.stack ?? 0)) / 2
  const defense = (foe.level * 2 + 5) * (stage?.baseId.endsWith('_down') ? 1 / factor : factor)
  const damage =
    (((0.4 * foe.level + 2) * skill.power * offense) / defense / 50 + 2) *
    skill.effectiveness *
    (skill.element === user.element ? 1.5 : 1)
  const hits = typeof skill.multihit === 'number' ? skill.multihit : (skill.multihit[0] + skill.multihit[1]) / 2
  const minimumHits = typeof skill.multihit === 'number' ? skill.multihit : skill.multihit[0]
  const accuracy = skill.sureHit ? 1 : Math.min(1, skill.accuracy / 100)
  return {
    expected: damage * hits * accuracy * 0.925,
    lethal: damage * minimumHits * 0.85 >= foe.currentHp && accuracy >= 0.75,
  }
}

export function tactics(
  style: Style,
  adjust?: (ctx: DecisionContext, skill: DecisionSkill) => number,
): BattlePolicy {
  const elite = style === 'finalist' || style === 'champion'
  return {
    decide(ctx) {
      const current = ctx.self.active,
        foe = ctx.opponent.active
      const threat = foe.marks.some(m => m.isActive && m.baseId.startsWith('stat_stage_') && m.baseId.endsWith('_up'))
      const available = ctx.actions.flatMap(action => ctx.skill(action) ?? [])
      const keep = matchup(current, foe)
      const ranked = ctx.actions.map(action => {
        const user =
          action.type === 'switch-pet' || action.type === 'switch-skill'
            ? ctx.self.team.find(p => p.id === action.pet)!
            : current
        const skill = ctx.skill(action)
        if (!skill) {
          if (action.type === 'do-nothing') return { action, score: 0 }
          const value = matchup(user, foe)
          if (ctx.window === 'forced-switch') return { action, score: value }
          const gain =
            value -
            keep -
            (current.marks.some(m => m.isActive && m.baseId.startsWith('stat_stage_') && m.baseId.endsWith('_up'))
              ? 25
              : 0)
          const score =
            ctx.window === 'faint-switch'
              ? foe.currentHp > 0
                ? gain - 20
                : -1
              : elite && (health(current) < 0.33 || affinity(foe, current) > 1) && gain > 25
                ? gain
                : -100
          return { action, score }
        }
        if (requiredMarks(skill.baseId).length) {
          const usable = marksReady(skill.baseId, key => {
            const [side, id] = key.split('/')
            return (side === 'self' ? user : foe).marks.find(m => m.isActive && m.baseId === id)?.stack ?? 0
          })
          if (
            !usable ||
            (health(user) === 1 && ['skill_fengwenfushi', 'skill_jinyin', 'skill_xisheng'].includes(skill.baseId))
          )
            return { action, score: -200 }
        }
        const attack = skill.power > 0 && skill.target !== 'self'
        const { expected, lethal } = estimate(user, foe, skill)
        let score = attack ? 10 + 100 * Math.min(1, expected / Math.max(1, foe.currentHp)) : 3
        if (attack && lethal) score += 300 + skill.priority * 12 - skill.rage * 0.35
        if (action.type === 'switch-skill') score += matchup(user, foe) * 0.4
        const slot = user.skills?.findIndex(s => s.id === skill.id)
        if (style === 'local' && current.id === ctx.self.team[0].id && slot === ctx.turn - 1 && ctx.turn <= 2)
          score += 45
        if (style === 'collector' && ctx.turn === 1 && slot === 0) score += 45
        const bonus = style === 'wild' || style === 'novice' ? 16 : 42
        const side = (target?: string) => (target === 'skillTarget' || target === 'hitTarget' ? skill.target : target)
        let setup = false,
          payoff = false,
          missing = false
        for (const row of skill.markRelations) {
          const target = side(row.target)
          if (target !== 'self' && target !== 'opponent') continue
          const present = has(target === 'self' ? user : foe, row.markId)
          if (row.operation === 'consume') {
            if (present) payoff = true
            else missing = true
          }
          if (
            row.operation === 'add' &&
            !present &&
            available.some(
              other =>
                other.id !== skill.id &&
                other.markRelations.some(
                  r =>
                    (r.operation === 'consume' || r.operation === 'check') &&
                    r.markId === row.markId &&
                    (r.target === 'skillTarget' || r.target === 'hitTarget' ? other.target : r.target) === target,
                ),
            )
          )
            setup = true
        }
        if (payoff || requiredMarks(skill.baseId).length) score += bonus
        if (missing && attack && !lethal) score -= bonus / 3
        if (setup && health(foe) > 0.3) score += bonus
        if (!attack && missing) score -= 25
        if (
          elite &&
          skill.operations.some(
            o =>
              o.target !== 'self' &&
              ((threat && (o.operation === 'clearStatStages' || o.operation === 'reverseStatStages')) ||
                (ctx.opponent.rage >= 80 && o.operation === 'reduceRage')),
          )
        )
          score += 55
        if (
          skill.operations.some(o => o.operation === 'heal' && o.target === 'self') &&
          health(user) < 0.45 &&
          !missing
        )
          score += bonus
        if (
          health(user) > 0.65 &&
          health(foe) > 0.6 &&
          skill.operations.some(
            o =>
              o.operation === 'changeStatStage' &&
              o.direction === 'up' &&
              o.target === 'self' &&
              o.stat &&
              !has(user, 'stat_stage_' + o.stat + '_up'),
          )
        )
          score += bonus
        score += adjust?.(ctx, skill) ?? 0
        return { action, score }
      })
      const best = Math.max(...ranked.map(r => r.score))
      const tied = ranked.filter(r => r.score === best)
      return tied[tied.length === 1 ? 0 : ctx.randomInt(0, tied.length - 1)].action
    },
  }
}
