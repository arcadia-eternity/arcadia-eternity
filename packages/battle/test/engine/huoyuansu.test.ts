import { afterEach, expect, it, vi } from 'vitest'
import { petBattle, strike, waitTurn } from './original-pet-battle'

afterEach(() => vi.restoreAllMocks())

function fireBattle(skills: string[], emblem?: string, otherSpecies = 'pet_dilan') {
  const game = petBattle(
    'pet_huoyuansu',
    skills,
    emblem,
    undefined,
    [],
    [{ species: otherSpecies, skills: [otherSpecies === 'pet_dilan' ? 'skill_paida' : 'skill_zhuangji'] }],
  )
  const target = game.opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 100000)
  target.currentHp = target.stat.maxHp
  vi.spyOn(game.battle, 'random').mockReturnValue(0.5)
  return { ...game, target, has: (id: string) => target.marks.some(mark => mark.isActive && mark.baseId === id) }
}

it.each(['pet_dilan', 'pet_huoyuansu'])('keeps 燃烧 distinct from 烧伤 against %s', species => {
  const { battle, owner, use, target, has } = fireBattle(
    ['skill_huoyanzhizhu', 'skill_huoyanlaoyin', 'skill_huoyanranshao'],
    undefined,
    species,
  )
  use('skill_huoyanzhizhu', owner, false)
  use('skill_huoyanlaoyin')
  use('skill_huoyanranshao')
  expect(has('mark_ranshao')).toBe(false)
  expect(has('mark_xuanyun')).toBe(false)
  expect(has('mark_shaoshang')).toBe(false)

  use('skill_huoyanzhizhu')
  use('skill_huoyanzhizhu')
  const before = target.currentHp
  waitTurn(battle)
  waitTurn(battle)
  expect(target.currentHp).toBe(before - 40)
  use('skill_huoyanlaoyin')
  use('skill_huoyanranshao')
  expect(has('mark_xuanyun')).toBe(true)
  expect(has('mark_ranshao')).toBe(true)
  expect(has('mark_shaoshang')).toBe(species !== 'pet_huoyuansu')
})

it.each([undefined, 'mark_emblem_dianran'])(
  'sets the field and grants burning only through the equipped 点燃 emblem',
  emblem => {
    const { battle, owner, has, use } = fireBattle(['skill_zhuorifengbao', 'skill_lieyanhuanrao'], emblem)
    use('skill_lieyanhuanrao')
    expect(has('mark_ranshao')).toBe(false)
    const before = owner.activePet.stat.spe
    use('skill_zhuorifengbao')
    expect(battle.marks.some(mark => mark.baseId === 'mark_global_yanre' && mark.isActive)).toBe(true)
    expect(has('mark_ranshao')).toBe(Boolean(emblem))
    use('skill_lieyanhuanrao')
    expect(owner.activePet.stat.spe > before).toBe(Boolean(emblem))
  },
)

it('spends burning once on a landed strike and doubles the rage drain until it is spent', () => {
  const { owner, opponent, use, has } = fireBattle([
    'skill_huoyanzhizhu',
    'skill_yanyangzhishao',
    'skill_nuhuozhaqu',
    'skill_lieyanchongfeng',
  ])
  opponent.currentRage = 50
  use('skill_nuhuozhaqu')
  expect(opponent.currentRage).toBe(40)
  const ordinary = use('skill_yanyangzhishao').damageSummary!.totalHpLoss
  const charge = use('skill_lieyanchongfeng').damageSummary!.totalHpLoss

  use('skill_huoyanzhizhu')
  opponent.currentRage = 50
  use('skill_nuhuozhaqu')
  expect(opponent.currentRage).toBe(30)
  expect(use('skill_lieyanchongfeng').damageSummary!.totalHpLoss).toBe(charge + 50)
  use('skill_yanyangzhishao', owner, false)
  expect(has('mark_ranshao')).toBe(true)
  expect(use('skill_yanyangzhishao').damageSummary!.totalHpLoss).toBe(ordinary + 150)
  expect(has('mark_ranshao')).toBe(false)
  expect(use('skill_yanyangzhishao').damageSummary!.totalHpLoss).toBe(ordinary)
})

it('conditions accuracy, critical chance and guaranteed critical strikes on burning', () => {
  const { use, owner } = fireBattle([
    'skill_huoyanzhizhu',
    'skill_yehuoliaoyuan_ranshaobizhong',
    'skill_zhiminghuoyan',
    'skill_zhiminglieyan',
  ])
  const sureHit = () => use('skill_yehuoliaoyuan_ranshaobizhong', owner, null).hitOverrides.some(hit => hit.willHit)
  expect(sureHit()).toBe(false)
  expect(use('skill_zhiminglieyan').crit).toBe(false)
  const rate = use('skill_zhiminghuoyan').critRate
  use('skill_huoyanzhizhu')
  expect(sureHit()).toBe(true)
  expect(use('skill_zhiminglieyan').crit).toBe(true)
  expect(use('skill_zhiminghuoyan').critRate).toBe(rate + 50)
})

it('rolls the power multiplier only while burning', () => {
  const { battle, use } = fireBattle(['skill_huoyanzhizhu', 'skill_lieyanfengbao'])
  vi.mocked(battle.random).mockReturnValue(0.34)
  expect(use('skill_lieyanfengbao').power).toBe(100)
  use('skill_huoyanzhizhu')
  expect(use('skill_lieyanfengbao').power).toBe(200)
  vi.mocked(battle.random).mockReturnValue(0.35)
  expect(use('skill_lieyanfengbao').power).toBe(100)
})

it.each([
  ['skill_huoyanzhizhu', 105],
  ['skill_zhuangji', 100],
] as const)('applies 烈焰 to the element of %s', (skill, expected) => {
  const { battle, owner, target } = fireBattle([skill])
  expect(strike(battle, owner.activePet, target, 100).hpLoss).toBe(expected)
})
