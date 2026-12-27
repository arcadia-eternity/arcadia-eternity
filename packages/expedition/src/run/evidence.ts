import { z } from 'zod'
import { patch } from 'jsondiffpatch'
import {
  BattleMessageType as Event,
  ELEMENT_CHART,
  hasElement,
  matchupMultiplier,
  type BattleMessage,
  type DamageOrigin,
  type BattleState,
} from '@arcadia-eternity/const'
import type { ExpeditionContent } from '../content'
import { count, id } from '../profile/eggs'
import { isWildDouble, type Member, type Run } from './state'

const record = z.strictObject({
  member: z.nanoid(),
  defeats: count,
  // Optional so a pre-trial checkpoint can resume without fabricated history.
  blood: z.literal(true).optional(),
  bombs: z.array(z.nanoid()).optional(),
  history: z.array(id).optional(),
  gains: z.record(id, count).optional(),
  peak: count.optional(),
  taken: count.optional(),
  healed: count.optional(),
  crits: count.optional(),
  knockouts: count.optional(),
  damage: count.optional(),
  largest: count.optional(),
  light: count.optional(),
  order: z.enum(['first', 'last']).optional(),
  foeTurn: count.optional(),
  rage: count.optional(),
  endMarks: z.array(id).optional(),
  initiative: z.boolean().optional(),
  flying: z.boolean().optional(),
  falls: z.array(id).optional(),
  finishes: z
    .array(
      z.strictObject({
        at: count,
        skill: id.optional(),
        self: z.array(id),
        foe: z.array(id),
        flags: z.array(id),
      }),
    )
    .optional(),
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
export function observeEvidence(run: Run, content?: ExpeditionContent, lineup?: readonly Member[]) {
  const ailments = new Set(
    content?.index.marks.filter(m => m.tags?.some(t => t === 'status' || t === 'exceptional')).map(m => m.id),
  )
  if (run.phase.kind !== 'battle') throw Error('No encounter')
  const rows: BattleEvidence = structuredClone(run.phase.evidence ?? [])
  const foes = new Set(run.phase.encounter.enemies.map(m => m.id))
  const opponents = run.phase.encounter.enemies
  const pending = new Map<string, { origin: DamageOrigin; crit: boolean; full: boolean }>()
  const findPet = (key: string) => field.players.flatMap(p => p.team ?? []).find(p => p.id === key)
  // A fusion earns one set of battle achievements, credited to its initiator.
  const participant = (key: string) => findPet(key)?.fusion?.members[0] ?? key
  const isFoe = (key: string) => foes.has(participant(key))
  const marks = (key: string): string[] =>
    findPet(key)
      ?.marks.filter(m => m.isActive && m.stack > 0)
      .map(m => m.baseId) ?? []
  const raised = (ids: string[]) => ids.some(id => /^stat_stage_.*_up$/.test(id))
  const lowered = (ids: string[]) => ids.some(id => /^stat_stage_.*_down$/.test(id))
  // showAll subscribers receive a full first delta, including after a runtime restore.
  // Weather is global. Participant marks and rage follow the player projection.
  const field: Pick<BattleState, 'marks' | 'players'> = { marks: [], players: [] }
  function member(key: string) {
    key = participant(key)
    const known = rows.find(r => r.member === key)
    if (known) return known
    if (!run.team.some(m => m.id === key)) return
    const row: BattleEvidence[number] = { member: key, defeats: 0, direct: [], indirect: 0, shieldDamage: 0, moves: [] }
    rows.push(row)
    return row
  }
  const count = isWildDouble(run.phase.encounter) ? 2 : 1
  const starters = lineup ?? run.team.filter(m => m.hp > 0).slice(0, count)
  for (const starter of starters) member(starter.id)
  function observe(message: BattleMessage) {
    const delta = message.stateDelta
    if (delta && 'marks' in delta) patch(field, { marks: delta.marks })
    if (delta && 'players' in delta) patch(field, { players: delta.players })
    const side = field.players.find(p => run.team.some(m => m.id === participant(p.activePet)))
    const foe = field.players.find(p => isFoe(p.activePet))
    const deployed = side?.activePets ?? (side ? [{ id: side.activePet, rage: side.rage }] : [])
    if (
      foe &&
      (foe.activePets ?? [{ id: foe.activePet }]).some(p => {
        const target = findPet(p.id)
        return target && hasElement(target, 'Flying')
      })
    ) {
      for (const pet of deployed) {
        const row = member(pet.id)
        if (row) row.flying = true
      }
    }
    switch (message.type) {
      case Event.MarkApply: {
        const { target, baseMarkId, mark } = message.data
        if (baseMarkId === 'mark_jishengzhadan' && mark.isActive && isFoe(target)) {
          const actor = rows.find(r => mark.appliedBy?.petId && r.member === participant(mark.appliedBy.petId))
          if (actor && mark.appliedBy?.skillId === 'skill_jishengzhadan' && !actor.bombs?.includes(participant(target)))
            (actor.bombs ??= []).push(participant(target))
        }
        if (!['mark_benghuai', 'mark_linghunchuqiao', 'mark_hunmi'].includes(baseMarkId) || !mark.isActive) break
        const row = rows.find(r => r.member === participant(target))
        if (row) {
          const gains = (row.gains ??= {})
          gains[baseMarkId] = (gains[baseMarkId] ?? 0) + 1
        }
        break
      }
      case Event.BattleEnd:
        for (const row of rows) {
          row.lastTurn = message.turn ?? 0
          const current = side?.team?.find(p => p.fusion?.members[0] === row.member)
          row.endMarks = marks(current?.id ?? row.member)
          const pet = deployed.find(p => participant(p.id) === row.member)
          if (pet) row.rage = pet.rage
        }
        break
      case Event.PetSwitch: {
        const row = member(message.data.toPet)
        if (row) row.switchedIn = (row.switchedIn ?? 0) + 1
        break
      }
      case Event.SkillUse: {
        if (isFoe(message.data.user) && side) {
          for (const pet of deployed) {
            const active = member(pet.id)
            if (active) active.foeTurn = message.turn
          }
        }
        const row = member(message.data.user)
        if (row) {
          const skill = message.data.baseSkill
          ;(row.history ??= []).push(skill)
          row.order = message.turn !== undefined && row.foeTurn === message.turn ? 'last' : 'first'
          row.initiative ??= message.turn === 1 && row.order === 'first'
          if (!row.moves.includes(skill)) row.moves.push(skill)
          const casts = (row.casts ??= {})
          casts[skill] = (casts[skill] ?? 0) + 1
        }
        break
      }
      case Event.Heal: {
        const row = rows.find(r => r.member === participant(message.data.target))
        if (row && message.data.actualAmount) row.healed = (row.healed ?? 0) + message.data.actualAmount
        break
      }
      case Event.Damage: {
        const { result, target } = message.data
        if (!result) break
        const amount = Math.max(0, result.hpBefore - result.hpAfter)
        const recipient = rows.find(r => r.member === participant(target))
        if (recipient) recipient.taken = (recipient.taken ?? 0) + amount
        const owner = result.origin.petId
        if (
          owner === target &&
          result.origin.effectId === 'effect_skill_reduce_self_hp_1_6' &&
          result.hpBefore > 1 &&
          result.hpAfter === 1
        ) {
          const actor = rows.find(r => r.member === participant(target))
          if (actor?.moves.includes('skill_shixue')) actor.blood = true
        }
        if (isFoe(target)) {
          const source = owner && member(owner)
          if (source) {
            source.peak = Math.max(source.peak ?? 0, amount)
            if (message.data.isCrit) source.crits = (source.crits ?? 0) + 1
            source.shieldDamage += result.shieldAbsorbed
            source.damage = (source.damage ?? 0) + amount
          }
        } else if (owner && isFoe(owner) && result.origin.trigger === 'skill' && amount) {
          const row = rows.find(r => r.member === participant(target))
          if (row) {
            row.largest = Math.max(row.largest ?? 0, amount)
            if (amount < 50) row.light = (row.light ?? 0) + 1
          }
        }
        if (result.hpBefore > 0 && result.hpAfter === 0)
          pending.set(target, {
            origin: result.origin,
            crit: message.data.isCrit,
            full: result.hpBefore === findPet(target)?.maxHp,
          })
        else pending.delete(target)
        break
      }
      case Event.PetRevive:
        pending.delete(message.data.pet)
        break
      case Event.PetDefeated: {
        const { pet, killer } = message.data
        const blow = pending.get(pet)
        const cause = blow?.origin
        pending.delete(pet)
        if (!isFoe(pet)) {
          const victim = rows.find(r => r.member === participant(pet))
          if (victim) victim.knockouts = (victim.knockouts ?? 0) + 1
          if (victim && killer && isFoe(killer)) {
            const falls = (victim.falls ??= [])
            falls.push('lost')
            if (raised(marks(killer))) falls.push('boostLoss')
            if ((findPet(killer)?.currentHp ?? Infinity) < 75) falls.push('weakLoss')
            if (blow?.full && cause?.petId === killer && cause.trigger === 'skill') falls.push('oneShotLoss')
          }
          break
        }
        for (const fact of rows) delete fact.finisher
        const row = killer && member(killer)
        if (!row) break
        row.defeats++
        const attacker = findPet(killer)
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
        const self = marks(killer),
          target = marks(pet)
        const flags: string[] = []
        const enemy = opponents.find(e => e.id === participant(pet))
        if (enemy) flags.push(enemy.gender, enemy.species)
        const defending = findPet(pet)
        if (defending && hasElement(defending, 'Fire')) flags.push('Fire')
        if (attacker && defending && matchupMultiplier(ELEMENT_CHART, attacker.element, defending) < 1)
          flags.push('resisted')
        if (lowered(target)) flags.push('foeDown')
        if (row.bombs?.includes(participant(pet))) flags.push('bomb')
        if (raised(target)) flags.push('foeUp')
        if (raised(self)) flags.push('up')
        if (target.includes('stat_stage_spe_down')) flags.push('slow')
        if (self.includes('stat_stage_spd_down')) flags.push('spdDown')
        if (['atk', 'spa'].some(s => target.includes('stat_stage_' + s + '_up'))) flags.push('attackUp')
        if (['def', 'spd'].every(s => target.includes('stat_stage_' + s + '_up'))) flags.push('defenseUp')
        if (
          self.some(
            id =>
              ailments.has(id) ||
              /^mark_(haipa|mabi|hunmi|shihua|bingdong|hunluan|shaoshang|dongshang|zhongdu|liuxie|xuanyun|shuimian|meihuo)$/.test(
                id,
              ),
          )
        )
          flags.push('ailment')
        if (attacker && attacker.maxHp > 0) {
          if (attacker.currentHp * 4 >= attacker.maxHp * 3) flags.push('healthy')
          if (attacker.currentHp * 8 > attacker.maxHp * 7) flags.push('almostFull')
          if (attacker.currentHp * 8 < attacker.maxHp) flags.push('low')
          for (const mark of attacker.marks.filter(m => m.isActive)) {
            if (mark.stack >= 6 && mark.baseId === 'stat_stage_spe_up') flags.push('maxSpeed')
            if (mark.stack >= 6 && mark.baseId === 'stat_stage_atk_up') flags.push('maxAtk')
            if (mark.baseId === 'mark_kongqichuliang') {
              if (mark.stack > 99) flags.push('airHigh')
              if (mark.stack < 19) flags.push('airLow')
            }
          }
        }
        if (
          findPet(pet)?.marks.some(
            m =>
              m.isActive &&
              m.baseId === 'mark_haipa' &&
              m.appliedBy?.petId === killer &&
              m.appliedBy.skillId === 'skill_emengxiji',
          )
        )
          flags.push('nightmare')
        if (skill && blow?.crit) flags.push('crit')
        if (skill && blow?.full) flags.push('oneShot')
        if (skill && row.order) flags.push(row.order)
        if (message.turn === 1) flags.push('opening')
        if (message.turn && message.turn <= 3) flags.push('fast')
        if (row.switchedIn) flags.push('switch')
        if ((row.largest ?? 0) > 100) flags.push('hard')
        if ((row.largest ?? 0) > 150) flags.push('heavy')
        if ((row.light ?? 0) >= 5) flags.push('light')
        if (row.gains?.mark_hunmi) flags.push('stunned')
        ;(row.finishes ??= []).push({ at: row.history?.length ?? 0, self, foe: target, flags, ...(skill && { skill }) })
        if (activeWeather) (row.weatherDefeats ??= []).push({ mark: activeWeather.baseId, ...(skill && { skill }) })
        if (message.turn === 1) row.openingDefeat = true
        ;(row.defeated ??= []).push(participant(pet))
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
