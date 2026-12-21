import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { DecisionAction, DecisionContext } from '@arcadia-eternity/battle/engine'
import { Category, Element } from '@arcadia-eternity/const'
import { tacticalPolicy, warning } from './tactics'

function fixture(rage: number, hp: number, mark?: string) {
  const skills = [
    ['ruodiangongji', 70],
    ['feiliupubu', 100],
  ].map(([id, power]) => ({
    id,
    baseId: 'skill_' + id,
    element: Element.Water,
    power,
    accuracy: 95,
    priority: 0,
    category: Category.Physical,
    rage: 15,
    multihit: 1,
    effectiveness: 1,
    target: 'opponent',
  }))
  const active = {
    id: 'a',
    skills,
    stats: { atk: 240, spe: 300 },
    element: Element.Water,
    currentHp: hp,
    maxHp: 620,
    level: 100,
    marks: [],
  }
  const foe = {
    ...active,
    id: 'b',
    speciesID: 'joseph-community:pet_yuese',
    element: Element.ElfKing,
    currentHp: 700,
    maxHp: 1150,
    marks: mark ? [{ baseId: mark, isActive: true, stack: 1 }] : [],
  }
  const actions = [...skills.map(s => ({ type: 'use-skill', skill: s.id })), { type: 'switch-pet', pet: 'reserve' }]
  return {
    window: 'turn',
    turn: 4,
    actions,
    self: { rage: 50, active, team: [active, { ...active, id: 'reserve', currentHp: 620 }] },
    opponent: { rage, active: foe },
    skill: (a: DecisionAction) => ('skill' in a ? skills.find(s => s.id === a.skill) : undefined),
  } as unknown as DecisionContext
}
const player = tacticalPolicy()
test('sets up a weak point and spends it on waterfall', () => {
  for (const [mark, expected] of [
    [undefined, 'skill_ruodiangongji'],
    ['mark_ruodianjihao', 'skill_feiliupubu'],
  ] as const) {
    const ctx = fixture(40, 620, mark)
    assert.equal(ctx.skill(player.decide(ctx))?.baseId, expected)
  }
})
test('denies a potential capture but does not feed a healthy reserve into a charged sand soul', () => {
  assert.equal(player.decide(fixture(80, 105)).type, 'switch-pet')
  const ctx = fixture(100, 105, 'joseph-community:mark_shapo')
  assert.equal(warning(ctx).sand, true)
  assert.equal(player.decide(ctx).type, 'use-skill')
  assert.equal(player.decide(fixture(80, 620)).type, 'use-skill')
})
test('separates the transformation window from the transformed form', () => {
  const ctx = fixture(30, 620, 'expedition/awakening')
  const active = { ...ctx.opponent.active, marks: ctx.opponent.active.marks.map(m => ({ ...m, stack: 2 })) }
  const cue = (speciesID: string) =>
    warning({
      ...ctx,
      opponent: { ...ctx.opponent, active: { ...active, speciesID: speciesID as typeof active.speciesID } },
    })
  assert.equal(cue('pet_sadan').transform, true)
  assert.equal(cue('pet_baozousadan').transform, false)
})
