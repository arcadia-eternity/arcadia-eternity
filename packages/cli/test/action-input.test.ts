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

it('keeps original slots through roster selection and allocates a fresh slot on each fusion', () => {
  function session(prefix: string) {
    const state = (...ids: string[]) =>
      ({
        players: [
          {
            id: prefix,
            team: ids.map(id => ({
              id: prefix + id,
              skills: [{ id: prefix + id + '-attack', baseId: 'same-skill' }],
            })),
          },
        ],
      }) as unknown as BattleState
    const codec = inputCodec(state('a', 'b', 'c', 'd'))
    const move = (id: string) =>
      ({
        type: 'use-skill',
        player: prefix,
        actor: prefix + id,
        target: 'opponent',
        skill: prefix + id + '-attack',
      }) as import('@arcadia-eternity/const').PlayerSelection
    return { ...codec, state, move }
  }
  const recording = session('one')
  const replay = session('two')
  function window(...team: string[]) {
    for (const instance of [recording, replay]) instance.update(instance.state(...team))
  }
  function play(id: string, slot: number) {
    const input = recording.encode(recording.move(id), 1, 'turn')
    expect(input).toMatchObject({ actor: slot, skill: { pet: slot, slot: 0 } })
    expect(replay.decode(input)).toEqual(replay.move(id))
    return input
  }

  window('c', 'b', 'a')
  const member = play('c', 2)
  window('form1', 'b')
  expect(() => replay.decode(member)).toThrow(/roster slot/)
  const first = play('form1', 4)
  window('c', 'b', 'a')
  play('a', 0)
  window('b', 'form2')
  expect(() => replay.decode(first)).toThrow(/roster slot/)
  play('form2', 5)
})
