import { expect, it, vi } from 'vitest'
import {
  AddMarkContext,
  BaseMark,
  EffectContext,
  EffectTrigger,
  TurnContext,
  addMark,
  effectAuthoring,
  type baseMarkId,
} from '@arcadia-eternity/battle/engine'
import {
  createPetBattle,
  officialMark,
  petBattle,
  restorePetBattle,
  snapshotPetBattle,
  strike,
  waitTurn,
} from './original-pet-battle'

it('lets Luni use the speed boost learned by Taini', () => {
  const { owner, use } = petBattle('pet_luni', ['skill_jiasu'])
  const speed = owner.activePet.stat.spe
  use('skill_jiasu')
  expect(owner.activePet.stat.spe).toBeGreaterThan(speed)
})

it.each([
  [['skill_xingchensuiquan', 'skill_xingchensuiquan'], true],
  [['skill_xingchensuiquan', 'skill_xingzhihui'], false],
] as const)('replaces the trigger bonus after %j without exhausting the battle budget', (sequence, expected) => {
  const { battle, opponent, use } = petBattle(
    'pet_luni',
    ['skill_xingchensuiquan', 'skill_xingzhihui', 'skill_luoxuanguangpao'],
    'mark_emblem_huizhi',
    undefined,
    [],
    [{ species: 'pet_luni', skills: ['skill_jiasu'] }],
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  for (const skill of sequence) {
    use(skill)
    waitTurn(battle)
    opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  }
  use('skill_luoxuanguangpao')
  expect(opponent.activePet.marks.some(mark => mark.baseId === 'mark_haipa')).toBe(expected)
})

it('uses the wind dragon’s own HP digit for power and speed even when its opponent has the opposite parity', () => {
  const { owner, opponent, battle, use } = petBattle('pet_falali', ['skill_baofenglongzhua'])
  const pet = owner.activePet
  const speed = pet.stat.spe
  pet.currentHp = 208
  opponent.activePet.currentHp = 301
  expect(use('skill_baofenglongzhua').power).toBe(140)
  waitTurn(battle)
  expect(pet.stat.spe).toBe(speed + 8)
  pet.currentHp = 205
  opponent.activePet.currentHp = 300
  expect(use('skill_baofenglongzhua').power).toBe(70)
})

it('spends blue and red orbs independently and never grants power on an empty stack', () => {
  const { owner, opponent, use } = petBattle(
    'pet_ailisi',
    ['skill_secainingju', 'skill_lanselanghua', 'skill_hongsechuanji'],
    'mark_emblem_lanqiu',
  )
  const pet = owner.activePet
  const stack = (id: string) => pet.marks.find(mark => mark.baseId === id)?.stack
  use('skill_secainingju')
  expect(stack('mark_lanseshuiqiu')).toBe(2)
  expect(stack('mark_hongseshuiqiu')).toBe(1)
  expect(use('skill_lanselanghua').power).toBe(pet.skills[1]!.power + 40)
  expect(stack('mark_lanseshuiqiu')).toBe(1)
  expect(use('skill_hongsechuanji').power).toBe(pet.skills[2]!.power * 2)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  expect(use('skill_hongsechuanji').power).toBe(pet.skills[2]!.power)
  expect(stack('mark_lanseshuiqiu')).toBe(1)
})

it.each([
  ['pet_duomo', 'skill_paoxiaodan', 'mark_emblem_yinbo', 'mark_yinbo', 35],
  ['pet_yingguangdie', 'skill_yingguanghuafen', 'mark_emblem_yingguang', 'mark_mingzhongxiajiang', 20],
] as const)('applies the %s emblem to the requested mark on hit', (species, skill, emblem, markId, expected) => {
  const { opponent, use } = petBattle(species, [skill], emblem)
  use(skill)
  expect(opponent.activePet.marks.find(mark => mark.baseId === markId)?.stack).toBe(expected)
})

it('boosts paralysis without boosting the conditional stun on the same skill', () => {
  const { battle, owner } = petBattle('pet_xiaoba', ['skill_dianshanleiming'], 'mark_emblem_malui')
  const skill = owner.activePet.skills[0]
  const chance = (markId: string) => {
    const [entry] = effectAuthoring.skillParameters(skill, { tag: 'skill_effect_probability', markId })
    return battle.configSystem.get(entry.address, skill)
  }
  expect(chance('mark_mabi')).toBe(15)
  expect(chance('mark_hunmi')).toBe(50)
})

it('queries only the equipped skill’s parameters and tunes orb gains and costs independently', () => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_ailisi',
    ['skill_tianlanshuimai', 'skill_secainingju', 'skill_lanselanghua'],
    'mark_emblem_lanqiu',
  )
  const { compileEffect, defineEffect, skillParameters, targets, ops } = effectAuthoring
  const pet = owner.activePet
  const [damage, gain, power] = pet.skills
  const grants = skillParameters(gain, 'skill_effect_stack')
  expect(grants).toEqual(skillParameters(gain.base))
  expect(grants.map(entry => [entry.markId, entry.defaultValue])).toEqual([
    ['mark_lanseshuiqiu', 2],
    ['mark_hongseshuiqiu', 1],
  ])
  const blueGain = { tag: 'skill_effect_stack', markId: 'mark_lanseshuiqiu' }
  expect(skillParameters(gain, blueGain)).toEqual([grants[0]])
  expect(skillParameters(gain.base, { markId: 'mark_hongseshuiqiu' })).toEqual([grants[1]])
  expect(skillParameters(damage, blueGain)).toEqual([])
  expect(skillParameters(gain, 'skill_effect_consume_stack')).toEqual([])
  expect(skillParameters(damage, 'skill_effect_stack')).toEqual([])
  const [price] = skillParameters(damage, 'skill_effect_consume_stack')
  expect(price).toMatchObject({ name: 'cost', defaultValue: 2, markId: 'mark_lanseshuiqiu' })
  const boost = compileEffect(
    defineEffect({
      id: 'fixture/blue-orb-emblem',
      triggers: [EffectTrigger.TurnStart],
      apply: targets.ownerPet.apply(ops.addTaggedParameterModifier(blueGain, 'delta', 1)),
    }),
  )
  const emblem = new BaseMark('fixture/blue-orb-emblem' as baseMarkId, [boost]).createInstance()
  emblem.setOwner(pet, battle.emitter)
  pet.marks.push(emblem)
  battle.applyEffects(new TurnContext(battle), EffectTrigger.TurnStart, emblem)
  battle.configSystem.set(price.address, 1, damage)
  battle.configSystem.set(skillParameters(power, 'skill_effect_consume_stack')[0].address, 3, power)
  use('skill_secainingju')
  const blue = pet.marks.find(mark => mark.baseId === 'mark_lanseshuiqiu')!
  expect(blue.stack).toBe(3)
  expect(pet.marks.find(mark => mark.baseId === 'mark_hongseshuiqiu')?.stack).toBe(1)
  owner.currentRage = 0
  expect(strike(battle, pet, opponent.activePet, 100).payments).toEqual([
    { markId: blue.id, stacks: 1, reason: 'modifier' },
  ])
  expect(owner.currentRage).toBe(10)
  expect(blue.stack).toBe(2)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  expect(use('skill_lanselanghua').power).toBe(power.power)
  expect(blue.stack).toBe(2)
  expect(skillParameters(damage)[0].defaultValue).toBe(2)
})

