import { BattleMessageType, type BattleMessage, type SkillUseMessage } from '@arcadia-eternity/const'
import { map, startWith, takeWhile, toArray, type Observable } from 'rxjs'

export function collectSkillMessages(stream: Observable<BattleMessage>, start: SkillUseMessage) {
  return stream.pipe(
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

/** A snapshot may cover only the prefix of a skill group, not its later damage. */
export function planAnimationMessages<T extends { sequenceId?: number }>(messages: T[], snapshotSequence: number) {
  const pending = messages.filter(message => message.sequenceId === undefined || message.sequenceId > snapshotSequence)
  return { pending, animate: pending.length > 0 && pending[0] === messages[0] }
}
