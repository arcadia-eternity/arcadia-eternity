import { expect, it } from 'vitest'
import type { BattleState, playerId } from '@arcadia-eternity/const'
import { inputCodec } from '../src/application/inputs'

it('replays local action and option keys against the new seat identity', () => {
  const codec = (id: string) => inputCodec({ players: [{ id }] } as BattleState)
  const original = {
    type: 'action',
    player: 'before' as playerId,
    action: 'expedition:capture',
    option: 'boosted/0',
  } as const
  const saved = codec('before').encode(original, 2, 'turn')
  expect(saved).toEqual({
    seat: 0,
    turn: 2,
    phase: 'turn',
    type: 'action',
    action: original.action,
    option: original.option,
  })
  expect(codec('after').decode(saved)).toEqual({ ...original, player: 'after' })
  expect(() => codec('after').decode({ ...saved, option: undefined })).toThrow(/Invalid registered action/)
})

it('rebinds the doubles actor separately from the replacement on replay', () => {
  const codec = (id: string) =>
    inputCodec({
      players: [{ id, team: [{ id: 'lead' }, { id: 'rear-' + id }, { id: 'reserve-' + id }] }],
    } as unknown as BattleState)
  const saved = codec('a').encode(
    {
      type: 'switch-pet',
      player: 'a',
      actor: 'rear-a',
      pet: 'reserve-a',
    } as import('@arcadia-eternity/const').PlayerSelection,
    1,
    'turn',
  )
  expect(saved).toMatchObject({ actor: 1, pet: 2 })
  expect(codec('b').decode(saved)).toEqual({ type: 'switch-pet', player: 'b', actor: 'rear-b', pet: 'reserve-b' })
})
