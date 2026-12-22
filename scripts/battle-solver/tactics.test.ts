import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { DecisionAction, DecisionContext } from '@arcadia-eternity/battle/engine'
import { BattleMessageType, Category, Element } from '@arcadia-eternity/const'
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

function supportFixture(move: string, health: number, level: number) {
  const ctx = fixture(20, health)
  const setup = ctx.self.active.skills![0]!
  Object.assign(setup, { baseId: 'skill_' + move, power: 0, target: 'self' })
  Object.assign(ctx.opponent.active, {
    level,
    speciesID: 'neutral',
    currentHp: 3000,
    maxHp: 3000,
    stats: { spe: 100 },
    element: Element.Normal,
  })
  Object.assign(ctx.self.active, { element: Element.Normal })
  return ctx
}

test('invests in attack only with time for follow-up attacks', () => {
  const policy = tacticalPolicy({ actionValue: true, switches: false })
  for (const [level, expected] of [
    [60, 'skill_qili'],
    [220, 'skill_feiliupubu'],
  ] as const) {
    const ctx = supportFixture('qili', 620, level)
    assert.equal(ctx.skill(policy.decide(ctx))?.baseId, expected)
  }
})
test('heals only when it buys attacks and recovery is available', () => {
  const policy = tacticalPolicy({ actionValue: true, switches: false })
  const ctx = supportFixture('zhiyu', 170, 60)
  assert.equal(ctx.skill(policy.decide(ctx))?.baseId, 'skill_zhiyu')
  Object.assign(ctx.self.active, { marks: [{ baseId: 'mark_anyingjisheng', isActive: true, stack: 1 }] })
  assert.equal(ctx.skill(policy.decide(ctx))?.baseId, 'skill_feiliupubu')
})

test('counts all damage to the active pet in the same public turn', () => {
  const ctx = supportFixture('qili', 620, 60)
  const policy = tacticalPolicy({ actionValue: true, switches: false })
  const messages = ['a', 'reserve'].map(target => ({
    type: BattleMessageType.Damage,
    data: { target, hpLoss: 180 },
  }))
  Object.assign(ctx, { readHistory: ({ turn }: { turn: number }) => ({ messages: turn === 3 ? messages : [] }) })
  assert.equal(ctx.skill(policy.decide(ctx))?.baseId, 'skill_qili')
  messages.push(messages[0]!)
  assert.equal(ctx.skill(policy.decide(ctx))?.baseId, 'skill_feiliupubu')
})

test('asks the solver for history and resumes offense after healing', () => {
  const ctx = supportFixture('zhiyu', 170, 60)
  const policy = tacticalPolicy({ actionValue: true, switches: false })
  assert.equal(policy.requiresHistory, true)
  assert.equal(player.requiresHistory, false)
  Object.assign(ctx, {
    readHistory: ({ type }: { type: BattleMessageType }) => ({
      messages: type === BattleMessageType.SkillUse ? [{ type, data: { user: 'a', baseSkill: 'skill_zhiyu' } }] : [],
    }),
  })
  assert.equal(ctx.skill(policy.decide(ctx))?.baseId, 'skill_feiliupubu')
})

test('uses a second weakening on a shielded target only when the attacker can sustain it', () => {
  const ctx = supportFixture('xueruo', 620, 60)
  Object.assign(ctx.self.active, {
    element: Element.Grass,
    skills: [...ctx.self.active.skills!, { baseId: 'skill_zhiyu', power: 0 }],
  })
  const marks = ['stat_stage_atk_down', 'stat_stage_spa_down'].map(baseId => ({ baseId, isActive: true, stack: 1 }))
  Object.assign(ctx.opponent.active, { element: Element.Water, marks })
  const policy = tacticalPolicy({ actionValue: true, switches: false })
  assert.equal(ctx.skill(policy.decide(ctx))?.baseId, 'skill_feiliupubu')
  marks.push({ baseId: 'mark_xueyi', isActive: true, stack: 500 })
  assert.equal(ctx.skill(policy.decide(ctx))?.baseId, 'skill_xueruo')
})

test('banks health while facing blood armor but spends the turn attacking with recovery active', () => {
  const ctx = supportFixture('zhiyu', 390, 60)
  Object.assign(ctx.self.active, { element: Element.Grass })
  Object.assign(ctx.opponent.active, {
    element: Element.Water,
    marks: [{ baseId: 'mark_xueyi', isActive: true, stack: 500 }],
  })
  const policy = tacticalPolicy({ actionValue: true, switches: false })
  assert.equal(ctx.skill(policy.decide(ctx))?.baseId, 'skill_zhiyu')
  Object.assign(ctx.self.active, { marks: [{ baseId: 'mark_huifu', isActive: true, stack: 1 }] })
  assert.equal(ctx.skill(policy.decide(ctx))?.baseId, 'skill_feiliupubu')
})
