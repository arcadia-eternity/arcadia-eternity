import { expect, it, vi } from 'vitest'
import { petBattle, waitTurn } from './original-pet-battle'

it('水脉波命中后涟漪穿击必暴 水之城池只放大后续暴击 溺水结束后恢复正常判定', () => {
  const { battle, opponent, use } = petBattle(
    'pet_shuiyite',
    ['skill_shuimaibo', 'skill_shuizhichengchi', 'skill_lianyichuanji'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_yite', skills: ['skill_zhuangji'] }],
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.9)
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 5000)
  target.currentHp = target.stat.maxHp
  use('skill_shuimaibo', undefined, false)
  expect(use('skill_lianyichuanji').crit).toBe(false)
  use('skill_shuimaibo')
  const crit = use('skill_lianyichuanji')
  expect(crit).toMatchObject({ category: 'Special', crit: true })
  expect(use('skill_shuizhichengchi').damageSummary!.totalHpLoss).toBeGreaterThan(0)
  const amplified = use('skill_lianyichuanji')
  expect(amplified.damageSummary!.totalHpLoss).toBe(Math.floor(crit.baseDamage * crit.randomFactor * 1.5))
  for (let turn = 0; turn < 3; turn++) waitTurn(battle)
  expect(use('skill_lianyichuanji').crit).toBe(false)
})

it('水星阵计算全部强化的暴击加成，穿透特防强化但不清除它', () => {
  const { battle, opponent, use } = petBattle(
    'pet_shuiyite',
    ['skill_shuixingzhen'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_feiyite', skills: ['skill_feikongjingneng'] }],
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.9)
  const target = opponent.activePet
  const initial = use('skill_shuixingzhen')
  const spd = target.actualStat.spd
  use('skill_feikongjingneng', opponent)
  const boosted = use('skill_shuixingzhen')
  expect(boosted.critRate).toBe(initial.critRate + 40)
  expect(boosted.damageSummary!.totalHpLoss).toBe(initial.damageSummary!.totalHpLoss)
  expect(target.actualStat.spd).toBeGreaterThan(spd)
})
