import { DamageType, SwitchPetContext, SwitchPetPhase, TurnContext, type Pet } from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import { petBattle, strike, waitTurn } from './original-pet-battle'

function stacks(pet: Pet, id: string) {
  return pet.marks.find(mark => mark.baseId === id && mark.isActive)?.stack
}

it.each([
  ['diyite', 'dizhilingyu', 'dihelingyu'],
  ['longyite', 'longzhilingyu', 'longxilingyu'],
  ['chaoyite', 'chaozhilingyu', 'chaonenglingyu'],
  ['shenyite', 'shenzhilingyu', 'shenjinglingyu'],
  ['teyite', 'tezhilingyu', 'tezhilingyu_advanced'],
  ['shuiyite', 'shuizhilingyu', 'shuitaolingyu'],
  ['caoyite', 'caozhilingyu', 'caomulingyu'],
  ['huoyite', 'huozhilingyu', 'huoyanlingyu'],
])('%s upgrades its own area without stacking the two tiers', (species, basic, upgraded) => {
  const skill = `skill_${basic}`
  const { owner, use } = petBattle(`pet_${species}`, ['skill_yitelingyu', skill])
  use(skill)
  expect(stacks(owner.activePet, `mark_${basic}`)).toBe(1)
  use('skill_yitelingyu')
  use(skill)
  use(skill)
  expect(stacks(owner.activePet, `mark_${basic}`)).toBeUndefined()
  expect(stacks(owner.activePet, `mark_${upgraded}`)).toBe(1)
})

it.each(['pet_caoyite', 'pet_shuiyite', 'pet_huoyite'])('%s 的元素三芒阵必中且固定打出三次85威力攻击', species => {
  const skill = 'skill_yuansusanmangzhen'
  const { battle, owner, opponent, use } = petBattle(species, [skill])
  vi.spyOn(battle, 'random').mockReturnValue(0.99)
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 5000)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  expect(owner.activePet.skills[0]!.sureHit).toBe(true)
  expect(use(skill, owner, null)).toMatchObject({ power: 85, rage: 100, multihitResult: 3, landedHitCount: 3 })
})

it('菱水箭仅在水涛领域命中时解除自身弱化', () => {
  const { owner, opponent, use } = petBattle(
    'pet_shuiyite',
    ['skill_shuizhilingyu', 'skill_yitelingyu', 'skill_lingshuijian'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_kuqilu', skills: ['skill_shuaitui'] }],
  )
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 5000)
  target.currentHp = target.stat.maxHp
  use('skill_shuaitui', opponent)
  expect(use('skill_lingshuijian')).toMatchObject({ element: 'Water', category: 'Special', power: 50 })
  use('skill_shuizhilingyu')
  expect(use('skill_lingshuijian').power).toBe(100)
  expect(stacks(owner.activePet, 'stat_stage_spa_down')).toBe(1)
  use('skill_yitelingyu')
  use('skill_shuizhilingyu')
  use('skill_lingshuijian', owner, false)
  expect(stacks(owner.activePet, 'stat_stage_spa_down')).toBe(1)
  expect(use('skill_lingshuijian').power).toBe(150)
  expect(stacks(owner.activePet, 'stat_stage_spa_down')).toBeUndefined()
})

it('草目领域提升回复和减伤并使荆棘乱舞按实际扣血吸取体力', () => {
  const { battle, owner, opponent, use } = petBattle('pet_caoyite', [
    'skill_caozhilingyu',
    'skill_yitelingyu',
    'skill_jingjiluanwu',
  ])
  const pet = owner.activePet
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 5000)
  target.currentHp = target.stat.maxHp
  expect(use('skill_jingjiluanwu')).toMatchObject({ element: 'Grass', category: 'Special', power: 50 })
  expect(strike(battle, target, pet, 100).hpLoss).toBe(90)
  use('skill_caozhilingyu')
  expect(strike(battle, target, pet, 100).hpLoss).toBe(80)
  pet.currentHp = 100
  expect(use('skill_jingjiluanwu').power).toBe(100)
  expect(pet.currentHp).toBe(100)
  use('skill_yitelingyu')
  use('skill_caozhilingyu')
  expect(strike(battle, target, pet, 100).hpLoss).toBe(70)
  target.currentHp = 50
  expect(use('skill_jingjiluanwu').power).toBe(150)
  expect(pet.currentHp).toBe(44)
})

