import {
  BattleMessageType,
  executeTurnOperation,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
  type Pet,
} from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import { createPetBattle, petBattle, restorePetBattle, snapshotPetBattle, strike } from './original-pet-battle'

const stacks = (pet: Pet, id: string) => pet.marks.find(mark => mark.baseId === id && mark.isActive)?.stack ?? 0

it.each([
  ['pet_maoguai', 'mark_emblem_huoban', 'skill_turanjingxia', 'pet_dayanzai', 'skill_fangsongjingti', 'def'],
  ['pet_dayanzai', 'mark_emblem_pengyou', 'skill_fangsongjingti', 'pet_maoguai', 'skill_turanjingxia', 'spd'],
] as const)('%s 换到搭档时强化其防御 最多两次', (species, emblem, skill, partner, move, stat) => {
  const { battle, owner, use } = petBattle(species, [skill], emblem, undefined, [
    { species: partner, skills: [move] },
    { species: 'pet_luni', skills: ['skill_jiasu'] },
  ])
  function switchTo(index: number) {
    const change = new SwitchPetContext(new TurnContext(battle), owner, owner.team[index]!)
    expect(battle.phaseManager.run(new SwitchPetPhase(change)).success).toBe(true)
  }
  const boost = `stat_stage_${stat}_up`
  switchTo(2)
  expect(stacks(owner.activePet, boost)).toBe(0)
  switchTo(0)
  use(skill)
  for (const expected of [1, 2, 2]) {
    switchTo(1)
    expect(stacks(owner.activePet, boost)).toBe(expected)
    switchTo(0)
  }
})

it('大眼仔留下放松警惕后毛怪暴击率提高 并能叠加惊吓过度的伤害与威力', () => {
  const { battle, owner, opponent, use } = petBattle('pet_dayanzai', ['skill_fangsongjingti'], undefined, undefined, [
    { species: 'pet_maoguai', skills: ['skill_turanjingxia', 'skill_hengchongmanzhuang', 'skill_hengsaoqianren'] },
  ])
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 5000)
  target.currentHp = target.stat.maxHp
  use('skill_fangsongjingti')
  const change = new SwitchPetContext(new TurnContext(battle), owner, owner.team[1]!)
  expect(battle.phaseManager.run(new SwitchPetPhase(change)).success).toBe(true)
  const pet = owner.activePet
  expect(use('skill_hengchongmanzhuang').power).toBe(75)
  use('skill_turanjingxia')
  expect(strike(battle, pet, target, 100).hpLoss).toBe(135)
  expect(use('skill_hengchongmanzhuang').power).toBe(115)
  function sweep() {
    const hp = target.currentHp
    expect(use('skill_hengsaoqianren').critRate).toBe(pet.stat.critRate + 15)
    return hp - target.currentHp
  }
  const first = sweep()
  expect(sweep()).toBe(first + 50)
  expect(sweep()).toBe(first)
})

it.each([
  [false, 0.049, 1],
  [false, 0.05, 0],
  [true, 0.299, 1],
  [true, 0.3, 0],
] as const)('惊吓过度=%s 时巨爪恐吓按对应概率施加害怕 随机值=%s', (frightened, roll, expected) => {
  const { battle, opponent, use } = petBattle('pet_maoguai', ['skill_turanjingxia', 'skill_juzhuakonghe'])
  vi.spyOn(battle, 'random').mockReturnValue(roll)
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 5000)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  if (frightened) use('skill_turanjingxia')
  use('skill_juzhuakonghe')
  expect(stacks(opponent.activePet, 'mark_haipa')).toBe(expected)
})

it('长毛在15%概率内取得先制 迅风掌第三次使用时自行取得先制', () => {
  const { battle, owner, opponent } = petBattle('pet_maoguai', ['skill_xunfengzhang'])
  const rng = vi.spyOn(battle, 'random')
  const order: string[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.SkillUse) order.push(message.data.baseSkill)
  })
  owner.activePet.attributeSystem.updateBaseValue('spe', 50)
  opponent.activePet.attributeSystem.updateBaseValue('spe', 200)
  function first(roll: number) {
    rng.mockReturnValue(roll)
    for (const player of [owner, opponent]) {
      const skill = player.activePet.skills[0]!
      player.activePet.currentHp = player.activePet.stat.maxHp
      player.currentRage = player.maxRage
      player.selection = { type: 'use-skill', player: player.id, skill: skill.id, target: skill.target }
    }
    executeTurnOperation(new TurnContext(battle), battle)
    expect(order).toHaveLength(2)
    return order.splice(0)[0]
  }
  expect(first(0.149)).toBe('skill_xunfengzhang')
  expect(first(0.15)).toBe('skill_paida')
  expect(first(0.15)).toBe('skill_xunfengzhang')
  expect(first(0.15)).toBe('skill_paida')
})

it('巨兽强化与蓄力掌分开计数 快照恢复后延续各自进度', async () => {
  const { battle, owner, use } = createPetBattle('pet_maoguai', ['skill_jushouqianghua', 'skill_xulizhang'])
  const finish = (run: Promise<void>) =>
    run.catch(error => {
      if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
    })
  const running = finish(battle.startBattle())
  let checkpoint: unknown
  try {
    await battle.waitForInputReady()
    use('skill_jushouqianghua')
    use('skill_xulizhang')
    expect(stacks(owner.activePet, 'stat_stage_atk_up')).toBe(1)
    expect(stacks(owner.activePet, 'stat_stage_spd_up')).toBe(0)
    checkpoint = JSON.parse(JSON.stringify(snapshotPetBattle(battle)))
  } finally {
    await battle.cleanup()
    await running
  }
  const restored = restorePetBattle(checkpoint)
  const resumed = finish(restored.resumeBattle())
  try {
    await restored.waitForInputReady()
    const player = restored.playerA
    use('skill_jushouqianghua', player)
    expect(stacks(player.activePet, 'stat_stage_spd_up')).toBe(1)
    use('skill_xulizhang', player)
    expect(stacks(player.activePet, 'stat_stage_atk_up')).toBe(3)
  } finally {
    await restored.cleanup()
    await resumed
  }
})
