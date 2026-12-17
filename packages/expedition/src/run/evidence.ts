import { z } from 'zod'
import { BattleMessageType as Event, type BattleMessage, type DamageOrigin } from '@arcadia-eternity/const'
import { count, id } from '../profile/eggs'
import type { Run } from './state'

const record = z.strictObject({
  member: z.nanoid(),
  defeats: count,
  direct: z.array(id),
  finisher: id.optional(),
  effects: z.array(id).optional(),
  indirect: count,
  shieldDamage: count,
  moves: z.array(id),
})
export const evidence = z
  .array(record)
  .max(6)
  .refine(rows => new Set(rows.map(r => r.member)).size === rows.length)
export type BattleEvidence = z.infer<typeof evidence>

// Only resolved engine events are counted. A hit reaching zero HP is not proof of a defeat.
export function observeEvidence(run: Run) {
  if (run.phase.kind !== 'battle') throw Error('No encounter')
  const rows = structuredClone(run.phase.evidence ?? [])
  const foes = new Set(run.phase.encounter.enemies.map(m => m.id))
  const pending = new Map<string, DamageOrigin>()
  function member(key: string) {
    const known = rows.find(r => r.member === key)
    if (known) return known
    if (!run.team.some(m => m.id === key)) return
    const row: BattleEvidence[number] = { member: key, defeats: 0, direct: [], indirect: 0, shieldDamage: 0, moves: [] }
    rows.push(row)
    return row
  }
  member(run.lead)
  function observe(message: BattleMessage) {
    switch (message.type) {
      case Event.PetSwitch:
        member(message.data.toPet)
        break
      case Event.SkillUse: {
        const row = member(message.data.user)
        if (row && !row.moves.includes(message.data.baseSkill)) row.moves.push(message.data.baseSkill)
        break
      }
      case Event.Damage: {
        const { result, target } = message.data
        if (!result || !foes.has(target)) break
        const source = result.origin.petId && member(result.origin.petId)
        if (source) source.shieldDamage += result.shieldAbsorbed
        if (result.hpBefore > 0 && result.hpAfter === 0) pending.set(target, result.origin)
        else pending.delete(target)
        break
      }
      case Event.PetRevive:
        pending.delete(message.data.pet)
        break
      case Event.PetDefeated: {
        const { pet, killer } = message.data
        const cause = pending.get(pet)
        pending.delete(pet)
        if (!foes.has(pet)) break
        for (const fact of rows) delete fact.finisher
        const row = killer && member(killer)
        if (!row) break
        row.defeats++
        if (cause?.petId === killer) {
          if (cause.trigger === 'skill' && cause.skillId) {
            row.direct.push(cause.skillId)
            row.finisher = cause.skillId
          } else if (cause.trigger === 'effect' || cause.holderId) {
            row.indirect++
            if (cause.effectId) (row.effects ??= []).push(cause.effectId)
          }
        }
        break
      }
    }
  }
  return { observe, snapshot: () => structuredClone(rows) }
}