it('火系领域每回合转移5或10怒气 只有火焰领域的穿梭清除强化', () => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_huoyite',
    ['skill_huozhilingyu', 'skill_yitelingyu', 'skill_huoyanchuansuo'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_luni', skills: ['skill_jiasu'] }],
  )
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 5000)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  expect(use('skill_huoyanchuansuo')).toMatchObject({ element: 'Fire', category: 'Physical', power: 50 })
  use('skill_jiasu', opponent)
  for (const amount of [5, 10]) {
    if (amount === 10) use('skill_yitelingyu')
    use('skill_huozhilingyu')
    owner.currentRage = opponent.currentRage = 40
    waitTurn(battle)
    expect(owner.currentRage).toBe(40 + owner.activePet.stat.ragePerTurn + amount)
    expect(opponent.currentRage).toBe(40 + opponent.activePet.stat.ragePerTurn - amount)
    opponent.activePet.currentHp = opponent.activePet.stat.maxHp
    expect(use('skill_huoyanchuansuo').power).toBe(amount === 5 ? 100 : 150)
    expect(stacks(opponent.activePet, 'stat_stage_spe_up')).toBe(amount === 5 ? 1 : undefined)
  }
})

it('changes special damage in both directions in the ground area', () => {
  const { battle, owner, opponent, use } = petBattle('pet_diyite', [
    'skill_dihebo',
    'skill_dizhilingyu',
    'skill_yitelingyu',
  ])
  const ally = owner.activePet
  const foe = opponent.activePet
  use('skill_dizhilingyu')
  expect(strike(battle, foe, ally, 100, DamageType.Special).hpLoss).toBe(90)
  expect(strike(battle, foe, ally, 100).hpLoss).toBe(100)
  use('skill_yitelingyu')
  use('skill_dizhilingyu')
  expect(strike(battle, ally, foe, 100, DamageType.Special).hpLoss).toBe(120)
})

it('applies dragon roar to the absolute rage gap at the time of the attack', () => {
  const { opponent, use } = petBattle('pet_longyite', ['skill_longyin'])
  opponent.currentRage = 10
  const first = use('skill_longyin').power
  opponent.currentRage = 40
  expect(use('skill_longyin').power).toBe(first - 30)
})

it('drains once per turn and spends a nova only for the consuming attack', () => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_shenyite',
    ['skill_shenzhilingyu', 'skill_shenzhixinxing', 'skill_shenzhiyinxi', 'skill_baolieshenzhou'],
    undefined,
    undefined,
    [],
    [
      { species: 'pet_dilan', skills: ['skill_paida'] },
      { species: 'pet_luni', skills: ['skill_jiasu'] },
    ],
  )
  owner.activePet.currentHp = 200
  const hp = opponent.activePet.currentHp
  use('skill_shenzhilingyu')
  waitTurn(battle)
  expect(owner.activePet.currentHp).toBe(215)
  expect(opponent.activePet.currentHp).toBe(hp - 10)
  use('skill_shenzhixinxing')
  const change = new SwitchPetContext(new TurnContext(battle), opponent, opponent.team[1]!)
  expect(battle.phaseManager.run(new SwitchPetPhase(change)).success).toBe(true)
  expect(stacks(opponent.activePet, 'mark_shenzhixinxing')).toBe(1)
  expect(use('skill_shenzhiyinxi').power).toBe(owner.activePet.skills[2]!.power + 30)
  expect(stacks(opponent.activePet, 'mark_shenzhixinxing')).toBe(1)
  use('skill_baolieshenzhou')
  expect(stacks(opponent.activePet, 'mark_shenzhixinxing')).toBeUndefined()
})

