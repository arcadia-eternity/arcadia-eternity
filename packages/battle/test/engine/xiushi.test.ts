import {
  BattleMessageType,
  executeTurnOperation,
  TurnContext,
  type Pet,
  type Player,
} from '@arcadia-eternity/battle/engine'
import { expect, it, vi } from 'vitest'
import { petBattle, strike } from './original-pet-battle'

const lion = 'pet_xiushi'
const sparringPartner = [{ species: lion, skills: ['skill_zhuangji'] }]
const hasMark = (pet: Pet, id: string) => pet.marks.some(mark => mark.baseId === id && mark.isActive)

it('绣球命中时有10%弱化一项防御，降防即时影响对应类别的伤害', () => {
  const weakened = new Set<string>()
  for (const [skill, defense] of [
    ['skill_zhuangji', 'stat_stage_def_down'],
    ['skill_jingyue', 'stat_stage_spd_down'],
  ]) {
    const damages: number[] = []
    let reducedDefense: string | undefined
    for (const roll of [0.099, 0.1]) {
      const { battle, opponent, use } = petBattle(lion, [skill], undefined, undefined, [], sparringPartner)
      vi.spyOn(battle, 'random').mockReturnValue(roll)
      const defensiveDrops = () =>
        opponent.activePet.marks
          .filter(mark => mark.isActive && ['stat_stage_def_down', 'stat_stage_spd_down'].includes(mark.baseId))
          .map(mark => mark.baseId)
      use(skill, undefined, false)
      expect(defensiveDrops()).toEqual([])
      battle.registerListener(message => {
        if (message.type === BattleMessageType.Damage && message.data.target === opponent.activePet.id) {
          expect(defensiveDrops()).toHaveLength(roll < 0.1 ? 1 : 0)
          if (roll < 0.1) reducedDefense = defensiveDrops()[0]
          damages.push(message.data.damage)
        }
      })
      use(skill)
    }
    expect(damages).toHaveLength(2)
    if (reducedDefense === defense) {
      expect(damages[0]).toBeGreaterThan(damages[1]!)
      weakened.add(defense)
    }
  }
  expect(weakened.size).toBeGreaterThan(0)
})

it.each([
  [undefined, 0.399, true],
  [undefined, 0.4, false],
  ['mark_emblem_mianju', 0.499, true],
  ['mark_emblem_mianju', 0.5, false],
] as const)('面具把威炎的害怕率从40%%提高到50%%（%s，%s）', (emblem, roll, expected) => {
  const { battle, opponent, use } = petBattle(lion, ['skill_weiyan', 'skill_jingyue', 'skill_caiqing'], emblem)
  vi.spyOn(battle, 'random').mockReturnValue(roll)
  opponent.activePet.attributeSystem.updateBaseValue('maxHp', 5000)
  opponent.activePet.currentHp = opponent.activePet.stat.maxHp
  use('skill_weiyan', undefined, false)
  expect(hasMark(opponent.activePet, 'mark_haipa')).toBe(false)
  use('skill_weiyan')
  expect(hasMark(opponent.activePet, 'mark_haipa')).toBe(expected)
  for (const skill of ['skill_jingyue', 'skill_caiqing']) {
    opponent.activePet.currentHp = opponent.activePet.stat.maxHp
    expect(use(skill).power).toBe(expected ? 135 : 85)
  }
})

it('醒狮强化火伤并允许烽火爪击连击，睡狮改为反伤并允许叠罗汉连击', () => {
  const { battle, owner, opponent, use } = petBattle(
    lion,
    ['skill_xingshi', 'skill_shuishi', 'skill_fenghuozhuaji', 'skill_dieluohan'],
    undefined,
    undefined,
    [],
    sparringPartner,
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const holder = owner.activePet
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 5000)
  target.currentHp = target.stat.maxHp
  const hits = (id: string) => {
    target.currentHp = target.stat.maxHp
    return use(id).multihitResult
  }
  const outgoing = () => strike(battle, holder, target, 80).hpLoss
  const reflected = () => {
    target.currentHp = target.stat.maxHp
    strike(battle, target, holder, 83)
    return target.stat.maxHp - target.currentHp
  }
  expect(outgoing()).toBe(80)
  use('skill_xingshi')
  expect(hasMark(holder, 'mark_xingshi_3449')).toBe(true)
  expect(outgoing()).toBe(100)
  expect(reflected()).toBe(0)
  expect([2, 3]).toContain(hits('skill_fenghuozhuaji'))
  expect(hits('skill_dieluohan')).toBe(1)
  use('skill_shuishi')
  expect(hasMark(holder, 'mark_xingshi_3449')).toBe(false)
  expect(hasMark(holder, 'mark_shuishi')).toBe(true)
  expect(outgoing()).toBe(80)
  expect(reflected()).toBe(20)
  expect(hits('skill_fenghuozhuaji')).toBe(1)
  expect([2, 3]).toContain(hits('skill_dieluohan'))
  target.currentHp = target.stat.maxHp
  use('skill_xingshi')
  expect(hasMark(holder, 'mark_shuishi')).toBe(false)
})

it('睡狮受致命伤害时反弹至多等于自身体力上限', () => {
  const { battle, owner, opponent, use } = petBattle(lion, ['skill_shuishi'], undefined, undefined, [], sparringPartner)
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const holder = owner.activePet
  const attacker = opponent.activePet
  attacker.attributeSystem.updateBaseValue('maxHp', 5000)
  attacker.currentHp = attacker.stat.maxHp
  use('skill_shuishi')
  const before = attacker.currentHp
  strike(battle, attacker, holder, holder.stat.maxHp * 5)
  expect(holder.currentHp).toBe(0)
  expect(before - attacker.currentHp).toBe(holder.stat.maxHp)
})

it('梅花桩先手时减半当回合伤害，随后两回合的后制与先制改变行动顺序', () => {
  const { battle, owner, opponent } = petBattle(
    lion,
    ['skill_meihuazhuang', 'skill_qishi'],
    undefined,
    undefined,
    [],
    sparringPartner,
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const order: string[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.SkillUse) order.push(message.data.baseSkill)
  })
  function select(player: Player, id: string) {
    const skill = player.activePet.skills.find(entry => entry.baseId === id)!
    player.currentRage = player.maxRage
    player.selection = { player: player.id, type: 'use-skill', skill: skill.id, target: skill.target }
  }
  function round(id: string, speed: number, ownerFirst: boolean) {
    const incoming = 'skill_zhuangji'
    owner.activePet.attributeSystem.updateBaseValue('spe', speed)
    owner.activePet.currentHp = owner.activePet.stat.maxHp
    select(owner, id)
    select(opponent, incoming)
    executeTurnOperation(new TurnContext(battle), battle)
    expect(order.splice(0)).toEqual(ownerFirst ? [id, incoming] : [incoming, id])
    return owner.activePet.stat.maxHp - owner.activePet.currentHp
  }
  opponent.activePet.attributeSystem.updateBaseValue('spe', 100)
  const mitigated = round('skill_meihuazhuang', 50, true)
  const full = round('skill_qishi', 200, false)
  expect(mitigated).toBe(Math.floor(full / 2))
  expect(round('skill_qishi', 50, true)).toBe(full)
  expect(round('skill_qishi', 50, false)).toBe(full)
})
