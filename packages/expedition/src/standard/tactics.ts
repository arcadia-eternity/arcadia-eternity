import type { BattlePolicy, DecisionContext, DecisionSkill } from '@arcadia-eternity/battle/engine'
import { actorContext, planningContext } from '@arcadia-eternity/expedition-assets/battle/standard/planning'
import { moveValue, planRage } from './moveValue'
import { ELEMENT_CHART, matchupMultiplier } from '@arcadia-eternity/const'
import { markSide, marksReady, requiredMarks } from './moveRequirements'
import type { Encounter } from '../run/state'

type Fighter = DecisionContext['self']['active']
type Style = NonNullable<Encounter['trainer']> | 'wild' | 'leader' | 'champion'
export const tacticsId = (style: Style) => 'expedition/tactics/' + style
const has = (pet: Fighter, id: string) => pet.marks.some(m => m.isActive && m.baseId === id)
const health = (p: Fighter) => p.currentHp / Math.max(1, p.maxHp)
const affinity = (p: Fighter, foe: Fighter) =>
  Math.max(...(p.elements ?? [p.element]).map(element => matchupMultiplier(ELEMENT_CHART, element, foe)))

function matchup(p: Fighter, foe: Fighter) {
  const coverage = Math.max(
    0,
    ...(p.skills ?? [])
      .filter(s => s.power > 0 && s.rage <= 40)
      .map(s => matchupMultiplier(ELEMENT_CHART, s.element, foe)),
  )
  return health(p) * 35 + Math.max(coverage, affinity(p, foe)) * 25 - affinity(foe, p) * 30
}

export function tactics(
  style: Style,
  adjust?: (ctx: DecisionContext, skill: DecisionSkill, user: Fighter) => number,
): BattlePolicy {
  const elite = style === 'finalist' || style === 'champion'
  return {
    decide(input) {
      const ctx = planningContext(input)
      const current = ctx.self.active,
        foe = ctx.opponent.active
      const threat = foe.marks.some(m => m.isActive && m.baseId.startsWith('stat_stage_') && m.baseId.endsWith('_up'))
      const available = ctx.actions.flatMap(action => ctx.skill(action) ?? [])
      const savings = new Map<Fighter, ReturnType<typeof planRage>>()
      const keep = matchup(current, foe)
      const ranked = ctx.actions.map(action => {
        const actor = actorContext(ctx, action)
        const user = action.type === 'switch-pet' ? ctx.self.team.find(p => p.id === action.pet)! : actor.self.active
        const skill = ctx.skill(action)
        if (!skill) {
          if (action.type === 'do-nothing') return { action, score: 0 }
          const value = matchup(user, foe)
          if (action.type === 'switch-skill') return { action, score: value * 0.4 }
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
        const supports = (side: 'self' | 'opponent', markId: string) =>
          available.some(
            other =>
              other.id !== skill.id &&
              user.skills?.some(s => s.id === other.id) &&
              other.markRelations.some(
                row =>
                  (row.operation === 'consume' || row.operation === 'check') &&
                  row.markId === markId &&
                  markSide(row.target, other) === side,
              ),
          )
        const required = requiredMarks(skill)
        const heals = skill.operations.some(o => o.operation === 'heal' && o.target === 'self')
        if (required.length) {
          const usable = marksReady(required, key => {
            const [side, id] = key.split('/')
            return (side === 'self' ? user : foe).marks.find(m => m.isActive && m.baseId === id)?.stack ?? 0
          })
          if (!usable || (health(user) === 1 && heals)) return { action, score: -200 }
        }
        const { attack, lethal, expected, score: base, canHeal } = moveValue(user, foe, skill, actor.self.rage)
        let score = base
        if (!savings.has(user)) {
          const moves = available.filter(move => user.skills?.some(s => s.id === move.id))
          savings.set(user, planRage(user, foe, actor.self.rage, actor.self.maxRage, moves))
        }
        const saving = savings.get(user)
        if (saving && attack && !lethal) score += saving(skill, expected)
        if (action.type === 'switch-skill') score += matchup(user, foe) * 0.4
        const slot = user.skills?.findIndex(s => s.id === skill.id)
        if (style === 'local' && user.id === ctx.self.team[0].id && slot === ctx.turn - 1 && ctx.turn <= 2) score += 45
        if (style === 'collector' && ctx.turn === 1 && slot === 0) score += 45
        const bonus = style === 'wild' || style === 'novice' ? 16 : 42
        let setup = false,
          selfSetup = false,
          payoff = false,
          missing = false
        for (const row of skill.markRelations) {
          const target = markSide(row.target, skill)
          if (target !== 'self' && target !== 'opponent') continue
          const present = has(target === 'self' ? user : foe, row.markId)
          if (row.operation === 'consume') {
            if (present) payoff = true
            else missing = true
          }
          if (
            row.operation !== 'add' ||
            present ||
            skill.operations.some(op => op.effectId === row.effectId && op.healthMatch === false)
          )
            continue
          const linked = supports(target, row.markId)
          if (linked) setup = true
          if (target === 'self' && (linked || attack)) selfSetup = true
        }
        if (payoff || required.length) score += bonus
        if (missing && attack && !lethal) score -= bonus / 3
        if (setup && health(foe) > 0.3) score += bonus
        if (!lethal && selfSetup && health(user) > 0.4 && health(foe) > 0.4) {
          if (!attack) score += 40
          else if (ctx.turn === 1) score += 20
        }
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
        if (canHeal && health(user) < 0.45 && !missing) score += bonus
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
        score += adjust?.(actor, skill, user) ?? 0
        return { action, score }
      })
      const best = Math.max(...ranked.map(r => r.score))
      const tied = ranked.filter(r => r.score === best)
      return tied[tied.length === 1 ? 0 : ctx.randomInt(0, tied.length - 1)].action
    },
  }
}
