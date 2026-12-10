import { afterEach, expect, it, vi } from 'vitest'
import {
  AddMarkContext,
  BattleMessageType,
  EffectContext,
  EffectTrigger,
  GameRng,
  TurnContext,
  addMark,
  defineNativeEffect,
  executeTurnOperation,
  type Battle,
  type BattleMessage,
  type effectId,
  type Player,
  UseSkillContext,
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

afterEach(() => vi.restoreAllMocks())

const ownerClock = { kind: 'petAction', bind: 'owner' }
const sourceClock = { kind: 'petAction', bind: 'source' }
const lingering = (player: Player, id: string) => player.activePet.marks.find(mark => mark.baseId === id)

function select(player: Player, id?: string) {
  if (!id) {
    player.selection = { type: 'do-nothing', player: player.id }
    return
  }
  const skill = player.activePet.skills.find(skill => skill.baseId === id)!
  player.currentRage = player.maxRage
  player.selection = { type: 'use-skill', player: player.id, skill: skill.id, target: skill.target }
}

function round(battle: Battle, a?: string, b?: string) {
  select(battle.playerA, a)
  select(battle.playerB, b)
  executeTurnOperation(new TurnContext(battle), battle)
}

it('魂反 grants the shared accuracy mark for five rounds and keeps permanent applications permanent', () => {
  const cast = 'skill_hunfan'
  const id = 'mark_mingzhongtisheng'
  const { battle, owner, use } = petBattle('pet_tanatuosi', [cast])
  const pet = owner.activePet
  const accuracy = pet.stat.accuracy
  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, pet.skills[0])

  use(cast)
  expect(pet.marks.filter(mark => mark.baseId === id)).toHaveLength(1)
  for (const remaining of [5, 4, 3, 2, 1]) {
    expect(lingering(owner, id)).toMatchObject({ stack: 15, duration: remaining })
    expect(pet.stat.accuracy).toBe(accuracy + 15)
    waitTurn(battle)
  }
  expect(lingering(owner, id)).toBeUndefined()
  expect(pet.stat.accuracy).toBe(accuracy)

  addMark(new AddMarkContext(event, pet, officialMark(id), 10))
  expect(lingering(owner, id)).toMatchObject({ stack: 10, duration: -1 })
  expect(pet.stat.accuracy).toBe(accuracy + 10)
  for (let turn = 0; turn < 6; turn++) waitTurn(battle)
  expect(lingering(owner, id)).toMatchObject({ stack: 10, duration: -1 })
  expect(pet.stat.accuracy).toBe(accuracy + 10)
})

it.each([
  [true, false],
  [true, true],
  [false, true],
] as const)('恐惧 spends two holder windows (caster first: %s, holder waits: %s)', (casterFirst, waits) => {
  const cast = 'skill_kongjushengbo'
  const selected = 'skill_paida'
  const replacement = 'skill_jianying'
  const { battle, owner, opponent } = petBattle(
    'pet_feidetike',
    [cast],
    undefined,
    undefined,
    [],
    [{ species: 'pet_dilan', skills: [selected, replacement] }],
  )
  owner.activePet.attributeSystem.updateBaseValue('spe', casterFirst ? 200 : 100)
  opponent.activePet.attributeSystem.updateBaseValue('spe', casterFirst ? 100 : 200)
  vi.spyOn(battle, 'random').mockReturnValue(0.1)
  const shuffle = vi.spyOn(battle, 'randomInt').mockReturnValue(new GameRng(0).nextInt(0, 0))
  const used: string[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.SkillUse && message.data.user === opponent.activePet.id)
      used.push(message.data.baseSkill)
  })

  round(battle, cast, selected)
  const mark = lingering(opponent, 'mark_kongju')!
  expect(mark?.config.durationClock).toEqual(ownerClock)
  expect(mark?.config.duration).toBe(2)
  expect(mark?.duration).toBe(casterFirst ? 1 : 2)
  expect(used.splice(0)).toEqual([casterFirst ? replacement : selected])

  if (waits) {
    shuffle.mockClear()
    waitTurn(battle)
    expect(shuffle).not.toHaveBeenCalled()
    expect(used).toEqual([])
    expect(mark.duration).toBe(casterFirst ? 0 : 1)
  }
  if (!casterFirst || !waits) {
    round(battle, undefined, selected)
    expect(used.splice(0)).toEqual([replacement])
    expect(mark.duration).toBe(0)
  }
  expect(lingering(opponent, 'mark_kongju')).toBeUndefined()
  round(battle, undefined, selected)
  expect(used).toEqual([selected])
})

