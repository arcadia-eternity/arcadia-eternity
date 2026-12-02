import { SwitchPetContext, SwitchPetPhase, TurnContext } from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import { petBattle } from './original-pet-battle'

const species = 'pet_minuotaoer'
const coldArrow = 'skill_anshilengjian'
const ambush = 'skill_gongqibubei'
const preparation = 'skill_yumou'

it('预谋回复四分之一体力并分别恢复两招的首次威力，即使最初没有命中', () => {
  const { owner, use } = petBattle(species, [coldArrow, ambush, preparation])
  const pet = owner.activePet
  pet.currentHp = Math.floor(pet.stat.maxHp / 2)
  const before = pet.currentHp

  expect(use(coldArrow, owner, false).power).toBe(140)
  expect(use(ambush, owner, false).power).toBe(130)
  expect(use(coldArrow, owner, false).power).toBe(70)
  expect(use(ambush, owner, false).power).toBe(65)
  use(preparation)
  expect(pet.currentHp - before).toBe(Math.floor(pet.stat.maxHp / 4))
  expect(use(coldArrow, owner, false).power).toBe(140)
  expect(use(ambush, owner, false).power).toBe(130)
  expect(use(coldArrow, owner, false).power).toBe(70)
})

it('谋划使首个技能必中，重新上场恢复必中，但保留该招的首次使用记录', () => {
  const { battle, owner, use } = petBattle('pet_minuo', [coldArrow], undefined, undefined, [
    { species: 'pet_dilan', skills: ['skill_paida'] },
  ])
  const rng = vi.spyOn(battle, 'random').mockReturnValue(0.99)
  try {
    const [starter, reserve] = owner.team
    expect(use(coldArrow, owner, null).hitResult).toBe(true)
    expect(use(coldArrow, owner, null).hitResult).toBe(false)

    for (const pet of [reserve, starter]) {
      const context = new SwitchPetContext(new TurnContext(battle), owner, pet)
      expect(battle.phaseManager.run(new SwitchPetPhase(context)).success).toBe(true)
    }

    const afterSwitch = use(coldArrow, owner, null)
    expect(afterSwitch.hitResult).toBe(true)
    expect(afterSwitch.power).toBe(70)
  } finally {
    rng.mockRestore()
  }
})

it.each([
  ['skill_dingzixianjing', 'mark_dingzixianjing', 'skill_paida', 'skill_shuipao'],
  ['skill_miwuxianjing', 'mark_miwuxianjing', 'skill_shuipao', 'skill_paida'],
])('陷阱纹章使 %s 未命中时仍回怒，陷阱只在对应类别出招后伤害持有者', (trap, mark, matching, other) => {
  const { owner, opponent, use } = petBattle(
    species,
    [trap],
    'mark_emblem_xianjing',
    undefined,
    [],
    [{ species: 'pet_wuda', skills: [matching, other] }],
  )
  use(trap, owner, false)
  expect(owner.currentRage).toBe(owner.maxRage)
  expect(opponent.activePet.marks.some(entry => entry.baseId === mark)).toBe(false)

  use(trap)
  expect(opponent.activePet.marks.find(entry => entry.baseId === mark)?.duration).toBe(3)
  const before = opponent.activePet.currentHp
  use(other, opponent, false)
  expect(opponent.activePet.currentHp).toBe(before)
  use(matching, opponent, false)
  expect(opponent.activePet.currentHp).toBe(before - 65)
})

it('投降仅在首次与预谋后的首次清空双方怒气', () => {
  const surrender = 'skill_touxiang'
  const { owner, opponent, use } = petBattle(species, [surrender, preparation])
  opponent.currentRage = 59
  use(surrender)
  expect([owner.currentRage, opponent.currentRage]).toEqual([0, 0])
  opponent.currentRage = 37
  use(surrender)
  expect([owner.currentRage, opponent.currentRage]).toEqual([owner.maxRage, 37])

  use(preparation)
  use(surrender)
  expect([owner.currentRage, opponent.currentRage]).toEqual([0, 0])
})
