import { z } from 'zod'
import { patch } from 'jsondiffpatch'
import {
  BattleMessageType as Event,
  type BattleMessage,
  type DamageOrigin,
  type BattleState,
} from '@arcadia-eternity/const'
import { count, id } from '../profile/eggs'
import { openingMember, type Run } from './state'

const record = z.strictObject({
  member: z.nanoid(),
  defeats: count,
  defeated: z.array(z.nanoid()).optional(),
  lowHpDefeats: z.partialRecord(z.enum(['4', '8']), count).optional(),
  fullHpDefeats: count.optional(),
  loweredDefeats: count.optional(),
  maxAttackDefeats: count.optional(),
  comboDefeats: count.optional(),
  lastTurn: count.optional(),
  weatherDefeats: z.array(z.strictObject({ mark: id, skill: id.optional() })).optional(),
  switchedIn: count.optional(),
  openingDefeat: z.literal(true).optional(),
  casts: z.record(id, count).optional(),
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
// Debits are read from host-owned marks once at settlement. Never accept a
// second, mutable copy of these values from a saved battle checkpoint.
export type BattleEvidence = (z.infer<typeof record> & { spent?: Record<string, number> })[]

// Only resolved engine events are counted. A hit reaching zero HP is not proof of a defeat.
export function observeEvidence(run: Run) {
  if (run.phase.kind !== 'battle') throw Error('No encounter')
  const rows: BattleEvidence = structuredClone(run.phase.evidence ?? [])
  const foes = new Set(run.phase.encounter.enemies.map(m => m.id))
  const pending = new Map<string, DamageOrigin>()
  // showAll subscribers receive a full first delta, including after a runtime restore.
  // Track only global marks. Per-pet and per-player marks have their own state paths.
  const field: Pick<BattleState, 'marks' | 'players'> = { marks: [], players: [] }
  function member(key: string) {
    const known = rows.find(r => r.member === key)
    if (known) return known
    if (!run.team.some(m => m.id === key)) return
    const row: BattleEvidence[number] = { member: key, defeats: 0, direct: [], indirect: 0, shieldDamage: 0, moves: [] }
    rows.push(row)
    return row
  }
  const lead = openingMember(run)
  if (lead) member(lead.id)
  function observe(message: BattleMessage) {
    const delta = message.stateDelta
    if (delta && 'marks' in delta) patch(field, { marks: delta.marks })
    if (delta && 'players' in delta) patch(field, { players: delta.players })
    switch (message.type) {
      case Event.BattleEnd:
        for (const row of rows) row.lastTurn = message.turn ?? 0
        break
      case Event.PetSwitch: {
        const row = member(message.data.toPet)
        if (row) row.switchedIn = (row.switchedIn ?? 0) + 1
        break
      }
      case Event.SkillUse: {
        const row = member(message.data.user)
        if (row) {
          const skill = message.data.baseSkill
          if (!row.moves.includes(skill)) row.moves.push(skill)
          const casts = (row.casts ??= {})
          casts[skill] = (casts[skill] ?? 0) + 1
        }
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
        const attacker = field.players.flatMap(player => player.team ?? []).find(pet => pet.id === killer)
        if (attacker && attacker.maxHp > 0) {
          for (const n of [4, 8] as const) {
            if (attacker.currentHp * n < attacker.maxHp) {
              const counts = (row.lowHpDefeats ??= {})
              counts[n] = (counts[n] ?? 0) + 1
            }
          }
          if (attacker.currentHp === attacker.maxHp) row.fullHpDefeats = (row.fullHpDefeats ?? 0) + 1
          const active = attacker.marks.filter(mark => mark.isActive && mark.stack > 0)
          if (active.some(mark => /^stat_stage_.*_down$/.test(mark.baseId)))
            row.loweredDefeats = (row.loweredDefeats ?? 0) + 1
          if (
            ['atk', 'spa'].every(stat =>
              active.some(mark => mark.baseId === 'stat_stage_' + stat + '_up' && mark.stack >= 6),
            )
          )
            row.maxAttackDefeats = (row.maxAttackDefeats ?? 0) + 1
        }
        if (['skill_pofangchongzhuang', 'skill_manlichongzhuang'].every(skill => row.moves.includes(skill)))
          row.comboDefeats = (row.comboDefeats ?? 0) + 1
        const activeWeather = field.marks.find(mark => mark.isActive && mark.config.mutexGroup === 'weather')
        const skill = cause?.petId === killer && cause.trigger === 'skill' ? cause.skillId : undefined
        if (activeWeather) (row.weatherDefeats ??= []).push({ mark: activeWeather.baseId, ...(skill && { skill }) })
        if (message.turn === 1) row.openingDefeat = true
        ;(row.defeated ??= []).push(pet)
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
