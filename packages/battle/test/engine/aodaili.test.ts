import { SwitchPetContext, SwitchPetPhase, TurnContext, type Pet } from '@arcadia-eternity/battle/engine'
import { afterEach, expect, it, vi } from 'vitest'
import { petBattle, strike } from './original-pet-battle'

afterEach(() => vi.restoreAllMocks())

const audrey = 'pet_aodaili'
const curse = 'skill_shengguangzuzhou'
const seal = 'skill_fengyin'
const boost = 'skill_mingli'
const slow = 'skill_shengguangchanrao'
const ray = 'skill_siguang'
const light = 'skill_shengguangzhili'
const wings = 'skill_yuyiqianzhan'
const backlight = 'skill_mingjieniguang'

function stage(pet: Pet, stat: string) {
  const mark = pet.marks.find(mark => 'statType' in mark && mark.statType === stat)
  return mark && 'level' in mark && typeof mark.level === 'number' ? mark.level : 0
}

function durable(pet: Pet) {
  pet.attributeSystem.updateBaseValue('maxHp', 10000)
  pet.currentHp = 10000
}

it('封印限制后续强化的等级 直到换场解除', () => {
  const { owner, opponent, battle, use } = petBattle(
    audrey,
    [seal],
    undefined,
    undefined,
    [],
    [
      { species: audrey, skills: [boost] },
      { species: 'pet_dilan', skills: ['skill_paida'] },
    ],
  )
  durable(opponent.activePet)
  use(seal, owner, false)
  expect(opponent.activePet.marks.some(mark => mark.baseId === 'mark_fengyin')).toBe(false)
  use(seal)
  for (let i = 0; i < 4; i++) use(boost, opponent)
  expect(stage(opponent.activePet, 'spa')).toBe(3)
  const original = opponent.activePet
  const swap = new SwitchPetContext(new TurnContext(battle), opponent, opponent.team[1]!)
  expect(battle.phaseManager.run(new SwitchPetPhase(swap)).success).toBe(true)
  expect(original.marks.some(mark => mark.baseId === 'mark_fengyin')).toBe(false)
})

it('死光、圣光之力分别检查对方的强化 羽翼千斩和冥界逆光检查自己', () => {
  const { battle, owner, opponent, use } = petBattle(
    audrey,
    [ray, light, wings, backlight],
    undefined,
    undefined,
    [],
    [{ species: audrey, skills: [boost, slow] }],
  )
  durable(opponent.activePet)
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  expect(use(ray).damageSummary?.hits).toHaveLength(2)
  expect(use(light).damageSummary?.hits).toHaveLength(1)
  expect(use(wings).damageSummary?.hits).toHaveLength(2)
  expect(use(backlight).damageSummary?.hits).toHaveLength(1)
  use(boost, opponent)
  expect(use(ray).damageSummary?.hits).toHaveLength(1)
  expect(use(light).damageSummary?.hits).toHaveLength(2)
  use(slow, opponent)
  expect(stage(owner.activePet, 'spe')).toBe(-1)
  expect(use(backlight).damageSummary?.hits).toHaveLength(2)
})

it('圣光诅咒只消耗实际造成伤害的两次攻击', () => {
  const { battle, owner, opponent, use } = petBattle(audrey, [curse])
  const stacks = () => opponent.activePet.marks.find(mark => mark.baseId === 'mark_shengguangzuzhou')?.stack ?? 0
  durable(owner.activePet)
  use(curse)
  expect(stacks()).toBe(2)
  use('skill_paida', opponent, false)
  expect(stacks()).toBe(2)
  for (const amount of [50, 50, 100])
    expect(strike(battle, opponent.activePet, owner.activePet, 100).hpLoss).toBe(amount)
  expect(stacks()).toBe(0)
})

