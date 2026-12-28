import {
  BattleMessageType,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
  type Pet,
  type Player,
} from '@arcadia-eternity/battle/engine'
import { afterEach, expect, it, vi } from 'vitest'
import { createPetBattle, petBattle, restorePetBattle, snapshotPetBattle, waitTurn } from './original-pet-battle'

const adult = 'pet_yiluda'
const waterfall = 'skill_cangbaizhipu'
const emblem = 'mark_emblem_baopu'
const reserve = { species: 'pet_dilan', skills: ['skill_paida'] }
afterEach(() => vi.restoreAllMocks())

function mark(pet: Pet, id: string) {
  return pet.marks.find(m => m.isActive && m.baseId === id)
}

function setHp(pet: Pet, max = 10000) {
  pet.attributeSystem.updateBaseValue('maxHp', max)
  pet.currentHp = max
}

function swap(player: Player, index: number) {
  const battle = player.battle!
  const change = new SwitchPetContext(new TurnContext(battle), player, player.team[index]!)
  expect(battle.phaseManager.run(new SwitchPetPhase(change)).success).toBe(true)
}

it('快照保留免息与爆瀑进度 换场重置免息 爆瀑保留层数且在后备时暂停积累', async () => {
  const { battle, owner, use } = createPetBattle(adult, [waterfall, 'skill_liepochong'], emblem, undefined, [
    { species: 'pet_yida', skills: ['skill_chongzhuang'], emblem },
  ])
  const running = battle.startBattle().catch(error => {
    if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
  })
  let checkpoint: unknown
  try {
    await battle.waitForInputReady()
    for (const pet of owner.team) {
      expect(mark(pet, 'mark_ability_mianxi')).toBeDefined()
      expect(mark(pet, emblem)).toBeDefined()
      pet.currentHp = 100
    }
    expect(use(waterfall, owner, false).power).toBe(80)
    waitTurn(battle)
    expect(owner.team.map(pet => pet.currentHp)).toEqual([110, 100])
    expect(mark(owner.activePet, 'mark_baopu')?.stack).toBe(1)
    expect(mark(owner.team[1]!, 'mark_baopu')).toBeUndefined()
    checkpoint = JSON.parse(JSON.stringify(snapshotPetBattle(battle)))
  } finally {
    await battle.cleanup()
    await running
  }
  const restored = restorePetBattle(checkpoint)
  try {
    const player = restored.playerA
    const pet = player.activePet
    setHp(restored.playerB.activePet)
    vi.spyOn(restored, 'random').mockReturnValue(0.5)
    waitTurn(restored)
    expect(pet.currentHp).toBe(130)
    expect(use(waterfall, player).power).toBe(120)
    swap(player, 1)
    waitTurn(restored)
    expect(player.team.map(p => p.currentHp)).toEqual([130, 110])
    expect(mark(player.activePet, 'mark_baopu')?.stack).toBe(1)
    swap(player, 0)
    expect(mark(pet, 'mark_baopu')?.stack).toBe(2)
    expect(use(waterfall, player).power).toBe(120)
    for (const [index, hp] of [140, 160, 190, 220, 250].entries()) {
      waitTurn(restored)
      expect(pet.currentHp).toBe(hp)
      const stacks = Math.min(6, index + 3)
      expect(mark(pet, 'mark_baopu')?.stack).toBe(stacks)
      expect(use(waterfall, player).power).toBe(80 + 20 * stacks)
    }
    expect(use('skill_liepochong', player).power).toBe(100)
    swap(player, 1)
    swap(player, 0)
    expect(use(waterfall, player).power).toBe(200)
  } finally {
    await restored.cleanup()
  }
})

it('月银之袭仅在命中且体力足够时支付25点换取50威力', () => {
  const id = 'skill_yueyinzhixi'
  const { battle, owner, opponent, use } = petBattle('pet_yida', [id])
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  setHp(opponent.activePet)
  owner.activePet.currentHp = 50
  use(id, owner, false)
  expect(owner.activePet.currentHp).toBe(50)
  expect(use(id).power).toBe(120)
  expect(owner.activePet.currentHp).toBe(25)
  expect(use(id).power).toBe(70)
  expect(owner.activePet.currentHp).toBe(25)
})

it('烈破斩未命中不弱化 命中时35%降特防 未降时本击附伤50', () => {
  const id = 'skill_liepozhan'
  const { battle, owner, opponent, use } = petBattle(adult, [id])
  const rng = vi.spyOn(battle, 'random').mockReturnValue(0.34999)
  const target = opponent.activePet
  setHp(target)
  const drops: number[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.Damage) drops.push(mark(target, 'stat_stage_spd_down')?.stack ?? 0)
  })
  use(id, owner, false)
  expect(mark(target, 'stat_stage_spd_down')).toBeUndefined()
  expect(target.currentHp).toBe(10000)
  const normal = use(id).damageSummary!.totalHpLoss
  expect(drops).toEqual([1])
  rng.mockReturnValue(0.35)
  expect(use(id).damageSummary!.totalHpLoss).toBe(normal + 50)
  expect(mark(target, 'stat_stage_spd_down')?.stack).toBe(1)
  rng.mockReturnValue(0.34999)
  for (let i = 0; i < 5; i++) expect(use(id).damageSummary!.totalHpLoss).toBe(normal)
  expect(mark(target, 'stat_stage_spd_down')?.stack).toBe(6)
  expect(use(id).damageSummary!.totalHpLoss).toBe(normal + 50)
})

