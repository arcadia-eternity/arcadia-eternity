import { BattleMessageType, DamageType, type BattleMessage, type SkillUseMessage } from '@arcadia-eternity/const'
import { concatMap, firstValueFrom, of, Subject } from 'rxjs'
import { expect, it } from 'vitest'
import {
  collectSkillMessages,
  planAnimationMessages,
  planPetTransformations,
  planSkillReactions,
  planSkillStrikes,
} from '../animationMessageBatch'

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

it('cues each cast once and reacts to the first damaging strike even when surrounded by misses', async () => {
  const start = { type: BattleMessageType.SkillUse, data: { user: 'pet', skill: 'skill' } } as SkillUseMessage
  const miss = { type: BattleMessageType.SkillMiss, data: { skill: 'skill', target: 'foe' } } as BattleMessage
  const hit = {
    type: BattleMessageType.Damage,
    data: { source: 'skill', target: 'foe', damage: 10, damageType: DamageType.Physical, isCrit: false },
  } as const
  const crit = { ...hit, data: { ...hit.data, isCrit: true } } as BattleMessage
  const blocked = { type: BattleMessageType.DamageFail, data: { source: 'skill', target: 'foe' } } as BattleMessage
  const end = { type: BattleMessageType.SkillUseEnd, data: { user: 'pet', landedHitCount: 3 } } as BattleMessage
  const events = [miss, blocked, hit as BattleMessage, miss, crit, miss]
  const group = await firstValueFrom(collectSkillMessages(of(...events, end), start))
  expect(group.missedEntirely).toBe(false)
  expect(group.messages).toEqual([start, ...events])
  expect([...planSkillReactions(group.messages, group.missedEntirely)]).toEqual([hit])
  expect([...planSkillReactions([start, crit, hit as BattleMessage], false)]).toEqual([crit])
})

it('dodges once for a fully missed cast and never dodges a partial miss with deferred damage', async () => {
  const start = { type: BattleMessageType.SkillUse, data: { user: 'pet', skill: 'skill' } } as SkillUseMessage
  const miss = { type: BattleMessageType.SkillMiss, data: { skill: 'skill', target: 'foe' } } as BattleMessage
  const end = { type: BattleMessageType.SkillUseEnd, data: { user: 'pet', landedHitCount: 0 } } as BattleMessage
  const group = await firstValueFrom(collectSkillMessages(of(miss, { ...miss }, end), start))
  expect(group.missedEntirely).toBe(true)
  expect([...planSkillReactions(group.messages, group.missedEntirely)]).toEqual([miss])
  expect(planSkillReactions([start, miss], false).size).toBe(0)
})

it('keeps separate target reactions and lets direct damage take priority over incidental damage', () => {
  const effect = {
    type: BattleMessageType.Damage,
    data: { source: 'mark', target: 'foe', damage: 5, damageType: DamageType.Effect },
  } as BattleMessage
  const hit = {
    type: BattleMessageType.Damage,
    data: { source: 'skill', target: 'foe', damage: 20, damageType: DamageType.Special },
  } as BattleMessage
  const reflected = {
    type: BattleMessageType.Damage,
    data: { source: 'mark', target: 'pet', damage: 4, damageType: DamageType.Effect },
  } as BattleMessage
  const reactions = planSkillReactions([effect, hit, reflected, { ...hit }, { ...reflected }], false)
  expect([...reactions]).toEqual([hit, reflected])
})

it('paces direct strikes at 100 ms, preserves critical recoil and finishes before a trailing miss', () => {
  const skill = 'skill' as SkillUseMessage['data']['skill']
  const damage = { source: skill, target: 'foe', damage: 10, damageType: DamageType.Physical }
  const hit = { type: BattleMessageType.Damage, data: damage } as BattleMessage
  const crit = { type: BattleMessageType.Damage, data: { ...damage, isCrit: true } } as BattleMessage
  const miss = { type: BattleMessageType.SkillMiss, data: { skill, target: 'foe' } } as BattleMessage
  const fixed = { type: BattleMessageType.Damage, data: { ...damage, damageType: DamageType.Effect } } as BattleMessage
  const reflected = { type: BattleMessageType.Damage, data: { ...damage, source: 'mark' } } as BattleMessage
  const last = { ...miss }
  const cues = planSkillStrikes([miss, crit, fixed, reflected, hit, last], skill)
  expect([...cues]).toEqual([
    [miss, { offsetMs: 0, holdMs: 0, finisher: false }],
    [crit, { offsetMs: 100, holdMs: 50, finisher: false }],
    [hit, { offsetMs: 200, holdMs: 0, finisher: true }],
    [last, { offsetMs: 300, holdMs: 0, finisher: false }],
  ])
  expect(planSkillStrikes([hit, fixed, reflected], skill).size).toBe(0)
  const long = Array.from({ length: 20 }, () => ({ ...crit }))
  const longCues = [...planSkillStrikes(long, skill).values()]
  expect(longCues).toHaveLength(20)
  const final = longCues.at(-1)!
  expect(final.offsetMs).toBe(1900)
  expect(final.holdMs).toBe(50)
  expect(final.finisher).toBe(true)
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

it('releases the next turn after a blood shield counter finishes inside the attacking skill', () => {
  const stream = new Subject<BattleMessage>()
  const batches: BattleMessage[][] = []
  const subscription = stream
    .pipe(
      concatMap(msg =>
        msg.type === BattleMessageType.SkillUse ? collectSkillMessages(stream, msg) : of({ messages: [msg] }),
      ),
    )
    .subscribe(batch => batches.push(batch.messages))
  const attack = { type: BattleMessageType.SkillUse, data: { user: 'loulan', skill: 'huoliezuan' } } as BattleMessage
  const counter = { type: BattleMessageType.SkillUse, data: { user: 'mai', skill: 'xuemaipenzhang' } } as BattleMessage
  const blocked = { type: BattleMessageType.Damage, data: { damage: 0 } } as BattleMessage
  const hit = { type: BattleMessageType.Damage, data: { damage: 82 } } as BattleMessage
  const end = (user: string) =>
    ({ type: BattleMessageType.SkillUseEnd, data: { user, landedHitCount: 1 } }) as BattleMessage
  const next = { type: BattleMessageType.TurnAction } as BattleMessage
  for (const msg of [attack, blocked, counter, hit, end('mai'), end('loulan'), next]) stream.next(msg)
  subscription.unsubscribe()
  expect(batches.at(-1)).toEqual([next])
  expect(batches.filter(group => group[0].type === BattleMessageType.SkillUse)).toEqual([
    [attack, blocked],
    [counter, hit],
  ])
})

it('uses explicit pet messages for independent transformations, reversals and replacements in a cast', () => {
  function change(type: BattleMessageType, target: string, toBase: string, targetType = 'pet') {
    return { type, data: { target, targetType, toBase } } as BattleMessage
  }
  const revert = change(BattleMessageType.TransformEnd, 'a', 'normal')
  const evolve = change(BattleMessageType.Transform, 'a', 'adult')
  expect([...planPetTransformations([revert])]).toEqual([['a', 'normal']])
  expect([...planPetTransformations([evolve])]).toEqual([['a', 'adult']])
  expect([
    ...planPetTransformations([
      revert,
      evolve,
      change(BattleMessageType.Transform, 'b', 'other'),
      change(BattleMessageType.TransformEnd, 'a', 'x', 'mark'),
      change(BattleMessageType.Transform, 'b', 'y', 'skill'),
    ]),
  ]).toEqual([
    ['a', 'adult'],
    ['b', 'other'],
  ])
})
