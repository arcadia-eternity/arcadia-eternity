import { BattleMessageType, DamageType, type DamageResult } from '@arcadia-eternity/const'
import { executeTurnOperation, TurnContext, UseSkillContext } from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import { petBattle, strike, waitTurn } from './original-pet-battle'

it.each([
  ['pet_qingfeng', 'skill_fengwenzhike', 'skill_judafengci', 'mark_fengwen', 50],
  ['pet_huohuashou', 'skill_dianran', 'skill_huohuayinbao', 'mark_shaoshang', 100],
] as const)('%s 消耗印记时仅结算一次攻击伤害', (species, setup, attack, markId, bonus) => {
  const { battle, opponent, use } = petBattle(species, [setup, attack])
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 3000)
  opponent.activePet.currentHp = 3000
  use(setup)
  const mark = opponent.activePet.marks.find(mark => mark.baseId === markId)!
  expect(mark.isActive).toBe(true)
  const damage: DamageResult[] = []
  battle.registerListener(message => {
    if (
      message.type === BattleMessageType.Damage &&
      message.data.target === opponent.activePet.id &&
      message.data.result
    )
      damage.push(message.data.result)
  })
  use(attack, undefined, false)
  expect(mark.isActive).toBe(true)
  expect(damage).toEqual([])
  use(attack)
  use(attack)
  expect(damage).toHaveLength(2)
  expect(damage[0]!.payments).toEqual([{ markId: mark.id, stacks: 1, reason: 'modifier' }])
  expect(damage[0]!.dealtDamage).toBe(damage[1]!.dealtDamage + bonus)
  expect(damage[1]!.payments).toEqual([])
})

it.each([
  ['skill_kongqipao', 10],
  ['skill_mozhipenshe', 15],
  ['skill_gaoyashuipao', 20],
  ['skill_luoxuanshuiqiang', 25],
] as const)('%s 只在空气储量足够时支付 %i 层并保留全额伤害', (attack, cost) => {
  const { battle, owner, opponent, use } = petBattle('pet_anmiya', [attack, 'skill_kongqitianchong'])
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 1000)
  target.currentHp = 1000
  const hit = () => strike(battle, owner.activePet, target, 100, DamageType.Special)
  expect(hit()).toMatchObject({ modifiedDamage: 75, payments: [] })

  use('skill_kongqitianchong')
  const air = owner.activePet.marks.find(mark => mark.baseId === 'mark_kongqichuliang')!
  air.stack = cost - 1
  expect(hit()).toMatchObject({ modifiedDamage: 75, payments: [] })
  expect(air.stack).toBe(cost - 1)

  air.stack = cost
  expect(hit()).toMatchObject({ modifiedDamage: 100, payments: [{ markId: air.id, stacks: cost, reason: 'modifier' }] })
  expect(air.stack).toBe(0)
})

it.each([false, true])('空气治愈只发出一次治疗，有空气储量 %s', filled => {
  const { battle, owner, use } = petBattle('pet_anmiya', ['skill_kongqitianchong', 'skill_kongqizhiyu'])
  owner.activePet.attributeSystem.updateBaseValue('maxHp', 800)
  owner.activePet.currentHp = 1
  if (filled) use('skill_kongqitianchong')
  const heals: number[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.Heal && message.data.target === owner.activePet.id)
      heals.push(message.data.amount)
  })
  use('skill_kongqizhiyu')
  expect(heals).toEqual([filled ? 200 : 100])
  expect(owner.activePet.currentHp).toBe(1 + heals[0]!)
})

