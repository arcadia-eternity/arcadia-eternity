import { BattleMessageType, executeTurnOperation, TurnContext } from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { petBattle, waitTurn } from './original-pet-battle'

const species = 'pet_kalaer'
const whisper = 'skill_emengdiyu'
const dance = 'skill_anyezhiwu'
const breakNightmare = 'skill_jinduanemeng'
const rageGame = 'skill_jinnuyouxi'
const silenceGame = 'skill_chenmoyouxi'

it('changes Dark Night Dance from three hits to four until Forbidden Nightmare consumes Nightmare', () => {
  const { opponent, use } = petBattle(species, [whisper, dance, breakNightmare])
  const target = opponent.activePet
  target.attributeSystem.updateBaseValue('maxHp', 10000)
  target.currentHp = 10000
  const marked = () => target.marks.some(mark => mark.baseId === 'mark_emeng' && mark.isActive)

  expect(use(dance).multihitResult).toBe(3)
  use(whisper)
  expect(marked()).toBe(true)
  expect(use(dance).multihitResult).toBe(4)
  use(breakNightmare)
  expect(marked()).toBe(false)
  expect(use(dance).multihitResult).toBe(3)
})

it('suppresses both players’ round rage for three rounds', () => {
  const { battle, owner, opponent, use } = petBattle(species, [rageGame])
  use(rageGame)
  const players = [owner, opponent]
  for (const player of players) {
    player.currentRage = 0
    expect(player.activePet.marks.find(mark => mark.baseId === 'mark_jinnuyouxi')?.duration).toBe(3)
  }

  for (let round = 0; round < 3; round++) {
    waitTurn(battle)
    expect(players.map(player => player.currentRage)).toEqual([0, 0])
  }

  waitTurn(battle)
  expect(players.map(player => player.currentRage)).toEqual(players.map(player => player.activePet.stat.ragePerTurn))
})

it('uses the Game emblem to go first and penalizes the slower player’s status cast', () => {
  const { battle, owner, opponent } = petBattle(
    species,
    [silenceGame],
    'mark_emblem_youxi',
    undefined,
    [],
    [{ species: 'pet_kalaer', skills: ['skill_haoyun'] }],
  )
  const target = opponent.activePet
  owner.activePet.attributeSystem.updateBaseValue('spe', 100)
  target.attributeSystem.updateBaseValue('spe', 200)
  target.attributeSystem.updateBaseValue('maxHp', 10000)
  target.currentHp = 10000

  const order: string[] = []
  battle.registerListener(message => {
    if (message.type === BattleMessageType.SkillUse) order.push(message.data.user)
  })
  for (const player of [owner, opponent]) {
    const skill = player.activePet.skills[0]!
    skill.sureHit = true
    player.currentRage = player.maxRage
    player.selection = {
      type: 'use-skill',
      player: player.id,
      skill: skill.id,
      target: skill.target,
    }
  }
  executeTurnOperation(new TurnContext(battle), battle)

  expect(order).toEqual([owner.activePet.id, target.id])
  const hp = target.currentHp
  const { skills } = target
  const skill = skills[0]!
  opponent.selection = {
    type: 'use-skill',
    player: opponent.id,
    skill: skill.id,
    target: skill.target,
  }
  owner.selection = { type: 'do-nothing', player: owner.id }
  executeTurnOperation(new TurnContext(battle), battle)
  expect(target.currentHp).toBe(hp - 100)
})
