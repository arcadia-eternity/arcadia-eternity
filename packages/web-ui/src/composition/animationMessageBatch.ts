import {
  BattleMessageType,
  DamageType,
  type BattleMessage,
  type petId,
  type SkillUseMessage,
  type speciesId,
} from '@arcadia-eternity/const'
import { map, startWith, takeWhile, toArray, type Observable } from 'rxjs'

export function collectSkillMessages(stream: Observable<BattleMessage>, start: SkillUseMessage) {
  return stream.pipe(
    // A counter can start and finish before the outer SkillUseEnd. Close this
    // batch at its start so the timeline subscribes before the counter ends.
    takeWhile(message => message.type !== BattleMessageType.SkillUse),
    startWith(start),
    takeWhile(message => message.type !== BattleMessageType.SkillUseEnd || message.data.user !== start.data.user, true),
    toArray(),
    map(messages => {
      const end = messages.at(-1)
      let landedHitCount
      if (end?.type === BattleMessageType.SkillUseEnd && end.data.user === start.data.user) {
        landedHitCount = end.data.landedHitCount
        messages.pop()
      }
      const missedEntirely =
        messages.some(msg => msg.type === BattleMessageType.SkillMiss && msg.data.skill === start.data.skill) &&
        (landedHitCount !== undefined
          ? landedHitCount === 0
          : !messages.some(
              msg =>
                (msg.type === BattleMessageType.Damage || msg.type === BattleMessageType.DamageFail) &&
                msg.data.source === start.data.skill,
            ))
      return { messages, missedEntirely }
    }),
  )
}

// Replacement can end a temporary form and start another in the same cast.
// There is only one handoff per sprite, to its final form.
export function planPetTransformations(messages: readonly BattleMessage[]) {
  const forms = new Map<petId, speciesId>()
  for (const { type, data } of messages) {
    if (type !== BattleMessageType.Transform && type !== BattleMessageType.TransformEnd) continue
    if (data.targetType === 'pet') forms.set(data.target as petId, data.toBase as speciesId)
  }
  return forms
}

export function planSkillReactions(messages: readonly BattleMessage[], missedEntirely: boolean) {
  const reactions = new Map<petId, BattleMessage>()
  for (const message of messages) {
    if (message.type === BattleMessageType.SkillMiss) {
      if (missedEntirely && !reactions.has(message.data.target)) reactions.set(message.data.target, message)
      continue
    }
    if (message.type !== BattleMessageType.Damage && message.type !== BattleMessageType.DamageFail) continue
    if (message.type === BattleMessageType.DamageFail && message.data.reason === 'target-defeated') continue
    const { target } = message.data
    const previous = reactions.get(target)
    if (previous) {
      if (message.type !== BattleMessageType.Damage || message.data.damage === 0) continue
      if (previous.type === BattleMessageType.Damage && previous.data.damage > 0) {
        if (previous.data.damageType !== DamageType.Effect || message.data.damageType === DamageType.Effect) continue
      }
    }
    reactions.set(target, message)
  }
  return new Set(reactions.values())
}

export type StrikeCue = { offsetMs: number; holdMs: number; finisher: boolean }

export function planSkillStrikes(messages: readonly BattleMessage[], skill: SkillUseMessage['data']['skill']) {
  const strikes = messages.filter(message => {
    switch (message.type) {
      case BattleMessageType.SkillMiss:
        return message.data.skill === skill
      case BattleMessageType.Damage:
        return message.data.source === skill && message.data.damageType !== DamageType.Effect
      case BattleMessageType.DamageFail:
        return message.data.source === skill && message.data.reason !== 'target-defeated'
      default:
        return false
    }
  })
  const cues = new Map<BattleMessage, StrikeCue>()
  if (strikes.length < 2) return cues

  let finisher: StrikeCue | undefined
  let elapsed = 0
  for (const message of strikes) {
    const hit = message.type === BattleMessageType.Damage && message.data.damage > 0
    const holdMs = hit && message.data.isCrit ? 50 : 0
    const cue = { offsetMs: elapsed, holdMs, finisher: false }
    if (hit) finisher = cue
    cues.set(message, cue)
    elapsed += 100 + holdMs
  }
  if (finisher) finisher.finisher = true
  const scale = Math.min(1, 800 / (elapsed - 100))
  for (const cue of cues.values()) {
    cue.offsetMs *= scale
    cue.holdMs *= scale
  }
  return cues
}

/** A snapshot may cover only the prefix of a skill group, not its later damage. */
export function planAnimationMessages<T extends { sequenceId?: number }>(messages: T[], snapshotSequence: number) {
  const pending = messages.filter(message => message.sequenceId === undefined || message.sequenceId > snapshotSequence)
  return { pending, animate: pending.length > 0 && pending[0] === messages[0] }
}