it.each([
  ['pet_duopuli', 'skill_baonuan', 'mark_emblem_baonuan'],
  ['pet_shajita', 'skill_rouruan', 'mark_emblem_rouxing'],
])('%s 的纹章直接修改本次特防强化等级', (species, skill, emblem) => {
  const { battle, owner, use } = petBattle(species, [skill], emblem)
  vi.spyOn(battle, 'random').mockReturnValue(0)
  const initialStacks: number[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.MarkApply && message.data.baseMarkId === 'stat_stage_spd_up')
      initialStacks.push(message.data.mark.stack)
  })
  use(skill)
  expect(initialStacks).toEqual([2])
  expect(owner.activePet.marks.find(m => m.baseId === 'stat_stage_spd_up')?.stack).toBe(2)
})

function playTurn(f: ReturnType<typeof petBattle>, skillId: string, speed: number, opponentWaits = false) {
  const turn = new TurnContext(f.battle)
  for (const player of [f.owner, f.opponent]) {
    const pet = player.activePet
    const skill = player === f.owner ? pet.skills.find(skill => skill.baseId === skillId)! : pet.skills[0]!
    pet.attributeSystem.updateBaseValue('spe', player === f.owner ? speed : 300)
    player.currentRage = player.maxRage
    player.selection =
      player === f.opponent && opponentWaits
        ? { type: 'do-nothing', player: player.id }
        : { type: 'use-skill', player: player.id, skill: skill.id, target: skill.target }
  }
  executeTurnOperation(turn, f.battle)
  return turn.appledContexts.find(
    (cast): cast is UseSkillContext => cast instanceof UseSkillContext && cast.origin === f.owner,
  )!
}

it.each([
  [100, false, 150],
  [600, false, 75],
  [600, true, 75],
] as const)('冰雨按对手是否已经出招决定威力，速度 %i 等待 %s', (speed, wait, power) => {
  const f = petBattle('pet_bingchuantun', ['skill_bingyu'])
  vi.spyOn(f.battle, 'random').mockReturnValue(0.5)
  expect(playTurn(f, 'skill_bingyu', speed, wait).power).toBe(power)
})

it.each([100, 600])('戏法四式只在先手且体力低于八分之一时获得闪避，速度 %i', speed => {
  const f = petBattle(
    'pet_aikaweite',
    ['skill_xifasishi'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_dilan', skills: ['skill_baohuzitai'] }],
  )
  vi.spyOn(f.battle, 'random').mockReturnValue(0.5)
  f.owner.activePet.currentHp = 5
  const marks: string[] = []
  f.battle.registerListener(m => {
    if (m.type === BattleMessageType.MarkApply && m.data.target === f.owner.activePet.id) marks.push(m.data.baseMarkId)
  })
  playTurn(f, 'skill_xifasishi', speed)
  expect(marks.includes('mark_shanbi')).toBe(speed > 300)
})

it.each([100, 600])('威吓法仅在后手时触发逃避，速度 %i', speed => {
  const f = petBattle('pet_saber', ['skill_kaowenzhe', 'skill_weixiafa'])
  vi.spyOn(f.battle, 'random').mockReturnValue(0.3)
  f.opponent.activePet.attributeSystem.updateBaseValue('maxHp', 5000)
  f.opponent.activePet.currentHp = 5000
  f.use('skill_kaowenzhe')
  const marks: string[] = []
  f.battle.registerListener(m => {
    if (m.type === BattleMessageType.MarkApply && m.data.target === f.opponent.activePet.id)
      marks.push(m.data.baseMarkId)
  })
  playTurn(f, 'skill_weixiafa', speed)
  expect(marks.includes('mark_taobi')).toBe(speed < 300)
})

it.each([80, 100])('费德提克对等级 %i 的目标结算恐惧光波和恐惧声波', level => {
  const team = [{ species: 'pet_dilan', skills: ['skill_paida'], level }]
  const f = petBattle('pet_feidetike', ['skill_kongjushengbo', 'skill_kongjuguangbo'], undefined, undefined, [], team)
  vi.spyOn(f.battle, 'random').mockReturnValue(0.5)
  expect(playTurn(f, 'skill_kongjuguangbo', 600).power).toBe(level < 100 ? 100 : 50)
  const cast = playTurn(f, 'skill_kongjushengbo', 600)
  expect([cast.accuracy, cast.hitResult]).toEqual(level < 100 ? [75, true] : [25, false])
})

it.each([
  ['pet_wuguda', 'skill_tunyinshuiyuan', 'skill_dakouxi'],
  ['pet_kaisa', 'skill_yandidezizun', undefined],
] as const)('%s 将条件加成计入同一次特攻强化', (species, skill, setup) => {
  const { battle, owner, use } = petBattle(species, setup ? [setup, skill] : [skill])
  if (setup) use(setup)
  else owner.activePet.currentHp = 10
  const applications: number[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.MarkApply && message.data.baseMarkId === 'stat_stage_spa_up')
      applications.push(message.data.mark.stack)
  })
  use(skill)
  expect(applications).toEqual([2])
})

