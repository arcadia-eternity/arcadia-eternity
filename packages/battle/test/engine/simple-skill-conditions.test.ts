import {
  AddMarkContext,
  addMark,
  EffectContext,
  EffectTrigger,
  StatLevelMarkInstanceImpl,
  TurnContext,
} from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import { officialMark, petBattle } from './original-pet-battle'

it.each(['neither', 'owner', 'opponent'])('炎戒仅在自身具有不良时威力四倍 (%s)', side => {
  const { battle, owner, opponent, use } = petBattle('pet_kaisa', ['skill_yanjie'])
  if (side !== 'neither') {
    const target = (side === 'owner' ? owner : opponent).activePet
    const effect = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, owner.activePet.skills[0])
    addMark(new AddMarkContext(effect, target, officialMark('mark_zhongdu'), 1))
    expect(target.marks.some(mark => mark.baseId === 'mark_zhongdu')).toBe(true)
  }
  expect(use('skill_yanjie').power).toBe(side === 'owner' ? 200 : 50)
})

for (const [species, id, percent, markId] of [
  ['pet_xiuxiu', 'skill_tahuochongzhuang', 10, 'mark_shaoshang'],
  ['pet_aka', 'skill_xushuipao', 20, 'mark_nishui'],
  ['pet_mila', 'skill_qiangliyiji', 10, null],
] as const) {
  it.each([percent - 1, percent + 1])(`${id} 命中后按 ${percent}% 判定 (roll=%i)`, roll => {
    const { battle, owner, opponent, use } = petBattle(
      species,
      [id],
      undefined,
      undefined,
      [],
      [{ species: 'pet_mila', skills: ['skill_paida'] }],
    )
    vi.spyOn(battle, 'random').mockReturnValue(roll / 100)
    use(id)
    const applied = markId
      ? opponent.activePet.marks.some(mark => mark.baseId === markId)
      : owner.activePet.marks.some(
          mark => mark instanceof StatLevelMarkInstanceImpl && mark.statType === 'atk' && mark.level === 1,
        )
    expect(applied).toBe(roll < percent)
  })
}

for (const [species, id, stat, period] of [
  ['pet_maoguai', 'skill_neixinkongjushu', 'def', 3],
  ['pet_dayanzai', 'skill_xinlingmabishu', 'spd', 3],
  ['pet_maoguai', 'skill_xulizhang', 'atk', 2],
  ['pet_maoguai', 'skill_jushouqianghua', 'spd', 2],
  ['pet_dayanzai', 'skill_tanliqianghua', 'def', 2],
  ['pet_dayanzai', 'skill_xuguangyan', 'spa', 2],
] as const) {
  it(`${id} 未命中也计入使用次数，只有命中才改变等级`, () => {
    const { owner, opponent, use } = petBattle(species, [id])
    const target = period === 3 ? opponent : owner
    const stage = () =>
      target.activePet.marks.flatMap(mark =>
        mark instanceof StatLevelMarkInstanceImpl && mark.statType === stat ? [mark.level] : [],
      )
    for (let i = 0; i < period * 2 - 1; i++) use(id, owner, false)
    expect(stage()).toEqual([])
    use(id)
    expect(stage()).toEqual([period === 3 ? -1 : 1])
  })
}

it('横扫千人首次落空后第二次使用仍附加50点伤害', () => {
  const id = 'skill_hengsaoqianren'
  const { battle, owner, opponent, use } = petBattle('pet_maoguai', [id])
  vi.spyOn(battle, 'random').mockReturnValue(0.6)
  use(id, owner, false)
  const target = opponent.activePet
  const hp = target.currentHp
  use(id)
  const bonus = hp - target.currentHp
  target.currentHp = hp
  use(id)
  expect(bonus).toBe(hp - target.currentHp + 50)
})

for (const [id, period] of [
  ['skill_duyanlianxi', 2],
  ['skill_xuelunyan', 3],
] as const) {
  it(`${id} 落空计次但不回血`, () => {
    const { owner, use } = petBattle('pet_dayanzai', [id])
    owner.activePet.currentHp = 50
    for (let i = 1; i < period; i++) use(id, owner, false)
    expect(owner.activePet.currentHp).toBe(50)
    use(id)
    expect(owner.activePet.currentHp).toBeGreaterThan(50)
  })
}
