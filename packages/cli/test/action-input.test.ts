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