it('applies the heavier fighter’s minimum damage to a weak strike', () => {
  const { battle, owner, opponent } = petBattle('pet_kangte', ['skill_shaluroubo'])
  expect(strike(battle, owner.activePet, opponent.activePet, 1).hpLoss).toBe(95)
})

it('pays both blue orbs for damage and grants the corresponding emblem rage', () => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_ailisi',
    ['skill_tianlanshuimai', 'skill_secainingju'],
    'mark_emblem_lanqiu',
  )
  use('skill_secainingju')
  owner.currentRage = 0
  expect(strike(battle, owner.activePet, opponent.activePet, 100).hpLoss).toBe(140)
  expect(owner.activePet.marks.some(mark => mark.baseId === 'mark_lanseshuiqiu')).toBe(false)
  expect(owner.currentRage).toBe(20)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  expect(strike(battle, owner.activePet, opponent.activePet, 100).hpLoss).toBe(120)
})

it('spends each half of separation on a separate attack', () => {
  const { battle, owner, opponent } = petBattle('pet_bomutu', ['skill_yidaoliangduan'])
  const pet = owner.activePet
  const foe = opponent.activePet
  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, pet.skills[0])
  addMark(new AddMarkContext(event, pet, officialMark('mark_xinlingfenli')))
  expect(strike(battle, pet, foe, 60).hpLoss).toBe(90)
  expect(strike(battle, pet, foe, 60).hpLoss).toBe(60)
  expect(strike(battle, foe, pet, 60).hpLoss).toBe(30)
  expect(pet.marks.some(mark => mark.baseId === 'mark_xinlingfenli')).toBe(false)
})

