import { BattleMessageType as Event, type BattleMessage } from '@arcadia-eternity/const'
import { internalPetMarks, standardGems, standardPartnerGems } from '@arcadia-eternity/expedition'

const hidden = new Set(internalPetMarks)
interface Source {
  skill?: string
  effect?: string
}
export interface Feedback {
  from: string
  result: string
  amount?: number
}
interface Labels {
  skill: (id: string) => string
  mark: (id: string) => string
  instance: (id: string) => string | undefined
}
// The shared timeline commits events in presentation order. EffectApply is an
// anchor, not evidence. A child with a resolved delta is required for a cue.
export function battleFeedback(labels: Labels, marks: readonly unknown[] = []) {
  const names = new Map(
    [...standardGems(marks, labels.mark), ...standardPartnerGems].flatMap(gem =>
      Object.keys(gem.effects ?? {}).map(key => [key, gem.name] as const),
    ),
  )
  const anchors = new Map<number, Source>()
  function mark(id: string) {
    if (hidden.has(id) || id.startsWith('expedition/')) return
    const text = labels.mark(id)
    if (text && text !== id) return text
  }
  function record(msg: BattleMessage, source: Source) {
    if (msg.sequenceId !== undefined) anchors.set(msg.sequenceId, source)
  }
  return (msg: BattleMessage): Feedback | undefined => {
    if (msg.type === Event.TurnStart) anchors.clear()
    const source = msg.parentSequenceId !== undefined ? anchors.get(msg.parentSequenceId) : undefined
    if (msg.type === Event.EffectApply) {
      const holder = labels.instance(msg.data.source)
      const effect = names.get(msg.data.effect) ?? (holder && mark(holder))
      record(msg, { skill: source?.skill, effect })
      return
    }
    if (msg.type === Event.SkillUse) {
      const label = labels.skill(msg.data.baseSkill)
      record(msg, { skill: label })
      if (source?.effect && label !== msg.data.baseSkill) return { from: source.effect, result: label }
      return
    }
    if (msg.type === Event.MarkApply) {
      const name = mark(msg.data.baseMarkId)
      record(msg, { skill: source?.skill, effect: name })
      if (!name || !msg.data.mark.isActive) return
      const from = source?.effect ?? source?.skill
      if (from && from !== name) return { from, result: name }
    }
    const from = source?.effect
    if (!from) return
    if (msg.type === Event.RageChange && msg.data.reason === 'effect') {
      const amount = msg.data.after - msg.data.before
      if (amount) return { from, result: '怒气', amount }
    }
    if (msg.type === Event.Heal && msg.data.actualAmount) return { from, result: '体力', amount: msg.data.actualAmount }
    if (msg.type === Event.Damage && msg.data.hpLoss) return { from, result: '伤害', amount: msg.data.hpLoss }
    if (msg.type === Event.MarkDestroy && msg.data.reason === 'depleted') {
      const name = mark(msg.data.baseMarkId)
      if (name) return { from, result: '消耗' + name }
    }
  }
}

export function combineFeedback(rows: Feedback[], cue: Feedback) {
  const found = rows.find(
    row =>
      row.from === cue.from && row.result === cue.result && (row.amount === undefined) === (cue.amount === undefined),
  )
  if (!found) return [...rows, cue].slice(-3)
  if (cue.amount === undefined) return rows
  return rows.map(row => (row === found ? { ...row, amount: (row.amount ?? 0) + (cue.amount ?? 0) } : row))
}
