import {
  BattleMessageType,
  executeTurnOperation,
  SwitchPetContext,
  SwitchPetPhase,
  TurnContext,
  type Battle,
  type Player,
} from '@arcadia-eternity/battle/engine'
import { afterEach, expect, it, vi } from 'vitest'
import { createPetBattle, petBattle, restorePetBattle, snapshotPetBattle } from './original-pet-battle'

afterEach(() => vi.restoreAllMocks())

const climax = 'skill_liuyimotianshan'
const transform = 'skill_mingwangmieshi'
const training = {
  individualValueMax: 31,
  ivs: { hp: 0, atk: 0, spa: 0, def: 0, spd: 0, spe: 0 },
  evs: { hp: 0, atk: 252, spa: 0, def: 0, spd: 0, spe: 0 },
}

function durableTarget(player: Player) {
  player.activePet.attributeSystem.updateBaseValue('maxHp', 10000)
  player.activePet.currentHp = 10000
}

function choose(player: Player, id?: string) {
  player.currentRage = player.maxRage
  const skill = player.activePet.skills.find(candidate => candidate.baseId === id)
  if (id && !skill) throw new Error(`Missing equipped skill ${id}`)
  player.selection = skill
    ? { type: 'use-skill', player: player.id, skill: skill.id, target: skill.target }
    : { type: 'do-nothing', player: player.id }
}

function turn(battle: Battle, skill?: string, other?: string) {
  choose(battle.playerA, skill)
  choose(battle.playerB, other)
  executeTurnOperation(new TurnContext(battle), battle)
}

it('暴走撒旦不能直接编入初始队伍', () => {
  expect(() => createPetBattle('pet_baozousadan', [climax])).toThrow(/只能在战斗中变身获得/)
})

it.each([true, false])('暴走后原槽换回六翼瀎天闪 冥变只在装备时回复一次 (%s)', equipped => {
  const skinId = '@arcadia-eternity/data-pack-base#seer2-496-955'
  const { battle, owner, opponent, use } = petBattle(
    'pet_sadan',
    [transform],
    equipped ? 'mark_emblem_mingbian' : undefined,
    { ...training, skinId },
  )
  durableTarget(opponent)
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const pet = owner.activePet
  expect(pet.toMessage(owner.id)).toMatchObject({ speciesID: 'pet_sadan', skinId })
  expect(pet.toMessage(owner.id)).not.toHaveProperty('originalSpeciesID')
  const slot = pet.skills[0]!.id
  const heals: number[] = []
  const changes: string[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.Heal) heals.push(message.data.amount)
    if (message.type === BattleMessageType.Transform) changes.push(message.data.toBase)
  })
  expect(pet.stat.spa).toBe(412)
  expect(pet.evs.spa).toBe(0)
  pet.currentHp = 118
  expect(use(transform).power).toBe(270)
  expect(pet.species.id).toBe('pet_baozousadan')
  for (const view of [pet.toMessage(owner.id), pet.toMessage(opponent.id), pet.toMessage(undefined, true)]) {
    expect(view).toMatchObject({ speciesID: 'pet_baozousadan', originalSpeciesID: 'pet_sadan', skinId })
  }
  expect(pet.stat).toMatchObject({ spa: 412, spe: 647, critRate: 17, evasion: 10 })
  expect(pet.skills[0]).toMatchObject({ id: slot, baseId: climax, power: 170, sureHit: true })
  expect(use(climax).power).toBe(170)
  expect(changes).toEqual(['pet_baozousadan', climax])
  expect(heals).toEqual(equipped ? [141] : [])
  expect(pet.currentHp).toBe(equipped ? 259 : 118)
})

it('恢复快照后仍可暴走并保留变身后的必杀与能力', async () => {
  const { battle, opponent } = createPetBattle('pet_sadan', [transform], 'mark_emblem_mingbian', training)
  durableTarget(opponent)
  async function checkpoint(current: Battle, run: Promise<void>, cast?: string) {
    const running = run.catch(error => {
      if (!(error instanceof Error) || error.message !== 'Battle cancelled') throw error
    })
    try {
      await current.waitForInputReady()
      if (cast) {
        const { playerA, playerB } = current
        playerA.currentRage = playerA.maxRage
        const skill = playerA.activePet.skills.find(slot => slot.baseId === cast)!
        const choice = current
          .getAvailableSelection(playerA.id)
          .find(option => option.type === 'use-skill' && option.skill === skill.id)
        expect(current.setSelection(choice!)).toBe(true)
        const reply = current.getAvailableSelection(playerB.id).find(option => option.type === 'use-skill')
        expect(current.setSelection(reply!)).toBe(true)
        await current.waitForInputReady()
      }
      return JSON.parse(JSON.stringify(snapshotPetBattle(current)))
    } finally {
      await current.cleanup()
      await running
    }
  }

  const restored = restorePetBattle(await checkpoint(battle, battle.startBattle()))
  const after = restorePetBattle(await checkpoint(restored, restored.resumeBattle(), transform))
  const pet = after.playerA.activePet
  expect(pet.species.id).toBe('pet_baozousadan')
  expect(pet.stat).toMatchObject({ spa: 412, spe: 647 })
  expect(pet.skills[0]!.baseId).toBe(climax)
  expect(pet.marks.filter(mark => mark.baseId === 'mark_mingwangjuexing')).toHaveLength(1)
  await checkpoint(after, after.resumeBattle(), climax)
})

