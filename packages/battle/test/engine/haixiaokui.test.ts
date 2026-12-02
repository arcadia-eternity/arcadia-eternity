import {
  BattleMessageType,
  EffectTrigger,
  TurnContext,
  UseSkillContext,
  type Battle,
  type Pet,
} from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import { createPetBattle, petBattle, restorePetBattle, snapshotPetBattle, waitTurn } from './original-pet-battle'

const typhoonMarks = [
  'mark_liujitaifeng',
  'mark_bajitaifeng',
  'mark_shijitaifeng',
  'mark_shierjitaifeng',
  'mark_shisijitaifeng',
  'mark_shiliujitaifeng',
  'mark_shibajitaifeng',
]

function forecastLevels(pet: Pet) {
  return typhoonMarks.flatMap((id, index) =>
    pet.marks.some(mark => mark.isActive && mark.baseId === id) ? [6 + 2 * index] : [],
  )
}

function scriptedForecast(battle: Battle) {
  return vi.spyOn(battle, 'randomInt').mockImplementation(min => min as ReturnType<typeof battle.randomInt>)
}

it('台风预报抽取3个不同等级，刷新预报后旧等级停止生效', () => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_haikui',
    ['skill_taifengyubao', 'skill_liujitaifeng', 'skill_fengzhiwu'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_haikui', skills: ['skill_liujitaifeng'] }],
  )
  const rolls = scriptedForecast(battle)
  vi.spyOn(battle, 'random').mockReturnValue(0.99)
  const pet = owner.activePet
  const target = opponent.activePet

  expect(use('skill_liujitaifeng').power).toBe(70)
  target.currentHp = target.stat.maxHp
  use('skill_taifengyubao')
  expect(forecastLevels(pet)).toEqual([6, 8, 10])
  expect(use('skill_liujitaifeng').power).toBe(120)
  target.currentHp = target.stat.maxHp
  expect(use('skill_fengzhiwu').multihitResult).toBe(2)

  rolls.mockImplementation((_, max) => max as ReturnType<typeof battle.randomInt>)
  target.currentHp = target.stat.maxHp
  use('skill_taifengyubao')
  expect(forecastLevels(pet)).toEqual([14, 16, 18])
  expect(use('skill_liujitaifeng').power).toBe(70)
})

it('十六级台风对轻目标附加108点伤害，风怒回5怒，十八级台风命中后刷新预报', () => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_haikui',
    ['skill_taifengyubao', 'skill_shiliujitaifeng', 'skill_shibajitaifeng'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_haikui', skills: ['skill_liujitaifeng'] }],
  )
  const rolls = scriptedForecast(battle)
  rolls.mockImplementation((_, max) => max as ReturnType<typeof battle.randomInt>)
  vi.spyOn(battle, 'random').mockReturnValue(0.99)
  const target = opponent.activePet

  use('skill_taifengyubao')
  target.currentHp = target.stat.maxHp
  const cast = use('skill_shiliujitaifeng')
  expect(target.stat.maxHp - target.currentHp - (cast.damageSummary?.totalHpLoss ?? 0)).toBe(108)
  expect(owner.currentRage).toBe(owner.maxRage - 45 + 15 + 5)
  expect(forecastLevels(owner.activePet)).toEqual([14, 16, 18])

  rolls.mockImplementation(min => min as ReturnType<typeof battle.randomInt>)
  target.currentHp = target.stat.maxHp
  use('skill_shibajitaifeng')
  expect(forecastLevels(owner.activePet)).toEqual([6, 8, 10])
})

