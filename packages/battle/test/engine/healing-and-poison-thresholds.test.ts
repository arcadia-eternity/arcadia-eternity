import {
  consumeMarkStacks,
  EffectContext,
  EffectTrigger,
  heal,
  HealContext,
  type Pet,
  TurnContext,
} from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { petBattle, waitTurn } from './original-pet-battle'

function findMark(pet: Pet, id: string) {
  return pet.marks.find(mark => mark.isActive && mark.baseId === id)
}

it('heals at two recovery charges, applies the emblem bonus, and spends the pair', () => {
  const charges = ['skill_liangyeguangshu', 'skill_liangyenupao', 'skill_liangyeshexian']
  const { owner, opponent, use } = petBattle('pet_fulalunsi', charges, 'mark_emblem_liangye')
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 3000)
  target.currentHp = target.stat.maxHp
  const pet = owner.activePet
  const hp = Math.floor(pet.stat.maxHp / 2)
  pet.currentHp = hp

  use(charges[0], owner, false)
  expect(findMark(pet, 'mark_liangyejinghua')).toBeUndefined()

  use(charges[0])
  expect(pet.currentHp).toBe(hp)
  expect(findMark(pet, 'mark_liangyejinghua')?.stack).toBe(1)

  use(charges[1])
  const recovered = hp + Math.floor(Math.floor(pet.stat.maxHp / 6) * 1.2)
  expect(pet.currentHp).toBe(recovered)
  expect(findMark(pet, 'mark_liangyejinghua')).toBeUndefined()

  use(charges[2])
  expect(pet.currentHp).toBe(recovered)
  expect(findMark(pet, 'mark_liangyejinghua')?.stack).toBe(1)
})

it('halves recovery with one poison charge and applies poison on the second landed hit', () => {
  const charges = ['skill_duzhichouda', 'skill_duzhiluanda', 'skill_duzhijieji']
  const { battle, opponent, use } = petBattle('pet_fulalunsi', charges)
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 3000)
  target.currentHp = target.stat.maxHp
  use(charges[0], undefined, false)
  expect(findMark(target, 'mark_duzhijinghua')).toBeUndefined()
  use(charges[0])
  expect(findMark(target, 'mark_duzhijinghua')?.stack).toBe(1)
  expect(findMark(target, 'mark_zhongdu')).toBeUndefined()

  target.currentHp = Math.floor(target.stat.maxHp / 2)
  const before = target.currentHp
  const skill = target.skills[0]
  const context = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, skill)
  heal(new HealContext(context, skill, target, 60))
  expect(target.currentHp - before).toBe(30)

  use(charges[1])
  expect(findMark(target, 'mark_zhongdu')).toBeDefined()
  expect(findMark(target, 'mark_duzhijinghua')?.stack).toBe(2)
  waitTurn(battle)
  const poisonDuration = findMark(target, 'mark_zhongdu')?.duration
  expect(poisonDuration).toBe(2)

  use(charges[2])
  expect(findMark(target, 'mark_duzhijinghua')?.stack).toBe(2)
  expect(findMark(target, 'mark_zhongdu')?.duration).toBe(poisonDuration)
})

it('applies one additional 100 damage on natural poison expiry', () => {
  const charge = 'skill_duzhichouda'
  const burst = 'skill_duyebaofa'
  const { battle, opponent, use } = petBattle(
    'pet_fulalunsi',
    [charge, burst],
    undefined,
    undefined,
    [],
    [{ species: 'pet_dilante', skills: ['skill_paida'] }],
  )
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 3000)
  target.currentHp = target.stat.maxHp
  use(charge)
  use(charge)
  use(burst)
  expect(findMark(target, 'mark_duyebaofa')).toBeDefined()

  target.currentHp = target.stat.maxHp
  waitTurn(battle)
  const tickDamage = target.stat.maxHp - target.currentHp
  expect(tickDamage).toBeGreaterThan(0)
  waitTurn(battle)
  const beforeExpiry = target.currentHp
  waitTurn(battle)

  expect(beforeExpiry - target.currentHp).toBe(tickDamage + 100)
  expect(findMark(target, 'mark_duyebaofa')).toBeUndefined()
  expect(findMark(target, 'mark_zhongdu')).toBeUndefined()
  const afterExpiry = target.currentHp
  waitTurn(battle)
  expect(target.currentHp).toBe(afterExpiry)
})

it.each(['skill cleanse', 'stack payment'])('clears the burst without extra damage on %s', method => {
  const charge = 'skill_duzhichouda'
  const burst = 'skill_duyebaofa'
  const cleanse = 'skill_yidugongdu'
  const { battle, opponent, use } = petBattle(
    'pet_fulalunsi',
    [charge, burst],
    undefined,
    undefined,
    [],
    [{ species: 'pet_gujialuosi', skills: [cleanse] }],
  )
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 3000)
  target.currentHp = target.stat.maxHp
  use(charge)
  use(charge)
  use(burst)
  const poison = findMark(target, 'mark_zhongdu')
  expect(poison).toBeDefined()
  expect(findMark(target, 'mark_duyebaofa')).toBeDefined()

  const hp = target.stat.maxHp / 2
  target.currentHp = hp
  if (method === 'skill cleanse') {
    use(cleanse, opponent)
    expect(target.currentHp).toBe(hp + Math.floor(target.stat.maxHp / 8))
  } else {
    const debited = consumeMarkStacks(
      new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, target.skills[0]),
      poison!,
      poison!.stack,
    )
    expect(debited).toBe(1)
    expect(target.currentHp).toBe(hp)
  }

  expect(findMark(target, 'mark_zhongdu')).toBeUndefined()
  expect(findMark(target, 'mark_duyebaofa')).toBeUndefined()
})

it('extends the shared recovery mark only while it exists', () => {
  const recovery = 'skill_tiemuhuichun'
  const extend = 'skill_zhiyucao'
  const { owner, use } = petBattle('pet_fulalunsi', [recovery, extend])
  const pet = owner.activePet
  pet.currentHp = Math.floor(pet.stat.maxHp / 2)

  use(extend)
  expect(findMark(pet, 'mark_huifu')).toBeUndefined()

  use(recovery)
  expect(findMark(pet, 'mark_huifu')?.duration).toBe(5)
  use(extend)
  expect(findMark(pet, 'mark_huifu')?.duration).toBe(7)
})
