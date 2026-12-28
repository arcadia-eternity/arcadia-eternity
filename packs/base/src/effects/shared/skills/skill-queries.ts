import { conditions, contexts, targets } from '@arcadia-eternity/battle/authoring'
import type { Category, Element } from '@arcadia-eternity/const'

export const combineMultihitPower = contexts.battle.condition((_, battles) =>
  battles.some(battle => battle.combineMultihitPower),
)

export const nonStatusSkillUse = contexts.skillUse.condition((_, casts) =>
  casts.some(cast => cast.category !== 'Status'),
)

export function opponentHasElement(element: Element) {
  return targets.opponentActive.condition((_, pets) => pets.some(pet => pet.elements.includes(element)))
}

export const skillTargetsOpponent = contexts.skillUse.condition((_, casts) =>
  casts.some(cast => cast.actualTarget && cast.actualTarget.owner !== cast.origin),
)

export const afterOpponentSkill = conditions.all(
  conditions.lastSkillThisTurn,
  conditions.not(conditions.firstSkillThisTurn),
)

export function skillCategory(category: `${Category}`) {
  return contexts.skillUse.condition((_, uses) => uses[0]?.category === category)
}

export function skillElement(element: Element) {
  return contexts.skillUse.condition((_, uses) => uses[0]?.element === element)
}

export function skillHasTag(tag: string) {
  return contexts.skillUse.condition((_, uses) => uses.some(use => use.skill.tags.includes(tag)))
}
