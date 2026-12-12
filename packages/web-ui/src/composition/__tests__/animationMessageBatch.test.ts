import { BattleMessageType, type BattleMessage, type SkillUseMessage } from '@arcadia-eternity/const'
import { firstValueFrom, of } from 'rxjs'
import { expect, it } from 'vitest'
import { collectSkillMessages, planAnimationMessages } from '../animationMessageBatch'

it.each([
  { hits: 1, source: 'skill', missed: false },
  { hits: 1, source: undefined, missed: false },
  { hits: 0, source: 'reaction', missed: true },
  { hits: undefined, source: 'skill', missed: false },
  { hits: undefined, source: 'reaction', missed: true },
])('groups mixed strikes and legacy replays ($hits landed, damage from $source)', async ({ hits, source, missed }) => {
  const start = { type: BattleMessageType.SkillUse, data: { user: 'pet', skill: 'skill' } } as SkillUseMessage
  const miss = { type: BattleMessageType.SkillMiss, data: { skill: 'skill' } } as BattleMessage
  const damage = { type: BattleMessageType.Damage, data: { source } } as BattleMessage
  const end = { type: BattleMessageType.SkillUseEnd, data: { user: 'pet', landedHitCount: hits } } as BattleMessage
  const events = source ? [miss, damage, miss] : [miss]
  const group = await firstValueFrom(collectSkillMessages(of(...events, end, start, damage), start))
  expect(group).toEqual({ messages: [start, ...events], missedEntirely: missed })
})

it('a snapshot inside a skill group preserves later damage without replaying the covered skill start', () => {
  const start = { type: 'SKILL_USE', sequenceId: 10 }
  const damage = { type: 'DAMAGE', sequenceId: 12 }
  const end = { type: 'SKILL_USE_END', sequenceId: 13 }
  expect(planAnimationMessages([start, damage, end], 11)).toEqual({ pending: [damage, end], animate: false })
})
it('fully covered groups are skipped and a new complete group still animates', () => {
  const messages = [{ sequenceId: 10 }, { sequenceId: 11 }]
  expect(planAnimationMessages(messages, 11)).toEqual({ pending: [], animate: false })
  expect(planAnimationMessages(messages, 9)).toEqual({ pending: messages, animate: true })
})
it('unsequenced messages cannot be declared covered by a snapshot', () => {
  const message: { sequenceId?: number } = {}
  expect(planAnimationMessages([message], 50)).toEqual({ pending: [message], animate: true })
})