it.each([400, 401])('最大体力为%i时皎月免息和苍茫皎月严格按半血判断', max => {
  const heal = 'skill_jiaoyuemianxi'
  const boost = 'skill_cangmangjiaoyue'
  const { battle, owner, opponent, use } = petBattle(adult, [heal, boost])
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  setHp(opponent.activePet)
  const pet = owner.activePet
  setHp(pet, max)
  pet.currentHp = Math.ceil(max / 2)
  use(heal)
  expect(pet.currentHp).toBe(Math.ceil(max / 2))
  use(boost)
  expect(mark(pet, 'stat_stage_spe_up')?.stack).toBe(1)
  expect(mark(pet, 'stat_stage_spd_up')).toBeUndefined()
  pet.currentHp--
  use(boost)
  expect(mark(pet, 'stat_stage_spe_up')?.stack).toBe(2)
  expect(mark(pet, 'stat_stage_spd_up')?.stack).toBe(1)
  use(heal)
  expect(pet.currentHp).toBe(Math.ceil(max / 2) - 1 + 100)
})

it('月之降临按实际扣血回复四分之一 低于四分之一体力时翻倍', () => {
  const id = 'skill_yuezhijianglin'
  const { battle, owner, opponent, use } = petBattle(adult, [id])
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  setHp(opponent.activePet)
  setHp(owner.activePet, 800)
  owner.activePet.currentHp = 200
  const damage = use(id).damageSummary!.totalHpLoss
  expect(owner.activePet.currentHp).toBe(200 + Math.floor(damage / 4))
  owner.activePet.currentHp = 199
  opponent.activePet.currentHp = 51
  expect(use(id).damageSummary!.totalHpLoss).toBe(51)
  expect(owner.activePet.currentHp).toBe(224)
})

it('烈破斩月袭附加当前体力的34% 最多190点', () => {
  const id = 'skill_liepozhanyuexi'
  const { battle, owner, opponent, use } = petBattle(adult, [id])
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  setHp(opponent.activePet)
  setHp(owner.activePet, 1000)
  const damage = (hp: number) => {
    owner.activePet.currentHp = hp
    return use(id).damageSummary!.totalHpLoss
  }
  const base = damage(1)
  expect(damage(100)).toBe(base + 34)
  expect(damage(558)).toBe(base + 189)
  expect(damage(1000)).toBe(base + 190)
})

it.each([false, true])('月银暴袭统计己方存活数 新月打击统计对方存活数 合并威力=%s', combined => {
  const blast = 'skill_yueyinbaoxi'
  const strike = 'skill_xinyuedaji'
  const { battle, owner, opponent, use } = petBattle(
    adult,
    [blast, strike],
    undefined,
    undefined,
    Array.from({ length: 5 }, () => reserve),
    [reserve, reserve, reserve],
    { combineMultihitPower: combined },
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  setHp(opponent.activePet)
  const full = use(blast).damageSummary!.totalHpLoss
  owner.team[5]!.isAlive = false
  expect(use(blast).damageSummary!.totalHpLoss).toBe(full)
  for (const ally of owner.team.slice(1)) ally.isAlive = false
  expect(use(blast).damageSummary!.totalHpLoss).toBe(full - 120)
  for (const count of [3, 2, 1]) {
    const cast = use(strike)
    expect(cast.multihitResult).toBe(count)
    expect(cast.damageSummary!.hits).toHaveLength(combined ? 1 : count)
    if (count > 1) opponent.team[count - 1]!.isAlive = false
  }
  expect(use(blast).damageSummary!.totalHpLoss).toBe(full - 120)
})

it('隐蝠爪的流血使新月头槌增加50威力 圣洁月光同时解除流血并清除对手强化', () => {
  const headbutt = 'skill_xinyuetouchui'
  const { battle, owner, opponent, use } = petBattle(
    adult,
    [headbutt, 'skill_shengjieyueguang'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_huanyiyouming', skills: ['skill_yinfuzhua', 'skill_mingyan'] }],
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  setHp(opponent.activePet)
  setHp(owner.activePet)
  expect(use(headbutt).power).toBe(85)
  use('skill_mingyan', opponent)
  use('skill_yinfuzhua', opponent)
  expect(mark(opponent.activePet, 'stat_stage_atk_up')).toBeDefined()
  expect(use(headbutt).power).toBe(135)
  use('skill_shengjieyueguang')
  expect(mark(opponent.activePet, 'stat_stage_atk_up')).toBeUndefined()
  expect(mark(owner.activePet, 'mark_liuxie')).toBeUndefined()
  expect(use(headbutt).power).toBe(85)
})
