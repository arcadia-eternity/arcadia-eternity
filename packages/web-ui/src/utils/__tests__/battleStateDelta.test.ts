import { BattleMessageType, type BattleState, type PetSwitchMessage } from '@arcadia-eternity/const'
import { diff } from 'jsondiffpatch'
import { expect, it } from 'vitest'
import { applyBattleStateDelta, previewSwitchIn } from '../battleStateDelta'

it('previews only a revealed reserve without advancing the live battle or changing the switch message', () => {
  const hidden = { id: 'reserve', isUnknown: true, speciesID: '' }
  const visible = { ...hidden, isUnknown: false, speciesID: 'water', skinId: 'demo#blue' }
  const before = { players: [{ id: 'opponent', activePet: 'starter', team: [hidden] }] }
  const after = { players: [{ id: 'opponent', activePet: 'reserve', team: [visible] }] }
  const state = structuredClone(before) as BattleState
  const message = {
    type: BattleMessageType.PetSwitch,
    data: { player: 'opponent', fromPet: 'starter', toPet: 'reserve', currentHp: 100 },
    battleId: 'switch',
    stateDelta: diff(before, after),
  } as PetSwitchMessage
  expect(previewSwitchIn(state, { ...message, stateDelta: undefined })).toBeUndefined()
  expect(previewSwitchIn(state, message)).toEqual(visible)
  expect(state).toEqual(before)
  expect(message.stateDelta).toEqual(diff(before, after))
  applyBattleStateDelta(state, message.stateDelta)
  expect(state).toEqual(after)
})

it('replays authoritative HP and marks without interpreting life rules or subtracting damage', () => {
  const before = { players: [{ team: [{ currentHp: 100, marks: [{ stack: 8 }] }] }] }
  const after = {
    players: [{ team: [{ currentHp: 25, marks: [], boundaries: [{ id: 1, hp: 50, broken: true, stop: false }] }] }],
  }
  const message = JSON.parse(JSON.stringify({ data: { damage: 100, hpLoss: 75 }, stateDelta: diff(before, after) }))
  for (let i = 0; i < 2; i++) {
    const state = structuredClone(before) as unknown as BattleState
    applyBattleStateDelta(state, message.stateDelta)
    expect(state).toEqual(after)
  }
})

it('previews a fused fighter absent from the old roster and replaces both members when applying the delta', () => {
  const before = { players: [{ id: 'owner', activePet: 'lead', team: [{ id: 'lead' }, { id: 'reserve' }] }] }
  const result = {
    id: 'new',
    speciesID: 'pair',
    isUnknown: false,
    elements: ['Fire', 'Electric'],
    fusion: { members: ['lead', 'reserve'] },
  }
  const after = { players: [{ id: 'owner', activePet: 'new', team: [result] }] }
  const state = structuredClone(before) as BattleState
  const message = {
    type: BattleMessageType.PetSwitch,
    data: { player: 'owner', fromPet: 'lead', toPet: 'new', currentHp: 100 },
    battleId: 'join',
    stateDelta: diff(before, after),
  } as PetSwitchMessage
  expect(previewSwitchIn(state, message)).toEqual(result)
  expect(state).toEqual(before)
  applyBattleStateDelta(state, message.stateDelta)
  expect(state).toEqual(after)
})
