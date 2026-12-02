import { SkillPhase, TurnContext, UseSkillContext } from '@arcadia-eternity/battle/engine'
import { expect, it } from 'vitest'
import { petBattle } from './original-pet-battle'

it('无限追击 reads its own streak before the use check, including rejected attempts', () => {
  const chase = 'skill_wuxianzhuiji'
  const other = 'skill_paida'
  const { battle, owner, opponent, use } = petBattle(
    'pet_dilan',
    [chase, other],
    undefined,
    undefined,
    [],
    [{ species: 'pet_dilan', skills: [chase] }],
  )
  // Miss every attack so neither side faints during the sequence.
  const power = (player = owner) => use(chase, player, false).power
  expect(power()).toBe(100)
  expect(power(opponent)).toBe(100)
  expect(power()).toBe(150)
  expect(power()).toBe(200)
  expect(power()).toBe(200)

  const rejected = (index: number) => {
    const skill = owner.activePet.skills[index]
    const attempt = new UseSkillContext(new TurnContext(battle), owner, owner.activePet, skill.target, skill)
    attempt.available = false
    expect(battle.phaseManager.run(new SkillPhase(attempt)).success).toBe(true)
  }
  rejected(1)
  expect(power()).toBe(100)
  rejected(0)
  expect(power()).toBe(200)
  expect(power(opponent)).toBe(150)
})
