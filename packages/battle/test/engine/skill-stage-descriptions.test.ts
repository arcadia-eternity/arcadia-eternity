import { StatLevelMarkInstanceImpl } from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import { petBattle } from './original-pet-battle'

const cases = [
  ['skill_shuimo', 100, ['spd']],
  ['skill_nongsuoshuimo', 100, ['def', 'spd']],
  ['skill_sisui', 100, ['def', 'spd']],
  ['skill_penshui', 5, ['spd']],
  ['skill_huoqiu', 5, ['spd']],
  ['skill_hailang', 5, ['spd']],
  ['skill_shuihuasijian', 10, ['spd']],
  ['skill_huoshanpenfa', 10, ['spd']],
  ['skill_yasuoningjupao', 10, ['spd']],
  ['skill_beihouyiji', 10, ['spd']],
  ['skill_lieyanjuexiji', 10, ['def']],
  ['skill_xuanzhuanshuiqiang', 15, ['spd']],
  ['skill_jushuipao', 20, ['spd']],
  ['skill_ruohuadaji', 20, ['def', 'spd']],
] as const

for (const [id, percent, stats] of cases) {
  it(`${id} 命中后按描述以 ${percent}% 概率弱化指定属性一级`, async () => {
    for (const roll of [percent - 1, ...(percent < 100 ? [percent + 1] : [])]) {
      const { battle, opponent, use } = petBattle('pet_shuimodian', [id])
      try {
        vi.spyOn(battle, 'random').mockReturnValue(roll / 100)
        use(id)
        const stages = opponent.activePet.marks.flatMap(mark =>
          mark instanceof StatLevelMarkInstanceImpl ? [[mark.statType, mark.level]] : [],
        )
        expect(stages.sort()).toEqual(roll < percent ? stats.map(stat => [stat, -1]) : [])
      } finally {
        await battle.cleanup()
      }
    }
  })
}
