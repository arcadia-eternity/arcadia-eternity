import {
  BattleMessageType,
  executeTurnOperation,
  TurnContext,
  type Battle,
  type Player,
} from '@arcadia-eternity/battle/engine'
import { afterEach, expect, it, vi } from 'vitest'
import { petBattle, strike, waitTurn } from './original-pet-battle'

afterEach(() => vi.restoreAllMocks())

function select(player: Player, id: string) {
  const skill = player.activePet.skills.find(candidate => candidate.baseId === id)
  if (!skill) throw new Error(`Missing equipped skill ${id}`)
  player.currentRage = player.maxRage
  player.selection = {
    player: player.id,
    type: 'use-skill',
    skill: skill.id,
    target: skill.target,
  }
}

function round(battle: Battle, mailSkill: string, opponentSkill = 'skill_jianying') {
  select(battle.playerA, mailSkill)
  select(battle.playerB, opponentSkill)
  executeTurnOperation(new TurnContext(battle), battle)
}

it('uses sprint and fatigue for two rounds each and heals once per delivered letter skill', () => {
  const { battle, owner, opponent } = petBattle(
    'pet_tabiqiu',
    ['skill_youchuo', 'skill_putongxinjian'],
    undefined,
    undefined,
    [],
    [{ species: 'pet_dilan', skills: ['skill_jianying'] }],
  )
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const sender = owner.activePet
  const recipient = opponent.activePet
  sender.attributeSystem.updateBaseValue('spe', 100)
  recipient.attributeSystem.updateBaseValue('spe', 200)
  sender.attributeSystem.updateBaseValue('maxHp', 1000)
  recipient.attributeSystem.updateBaseValue('maxHp', 10000)
  sender.currentHp = 300
  recipient.currentHp = 10000
  const used: string[] = []
  let damageEvents = 0
  battle.registerListener(message => {
    if (message.type === BattleMessageType.SkillUse) used.push(message.data.baseSkill)
    if (message.type === BattleMessageType.Damage && message.data.target === recipient.id) damageEvents++
  })

  round(battle, 'skill_youchuo')
  expect(used.splice(0)).toEqual(['skill_jianying', 'skill_youchuo'])
  expect(sender.currentHp).toBe(300)

  for (const [turn, first] of [true, true, false, false, false].entries()) {
    const startHp = sender.currentHp
    damageEvents = 0
    round(battle, 'skill_putongxinjian')
    expect(used.splice(0)).toEqual(
      first ? ['skill_putongxinjian', 'skill_jianying'] : ['skill_jianying', 'skill_putongxinjian'],
    )
    expect(sender.currentHp - startHp).toBe(30)
    expect(damageEvents).toBe(first ? 3 : 2)
    const active = (id: string) => sender.marks.some(mark => mark.isActive && mark.baseId === id)
    expect(active('mark_chongci')).toBe(turn === 0)
    expect(active('mark_tuoli')).toBe(turn === 1 || turn === 2)
  }
})

it('applies the postal stamp damage floor only with the emblem', () => {
  const damage = (emblem?: string) => {
    const { battle, opponent, use } = petBattle('pet_tabiqiu', ['skill_youchuo'], emblem)
    vi.spyOn(battle, 'random').mockReturnValue(0.5)
    opponent.activePet.attributeSystem.updateBaseValue('spd', 10000)
    return use('skill_youchuo').damageSummary?.totalHpLoss
  }
  expect(damage()).toBeLessThan(65)
  expect(damage('mark_emblem_youchuo')).toBe(65)
})

it('heals a quarter of max HP for a failed delivery without the successful delivery heal', () => {
  const { owner, use } = petBattle('pet_tabiqiu', ['skill_wumingxinjian'])
  owner.activePet.attributeSystem.updateBaseValue('maxHp', 1000)
  owner.activePet.currentHp = 100
  use('skill_wumingxinjian', owner, false)
  expect(owner.activePet.currentHp).toBe(350)
})

it('uses a timely lethal letter to reduce only the next attack in that round', () => {
  const { battle, owner, opponent, use } = petBattle('pet_tabiqiu', ['skill_zhimingxinjian'])
  vi.spyOn(battle, 'random').mockReturnValue(0.5)
  const sender = owner.activePet
  const attacker = opponent.activePet
  attacker.attributeSystem.updateBaseValue('maxHp', 10000)
  attacker.currentHp = 10000
  const incoming = () => strike(battle, attacker, sender, 100).hpLoss
  const marks = sender.marks.map(mark => mark.baseId)

  use('skill_zhimingxinjian')
  expect(sender.marks.map(mark => mark.baseId)).toEqual(marks)
  expect(incoming()).toBe(75)
  expect(incoming()).toBe(100)

  use('skill_zhimingxinjian')
  waitTurn(battle)
  expect(incoming()).toBe(100)
})
