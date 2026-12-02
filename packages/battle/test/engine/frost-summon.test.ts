import { expect, it } from 'vitest'
import { petBattle, waitTurn } from './original-pet-battle'

const rankOne = 'mark_yijibingyao'
const rankTwo = 'mark_erjibingyao'
const rankThree = 'mark_sanjibingyao'
const ascension = 'mark_bingmo'

it('advances an active frost summon after each pair of full rounds', () => {
  const { battle, owner, use } = petBattle('pet_kaliya', ['skill_zhaohuanbingyao'])
  const activeRank = () =>
    owner.activePet.marks.find(mark => mark.isActive && [rankOne, rankTwo, rankThree].some(id => id === mark.baseId))
  use('skill_zhaohuanbingyao', owner, false)
  expect(activeRank()).toBeUndefined()
  use('skill_zhaohuanbingyao')
  expect(activeRank()?.baseId).toBe(rankOne)

  waitTurn(battle)
  expect(activeRank()?.baseId).toBe(rankOne)
  waitTurn(battle)
  expect(activeRank()?.baseId).toBe(rankTwo)
  waitTurn(battle)
  waitTurn(battle)
  expect(activeRank()?.baseId).toBe(rankThree)
  waitTurn(battle)
  waitTurn(battle)
  expect(activeRank()?.baseId).toBe(rankThree)
})

it('spends the summon on ascension, then restores rank one with the emblem', () => {
  const { battle, owner, use } = petBattle(
    'pet_kaliya',
    ['skill_zhaohuanbingyao', 'skill_tubian', 'skill_mogui'],
    'mark_emblem_bingmo',
  )
  const has = (id: string) => owner.activePet.marks.some(mark => mark.baseId === id && mark.isActive)
  use('skill_tubian')
  expect(has(ascension)).toBe(false)
  use('skill_zhaohuanbingyao')
  use('skill_tubian')
  expect(has(rankOne)).toBe(false)
  expect(has(ascension)).toBe(true)

  for (let i = 0; i < 5 && has(ascension); i++) waitTurn(battle)
  expect(has(ascension)).toBe(false)
  expect(has(rankOne)).toBe(true)
})