it('死亡召唤按击倒前体力回复 宣判换场保留且只扣下一只精灵一次', () => {
  const team = ['pet_dilan', 'pet_pala', 'pet_xiuxiu'].map(species => ({ species, skills: ['skill_paida'] }))
  const { battle, owner, opponent, use } = petBattle(
    'pet_sadan',
    ['skill_siwangzhaohuan', 'skill_mingwangxuanpan'],
    undefined,
    undefined,
    [],
    team,
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const swap = (index: number) => {
    const event = new SwitchPetContext(new TurnContext(battle), opponent, opponent.team[index]!)
    expect(battle.phaseManager.run(new SwitchPetPhase(event)).success).toBe(true)
  }
  durableTarget(opponent)
  use('skill_mingwangxuanpan')
  swap(1)
  const next = opponent.activePet
  expect(next.currentHp).toBe(next.stat.maxHp)
  swap(0)
  owner.activePet.currentHp = 100
  opponent.activePet.currentHp = 41
  use('skill_siwangzhaohuan')
  expect(owner.activePet.currentHp).toBe(141)
  swap(1)
  expect(next.currentHp).toBe(next.stat.maxHp - Math.floor(next.stat.maxHp / 6))
  swap(2)
  expect(opponent.activePet.currentHp).toBe(opponent.activePet.stat.maxHp)
})

it('死亡召唤按整次连击前的剩余体力回复一次', () => {
  const { battle, owner, opponent, use } = petBattle('pet_sadan', ['skill_siwangzhaohuan', 'skill_lianyuhaojie'])
  durableTarget(opponent)
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  use('skill_siwangzhaohuan')
  owner.activePet.currentHp = 100
  opponent.activePet.currentHp = 120
  const heals: number[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.Heal) heals.push(message.data.amount)
  })
  const cast = use('skill_lianyuhaojie')
  expect(cast.damageSummary!.hits.length).toBeGreaterThan(1)
  expect(heals).toEqual([120])
})

it.each([
  [117, 100, 'skill_jianying', 20],
  [118, 100, 'skill_jianying', 1],
  [117, 500, 'skill_jianying', 1],
  [117, 500, undefined, 20],
] as const)('炼狱浩劫体力 %i 对方速度 %i 行动 %s 时命中 %i 次', (hp, speed, action, hits) => {
  const { battle, owner, opponent } = petBattle(
    'pet_sadan',
    ['skill_lianyuhaojie'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_dilan', skills: ['skill_jianying'] }],
  )
  durableTarget(opponent)
  opponent.activePet.attributeSystem.updateBaseValue('spe', speed)
  owner.activePet.currentHp = hp
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  let count = 0
  battle.registerListener(message => {
    if (message.type === BattleMessageType.Damage && message.data.target === opponent.activePet.id) count++
  })
  turn(battle, 'skill_lianyuhaojie', action)
  expect(count).toBe(hits)
})

it('贪婪之翼仅在成功支付时加威力 暴食之心检查命中前的满体力', () => {
  const { battle, owner, opponent, use } = petBattle('pet_sadan', ['skill_tanlanzhiyi', 'skill_baoshizhixin'])
  durableTarget(opponent)
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  expect(use('skill_baoshizhixin').crit).toBe(true)
  expect(use('skill_baoshizhixin').crit).toBe(false)
  owner.activePet.currentHp = 60
  use('skill_tanlanzhiyi', owner, false)
  expect(owner.activePet.currentHp).toBe(60)
  expect(use('skill_tanlanzhiyi').power).toBe(130)
  expect(use('skill_tanlanzhiyi').power).toBe(80)
  expect(owner.activePet.currentHp).toBe(30)
})

it('妒忌和傲慢比较强化总等级 相等时均不触发', () => {
  const { battle, opponent, use } = petBattle(
    'pet_sadan',
    ['skill_dujizhiyi', 'skill_aomanzhiyi', 'skill_mingzhiyinian'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_sadan', skills: ['skill_moxin'] }],
  )
  durableTarget(opponent)
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const afraid = () => opponent.activePet.marks.some(mark => mark.baseId === 'mark_kongju')
  expect(use('skill_dujizhiyi').power).toBe(100)
  use('skill_aomanzhiyi')
  expect(afraid()).toBe(false)
  use('skill_moxin', opponent)
  expect(use('skill_dujizhiyi').power).toBe(150)
  use('skill_mingzhiyinian')
  use('skill_aomanzhiyi')
  expect(afraid()).toBe(true)
})

it('六翼瀎天闪的混乱只在下一回合让对方攻击自己', () => {
  const { battle, owner, opponent } = petBattle('pet_sadan', [climax])
  durableTarget(opponent)
  vi.spyOn(battle, 'random').mockReturnValue(0.29)
  const targets: string[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.Damage && message.data.source === opponent.activePet.skills[0]!.id)
      targets.push(message.data.target)
  })
  turn(battle, climax, 'skill_paida')
  turn(battle, undefined, 'skill_paida')
  turn(battle, undefined, 'skill_paida')
  expect(targets).toEqual([owner.activePet.id, opponent.activePet.id, owner.activePet.id])
})

it.each([
  ['skill_yuwangzhiyi', 'mark_meihuo', 0.35],
  [climax, 'mark_hunluan', 0.3],
  ['skill_aomanzhiyi', 'mark_kongju', 0.7],
] as const)('%s 只在命中且概率判定成功时施加 %s', (id, mark, chance) => {
  const { battle, owner, opponent, use } = petBattle('pet_sadan', ['skill_moxin', id])
  durableTarget(opponent)
  const random = vi.spyOn(battle, 'random').mockReturnValue(chance)
  use('skill_moxin')
  const affected = () => opponent.activePet.marks.some(candidate => candidate.baseId === mark)
  use(id)
  expect(affected()).toBe(false)
  random.mockReturnValue(chance - 0.001)
  use(id, owner, false)
  expect(affected()).toBe(false)
  use(id)
  expect(affected()).toBe(true)
})