it('retains the remaining dimensional shield across switches, suspends area defenses and bleeds only on break', () => {
  const reserve = { species: 'pet_luni', skills: ['skill_jiasu'] }
  const { battle, owner, opponent, use } = petBattle(
    'pet_teyite',
    ['skill_tezhilingyu', 'skill_yitelingyu', 'skill_ciyuanpingzhang'],
    undefined,
    undefined,
    [reserve],
    [{ species: 'pet_dilan', skills: ['skill_paida'] }, reserve],
  )
  const ally = owner.activePet
  const foe = opponent.activePet
  const defense = foe.stat.def
  const incoming = opponent.team[1]!
  const reserveDefense = incoming.stat.def
  const specialDefense = ally.stat.spd
  use('skill_tezhilingyu')
  expect(foe.stat.def).toBe(defense - 40)
  expect(incoming.stat.def).toBe(reserveDefense)
  for (const target of [incoming, foe]) {
    const change = new SwitchPetContext(new TurnContext(battle), opponent, target)
    expect(battle.phaseManager.run(new SwitchPetPhase(change)).success).toBe(true)
    expect(foe.stat.def).toBe(defense - (target === foe ? 40 : 0))
    expect(incoming.stat.def).toBe(reserveDefense - (target === incoming ? 40 : 0))
  }
  use('skill_ciyuanpingzhang')
  expect(stacks(ally, 'mark_ciyuanhudun')).toBe(150)
  strike(battle, foe, ally, 149)
  expect(stacks(foe, 'mark_liuxie')).toBeUndefined()
  strike(battle, foe, ally, 1)
  expect(stacks(foe, 'mark_liuxie')).toBe(50)
  use('skill_yitelingyu')
  use('skill_tezhilingyu')
  expect(ally.stat.spd).toBe(specialDefense + 80)
  expect(foe.stat.def).toBe(defense - 80)
  use('skill_ciyuanpingzhang')
  expect(stacks(ally, 'mark_ciyuanpingzhang')).toBe(200)
  strike(battle, foe, ally, 60)
  expect(stacks(ally, 'mark_ciyuanpingzhang')).toBe(140)
  const change = new SwitchPetContext(new TurnContext(battle), owner, owner.team[1]!)
  expect(battle.phaseManager.run(new SwitchPetPhase(change)).success).toBe(true)
  expect(foe.stat.def).toBe(defense)
  expect(ally.stat.spd).toBe(specialDefense)
  expect(stacks(ally, 'mark_tezhilingyu_advanced')).toBe(1)
  expect(stacks(ally, 'mark_ciyuanpingzhang')).toBe(140)
  expect(stacks(owner.activePet, 'mark_ciyuanpingzhang')).toBeUndefined()
  const swapOpponent = new SwitchPetContext(new TurnContext(battle), opponent, incoming)
  expect(battle.phaseManager.run(new SwitchPetPhase(swapOpponent)).success).toBe(true)
  expect(incoming.stat.def).toBe(reserveDefense)
  const returnOwner = new SwitchPetContext(new TurnContext(battle), owner, ally)
  expect(battle.phaseManager.run(new SwitchPetPhase(returnOwner)).success).toBe(true)
  expect(ally.stat.spd).toBe(specialDefense + 80)
  expect(foe.stat.def).toBe(defense)
  expect(incoming.stat.def).toBe(reserveDefense - 80)
  expect(stacks(ally, 'mark_ciyuanpingzhang')).toBe(140)
  expect(strike(battle, incoming, ally, 140).hpLoss).toBe(0)
  expect(stacks(ally, 'mark_ciyuanpingzhang')).toBeUndefined()
  expect(stacks(incoming, 'mark_liuxie')).toBe(50)
})

it('超伊特接力伊特领域后可直接升级，对方超能斩也享受倍率并扣除领域威力', () => {
  const slash = 'skill_chaonengzhan'
  const { battle, owner, opponent, use } = petBattle(
    'pet_dianyite',
    ['skill_yitelingyu'],
    undefined,
    undefined,
    [{ species: 'pet_chaoyite', skills: ['skill_chaozhilingyu', slash] }],
    [{ species: 'pet_chaoyite', skills: [slash] }],
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  use('skill_yitelingyu')
  const change = new SwitchPetContext(new TurnContext(battle), owner, owner.team[1]!)
  expect(battle.phaseManager.run(new SwitchPetPhase(change)).success).toBe(true)
  expect(stacks(owner.activePet, 'mark_yitelingyu')).toBe(1)
  use('skill_chaozhilingyu')
  expect(stacks(owner.activePet, 'mark_chaonenglingyu')).toBe(1)
  expect(use(slash).power).toBe(220)
  expect(use(slash, opponent).power).toBe(180)
})
