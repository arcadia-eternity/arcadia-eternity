import {
  BattleHistory,
  BattleMessageType as Message,
  freezeBattleMessage,
  isHistoryMessageType,
  publicBattleMessage,
  type BattleMessage,
  type HistoryFilter,
  type HistoryMessage,
  type HistoryMessageType,
} from '@arcadia-eternity/const'
import { z } from 'zod'
import type { Battle } from './battle'
import type { Context } from './context'

export type EngineMessage = HistoryMessage<HistoryMessageType, 'engine'>
export type HistoryOptions = boolean | { readonly capacity: number }

const capacity = z.int().min(1).max(16384)
const index = z.int().nonnegative()
const snapshot = z.strictObject({
  capacity,
  latestSequenceId: z.int().min(-1),
  droppedThrough: z.int().min(-1),
  contiguous: z.boolean(),
  messages: z
    .array(
      z.strictObject({
        turn: index,
        battleId: z.string(),
        sequenceId: index,
        parentSequenceId: index.optional(),
        type: z.enum(Message).refine(isHistoryMessageType),
        data: z.record(z.string(), z.json()),
      }),
    )
    .max(16384),
})

const histories = new WeakMap<Battle, EngineHistory>()

export function historyOf(battle: Battle) {
  return histories.get(battle)
}

export function enableHistory(battle: Battle, options: HistoryOptions) {
  const validated = z.union([z.boolean(), z.strictObject({ capacity })]).parse(options)
  if (!validated || histories.has(battle)) return
  histories.set(battle, new EngineHistory(validated === true ? undefined : validated.capacity, 'engine'))
}

export function restoreHistory(battle: Battle, serialized: unknown) {
  if (typeof serialized !== 'string') throw new Error('Invalid battle history snapshot')
  const saved = snapshot.parse(JSON.parse(serialized))
  const history = new EngineHistory(saved.capacity, 'engine')
  history.restore(battle, saved)
  histories.set(battle, history)
}

export function parentSequence(battle: Battle, context: Context | undefined, type: Message, sequence: number) {
  const anchors = battle.phaseManager.messageAnchors
  let parentSequenceId: number | undefined
  for (let current = context; current; current = current.parent ?? undefined) {
    parentSequenceId = anchors.get(current)
    if (parentSequenceId !== undefined) break
    if ('triggeredBy' in current && current.triggeredBy) {
      parentSequenceId = anchors.get(current.triggeredBy as Context)
      if (parentSequenceId !== undefined) break
    }
  }
  if (
    context &&
    context !== battle &&
    (type === Message.TurnStart ||
      type === Message.SkillUse ||
      type === Message.PetSwitch ||
      type === Message.EffectApply ||
      type === Message.Damage ||
      type === Message.DamageFail ||
      type === Message.PetDefeated ||
      type === Message.MarkApply)
  )
    anchors.set(context, sequence)
  return parentSequenceId
}

class EngineHistory extends BattleHistory<'engine'> {
  readPublic(filter?: HistoryFilter) {
    return this.readPage(
      filter,
      message => freezeBattleMessage(publicBattleMessage(message as BattleMessage)) as HistoryMessage,
    )
  }
  serialize() {
    return JSON.stringify({
      capacity: this.capacity,
      latestSequenceId: this.latestSequenceId,
      droppedThrough: this.droppedThrough,
      contiguous: this.contiguous,
      messages: [...this.messages.values()],
    })
  }
  restore(battle: Battle, saved: z.output<typeof snapshot>) {
    if (saved.messages.length > this.capacity) throw new Error('Invalid battle history capacity')
    if (saved.latestSequenceId >= 0 && saved.latestSequenceId + 1 !== Reflect.get(battle, 'sequenceId'))
      throw new Error('Invalid battle history sequence')
    this.battleId = battle.id
    this.turn = battle.currentTurn
    this.contiguous = saved.contiguous
    this.latestSequenceId = saved.latestSequenceId
    this.droppedThrough = saved.droppedThrough
    let previous = this.droppedThrough
    for (const message of saved.messages) {
      if (
        message.battleId !== battle.id ||
        message.turn > this.turn ||
        message.sequenceId <= previous ||
        message.sequenceId > this.latestSequenceId ||
        (message.parentSequenceId !== undefined && message.parentSequenceId >= message.sequenceId)
      )
        throw new Error('Invalid battle history reference')
      previous = message.sequenceId
      this.messages.set(message.sequenceId, freezeBattleMessage(message as EngineMessage))
    }
  }
}