it.each([
  ['skill_zhenjiu', undefined, 'mark_mianyiyichang', 5],
  ['skill_zhenjiu', 'mark_emblem_zhenjiu', 'mark_mianyiyichang', 6],
  ['skill_shimingzhihuo', 'mark_emblem_zhenjiu', 'mark_mianyiyichang', 6],
  ['skill_penxue', 'mark_emblem_zhenjiu', 'mark_mianyiyichang', 4],
  ['skill_lieyanzhiqu', 'mark_emblem_zhenjiu', 'mark_mianyibuliang', 5],
] as const)('麦麦迪使用 %s（纹章 %s）时 %s 持续 %i 回合', (skill, emblem, markId, turns) => {
  const { battle, owner, use } = petBattle('pet_maimaidi', [skill], emblem)
  use(skill)
  const immunity = owner.activePet.marks.find(mark => mark.baseId === markId)
  expect(immunity?.duration).toBe(turns)
  for (let turn = 1; turn < turns; turn++) waitTurn(battle)
  expect(immunity?.isActive).toBe(true)
  waitTurn(battle)
  expect(immunity?.isActive).toBe(false)
})

it('虚弱纹章修改同一次弱化的等级', () => {
  const { battle, opponent, use } = petBattle('pet_shuimodian', ['skill_shuipao'], 'mark_emblem_xuruo')
  vi.spyOn(battle, 'random').mockReturnValue(0)
  use('skill_shuipao')
  expect(opponent.activePet.marks.find(mark => mark.baseId === 'stat_stage_spd_down')?.stack).toBe(2)
})

it.each([
  [100, [15]],
  [600, [5, 15]],
] as const)('飞旋纹章只增加飞旋之光自身的回怒，速度 %i', (speed, expected) => {
  const fixture = petBattle('pet_feiyite', ['skill_feixuanzhiguang', 'skill_tisu'], 'mark_emblem_feixuan')
  const { battle, owner, use } = fixture
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const gains: number[] = []
  battle.registerListener(message => {
    if (
      message.type === BattleMessageType.RageChange &&
      message.data.player === owner.id &&
      message.data.reason === 'effect'
    )
      gains.push(message.data.after - message.data.before)
  })
  playTurn(fixture, 'skill_tisu', 600)
  use('skill_feixuanzhiguang', owner, false)
  expect(gains).toEqual([])
  playTurn(fixture, 'skill_feixuanzhiguang', speed)
  expect(gains).toEqual(expected)
})

it.each([100, 600])('心灵相通仅在先手时获得一层闪避，速度 %i', speed => {
  const f = petBattle(
    'pet_fuxiaotu',
    ['skill_xinlingxiangtong'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_dilan', skills: ['skill_baohuzitai'] }],
  )
  vi.spyOn(f.battle, 'random').mockReturnValue(0.5)
  playTurn(f, 'skill_xinlingxiangtong', speed)
  const dodge = f.owner.activePet.marks.find(mark => mark.baseId === 'mark_shanbi' && mark.isActive)
  expect(dodge?.stack ?? 0).toBe(speed > 300 ? 1 : 0)
})
