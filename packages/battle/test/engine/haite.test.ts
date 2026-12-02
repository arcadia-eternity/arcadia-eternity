import { expect, it } from 'vitest'
import { petBattle } from './original-pet-battle'

it('风速为海特尔增加50速度，连锁旋风每次只消耗一层，必杀技重新补满两层', () => {
  const { owner, use } = petBattle('pet_haiteer', [
    'skill_liansuoxuanfeng',
    'skill_yazhizhifeng',
    'skill_chaogaosulongjuan',
  ])
  const windSpeed = () => owner.activePet.marks.find(mark => mark.baseId === 'mark_fengsu' && mark.isActive)
  const boostedSpeed = owner.activePet.actualStat.spe

  expect(windSpeed()?.stack).toBe(2)
  expect(use('skill_yazhizhifeng', owner, false).power).toBe(75)
  expect(windSpeed()?.stack).toBe(2)
  expect(use('skill_liansuoxuanfeng', owner, false).multihitResult).toBe(4)
  expect(windSpeed()?.stack).toBe(1)
  expect(use('skill_liansuoxuanfeng', owner, false).multihitResult).toBe(4)
  expect(windSpeed()).toBeUndefined()
  expect(owner.activePet.actualStat.spe).toBe(boostedSpeed - 50)
  expect(use('skill_liansuoxuanfeng', owner, false).multihitResult).toBe(3)
  expect(use('skill_yazhizhifeng', owner, false).power).toBe(115)

  use('skill_chaogaosulongjuan')
  expect(windSpeed()?.stack).toBe(2)
  expect(owner.activePet.actualStat.spe).toBe(boostedSpeed)
})

it.each([
  [undefined, 5],
  ['mark_emblem_wufeng', 10],
] as const)('无风阻止狂暴之风的必暴并按纹章确定持续时间 %s', (emblem, duration) => {
  const { battle, use } = petBattle('pet_haiteer', ['skill_wufeng', 'skill_kuangbaozhifeng'], emblem)

  expect(use('skill_kuangbaozhifeng').crit).toBe(true)
  use('skill_wufeng')
  expect(battle.marks.find(mark => mark.baseId === 'mark_global_wufeng' && mark.isActive)?.duration).toBe(duration)
  expect(use('skill_kuangbaozhifeng').crit).toBe(false)
})

it('八号风球使后续命中的属性技能恢复1/6最大体力', () => {
  const { owner, use } = petBattle('pet_haiteer', ['skill_bahaofengqiu', 'skill_qiangfeng'])
  const maxHp = owner.activePet.stat.maxHp
  owner.activePet.currentHp = Math.floor(maxHp / 2)
  const startingHp = owner.activePet.currentHp

  use('skill_bahaofengqiu')
  expect(owner.activePet.currentHp).toBe(startingHp)
  use('skill_qiangfeng', owner, false)
  expect(owner.activePet.currentHp).toBe(startingHp)
  use('skill_qiangfeng')
  expect(owner.activePet.currentHp).toBe(startingHp + Math.floor(maxHp / 6))
})
