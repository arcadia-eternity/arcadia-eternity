import { DamageType, SwitchPetContext, SwitchPetPhase, TurnContext, type Pet } from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { petBattle, strike, waitTurn } from './original-pet-battle'

function stacks(pet: Pet, id: string) {
  return pet.marks.find(mark => mark.baseId === id && mark.isActive)?.stack
}

it.each([
  ['diyite', 'dizhilingyu', 'dihelingyu'],
  ['longyite', 'longzhilingyu', 'longxilingyu'],
  ['shenyite', 'shenzhilingyu', 'shenjinglingyu'],
  ['teyite', 'tezhilingyu', 'tezhilingyu_advanced'],
  ['shuiyite', 'shuizhilingyu', 'shuitaolingyu'],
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

it('grants the correct dimensional shield, bleeds only on break and clears defense changes on exit', () => {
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
  const change = new SwitchPetContext(new TurnContext(battle), owner, owner.team[1]!)
  expect(battle.phaseManager.run(new SwitchPetPhase(change)).success).toBe(true)
  expect(foe.stat.def).toBe(defense)
  expect(ally.stat.spd).toBe(specialDefense)
})