it('uses entry hatred for damage reduction and the extra special defense boost', () => {
  const { battle, owner, opponent, use } = petBattle('pet_bomutu', ['skill_fennu_qiangwugong'], 'mark_emblem_hende')
  const pet = owner.activePet
  const defense = pet.stat.spd
  expect(strike(battle, opponent.activePet, pet, 100).hpLoss).toBe(90)
  use('skill_fennu_qiangwugong')
  expect(pet.stat.spd).toBeGreaterThan(defense)
})

it('alternates fillings and applies the emblem to a newly gained sweet filling', () => {
  const { owner, use } = petBattle('pet_baoxinzong', ['skill_meiweizongzi', 'skill_zongyebaoguo'], 'mark_emblem_meiwei')
  const pet = owner.activePet
  const shield = () => pet.marks.find(mark => mark.baseId === 'mark_zongyebaoguo')?.stack
  use('skill_meiweizongzi')
  use('skill_zongyebaoguo')
  expect(shield()).toBe(100)
  use('skill_meiweizongzi')
  use('skill_zongyebaoguo')
  expect(shield()).toBe(150)
  pet.currentHp = 100
  use('skill_meiweizongzi')
  expect(pet.currentHp).toBe(100 + Math.floor(Math.floor(pet.stat.maxHp / 4) * 1.2))
})

it('tracks individual eye skills separately and heals on status skills against a relaxed opponent', () => {
  const { owner, use } = petBattle('pet_dayanzai', ['skill_fangsongjingti', 'skill_tanliqianghua', 'skill_xuguangyan'])
  const pet = owner.activePet
  const defense = pet.stat.def
  use('skill_fangsongjingti')
  pet.currentHp = 100
  use('skill_tanliqianghua')
  expect(pet.currentHp).toBe(130)
  use('skill_xuguangyan')
  expect(pet.stat.def).toBe(defense)
  use('skill_tanliqianghua')
  expect(pet.stat.def).toBeGreaterThan(defense)
})

it('resumes the wind dragon’s speed modifier with the original stack count', async () => {
  const { battle, owner } = createPetBattle('pet_falali', ['skill_baofenglongzhua'])
  const finish = (run: Promise<void>) =>
    run.catch(error => {
      if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
    })
  const running = finish(battle.startBattle())
  let checkpoint: unknown
  const speed = owner.activePet.stat.spe
  try {
    await battle.waitForInputReady()
    const gale = owner.activePet.marks.find(mark => mark.baseId === 'mark_jifeng')!
    gale.stack = 7
    expect(owner.activePet.stat.spe).toBe(speed + 7)
    checkpoint = JSON.parse(JSON.stringify(snapshotPetBattle(battle)))
  } finally {
    await battle.cleanup()
    await running
  }
  const restored = restorePetBattle(checkpoint)
  const resumed = finish(restored.resumeBattle())
  try {
    await restored.waitForInputReady()
    const pet = restored.playerA.activePet
    expect(pet.stat.spe).toBe(speed + 7)
    pet.marks.find(mark => mark.baseId === 'mark_jifeng')!.stack = 9
    expect(pet.stat.spe).toBe(speed + 9)
  } finally {
    await restored.cleanup()
    await resumed
  }
})
