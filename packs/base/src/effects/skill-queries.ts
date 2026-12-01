import { conditions, contexts, targets, type Selector, type Pet } from '@arcadia-eternity/battle/authoring'
import type { Element } from '@arcadia-eternity/const'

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