it('恐惧 is removed by 100 actual HP loss and survives 99 after shield absorption', () => {
  const cast = 'skill_kongjushengbo'
  const selected = 'skill_paida'
  const { battle, owner, opponent } = petBattle(
    'pet_dilan',
    [cast],
    undefined,
    undefined,
    [],
    [{ species: 'pet_dilan', skills: [selected, 'skill_jianying'] }],
  )
  owner.activePet.attributeSystem.updateBaseValue('spe', 500)
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 10_000)
  target.currentHp = 10_000
  vi.spyOn(battle, 'random').mockReturnValue(0.1)
  const shuffle = vi.spyOn(battle, 'randomInt')
  round(battle, cast)
  const mark = lingering(opponent, 'mark_kongju')!
  expect(mark?.duration).toBe(1)

  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, owner.activePet.skills[0])
  addMark(new AddMarkContext(event, target, officialMark('mark_kongqihudun'), 21))
  expect(strike(battle, owner.activePet, target, 120)).toMatchObject({ shieldAbsorbed: 21, hpLoss: 99 })
  expect(mark.isActive).toBe(true)
  expect(mark.duration).toBe(1)
  expect(strike(battle, owner.activePet, target, 100).hpLoss).toBe(100)
  expect(lingering(opponent, 'mark_kongju')).toBeUndefined()

  const used: string[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.SkillUse) used.push(message.data.baseSkill)
  })
  shuffle.mockClear()
  round(battle, undefined, selected)
  expect(shuffle).not.toHaveBeenCalled()
  expect(used).toEqual([selected])
})

it('削弱水泡 stacks to two on one source-side clock and survives the original caster switching out', () => {
  const cast = 'skill_xueruoshuipao'
  const id = 'mark_xueruoshuipao'
  const { battle, owner, opponent } = petBattle(
    'pet_dilan',
    [cast],
    undefined,
    undefined,
    [{ species: 'pet_dilan', skills: [cast, 'skill_jianying'] }],
    [{ species: 'pet_dilan', skills: ['skill_jianying'] }],
  )
  const [original, teammate] = owner.team
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 100_000)
  target.currentHp = 100_000
  target.attributeSystem.updateBaseValue('spe', 500)
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const damage = () => strike(battle, owner.activePet, target, 20).hpLoss
  expect(damage()).toBe(20)
  round(battle, cast)
  const mark = lingering(opponent, id)!
  expect(mark?.config.durationClock).toEqual(sourceClock)
  expect(mark?.actionClock?.actorId).toBe(owner.id)
  expect([mark.duration, mark.stack, damage()]).toEqual([4, 1, 50])
  expect(lingering(opponent, 'mark_xuruoshuipao')).toBeUndefined()

  owner.selection = { type: 'switch-pet', player: owner.id, pet: teammate.id }
  select(opponent)
  executeTurnOperation(new TurnContext(battle), battle)
  expect(original.isActive()).toBe(false)
  expect(owner.activePet).toBe(teammate)
  expect(mark.duration).toBe(3)
  const skillEnds: [string, number][] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.SkillUseEnd) skillEnds.push([message.data.user, mark.duration])
  })
  round(battle, 'skill_jianying', 'skill_jianying')
  expect(skillEnds).toEqual([
    [target.id, 3],
    [teammate.id, 3],
  ])
  expect(mark.duration).toBe(2)
  waitTurn(battle)
  expect(mark.duration).toBe(1)

  for (let castCount = 0; castCount < 2; castCount++) {
    round(battle, cast)
    expect(target.marks.filter(candidate => candidate.baseId === id)).toEqual([mark])
    expect([mark.duration, mark.stack, damage()]).toEqual([4, 2, 80])
  }
  for (const remaining of [3, 2, 1, 0]) {
    expect(damage()).toBe(80)
    waitTurn(battle)
    expect(mark.duration).toBe(remaining)
  }
  expect(lingering(opponent, id)).toBeUndefined()
  expect(damage()).toBe(20)
})

