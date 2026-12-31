import { BattleMessageType as Event, type PlayerBattleMessage } from '@arcadia-eternity/const'
import { expect, it } from 'vitest'
import { arenaCommentary } from '../arenaCommentary'

// Only the public log reaches a spectator. In particular Damage has no result.
function cast(skill: string, turn = 2, user = 'a') {
  return { type: Event.SkillUse, turn, data: { user, skill, baseSkill: 'skill_' + skill } } as PlayerBattleMessage
}
function hit(source: string, hpLoss = 10) {
  return { type: Event.Damage, data: { source, hpLoss, actorId: 'a', target: 'b' } } as PlayerBattleMessage
}
function miss(skill: string) {
  return { type: Event.SkillMiss, data: { skill } } as PlayerBattleMessage
}

it('waits for the third actual punch before calling the elbow, including after a missed shot', () => {
  const shot = cast('danhansanfen')
  const punch = hit('xiaxiaxiagouquan')
  const log = [cast('xiaxiaxiagouquan'), punch, hit('unrelated'), punch]
  expect(arenaCommentary('s16', [shot, ...log]).line).toContain('申请回放')
  expect(arenaCommentary('s16', [shot, ...log]).replay).toBeUndefined()
  expect(arenaCommentary('s16', [shot, ...log]).sounds).toEqual([])
  const third = arenaCommentary('s16', [shot, ...log, hit('xiaxiaxiagouquan', 27)])
  expect(third.sounds).toEqual(['elbow'])
  expect(third.line).toContain('一、二、肘')
  expect(third.replay).toBe(27)
  expect(arenaCommentary('s16', [shot, miss('danhansanfen'), ...log, punch]).line).toContain('打铁')
})

it('voices the whirlwind on the flight cast, before the titan strikes', () => {
  const log = [cast('rejiasu', 1), cast('feikongluoxuanzhan')]
  expect(arenaCommentary('s17', log)).toMatchObject({
    sounds: ['rotor', 'whirlwind'],
    line: expect.stringContaining('哼，想逃？闪电旋风劈！'),
  })
  expect(arenaCommentary('s17', [...log, cast('taitanzhinu'), hit('taitanzhinu', 0)]).sounds).toEqual([
    'rotor',
    'whirlwind',
    'huh',
  ])
  expect(arenaCommentary('s16', log).sounds).toEqual([])
})

it.each(['left', 'right'])('only plays Mamba out when the flight in the %s corner actually goes down', side => {
  const down = (pet: string) => ({ type: Event.PetDefeated, data: { pet } }) as PlayerBattleMessage
  const takeoff = cast('rejiasu', 1, side)
  const volley = [takeoff, cast('xiezuojieli', 3, 'titan'), cast('xiezuojieli', 4, 'titan')]
  expect(arenaCommentary('s17', volley).line).toContain('谁来接机')
  expect(arenaCommentary('s17', [...volley, down('titan')]).sounds).toEqual(['rotor', 'nooo'])
  const relay = (currentHp: number) =>
    ({
      type: Event.Damage,
      data: { target: side, currentHp, source: 'xiezuojieli', hpLoss: 10 },
    }) as PlayerBattleMessage
  expect(arenaCommentary('s17', [...volley, relay(1)]).sounds).toEqual(['rotor', 'nooo'])
  expect(arenaCommentary('s17', [...volley, relay(0)]).sounds).toEqual(['rotor', 'nooo', 'mayday'])
  const crash = arenaCommentary('s17', [...volley, relay(0), down(side)])
  expect(crash.sounds).toEqual(['rotor', 'nooo', 'mayday'])
  expect(crash.line).toContain('Mamba out')
  // Recoil can end the flight before the first relay.
  expect(arenaCommentary('s17', [takeoff, down(side)]).sounds).toEqual(['rotor', 'mayday'])
})

it('waits for the actual zero and ties the reflection to the observed mark', () => {
  const wrath = cast('taitanzhinu')
  expect(arenaCommentary('s17', [wrath, hit('other', 0)]).line).toBe('')
  expect(arenaCommentary('s17', [wrath, hit('taitanzhinu', 0)]).line).toContain('零点伤害')
  const mark = {
    type: Event.MarkApply,
    data: { baseMarkId: 'mark_fanshe', mark: { id: 'mark:7' } },
  } as PlayerBattleMessage
  expect(arenaCommentary('s19', [mark, hit('mark:8'), hit('mark:7', 0)]).line).toBe('')
  expect(arenaCommentary('s19', [mark, hit('mark:8'), hit('mark:7', 0)]).sounds).toEqual([])
  expect(arenaCommentary('s19', [mark, hit('mark:7')]).sounds).toEqual(['thorns'])
  expect(arenaCommentary('s19', [mark, hit('mark:7')]).line).toContain('站起来了')
})

it('uses the unanswered letter and reveals only as many characters as actually landed', () => {
  const log = [cast('guoshixinjian'), miss('guoshixinjian'), cast('huijiachifan')]
  expect(arenaCommentary('s18', log).line).toContain('头顶')
  const letter = hit('putongxinjian')
  log.push(cast('putongxinjian', 4), letter, letter)
  expect(arenaCommentary('s18', log).envelopes).toBe('贾君')
  expect(arenaCommentary('s18', [...log, letter]).envelopes).toBe('贾君鹏')
  expect(arenaCommentary('s18', [...log, letter, cast('putongxinjian', 5), letter]).sounds).toEqual([
    'inbox',
    'slurp',
    'ping',
    'ping',
    'ping',
  ])
})

it('listens for a matching third call before the vendor stops the cats', () => {
  const first = cast('tianhuo', 3)
  const cats = [cast('changmingbuzhi', 1, 'b'), cast('changmingbuzhi', 1, 'a'), first]
  expect(arenaCommentary('s20', [...cats, cast('changmingbuzhi', 3, 'b')]).sounds).toEqual([])
  expect(arenaCommentary('s20', [...cats, cast('tianhuo', 3, 'b')]).sounds).toEqual(['duet'])
  expect(arenaCommentary('s20', [cast('tianhuo', 2)]).line).toContain('体力全满')
  expect(arenaCommentary('s20', [first]).line).toBe('')
  expect(arenaCommentary('s20', [first, cast('tianhuo', 3, 'b')]).line).toContain('异口同声')
  expect(arenaCommentary('s20', [first, cast('changmingbuzhi', 3, 'b')]).line).toContain('一只喊老吴')
  expect(arenaCommentary('s20', [cast('tianhuo', 4)]).line).toContain('摊主')
})
