import { expect, it, vi } from 'vitest'
import { createPetBattle, petBattle, restorePetBattle, snapshotPetBattle, waitTurn } from './original-pet-battle'

it('尽念保证无尽之源生效 空灵在不良状态施加和刷新时叠层 虚空爆裂一次清空', () => {
  const { battle, owner, opponent, use } = petBattle('pet_fanerni', [
    'skill_jinnian',
    'skill_wujinzhiyuan',
    'skill_xukongbaolie',
  ])
  const foe = opponent.activePet
  const count = () => foe.marks.find(m => m.baseId === 'mark_lingnengxukong' && m.isActive)?.stack
  vi.spyOn(battle, 'randomInt').mockReturnValue(battle.randomInt(1, 1))
  const rng = vi.spyOn(battle, 'random').mockReturnValue(0.45)
  use('skill_wujinzhiyuan')
  expect(count()).toBeUndefined()
  use('skill_jinnian')
  use('skill_wujinzhiyuan')
  expect(count()).toBe(1)
  expect(owner.activePet.marks.some(m => m.baseId === 'mark_jinnian')).toBe(false)
  rng.mockReturnValue(0.449)
  use('skill_wujinzhiyuan')
  expect(count()).toBe(2)
  expect(use('skill_xukongbaolie').power).toBe(120)
  expect(count()).toBeUndefined()
})

it('源灵只刷新不良持续时间 念力盾清除并防止弱化', () => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_fanerni',
    ['skill_wujinzhiyuan', 'skill_nianlidun', 'skill_nianzhao', 'skill_qijizhiwu'],
    'mark_emblem_yuanling',
    undefined,
    [],
    [{ species: 'pet_temiti', skills: ['skill_xuanyi'] }],
  )
  vi.spyOn(battle, 'randomInt').mockReturnValue(battle.randomInt(0, 0))
  vi.spyOn(battle, 'random').mockReturnValue(0.1)
  use('skill_wujinzhiyuan')
  const poison = opponent.activePet.marks.find(m => m.baseId === 'mark_zhongdu')!
  const initial = poison.duration
  waitTurn(battle)
  expect(poison.duration).toBe(initial - 1)
  expect(use('skill_nianzhao').damageSummary!.totalHpLoss).toBe(0)
  expect(poison.duration).toBe(initial - 1)
  expect(use('skill_qijizhiwu').damageSummary!.totalHpLoss).toBeGreaterThan(0)
  expect(poison.duration).toBe(initial)
  const down = () => owner.activePet.marks.some(m => m.baseId === 'stat_stage_spd_down' && m.isActive)
  use('skill_xuanyi', opponent)
  expect(down()).toBe(true)
  use('skill_nianlidun')
  expect(down()).toBe(false)
  use('skill_xuanyi', opponent)
  expect(down()).toBe(false)
})

it('聚势在快照恢复后继续累加至45% 聚能连弹按强化等级封顶四击', async () => {
  const { battle, owner, opponent, use } = createPetBattle(
    'pet_fanerni',
    ['skill_jushi', 'skill_junengliandan'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_fanerni', skills: ['skill_chaonengbilei'] }],
  )
  const finish = (p: Promise<void>) =>
    p.catch(error => {
      if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
    })
  const running = finish(battle.startBattle())
  let checkpoint: unknown
  const base = owner.activePet.stat.critRate
  try {
    await battle.waitForInputReady()
    expect(use('skill_jushi', owner, false).critRate).toBe(base + 15)
    use('skill_chaonengbilei', opponent)
    expect(use('skill_junengliandan', owner, false).multihitResult).toBe(3)
    use('skill_chaonengbilei', opponent)
    expect(use('skill_junengliandan', owner, false).multihitResult).toBe(4)
    checkpoint = JSON.parse(JSON.stringify(snapshotPetBattle(battle)))
  } finally {
    await battle.cleanup()
    await running
  }
  const restored = restorePetBattle(checkpoint)
  const resumed = finish(restored.resumeBattle())
  try {
    await restored.waitForInputReady()
    for (const bonus of [30, 45, 45]) expect(use('skill_jushi', restored.playerA, false).critRate).toBe(base + bonus)
  } finally {
    await restored.cleanup()
    await resumed
  }
})