it.each([
  ['xingzhihui', 'xingzhihui', 5, 'self'],
  ['xunjie', 'xunjie', 5, 'self'],
  ['chihuan', 'chihuan', 5, 'self'],
  ['chuansuoweilai', 'chuansuoweilai', 1, 'self'],
  ['shahezhiguang', 'shahezhili', 5, 'self'],
  ['jingshenshikong', 'jingshenshikong', 3, 'self'],
  ['zhenjiabinglengjiang', 'zhenshihuanxiang', 3, 'self'],
  ['huanjuezhuangtai', 'bizhong', 5, 'self'],
  ['qianghuazhuangtai', 'weilibianhua', 5, 'self'],
  ['guangxiansuoding', 'guangxiansuoding', 3, 'self'],
  ['xudian', 'xudian', 2, 'self'],
  ['hunzhuoshuiyu', 'hunzhuoshuiyu', 5, 'self'],
  ['xuruoshuipao', 'xuruoshuipao', 5, 'opponent'],
  ['chaogansangshibo', 'shiquweijue', 5, 'opponent'],
  ['zhengfazhihuo', 'zhengfa', 3, 'self'],
  ['wulicao', 'wulicao', 3, 'opponent'],
  ['zhifangzhengqi', 'exin', 3, 'opponent'],
  ['shanguangqiu', 'shiming', 3, 'opponent'],
  ['xingzhili', 'xingzhili', 5, 'self'],
] as const)('official skill %s applies %s on its holder’s action clock', (skill, markId, duration, side) => {
  const cast = `skill_${skill}`
  const id = `mark_${markId}`
  const { battle, owner, opponent } = petBattle('pet_dilan', [cast, 'skill_paida'])
  vi.spyOn(battle, 'random').mockReturnValue(0)
  owner.activePet.attributeSystem.updateBaseValue('spe', 500)
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 100_000)
  opponent.activePet.currentHp = 100_000
  const actor = side === 'self' ? owner : opponent
  round(battle, cast)
  const mark = lingering(actor, id)
  expect(mark?.config.durationClock).toEqual(ownerClock)
  const afterApplication = side === 'self' ? duration : duration - 1
  expect(mark?.duration).toBe(afterApplication)
  for (let remaining = afterApplication - 1; remaining >= 0; remaining--) {
    waitTurn(battle)
    expect(mark?.duration).toBe(remaining)
    expect(mark?.isActive).toBe(remaining > 0)
  }
  expect(lingering(actor, id)).toBeUndefined()
})

it.each(['skill_suishituji', 'skill_menglietu ji', 'skill_suilietu ji', 'skill_julietuji'])(
  'same-side 破防 casters refresh one mark, and %s reads its remaining windows',
  reader => {
    const cast = 'skill_pofangyiji'
    const skills = [cast, reader, 'skill_paida']
    const { battle, owner, opponent, use } = petBattle('pet_dilan', skills, undefined, undefined, [
      { species: 'pet_dilan', skills },
    ])
    const [first, second] = owner.team
    const target = opponent.activePet
    target.attributeSystem.updateBaseValue('maxHp', 100_000)
    target.currentHp = 100_000
    vi.spyOn(battle, 'random').mockReturnValue(0)
    const damage = () => strike(battle, owner.activePet, target, 20).hpLoss
    const power = () => use(reader, owner, false).power
    const basePower = power()
    expect(damage()).toBe(20)
    round(battle, cast)
    const mark = lingering(opponent, 'mark_pofang')!
    expect(mark.config.durationClock).toEqual(sourceClock)
    expect(mark.actionClock?.actorId).toBe(owner.id)
    expect(mark.duration).toBe(5)
    expect(damage()).toBe(30)
    owner.selection = { type: 'switch-pet', player: owner.id, pet: second.id }
    select(opponent)
    executeTurnOperation(new TurnContext(battle), battle)
    expect(owner.activePet).toBe(second)
    expect(first.isActive()).toBe(false)
    expect(mark.duration).toBe(4)
    waitTurn(battle)
    expect(mark.duration).toBe(3)
    expect(power()).toBe(basePower + 60)

    mark.stack = 75
    round(battle, cast)
    expect(target.marks.filter(candidate => candidate.baseId === 'mark_pofang')).toEqual([mark])
    expect(mark.stack).toBe(75)
    expect(mark.duration).toBe(5)
    expect(damage()).toBe(35)
    for (let remaining = 5; remaining > 0; remaining--) {
      expect(power()).toBe(basePower + 20 * remaining)
      waitTurn(battle)
    }
    expect(power()).toBe(basePower)
    expect(damage()).toBe(20)
    expect(lingering(opponent, 'mark_pofang')).toBeUndefined()
  },
)

