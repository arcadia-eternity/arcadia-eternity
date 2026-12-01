import { DamageType } from '@arcadia-eternity/const'
import { afterEach, expect, it, vi } from 'vitest'
import { duringNextTurn, petBattle, strike } from './original-pet-battle'

afterEach(() => vi.restoreAllMocks())

it('瓦解突击 halves physical damage during the next full round', () => {
  const { battle, owner, opponent, use } = petBattle('pet_atongtie', ['skill_wajietuji'])
  use('skill_wajietuji')
  const takeHit = () => strike(battle, opponent.activePet, owner.activePet, 20).hpLoss
  expect(takeHit()).toBe(20)
  expect(duringNextTurn(battle, takeHit)).toBe(10)
  expect(takeHit()).toBe(20)
})

it('钢化突击 reflects half of special HP loss during the next full round', () => {
  const { battle, owner, opponent, use } = petBattle('pet_atongtie', ['skill_ganghuatuji'])
  use('skill_ganghuatuji')
  const reflect = () => {
    const attacker = opponent.activePet
    const before = attacker.currentHp
    expect(strike(battle, attacker, owner.activePet, 20, DamageType.Special).hpLoss).toBe(20)
    return before - attacker.currentHp
  }
  expect(reflect()).toBe(0)
  expect(duringNextTurn(battle, reflect)).toBe(10)
  expect(reflect()).toBe(0)
})

it('沉闷突击 makes status skills miss during the next full round', () => {
  const { battle, opponent, use } = petBattle(
    'pet_atongtie',
    ['skill_chenmentuji'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_dilan', skills: ['skill_jianying'] }],
  )
  vi.spyOn(battle, 'random').mockReturnValue(0)
  use('skill_chenmentuji')
  const attempt = () => use('skill_jianying', opponent, null).hitResult
  expect(attempt()).toBe(true)
  expect(duringNextTurn(battle, attempt)).toBe(false)
  expect(attempt()).toBe(true)
})

it.each([
  ['skill_zuogu', 'skill_youpan'],
  ['skill_youpan', 'skill_zuogu'],
] as const)('%s grants %s extra power in the next full round and rearms on refresh', (cast, followUp) => {
  const { battle, owner, opponent, use } = petBattle('pet_feide', [cast, followUp])
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 100_000)
  opponent.activePet.currentHp = 100_000
  const readPower = () => use(followUp, owner, false).power
  const baseline = readPower()
  use(cast)
  expect(readPower()).toBe(baseline)
  const first = duringNextTurn(battle, () => {
    const before = readPower()
    use(cast)
    return [before, readPower()]
  })
  expect(first).toEqual([baseline + 35, baseline])
  expect(duringNextTurn(battle, readPower)).toBe(baseline + 35)
  expect(readPower()).toBe(baseline)
})

it.each([
  ['skill_zhanqian', 'skill_yanghou'],
  ['skill_yanghou', 'skill_zhanqian'],
] as const)('%s guarantees %s hits in the next full round', (cast, followUp) => {
  const { battle, owner, use } = petBattle('pet_feide', [cast, followUp])
  vi.spyOn(battle, 'random').mockReturnValue(0.99)
  use(cast)
  const attempt = () => use(followUp, owner, null).hitResult
  expect(attempt()).toBe(false)
  expect(duringNextTurn(battle, attempt)).toBe(true)
  expect(attempt()).toBe(false)
})

it('疯狂稻草 increases damage taken in the next full round', () => {
  const { battle, owner, opponent, use } = petBattle('pet_feide', ['skill_tianyuankuanghuanqu'])
  use('skill_tianyuankuanghuanqu')
  const takeHit = () => strike(battle, opponent.activePet, owner.activePet, 20).hpLoss
  expect(takeHit()).toBe(20)
  expect(duringNextTurn(battle, takeHit)).toBe(35)
  expect(takeHit()).toBe(20)
})