it.each([
  [audrey, 'mark_emblem_tongming', 'mark_dailizhiying', 'def', 'spd'],
  ['pet_heben', 'mark_emblem_mingsha', 'mark_hebenzhiling', 'atk', 'spa'],
])('%s 的纹章只对下一只出战精灵生效 并给撒旦额外体力或怒气', (species, emblem, carrier, statA, statB) => {
  const { battle, owner, opponent, use } = petBattle(species, ['skill_qianggong'], emblem, undefined, [
    { species: 'pet_sadan', skills: ['skill_moxin'] },
    { species: 'pet_dilan', skills: ['skill_paida'] },
  ])
  owner.activePet.currentHp = 1
  use('skill_paida', opponent)
  expect(opponent.activePet.marks.some(mark => mark.baseId === carrier)).toBe(true)
  const incoming = owner.team[1]!
  incoming.currentHp = 1
  owner.currentRage = 0
  const enter = (pet: Pet) =>
    battle.phaseManager.run(new SwitchPetPhase(new SwitchPetContext(new TurnContext(battle), owner, pet)))
  expect(enter(incoming).success).toBe(true)
  expect(stage(incoming, statA) + stage(incoming, statB)).toBe(1)
  if (species === audrey) expect(owner.currentRage).toBe(owner.maxRage)
  else expect(incoming.currentHp).toBe(1 + Math.floor(incoming.stat.maxHp / 2))
  expect(opponent.activePet.marks.some(mark => mark.baseId === carrier)).toBe(false)
  expect(enter(owner.team[2]!).success).toBe(true)
  expect(stage(owner.activePet, statA) + stage(owner.activePet, statB)).toBe(0)
})

it.each([audrey, 'pet_heben'])('%s 击倒对手才触发冥噬或冥怒', species => {
  const { battle, owner, opponent } = petBattle(species, ['skill_qianggong'])
  owner.activePet.currentHp = 1
  owner.currentRage = 0
  strike(battle, owner.activePet, opponent.activePet, 1)
  expect(owner.activePet.currentHp).toBe(1)
  expect(owner.currentRage).toBe(0)
  strike(battle, owner.activePet, opponent.activePet, opponent.activePet.currentHp)
  if (species === audrey) expect(owner.activePet.currentHp).toBe(1 + Math.floor(owner.activePet.stat.maxHp * 0.17))
  else expect(owner.currentRage).toBe(30)
})

it('切裂施加强力流血 通冥之咒按最大体力回复并赋予五回合异常免疫', () => {
  const { owner, opponent, use } = petBattle(audrey, ['skill_qielie', 'skill_tongmingzhizhou'])
  durable(opponent.activePet)
  use('skill_qielie')
  const bleeding = opponent.activePet.marks.find(mark => mark.baseId === 'mark_qiangliliuxie')
  expect(bleeding).toMatchObject({ stack: 50 })
  const pet = owner.activePet
  pet.currentHp = 1
  use('skill_tongmingzhizhou')
  expect(pet.currentHp).toBe(1 + Math.floor(pet.stat.maxHp * 0.17))
  expect(pet.marks.find(mark => mark.baseId === 'mark_mianyiyichang')).toMatchObject({ duration: 5 })
})

it('冥咒清除能力值最高的一项强化 无强化时弱化最高能力1级', () => {
  const curse = 'skill_mingzhou'
  const boost = 'skill_mingwangqianghua'
  const { owner, opponent, use } = petBattle(
    'pet_heben',
    [curse],
    undefined,
    undefined,
    [],
    [{ species: 'pet_heben', skills: [boost] }],
  )
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('atk', 400)
  target.attributeSystem.updateBaseValue('spd', 200)
  target.attributeSystem.updateBaseValue('spe', 500)

  use(boost, opponent)
  use(curse, owner, false)
  expect([stage(target, 'atk'), stage(target, 'spd'), stage(target, 'spe')]).toEqual([1, 1, 0])

  use(curse)
  expect([stage(target, 'atk'), stage(target, 'spd'), stage(target, 'spe')]).toEqual([0, 1, 0])
  use(curse)
  expect([stage(target, 'atk'), stage(target, 'spd'), stage(target, 'spe')]).toEqual([0, 0, 0])
  use(curse)
  expect([stage(target, 'atk'), stage(target, 'spd'), stage(target, 'spe')]).toEqual([0, 0, -1])
})