it('无风对双方阻止暴击，任一方使用台风技能即解除', () => {
  const { battle, opponent, use } = petBattle(
    'pet_haikui',
    ['skill_wufeng_wind', 'skill_zhongji'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_haikui', skills: ['skill_zhongji', 'skill_liujitaifeng'] }],
  )
  vi.spyOn(battle, 'random').mockReturnValue(0)

  use('skill_wufeng_wind')
  expect(use('skill_zhongji').crit).toBe(false)
  expect(use('skill_zhongji', opponent).crit).toBe(false)
  expect(use('skill_liujitaifeng', opponent).crit).toBe(true)
  expect(battle.marks.some(mark => mark.baseId === 'mark_wufeng' && mark.isActive)).toBe(false)
})

it('风速纹章在出手排序时使较慢的一方增加35速度，回合结束后恢复', () => {
  const { battle, owner, opponent } = petBattle(
    'pet_haixiaokui',
    ['skill_shunfeng'],
    'mark_emblem_fengsu_low_speed',
    undefined,
    [],
    [{ species: 'pet_feidetike', skills: ['skill_paida'] }],
  )
  const pet = owner.activePet
  const initialSpeed = pet.actualStat.spe
  expect(initialSpeed).toBeLessThan(opponent.activePet.actualStat.spe)
  const skill = pet.skills[0]!
  const cast = new UseSkillContext(new TurnContext(battle), owner, pet, skill.target, skill)

  battle.applyEffects(cast, EffectTrigger.BeforeSort)
  expect(pet.actualStat.spe).toBe(initialSpeed + 35)
  waitTurn(battle)
  expect(pet.actualStat.spe).toBe(initialSpeed)
})

it('风速的实际速度贡献可以从快照恢复，真实换场会清除退场精灵的贡献', async () => {
  const { battle, owner } = createPetBattle(
    'pet_haixiaokui',
    ['skill_chongzhuang'],
    'mark_emblem_fengsu_low_speed',
    undefined,
    [{ species: 'pet_dilan', skills: ['skill_paida'] }],
    [{ species: 'pet_feidetike', skills: ['skill_paida'] }],
  )
  const ready = new Promise<void>(resolve => {
    const listener: Parameters<Battle['registerListener']>[0] = message => {
      if (message.type !== BattleMessageType.TurnAction) return
      battle.unregisterListener(listener)
      resolve()
    }
    battle.registerListener(listener)
  })
  const running = battle.startBattle().catch(error => {
    if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
  })
  await ready
  const pet = owner.activePet
  const initialSpeed = pet.actualStat.spe
  const skill = pet.skills[0]!
  const cast = new UseSkillContext(new TurnContext(battle), owner, pet, skill.target, skill)
  battle.applyEffects(cast, EffectTrigger.BeforeSort)
  expect(pet.actualStat.spe).toBe(initialSpeed + 35)

  const snapshot = snapshotPetBattle(battle)
  await battle.cleanup()
  await running
  const restored = restorePetBattle(snapshot)
  const resumed = restored.resumeBattle().catch(error => {
    if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
  })
  try {
    const restoredOwner = restored.playerA
    const restoredOpponent = restored.playerB
    const outgoing = restoredOwner.activePet
    const reserve = restoredOwner.team[1]!
    expect(outgoing.actualStat.spe).toBe(initialSpeed + 35)

    const switchSpeeds: number[] = []
    restored.registerListener(message => {
      if (message.type === BattleMessageType.PetSwitch && message.data.player === restoredOwner.id) {
        switchSpeeds.push(outgoing.actualStat.spe)
      }
    })
    await restored.waitForInputReady()
    const switchPet = restored.getAvailableSelection(restoredOwner.id).find(choice => choice.type === 'switch-pet')
    const attack = restored.getAvailableSelection(restoredOpponent.id).find(choice => choice.type === 'use-skill')
    expect(switchPet).toBeDefined()
    expect(attack).toBeDefined()
    restored.setSelection(switchPet!)
    restored.setSelection(attack!)
    await restored.waitForInputReady()
    expect(restoredOwner.activePet).toBe(reserve)
    expect(switchSpeeds).toEqual([initialSpeed])
    expect(outgoing.actualStat.spe).toBe(initialSpeed)
  } finally {
    await restored.cleanup()
    await resumed
  }
})
