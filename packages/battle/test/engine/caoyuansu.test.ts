import { BattleMessageType, GameRng, type Pet } from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import { petBattle, strike, waitTurn } from './original-pet-battle'

const grass = 'pet_caoyuansu'
const sun = 'skill_fangqing'
const hasMark = (pet: Pet, id: string) => pet.marks.some(mark => mark.baseId === id && mark.isActive)

it('幽毒草只在晴天命中时使目标中毒，连续切割的次数上下限均增加一', () => {
  const { battle, opponent, use } = petBattle(grass, [sun, 'skill_youducao', 'skill_lianxuqiege'])
  const endpoint = new GameRng(0)
  const random = vi.spyOn(battle, 'randomInt').mockImplementation(low => endpoint.nextInt(low, low))
  const hits = () => use('skill_lianxuqiege', undefined, false).multihitResult
  expect(hits()).toBe(2)
  random.mockImplementation((_, high) => endpoint.nextInt(high, high))
  expect(hits()).toBe(3)
  use('skill_youducao')
  expect(hasMark(opponent.activePet, 'mark_zhongdu')).toBe(false)
  use(sun)
  expect(hits()).toBe(4)
  random.mockImplementation(low => endpoint.nextInt(low, low))
  expect(hits()).toBe(3)
  use('skill_youducao', undefined, false)
  expect(hasMark(opponent.activePet, 'mark_zhongdu')).toBe(false)
  use('skill_youducao')
  expect(hasMark(opponent.activePet, 'mark_zhongdu')).toBe(true)
})

it('飞叶切割在晴天按实际扣血恢复四分之一，飞叶风暴与纹章的晴天固伤相加', () => {
  const { battle, owner, opponent, use } = petBattle(
    grass,
    [sun, 'skill_feiyeqiege', 'skill_feiyefengbao'],
    'mark_emblem_feiye',
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.9)
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 3000)
  owner.activePet.currentHp = 20
  const attack = (id: string) => {
    target.currentHp = target.stat.maxHp
    return use(id).damageSummary!.hits[0]!
  }
  const clear = attack('skill_feiyeqiege')
  expect(clear.modifiedDamage).toBe(clear.originalDamage)
  expect(owner.activePet.currentHp).toBe(20)
  use(sun)
  const cut = attack('skill_feiyeqiege')
  expect(cut.modifiedDamage).toBe(cut.originalDamage + 25)
  expect(owner.activePet.currentHp).toBe(20 + Math.floor(cut.hpLoss / 4))
  const storm = attack('skill_feiyefengbao')
  expect(storm.modifiedDamage).toBe(storm.originalDamage + 55)
})

it('盛放只在晴天增幅微弱系攻击，元素祝福只使目标下一击伤害翻倍', () => {
  const { battle, owner, opponent, use } = petBattle(
    grass,
    [sun, 'skill_gaosuqiege', 'skill_yuansuzhufu'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_xiuxiu', skills: ['skill_zhuangji'] }],
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.9)
  const target = opponent.activePet
  const attack = () => {
    target.currentHp = target.stat.maxHp
    return use('skill_gaosuqiege').damageSummary!.hits[0]!
  }
  const clear = attack()
  expect(clear.intent.effectiveness).toBeLessThan(1)
  expect(clear.modifiedDamage).toBe(clear.originalDamage)
  use(sun)
  const boosted = attack()
  expect(boosted.modifiedDamage).toBe(Math.floor(boosted.intent.baseDamage * boosted.intent.randomFactor * 1.1))
  use('skill_yuansuzhufu')
  expect(target.marks.find(m => m.baseId === 'mark_yuansuzhufu' && m.isActive)?.stack).toBe(100)
  expect(strike(battle, owner.activePet, target, 20).hpLoss).toBe(40)
  expect(hasMark(target, 'mark_yuansuzhufu')).toBe(false)
  expect(strike(battle, owner.activePet, target, 20).hpLoss).toBe(20)
})

it.each([
  [false, 0.349, 1],
  [true, 0.349, 2],
  [true, 0.35, 1],
] as const)('元素盛放在晴天的35%%边界只改变同一次物攻强化 %s %s', (sunny, roll, expected) => {
  const { battle, owner, use } = petBattle(grass, [sun, 'skill_yuansushengfang'])
  vi.spyOn(battle, 'random').mockReturnValue(roll)
  if (sunny) use(sun)
  use('skill_yuansushengfang')
  const boost = owner.activePet.marks.find(mark => mark.baseId === 'stat_stage_atk_up')
  expect(boost).toMatchObject({ level: expected })
})

it('叶绿素重复使用只在每个回合结束发放一次10点怒气', () => {
  const { battle, owner, use } = petBattle(grass, ['skill_yelvsu'])
  use('skill_yelvsu')
  use('skill_yelvsu')
  expect(owner.activePet.marks.filter(m => m.baseId === 'mark_yelvsu' && m.isActive)).toHaveLength(1)
  const gains: number[] = []
  battle.registerListener(message => {
    if (
      message.type === BattleMessageType.RageChange &&
      message.data.player === owner.id &&
      message.data.reason === 'effect'
    )
      gains.push(message.data.after - message.data.before)
  })
  for (let i = 0; i < 2; i++) {
    owner.currentRage = 0
    waitTurn(battle)
  }
  expect(gains).toEqual([10, 10])
})

it('狂暴之心在付费后仅将较低的怒气补到对手数值', () => {
  const { owner, opponent, use } = petBattle(grass, ['skill_kuangbaozhixin'])
  const afterCost = owner.maxRage - 10
  opponent.currentRage = afterCost - 5
  use('skill_kuangbaozhixin')
  expect(owner.currentRage).toBe(afterCost)
  opponent.currentRage = afterCost + 5
  use('skill_kuangbaozhixin')
  expect(owner.currentRage).toBe(opponent.currentRage)
})

it('元素剥夺在晴天命中时先清除双防强化，当前特殊攻击已按基础特防结算', () => {
  const { battle, opponent, use } = petBattle(
    grass,
    [sun, 'skill_yuansuboduo'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_dilan', skills: ['skill_jianqiang', 'skill_rouruan'] }],
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.9)
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 3000)
  target.currentHp = target.stat.maxHp
  use('skill_jianqiang', opponent)
  use('skill_rouruan', opponent)
  use('skill_yuansuboduo')
  expect(hasMark(target, 'stat_stage_def_up')).toBe(true)
  expect(hasMark(target, 'stat_stage_spd_up')).toBe(true)
  use(sun)
  use('skill_yuansuboduo', undefined, false)
  expect(hasMark(target, 'stat_stage_spd_up')).toBe(true)
  const first = use('skill_yuansuboduo').damageSummary!.hits[0]!
  expect(hasMark(target, 'stat_stage_def_up')).toBe(false)
  expect(hasMark(target, 'stat_stage_spd_up')).toBe(false)
  expect(use('skill_yuansuboduo').damageSummary!.hits[0]!.intent.baseDamage).toBe(first.intent.baseDamage)
})
