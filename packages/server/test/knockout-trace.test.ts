import { expect, it, onTestFinished, vi } from 'vitest'
import { BattleMessageType as Event, type petId, type playerId, type skillId } from '@arcadia-eternity/const'
import { KnockoutTrace } from '../src/runtime/knockout-trace'

function prompt() {
  const output = vi.spyOn(console, 'info').mockImplementation(() => {})
  onTestFinished(() => {
    output.mockRestore()
  })
  const rows = () => output.mock.calls.map(([line]) => JSON.parse(line))
  const trace = new KnockoutTrace('battle', 'training-120', 'seat-a')
  const player = 'seat-a' as playerId,
    pet = 'runtime-pet' as petId,
    skill = 'runtime-skill' as skillId
  const base = { battleId: 'engine', stateDelta: undefined }
  trace.message({ ...base, type: Event.TurnAction, data: { player: [player] } }, 0)
  expect(rows()).toEqual([])
  trace.message({ ...base, type: Event.PetDefeated, data: { pet: 'other' as petId } }, 1)
  trace.message({ ...base, type: Event.TurnAction, data: { player: [player] } }, 1)
  const offer = { type: 'switch-skill' as const, player, pet, skill, rage: 100 }
  const request = trace.request(player, { requestId: 'private', expectedTurn: 1, expectedWindow: '1/SWITCH_PHASE/2' })!
  request.offered(offer, { turn: 1, window: '1/SWITCH_PHASE/2', selections: [offer] })
  return { trace, request, rows, base, skill, pet, player }
}

it('identifies an accepted skill with no attempt even when the worker finishes the turn before the ack', () => {
  const { trace, request, rows, base, player } = prompt()
  trace.timeout({ player: 'seat-b' as playerId, type: 'turn', autoAction: 'private-auto-action' })
  trace.message({ ...base, type: Event.TurnStart, data: { turn: 2 } }, 1)
  trace.message({ ...base, type: Event.TurnEnd, data: { turn: 2 } }, 2)
  expect(rows().map(row => row.stage)).toEqual(['prompt'])
  request.finish('accepted')
  expect(rows()[2]).toMatchObject({
    stage: 'resolution',
    outcomes: [{ seat: 'A', skill: rows()[1].skill, result: 'missing' }],
  })
  expect(rows()[2].events[0]).toMatchObject({ type: 'timeout', seat: 'B' })
  trace.request(player, { expectedTurn: 1 })!.finish('STALE_ACTION')
  expect(rows()).toHaveLength(4)
  expect(rows()[3]).toMatchObject({ late: true, result: 'STALE_ACTION' })
  expect(JSON.stringify(rows())).not.toMatch(/private|runtime-skill|runtime-pet|seat-a/)
})

it.each([true, false])('records the failure stage (before turn %s) instead of reporting a lost skill', before => {
  const { trace, request, rows, base, skill, pet } = prompt()
  request.finish('accepted')
  if (!before) trace.message({ ...base, type: Event.TurnStart, data: { turn: 2 } }, 1)
  trace.message(
    { ...base, type: Event.SkillUseFail, data: { skill, user: pet, reason: before ? 'disabled' : 'no_rage' } },
    before ? 1 : 2,
  )
  if (before) trace.message({ ...base, type: Event.TurnStart, data: { turn: 2 } }, 1)
  trace.message({ ...base, type: Event.TurnEnd, data: { turn: 2 } }, 2)
  expect(rows()[2].outcomes[0].result).toBe('failed')
  expect(rows()[2].events).toContainEqual(
    expect.objectContaining({ type: Event.SkillUseFail, beforeTurn: before, reason: before ? 'disabled' : 'no_rage' }),
  )
})

it('retains the failure reason when the event list reaches its limit', () => {
  const { trace, request, rows, base, skill, pet, player } = prompt()
  request.finish('accepted')
  trace.message({ ...base, type: Event.TurnStart, data: { turn: 2 } }, 1)
  for (let i = 0; i < 50; i++)
    trace.message(
      { ...base, type: Event.RageChange, data: { player, pet, before: 100, after: 100, reason: 'damage' } },
      2,
    )
  trace.message({ ...base, type: Event.SkillUseFail, data: { skill, user: pet, reason: 'disabled' } }, 2)
  trace.message({ ...base, type: Event.TurnEnd, data: { turn: 2 } }, 2)
  expect(rows()[2].dropped).toBeGreaterThan(0)
  expect(rows()[2].outcomes[0]).toMatchObject({ result: 'failed', reason: 'disabled', beforeTurn: false })
})