it('replays the official 破防 switch, wait, and teammate reapplication from a snapshot', async () => {
  const skills = ['skill_pofangyiji']
  const { battle, owner, opponent } = createPetBattle(
    'pet_dilan',
    skills,
    'mark_emblem_bipo',
    undefined,
    [{ species: 'pet_dilan', skills }],
    [{ species: 'pet_dilan', skills: ['skill_tianyuankuanghuanqu'] }],
  )
  const teammateId = owner.team[1].id
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 100_000)
  target.currentHp = 100_000
  const continueUntilCleanup = (run: Promise<void>) =>
    run.catch(error => {
      if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
    })
  async function play(battle: Battle, action: 'use-skill' | 'switch-pet' | 'do-nothing') {
    const { playerA, playerB } = battle
    const selection = battle.getAvailableSelection(playerA.id).find(choice => choice.type === action)!
    const wait = battle.getAvailableSelection(playerB.id).find(choice => choice.type === 'do-nothing')!
    expect(battle.setSelection(selection)).toBe(true)
    expect(battle.setSelection(wait)).toBe(true)
    await battle.waitForInputReady()
  }
  const marks = (battle: Battle) =>
    battle.playerB.activePet.marks
      .filter(mark => mark.baseId === 'mark_pofang')
      .map(({ id, stack, duration }) => ({ id, stack, duration }))
  async function continuation(battle: Battle) {
    const messages: BattleMessage[] = []
    battle.registerListener(message => messages.push(message))
    const checkpoints = [marks(battle)]
    await play(battle, 'switch-pet')
    expect(battle.playerA.activePet.id).toBe(teammateId)
    checkpoints.push(marks(battle))
    battle.playerA.currentRage = 0
    await play(battle, 'do-nothing')
    checkpoints.push(marks(battle))
    await play(battle, 'use-skill')
    checkpoints.push(marks(battle))
    const damage = strike(battle, battle.playerA.activePet, battle.playerB.activePet, 20)
    return { checkpoints, messages, damage, state: battle.toMessage(undefined, true) }
  }

  const running = continueUntilCleanup(battle.startBattle())
  let checkpoint: unknown
  let expected: Awaited<ReturnType<typeof continuation>>
  try {
    await battle.waitForInputReady()
    owner.currentRage = owner.maxRage
    await play(battle, 'use-skill')
    const mark = lingering(opponent, 'mark_pofang')!
    expect(marks(battle)).toEqual([{ id: mark.id, stack: 50, duration: 5 }])
    mark.stack = 75
    checkpoint = JSON.parse(JSON.stringify(snapshotPetBattle(battle)))
    expected = await continuation(battle)
    expect(expected.checkpoints).toEqual([5, 4, 3, 5].map(duration => [{ id: mark.id, stack: 75, duration }]))
    expect(expected.damage.hpLoss).toBe(35)
    expect(expected.messages.some(message => message.stateDelta && message.type === BattleMessageType.MarkUpdate)).toBe(
      true,
    )
    expect(expected.messages.some(message => message.type === BattleMessageType.MarkApply)).toBe(false)
  } finally {
    await battle.cleanup()
    await running
  }

  const restored = restorePetBattle(checkpoint)
  const resumed = continueUntilCleanup(restored.resumeBattle())
  try {
    await restored.waitForInputReady()
    expect(await continuation(restored)).toEqual(expected)
  } finally {
    await restored.cleanup()
    await resumed
  }
})

