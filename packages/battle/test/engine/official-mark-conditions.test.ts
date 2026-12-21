import {
  addMark,
  AddMarkContext,
  EffectContext,
  EffectTrigger,
  StatLevelMarkInstanceImpl,
  StatTypeWithoutHp,
  TurnContext,
} from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import { addStatStage } from '../../src/engine/phase/AddMarkPhase'
import { officialMark, petBattle } from './original-pet-battle'

it('原客户端 3000 段的这些专属印记不参与随机不良状态抽取', () => {
  for (const id of [
    'mark_emeng',
    'mark_qiangliliuxie',
    'mark_weibeishiyue',
    'mark_anzhiguhuo',
    'mark_bomushike',
    'mark_fangsongjingti',
    'mark_jingxiaguodu',
    'mark_shenzhixinxing',
    'mark_maoshengzhihuan',
    'mark_shuizhichengchi',
    'mark_bumiezhihuo',
  ]) {
    expect(officialMark(id).tags, id).not.toContain('status')
  }
  expect(officialMark('mark_qiangliliuxie').tags).toContain('duration:damage-over-time')
})

it.each([
  { holder: 'self', hit: true, healed: false },
  { holder: 'opponent', hit: true, healed: true },
  { holder: 'both', hit: true, healed: true },
  { holder: 'opponent', hit: false, healed: false },
] as const)('冻气冲击 consumes only the hit target’s frost ($holder, hit=$hit)', ({ holder, hit, healed }) => {
  const { battle, owner, opponent, use } = petBattle('pet_hanbinggui', ['skill_dongqichongji'])
  const attacker = owner.activePet
  const target = opponent.activePet
  attacker.attributeSystem.updateBaseValue('maxHp', 800)
  attacker.currentHp = 200
  target.attributeSystem.updateBaseValue('maxHp', 3000)
  target.currentHp = 3000
  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, attacker.skills[0]!)
  const frost = officialMark('mark_dongqifuti')
  if (holder !== 'opponent') addMark(new AddMarkContext(event, attacker, frost))
  if (holder !== 'self') addMark(new AddMarkContext(event, target, frost))
  use('skill_dongqichongji', owner, hit)
  expect(attacker.currentHp).toBe(healed ? 400 : 200)
  expect(attacker.marks.some(mark => mark.baseId === frost.id && mark.isActive)).toBe(holder !== 'opponent')
  expect(target.marks.some(mark => mark.baseId === frost.id && mark.isActive)).toBe(holder !== 'self' && !healed)
})

for (const skill of ['skill_dongqichongfeng', 'skill_hanbingtuji']) {
  it.each(['self', 'opponent', 'both'] as const)(`${skill} consumes only the caster’s frost (%s)`, holder => {
    const { battle, owner, opponent, use } = petBattle('pet_hanbinggui', [skill])
    vi.spyOn(battle, 'random').mockReturnValue(0.99)
    const attacker = owner.activePet
    const target = opponent.activePet
    target.attributeSystem.updateBaseValue('maxHp', 3000)
    target.currentHp = 3000
    const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, attacker.skills[0]!)
    const frost = officialMark('mark_dongqifuti')
    if (holder !== 'opponent') addMark(new AddMarkContext(event, attacker, frost))
    if (holder !== 'self') addMark(new AddMarkContext(event, target, frost))
    expect(use(skill).crit).toBe(holder !== 'opponent')
    expect(attacker.marks.some(mark => mark.baseId === frost.id && mark.isActive)).toBe(false)
    expect(target.marks.some(mark => mark.baseId === frost.id && mark.isActive)).toBe(holder !== 'self')
    expect(use(skill).crit).toBe(false)
  })
}

for (const skill of ['skill_juxinggenci', 'skill_suixinci']) {
  it.each([
    { holder: 'self', hit: true, clear: true },
    { holder: 'opponent', hit: true, clear: false },
    { holder: 'both', hit: true, clear: true },
    { holder: 'self', hit: false, clear: false },
  ] as const)(
    `${skill} clears defense boosts only with caster hardening ($holder, hit=$hit)`,
    ({ holder, hit, clear }) => {
      const { battle, owner, opponent, use } = petBattle('pet_shugenshizhe', [skill])
      const attacker = owner.activePet
      const target = opponent.activePet
      target.attributeSystem.updateBaseValue('maxHp', 3000)
      target.currentHp = 3000
      const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, attacker.skills[0]!)
      const hardened = officialMark('mark_yinghua')
      if (holder !== 'opponent') addMark(new AddMarkContext(event, attacker, hardened, 25))
      if (holder !== 'self') addMark(new AddMarkContext(event, target, hardened, 25))
      addStatStage(event, target, StatTypeWithoutHp.def, 1)
      addStatStage(event, target, StatTypeWithoutHp.spd, 1)
      use(skill, owner, hit)
      const level = (stat: StatTypeWithoutHp) =>
        target.marks.find(
          (mark): mark is StatLevelMarkInstanceImpl =>
            mark instanceof StatLevelMarkInstanceImpl && mark.statType === stat && mark.isActive,
        )?.level ?? 0
      expect(level(StatTypeWithoutHp.spd)).toBe(clear ? 0 : 1)
      expect(level(StatTypeWithoutHp.def)).toBe(clear && skill === 'skill_suixinci' ? 0 : 1)
    },
  )
}

for (const [skill, chance] of [
  ['skill_emengxiji', 0.1],
  ['skill_emengqinxi', 0.15],
] as const) {
  it.each([
    { mark: 'mark_shuimian', hit: true, roll: chance - 0.01, feared: true },
    { mark: 'mark_shuimian', hit: true, roll: chance + 0.01, feared: false },
    { mark: 'mark_cuimian', hit: true, roll: 0, feared: false },
    { mark: 'mark_shuimian', hit: false, roll: 0, feared: false },
  ] as const)(`${skill} reads sleep before damage ($mark, hit=$hit, roll=$roll)`, ({ mark, hit, roll, feared }) => {
    const { battle, owner, opponent, use } = petBattle('pet_pipige', [skill])
    vi.spyOn(battle, 'random').mockReturnValue(roll)
    const attacker = owner.activePet
    const target = opponent.activePet
    target.attributeSystem.updateBaseValue('maxHp', 3000)
    target.currentHp = 3000
    const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, attacker.skills[0]!)
    addMark(new AddMarkContext(event, target, officialMark(mark)))
    const has = (id: string) => target.marks.some(instance => instance.baseId === id && instance.isActive)
    expect(has(mark)).toBe(true)
    const cast = use(skill, owner, hit)
    if (mark === 'mark_shuimian') expect(has(mark)).toBe(!hit)
    expect(has('mark_haipa')).toBe(feared)
    if (hit && mark === 'mark_shuimian') expect(cast.power).toBe(attacker.skills[0]!.base.power * 2)
    expect(
      attacker.skills[0]!.getEffects(EffectTrigger.OnHit).some(
        effect => effect.id === 'effect_skill_add_mark_opponent_haipa',
      ),
    ).toBe(false)
  })
}
