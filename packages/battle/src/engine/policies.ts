import { hasElement } from '@arcadia-eternity/const'
import type { BattlePolicy, DecisionAction, DecisionContext } from './controller'

export type ActionEvaluator = (context: DecisionContext, action: DecisionAction) => number

function pick(context: DecisionContext, actions: readonly DecisionAction[]) {
  if (!actions.length) throw new Error('No candidate actions')
  return actions[context.randomInt(0, actions.length - 1)]
}

export function highestScore(...evaluators: ActionEvaluator[]): BattlePolicy {
  return Object.freeze<BattlePolicy>({
    decide(context) {
      let best = -Infinity
      const candidates: DecisionAction[] = []
      for (const action of context.actions) {
        const score = evaluators.reduce((sum, evaluate) => sum + evaluate(context, action), 0)
        if (!Number.isFinite(score)) throw new Error('Invalid action score')
        if (score < best) continue
        if (score > best) candidates.length = 0
        best = score
        candidates.push(action)
      }
      return candidates.length === 1 ? candidates[0] : pick(context, candidates)
    },
  })
}

export const randomPolicy = Object.freeze<BattlePolicy>({
  decide: context => pick(context, context.actions),
})

export const defaultPolicy = Object.freeze<BattlePolicy>({
  decide(context) {
    if (context.window === 'forced-switch' || context.window === 'faint-switch') return randomPolicy.decide(context)
    const skills = context.actions.filter(action => context.skill(action))
    const powerful = skills.filter(action => context.skill(action)!.power > 80)
    if (powerful.length) return pick(context, powerful)
    const pet = context.self.active
    if (pet.currentHp / pet.maxHp < 0.3) {
      const switches = context.actions.filter(action => action.type === 'switch-pet')
      if (switches.length) return pick(context, switches)
    }
    return pick(context, skills.length ? skills : context.actions)
  },
})

export const attackScore: ActionEvaluator = (context, action) => {
  const skill = context.skill(action)
  if (!skill) return 0
  const user =
    action.type === 'switch-skill' ? context.self.team.find(pet => pet.id === action.pet)! : context.self.active
  const hits = typeof skill.multihit === 'number' ? skill.multihit : (skill.multihit[0] + skill.multihit[1]) / 2
  const accuracy = skill.sureHit ? 1 : Math.max(0, Math.min(1, skill.accuracy / 100))
  return skill.power * hits * accuracy * skill.effectiveness * (hasElement(user, skill.element) ? 1.5 : 1)
}

export const battlePolicies = Object.freeze({
  default: defaultPolicy,
  random: randomPolicy,
  offensive: highestScore(attackScore),
})
