import { AttackTargetOpinion } from '@arcadia-eternity/const'
import { expect, it } from 'vitest'
import type { DecisionSkill } from '@arcadia-eternity/battle/engine'
import { createContentCatalog, decisionOperations } from '@arcadia-eternity/battle/engine'
import * as sdk from '@arcadia-eternity/battle/authoring'
import { createCatalog, createEffects } from '@arcadia-eternity/data-pack-base/effects'
import { moveValue, planRage } from '../src/standard/moveValue'
import { data, index } from './base'
const catalog = createContentCatalog(data, 'health-conditions', createCatalog, ({ marks }) => ({
  nativeExports: createEffects({ sdk, marks, id: k => k }),
}))

function fighter(currentHp: number) {
  return { currentHp, maxHp: 600, level: 60, element: 'Normal', marks: [] }
}
function decision(id: string, user = 501, target = 500) {
  const move = index.getSkill(id)
  const skill: DecisionSkill = {
    ...move,
    id: 'instance' as DecisionSkill['id'],
    baseId: 'skill_alternate' as DecisionSkill['baseId'],
    isUnknown: false,
    tag: move.tags ?? [],
    priority: move.priority ?? 0,
    multihit: move.multihit ?? 1,
    sureHit: move.sureHit ?? false,
    target: move.target ?? AttackTargetOpinion.opponent,
    effectiveness: 1,
    operations: decisionOperations(
      catalog.getSkill(id as DecisionSkill['baseId']).effects,
      fighter(user),
      fighter(target),
    ),
    markRelations: sdk.skillMarkRelations(catalog.getSkill(id as DecisionSkill['baseId'])),
  }
  return skill
}
function value(id: string, user: number, target: number) {
  return moveValue(fighter(user), fighter(target), decision(id, user, target), 20)
}

it('scores the active effects even if the original move ID stays the same', () => {
  const normal = decision('skill_lieyangsha')
  const original = { ...normal, baseId: 'skill_lieyangsha' as DecisionSkill['baseId'] }
  const score = (move: DecisionSkill) => moveValue(fighter(501), fighter(500), move, 20).score
  expect(score(original)).toBe(score(normal))
  expect(score({ ...original, operations: [] })).toBeLessThan(score(normal))
  expect(score({ ...original, operations: [...normal.operations, ...normal.operations] })).toBe(score(normal))
  expect(score({ ...original, operations: decision('skill_baofenglongzhua').operations })).toBe(
    score({ ...original, operations: [] }),
  )
})

it('still recognizes a second independent heal when the conditional one is unavailable', () => {
  const conditional = decision('skill_rongyanyuansu')
  const mixed = { ...conditional, operations: [...conditional.operations, ...decision('skill_dantiantuna').operations] }
  expect(moveValue(fighter(100), fighter(500), conditional, 20).canHeal).toBe(false)
  expect(moveValue(fighter(100), fighter(500), mixed, 20).canHeal).toBe(true)
})

it('distinguishes the two racers’ HP digits, including the neutral digit five', () => {
  expect(value('skill_lieyangsha', 501, 500).score).toBeGreaterThan(value('skill_lieyangsha', 500, 501).score)
  expect(value('skill_baofenglongzhua', 500, 501).score).toBeGreaterThan(value('skill_baofenglongzhua', 501, 500).score)
  expect(value('skill_shazhici', 501, 504).score).toBeGreaterThan(value('skill_shazhici', 501, 505).score + 10)
  expect(value('skill_baofengyiren', 506, 501).score).toBeGreaterThan(value('skill_baofengyiren', 505, 501).score + 10)
})
it('uses the inclusive HP gap, full health on either side and a strict half-health threshold', () => {
  expect(value('skill_weiya', 520, 500).score).toBeGreaterThan(value('skill_weiya', 521, 500).score)
  expect(value('skill_leilongzhan', 500, 600).score).toBeGreaterThan(value('skill_leilongzhan', 500, 599).score)
  expect(value('skill_leilongdianqiu', 301, 300).score).toBeGreaterThan(value('skill_leilongdianqiu', 300, 300).score)
})
it('only prefers conditional priority for a finish when its prerequisite holds', () => {
  const fast = value('skill_longzhijifeng', 502, 10)
  const slow = value('skill_longzhijifeng', 505, 10)
  expect(fast.lethal && slow.lethal).toBe(true)
  expect(fast.score).toBeGreaterThan(slow.score)
})

it('keeps the same combo score when the skill, effect and mark are all renamed', () => {
  const skill = decision('skill_diyuzhiyu')
  const renamed: DecisionSkill = {
    ...skill,
    baseId: 'unrelated' as DecisionSkill['baseId'],
    operations: skill.operations.map(op => ({ ...op, effectId: 'new-effect' })),
    markRelations: skill.markRelations.map(row => ({ ...row, effectId: 'new-effect', markId: 'new-mark' })),
  }
  const score = (move: DecisionSkill, id: string) => {
    const marks = [
      {
        id: 'instance' as import('@arcadia-eternity/const').markId,
        baseId: id as import('@arcadia-eternity/const').baseMarkId,
        stack: 1,
        duration: 1,
        isActive: true,
        config: {},
      },
    ]
    return moveValue(fighter(501), { ...fighter(500), marks }, move, 20).score
  }
  const original = score(skill, skill.markRelations[0].markId)
  expect(score(renamed, 'new-mark')).toBe(original)
  expect(score(renamed, skill.markRelations[0].markId)).toBeLessThan(original)
})

it('saves for a stronger ordinary attack only while it is reachable and worth waiting for', () => {
  const cheap = { ...decision('skill_huanghuo'), sureHit: true }
  const costly = { ...cheap, power: 120, rage: 35 }
  const goal = { ...cheap, power: 160, rage: 70 }
  const available = [cheap, costly]
  const user = { ...fighter(600), skills: [...available, goal] }
  const foe = fighter(600)
  const save = planRage(user, foe, 55, 100, available)!
  const score = (skill: DecisionSkill) => moveValue(user, foe, skill, 55)
  expect(score(cheap).score).toBeLessThan(score(costly).score)
  expect(score(cheap).score + save(cheap, score(cheap).expected)).toBeGreaterThan(score(costly).score)
  expect(save(costly, score(costly).expected)).toBe(0)
  expect(save(cheap, 0)).toBe(0)
  expect(planRage(user, foe, 70, 100, [...available, goal])).toBeUndefined()
  expect(planRage(user, foe, 55, 60, available)).toBeUndefined()
  expect(planRage({ ...user, skills: [{ ...goal, power: 90 }] }, foe, 55, 100, available)).toBeUndefined()
  expect(planRage({ ...user, currentHp: 10 }, foe, 55, 100, available)).toBeUndefined()
  expect(planRage(user, fighter(10), 55, 100, available)!(cheap, score(cheap).expected)).toBe(0)
})