it.each([true, false])(
  '逃避 spends a waiting window and protects through its last window (holder faster: %s)',
  faster => {
    const { battle, owner, opponent } = petBattle('pet_dilan', ['skill_taobei', 'skill_paida'])
    const holder = owner.activePet
    holder.attributeSystem.updateBaseValue('spe', faster ? 200 : 100)
    opponent.activePet.attributeSystem.updateBaseValue('spe', faster ? 100 : 200)
    vi.spyOn(battle, 'random').mockReturnValue(0)
    const failures: string[] = []
    battle.registerListener(message => {
      if (message.type === BattleMessageType.SkillUseFail && message.data.user === holder.id)
        failures.push(message.data.reason)
    })
    round(battle, 'skill_taobei')
    const mark = lingering(owner, 'mark_taobi')!
    expect(mark.duration).toBe(2)
    const beforeWait = holder.currentHp
    round(battle, undefined, 'skill_paida')
    expect(holder.currentHp).toBe(beforeWait)
    expect(mark.duration).toBe(1)
    const before = holder.currentHp
    round(battle, 'skill_paida', 'skill_paida')
    expect(failures).toEqual(['disabled'])
    expect(mark.isActive).toBe(false)
    if (faster) expect(holder.currentHp).toBeLessThan(before)
    else expect(holder.currentHp).toBe(before)
    const after = holder.currentHp
    round(battle, undefined, 'skill_paida')
    expect(holder.currentHp).toBeLessThan(after)
  },
)

it.each([
  ['skill_xunjie', 5, true],
  ['skill_chuansuoweilai', 1, true],
  ['skill_chihuan', 5, false],
] as const)('%s changes actual skill order through %i owner windows', (cast, windows, ownerFirst) => {
  const { battle, owner, opponent } = petBattle('pet_dilan', [cast, 'skill_paida'])
  for (const pet of [owner.activePet, opponent.activePet]) {
    pet.attributeSystem.updateBaseValue('maxHp', 100_000)
    pet.currentHp = 100_000
  }
  owner.activePet.attributeSystem.updateBaseValue('spe', ownerFirst ? 100 : 200)
  opponent.activePet.attributeSystem.updateBaseValue('spe', ownerFirst ? 200 : 100)
  const order: string[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.SkillUse) order.push(message.data.user)
  })
  const expected = [owner.activePet.id, opponent.activePet.id]
  if (!ownerFirst) expected.reverse()
  vi.spyOn(battle, 'random').mockReturnValue(0)
  round(battle, cast)
  for (let window = 0; window < windows; window++) {
    order.length = 0
    round(battle, 'skill_paida', 'skill_paida')
    expect(order).toEqual(expected)
  }
  order.length = 0
  round(battle, 'skill_paida', 'skill_paida')
  expect(order).toEqual([...expected].reverse())
})

it.each(['shachenfengbao', 'shazhihaixiao', 'zhimingshamo'] as const)(
  '沙鹤之力 passes the remaining windows to %s before the next window closes',
  name => {
    const cast = 'skill_shahezhiguang'
    const reader = `skill_${name}`
    const { battle, owner, opponent, use } = petBattle('pet_shahuangniao', [cast, reader])
    opponent.activePet.attributeSystem.updateBaseValue('maxHp', 100_000)
    opponent.activePet.currentHp = 100_000
    const baseline = use(reader, owner, false)
    round(battle, cast)
    const mark = lingering(owner, 'mark_shahezhili')!
    const accuracy = vi.spyOn(UseSkillContext.prototype, 'addAccuracy')
    const crit = vi.spyOn(UseSkillContext.prototype, 'addCritRate')
    for (const remaining of [5, 4, 3, 2, 1, 0]) {
      expect(mark.duration).toBe(remaining)
      accuracy.mockClear()
      crit.mockClear()
      const attempt = use(reader, owner, false)
      expect(attempt.actualTarget).toBe(opponent.activePet)
      if (name === 'shachenfengbao') expect(attempt.multihitResult).toBe(remaining || baseline.multihitResult)
      if (name === 'shazhihaixiao') {
        expect(accuracy.mock.calls).toEqual(remaining ? [[remaining * 25]] : [])
        expect(attempt.accuracy).toBe(Math.min(100, baseline.accuracy + remaining * 25))
      }
      if (name === 'zhimingshamo') {
        expect(crit.mock.calls).toEqual(remaining ? [[remaining * 25]] : [])
        expect(attempt.critRate).toBe(Math.min(100, baseline.critRate + remaining * 25))
      }
      waitTurn(battle)
    }
    expect(lingering(owner, 'mark_shahezhili')).toBeUndefined()
  },
)

