import { conditions, contexts, targets, type Pet, type Selector } from '@arcadia-eternity/battle/authoring'
import type { Category, Element } from '@arcadia-eternity/const'

// Older hosts can still load the base pack for environments without opponent evasion.
export const ownerIsEvasionTarget = conditions.ownerIsEvasionTarget ?? conditions.ownerIsSkillTarget

export const combineMultihitPower = contexts.battle.condition((_, battles) =>
  battles.some(battle => battle.combineMultihitPower),
)

export const actualSkillTarget: Selector<Pet> = contexts.skillUse.flatMap(cast =>
  cast.actualTarget ? [cast.actualTarget] : [],
)
export const nonStatusSkillUse = contexts.skillUse.condition((_, casts) =>
  casts.some(cast => cast.category !== 'Status'),
)

export function opponentHasElement(element: Element) {
  return targets.opponentActive.condition((_, pets) => pets.some(pet => pet.element === element))
}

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
