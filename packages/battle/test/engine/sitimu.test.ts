import { SwitchPetContext, SwitchPetPhase, TurnContext, type Pet } from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { petBattle, strike, waitTurn } from './original-pet-battle'

function gear(pet: Pet) {
  return pet.marks
    .filter(mark => mark.isActive && ['mark_ldang', 'mark_ddang', 'mark_sdang'].includes(mark.baseId))
    .map(mark => mark.baseId)
}

it('动力开关按L、D、S档前进，档位加成只在对应状态生效', () => {
  const { battle, owner, use } = petBattle('pet_sitimu', ['skill_donglikaiguan', 'skill_qidongjiqiang'])
  const pet = owner.activePet
  const atk = pet.stat.atk
  const spa = pet.stat.spa

  use('skill_donglikaiguan')
  expect(gear(pet)).toEqual(['mark_ldang'])
  expect(pet.stat.atk).toBe(atk + 35)
  expect(pet.stat.spa).toBe(spa + 35)
  waitTurn(battle)
  expect(gear(pet)).toEqual(['mark_ddang'])
  waitTurn(battle)
  expect(gear(pet)).toEqual(['mark_sdang'])
  expect(pet.stat.atk).toBe(atk + 35)
  expect(use('skill_qidongjiqiang').multihitResult).toBe(5)
  waitTurn(battle)
  expect(gear(pet)).toEqual([])
  expect(pet.stat.atk).toBe(atk)
  expect(pet.stat.spa).toBe(spa)
})

it('蒸汽风涡轮在已启动动力开关时把下回合切到S档', () => {
  const { battle, owner, use } = petBattle('pet_sitimu', ['skill_donglikaiguan', 'skill_zhengqifengwolun'])
  use('skill_donglikaiguan')
  use('skill_zhengqifengwolun')
  expect(gear(owner.activePet)).toEqual(['mark_ldang'])
  waitTurn(battle)
  expect(gear(owner.activePet)).toEqual(['mark_sdang'])
  waitTurn(battle)
  expect(gear(owner.activePet)).toEqual([])
})

it.each([
  [undefined, 75],
  ['mark_emblem_mianbao', 0],
])('蒸汽爆炸在档位中自损，免爆只豁免自身固定伤害（%s）', (emblem, selfDamage) => {
  const { owner, use } = petBattle('pet_sitimu', ['skill_donglikaiguan', 'skill_zhengqibaozha'], emblem)
  use('skill_donglikaiguan')
  const before = owner.activePet.currentHp
  use('skill_zhengqibaozha')
  expect(before - owner.activePet.currentHp).toBe(selfDamage)
})

it('能源开关连续三轮按50、60、70点恢复体力', () => {
  const { battle, owner, use } = petBattle('pet_sitimu', ['skill_nengyuankaiguan'])
  const pet = owner.activePet
  pet.currentHp = 100
  use('skill_nengyuankaiguan')
  for (const restored of [50, 60, 70, 0]) {
    const before = pet.currentHp
    waitTurn(battle)
    expect(pet.currentHp - before).toBe(restored)
  }
})

it('微笑使每回合多次受击合计最多扣100点体力', () => {
  const { battle, owner, opponent, use } = petBattle('pet_sitimu', ['skill_nanadeweixiao'])
  const attacker = opponent.activePet
  const target = owner.activePet
  use('skill_nanadeweixiao')
  expect(strike(battle, attacker, target, 80).hpLoss).toBe(80)
  expect(strike(battle, attacker, target, 80).hpLoss).toBe(20)
  waitTurn(battle)
  expect(strike(battle, attacker, target, 90).hpLoss).toBe(90)
})

it('后备斯缇姆进场后档位加成与免爆都生效，重复进场仍只叠加一次', () => {
  const reserve = {
    species: 'pet_sitimu',
    skills: ['skill_donglikaiguan', 'skill_zhengqibaozha'],
    emblem: 'mark_emblem_mianbao',
  }
  const { battle, owner, use } = petBattle('pet_dilan', ['skill_paida'], undefined, undefined, [reserve])
  const [lead, sitimu] = owner.team
  const switchTo = (pet: Pet) => {
    const phase = new SwitchPetPhase(new SwitchPetContext(new TurnContext(battle), owner, pet))
    expect(battle.phaseManager.run(phase).success).toBe(true)
  }
  const atk = sitimu.stat.atk
  const spa = sitimu.stat.spa
  switchTo(sitimu)
  use('skill_donglikaiguan')
  expect(sitimu.stat.atk).toBe(atk + 35)
  expect(sitimu.stat.spa).toBe(spa + 35)
  switchTo(lead)
  expect(sitimu.stat.atk).toBe(atk)
  switchTo(sitimu)
  use('skill_donglikaiguan')
  expect(sitimu.stat.atk).toBe(atk + 35)
  expect(sitimu.stat.spa).toBe(spa + 35)
  const before = sitimu.currentHp
  use('skill_zhengqibaozha')
  expect(sitimu.currentHp).toBe(before)
})