it.each([
  ['skill_hailangzhenpao', 'mark_bizhong', undefined, 2],
  ['skill_mouwangzhenpao', 'mark_bizhong', undefined, 2],
  ['skill_hailangzhenpao', 'mark_bizhong', 'mark_emblem_yeshi', 10],
  ['skill_huanjuezhuangtai', 'mark_bizhong', 'mark_emblem_yeshi', 10],
  ['skill_xingzhili', 'mark_xingzhili', 'mark_emblem_xingzhi', 10],
  ['skill_junengshuiguangpao', 'mark_shiming', undefined, 3],
  ['skill_junengshuiguangpao', 'mark_shiming', 'mark_emblem_shiming', 2],
] as const)('keeps %s applying %s with emblem %s for %i windows', (cast, id, emblem, duration) => {
  const { battle, owner, opponent, use } = petBattle('pet_dilan', [cast, 'skill_paida'], emblem)
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 100_000)
  opponent.activePet.currentHp = 100_000
  vi.spyOn(battle, 'random').mockReturnValue(0)
  use(cast)
  const mark = lingering(owner, id)!
  expect(mark?.config.durationClock).toEqual(ownerClock)
  expect(mark?.duration).toBe(duration)
  waitTurn(battle)
  expect(mark.duration).toBe(duration - 1)
})

it('keeps 安魂曲 on the next round and clears rage before expiry in a waiting round', () => {
  const cast = 'skill_shuanghounhunqu'
  const { battle, opponent } = petBattle('pet_dilan', [cast])
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 100_000)
  opponent.activePet.currentHp = 100_000
  opponent.currentRage = 50
  vi.spyOn(battle, 'random').mockReturnValue(0)
  const clears: number[] = []
  battle.registerListener(message => {
    if (
      message.type === BattleMessageType.RageChange &&
      message.data.player === opponent.id &&
      message.data.after === 0
    )
      clears.push(battle.currentTurn)
  })
  round(battle, cast)
  const mark = lingering(opponent, 'mark_anhunqu')
  expect(mark?.config.durationClock).toEqual({ kind: 'globalRound', start: 'nextRound' })
  expect(mark?.duration).toBe(1)
  expect(clears).toEqual([])
  waitTurn(battle)
  expect(clears).toEqual([2])
  expect(lingering(opponent, 'mark_anhunqu')).toBeUndefined()
})

it.each([true, false])('魅惑 spends the remaining windows on denial or a wait, with caster first=%s', casterFirst => {
  const { battle, owner, opponent } = petBattle('pet_dilan', ['skill_meihuo'])
  owner.activePet.attributeSystem.updateBaseValue('spe', casterFirst ? 200 : 100)
  opponent.activePet.attributeSystem.updateBaseValue('spe', casterFirst ? 100 : 200)
  vi.spyOn(battle, 'random').mockReturnValue(0)
  const failures: string[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.SkillUseFail && message.data.user === opponent.activePet.id)
      failures.push(message.data.reason)
  })
  round(battle, 'skill_meihuo', 'skill_paida')
  const mark = lingering(opponent, 'mark_meihuo')!
  expect(mark?.config.durationClock).toEqual(ownerClock)
  expect(mark?.duration).toBe(casterFirst ? 1 : 2)
  expect(failures).toEqual(casterFirst ? ['disabled'] : [])
  waitTurn(battle)
  expect(mark.duration).toBe(casterFirst ? 0 : 1)
  for (let remaining = mark.duration; remaining > 0; remaining--) {
    round(battle, undefined, 'skill_paida')
    expect(mark.duration).toBe(remaining - 1)
  }
  expect(failures).toEqual(['disabled'])
  expect(mark.isActive).toBe(false)
  round(battle, undefined, 'skill_paida')
  expect(failures).toHaveLength(1)
})

it.each([
  'meihuo',
  'haipa',
  'hunmi',
  'tanhuan',
  'shuimian',
  'shihua',
  'bingdong',
  'zhixi',
  'taobi',
  'xuankong',
  'lijie',
])('%s retains its official lock through two scheduled windows', id => {
  const { battle, owner, opponent, use } = petBattle('pet_dilan', ['skill_paida'])
  const target = opponent.activePet
  const event = new EffectContext(new TurnContext(battle), EffectTrigger.TurnStart, owner.activePet.skills[0])
  const base = officialMark(`mark_${id}`)
  addMark(new AddMarkContext(event, target, base))
  const mark = lingering(opponent, base.id)!
  expect(mark?.config.durationClock).toEqual(ownerClock)
  expect(mark?.duration).toBe(2)
  for (const remaining of [1, 0]) {
    expect(use('skill_paida', opponent, false).available).toBe(false)
    waitTurn(battle)
    expect(mark.duration).toBe(remaining)
  }
  expect(use('skill_paida', opponent, false).available).toBe(true)
  expect(lingering(opponent, base.id)).toBeUndefined()
})

it('keeps the original sleep dispel on damage', () => {
  const { opponent, use } = petBattle('pet_dilan', ['skill_huandiemiwu', 'skill_paida'])
  use('skill_huandiemiwu')
  const sleep = lingering(opponent, 'mark_shuimian')!
  expect(sleep?.duration).toBe(2)
  use('skill_paida')
  expect(sleep.isActive).toBe(false)
  expect(use('skill_paida', opponent, false).available).toBe(true)
})

function observeDenial(battle: Battle, holder: Player, markId: string) {
  const events: string[] = []
  let instanceId: string | undefined
  battle.registerListener(message => {
    if (message.type === BattleMessageType.MarkApply && message.data.baseMarkId === markId)
      instanceId = message.data.mark.id
    if (message.type === BattleMessageType.SkillUse && message.data.user === holder.activePet.id) events.push('used')
    if (message.type === BattleMessageType.SkillUseFail && message.data.user === holder.activePet.id)
      events.push(message.data.reason)
    if (message.type === BattleMessageType.MarkExpire && message.data.mark === instanceId) events.push('expired')
  })
  return events
}

it.each([
  ['mark_chenmo', true, 'skill_chenmo', 'skill_jianying', 'skill_paida'],
  ['mark_chenmo', false, 'skill_chenmo', 'skill_jianying', 'skill_paida'],
  ['mark_jingu', true, 'skill_shuipao', 'skill_paida', 'skill_jianying'],
  ['mark_jingu', false, 'skill_shuipao', 'skill_paida', 'skill_jianying'],
] as const)(
  '%s checks only its qualifying category over three windows (caster first: %s)',
  (id, casterFirst, cast, qualifying, unaffected) => {
    const { battle, owner, opponent } = petBattle(
      'pet_dilan',
      [cast],
      undefined,
      undefined,
      [],
      [{ species: 'pet_dilan', skills: [qualifying, unaffected] }],
    )
    owner.activePet.attributeSystem.updateBaseValue('spe', casterFirst ? 200 : 100)
    opponent.activePet.attributeSystem.updateBaseValue('spe', casterFirst ? 100 : 200)
    vi.spyOn(battle, 'random').mockReturnValue(0.5)

    if (id === 'mark_jingu') {
      // The pack defines 禁锢 without a skill that applies it. Place the official mark on a scheduled hit.
      const attack = owner.activePet.skills[0]
      attack.effects.push(
        defineNativeEffect({
          id: 'fixture/clock/apply-jingu' as effectId,
          triggers: [EffectTrigger.OnHit],
          when: ({ parent }) => parent.skill === attack,
          apply: context => addMark(new AddMarkContext(context, context.parent.actualTarget!, officialMark(id))),
        }),
      )
    }

    const events = observeDenial(battle, opponent, id)
    round(battle, cast, qualifying)
    const mark = lingering(opponent, id)!
    expect(mark?.config.durationClock).toEqual(ownerClock)
    expect(mark?.config.duration).toBe(3)
    expect(mark?.duration).toBe(casterFirst ? 2 : 3)
    expect(events.splice(0)).toEqual([casterFirst ? 'disabled' : 'used'])

    if (!casterFirst) {
      waitTurn(battle)
      expect(mark.duration).toBe(2)
      expect(events.splice(0)).toEqual([])
    }
    round(battle, undefined, unaffected)
    expect(mark.duration).toBe(1)
    expect(events.splice(0)).toEqual(['used'])

    round(battle, undefined, qualifying)
    expect(events.splice(0)).toEqual(['disabled', 'expired'])
    expect(mark.duration).toBe(0)
    expect(lingering(opponent, id)).toBeUndefined()
    round(battle, undefined, qualifying)
    expect(events).toEqual(['used'])
  },
)

it.each([true, false])('麻痹 rolls 40%% on skill checks and spends five windows (caster first: %s)', casterFirst => {
  const cast = 'skill_jingdianmaichong'
  const action = 'skill_jianying'
  const id = 'mark_mabi'
  const { battle, owner, opponent } = petBattle(
    'pet_dilan',
    [cast],
    undefined,
    undefined,
    [],
    [{ species: 'pet_dilan', skills: [action] }],
  )
  owner.activePet.attributeSystem.updateBaseValue('spe', casterFirst ? 200 : 100)
  opponent.activePet.attributeSystem.updateBaseValue('spe', casterFirst ? 100 : 200)
  const random = vi.spyOn(battle, 'random').mockReturnValue(0.399)
  const events = observeDenial(battle, opponent, id)
  round(battle, cast, action)
  const mark = lingering(opponent, id)!
  expect(mark?.config.durationClock).toEqual(ownerClock)
  expect(mark?.config.duration).toBe(5)
  expect(mark?.duration).toBe(casterFirst ? 4 : 5)
  expect(events.splice(0)).toEqual([casterFirst ? 'disabled' : 'used'])

  random.mockClear()
  waitTurn(battle)
  expect(random).not.toHaveBeenCalled()
  expect(events.splice(0)).toEqual([])
  expect(mark.duration).toBe(casterFirst ? 3 : 4)

  round(battle, undefined, action)
  expect(events.splice(0)).toEqual(['disabled'])
  expect(random).toHaveBeenCalledTimes(1)
  expect(mark.duration).toBe(casterFirst ? 2 : 3)

  random.mockReturnValue(0.4)
  round(battle, undefined, action)
  expect(events.splice(0)).toEqual(['used'])
  expect(mark.duration).toBe(casterFirst ? 1 : 2)
  if (!casterFirst) {
    waitTurn(battle)
    expect(mark.duration).toBe(1)
  }

  random.mockReturnValue(0.399).mockClear()
  round(battle, undefined, action)
  expect(events.splice(0)).toEqual(['disabled', 'expired'])
  expect(random).toHaveBeenCalledTimes(1)
  expect(mark.duration).toBe(0)
  expect(lingering(opponent, id)).toBeUndefined()
  round(battle, undefined, action)
  expect(events).toEqual(['used'])
})

it('the 魅惑 emblem clears the lock at round end even when the holder waits', () => {
  const { battle, owner, opponent, use } = petBattle(
    'pet_dilan',
    ['skill_paida'],
    'mark_emblem_meihuo',
    undefined,
    [],
    [{ species: 'pet_dilan', skills: ['skill_meihuo'] }],
  )
  use('skill_meihuo', opponent)
  expect(lingering(owner, 'mark_meihuo')?.duration).toBe(2)
  waitTurn(battle)
  expect(lingering(owner, 'mark_meihuo')).toBeUndefined()
  expect(use('skill_paida', owner, false).available).toBe(true)
})

it('威力变化 extends its remaining windows when reapplied by 强化状态', () => {
  const cast = 'skill_qianghuazhuangtai'
  const { battle, owner, use } = petBattle('pet_dilan', [cast, 'skill_paida'])
  const readPower = () => use('skill_paida', owner, false).power
  const baseline = readPower()
  round(battle, cast)
  const mark = lingering(owner, 'mark_weilibianhua')!
  expect(readPower()).toBe(baseline + 50)
  waitTurn(battle)
  expect(mark.duration).toBe(4)
  round(battle, cast)
  expect(lingering(owner, 'mark_weilibianhua')).toBe(mark)
  expect(mark.duration).toBe(9)
  expect(readPower()).toBe(baseline + 100)
  waitTurn(battle)
  expect(mark.duration).toBe(8)
})
