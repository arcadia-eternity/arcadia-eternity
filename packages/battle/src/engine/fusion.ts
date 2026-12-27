import { z } from 'zod'
import {
  BattleMessageType,
  dualElementsSchema,
  EffectTrigger,
  maxEquippedSkills,
  type petId,
  type PlayerSelection,
} from '@arcadia-eternity/const'
import { AddMarkContext, SwitchPetContext, type EffectContext } from './context'
import type { Player } from './player'
import { Pet } from './pet'
import { StatLevelMarkInstanceImpl, type BaseMark } from './mark'
import { rearmMarkClock } from './markClock'
import { addMark } from './phase/AddMarkPhase'
import { detachMark } from './phase/RemoveMarkPhase'
import { assertMarkScope } from './markOwner'

const id = z.string().min(1).max(256)
const stat = z.int().nonnegative()
const form = z.strictObject({
  baseStats: z.strictObject({ hp: stat, atk: stat, def: stat, spa: stat, spd: stat, spe: stat }).partial().optional(),
  element: id.optional(),
  elements: dualElementsSchema.optional(),
})
export const partnerOptions = z.strictObject({
  partnerPosition: z.enum(['reserve', 'field', 'either']).optional(),
})
export const fusionGuard = partnerOptions.extend({
  action: z.enum(['both', 'actor']).optional(),
  speed: z.enum(['slower', 'actor']).optional(),
  partnerRageCost: stat.optional(),
})
export type FusionGuard = z.input<typeof fusionGuard>
export type FusionPartnerOptions = z.input<typeof partnerOptions>
export const fieldPlan = z.strictObject({
  partner: id,
  action: z.enum(['both', 'actor']),
  speed: z.enum(['slower', 'actor']),
  partnerRageCost: stat,
})
export type FieldPlan = z.output<typeof fieldPlan>
const occupied = z.strictObject({
  primary: z.union([z.literal(0), z.literal(1)]),
  rage: z.tuple([stat, stat]),
  maxRage: z.tuple([stat, stat]),
  switchOut: z.enum(['locked', 'separate']),
})
export const fusionData = form.extend({ order: z.array(id).min(2), field: occupied.optional() })
export type FusionData = z.output<typeof fusionData>
export const fixedFusionOptions = form.extend({
  skills: z
    .array(id)
    .min(1)
    .max(maxEquippedSkills)
    .refine(ids => new Set(ids).size === ids.length),
  ability: id.nullable().optional(),
  emblem: id.nullable().optional(),
  marks: z.array(id).optional(),
  maxHp: z.int().positive().optional(),
  currentHp: z.int().positive().optional(),
  rage: stat.optional(),
  switchOut: z.enum(['locked', 'separate']).optional(),
})
export const fusionOptions = fixedFusionOptions.extend({ species: id })
const recovery = z.strictObject({
  hp: z.int().nonnegative().optional(),
  rage: stat.optional(),
  marks: z.union([z.enum(['restore', 'clear']), z.array(id)]).optional(),
  stages: z.enum(['restore', 'clear']).optional(),
})
export const separationOptions = z.strictObject({
  first: recovery.optional(),
  second: recovery.optional(),
  active: z.enum(['first', 'second']).optional(),
})
export type SeparationOptions = z.input<typeof separationOptions>
export type FusionOptions = Omit<z.input<typeof fusionOptions>, 'species' | 'skills' | 'elements' | 'marks'> & {
  skills: readonly string[]
  elements?: readonly string[]
  marks?: readonly string[]
}

/** Detached values only. These also cross the community effect sandbox. */
export function fusionView(pet: Pet) {
  const joined = pet.frozenBy ? pet.owner?.battle?.petMap.get(pet.frozenBy) : undefined
  const field = joined?.fusionData?.field
  const index = joined?.fusion?.members[0] === pet.id ? 0 : 1
  return {
    id: pet.id as string,
    species: pet.species.id as string,
    level: pet.level,
    baseStats: { ...pet.baseStats },
    element: pet.element,
    elements: [...pet.elements],
    skills: pet.skills.map(s => s.baseId as string),
    ability: (pet.ability?.id as string | undefined) ?? null,
    emblem: (pet.emblem?.id as string | undefined) ?? null,
    currentHp: pet.currentHp,
    rage: field?.rage[index] ?? pet.currentRage,
    maxRage: field?.maxRage[index] ?? pet.maxRage,
    deployed: !!field || pet.isActive(),
    maxHp: pet.stat.maxHp,
    marks: pet.marks.map(mark => ({
      id: mark.baseId as string,
      stack: mark.stack,
      duration: mark.duration,
      ...(mark instanceof StatLevelMarkInstanceImpl && { stat: mark.statType, level: mark.level }),
    })),
  }
}
export type FusionView = Readonly<ReturnType<typeof fusionView>>
export type FusionBuilder = (first: FusionView, second: FusionView) => FusionOptions & { species: string }
export type SeparationBuilder = (joined: FusionView, first: FusionView, second: FusionView) => SeparationOptions
export interface FusionRequest {
  source: EffectContext<EffectTrigger>
  actor: Pet
  partner: Pet
  position: 'field' | 'reserve'
  options: z.output<typeof fusionOptions>
  species: Pet['species']
  skills: Pet['baseSkills']
  ability?: BaseMark
  emblem?: BaseMark
  marks: BaseMark[]
}
export interface SeparationRequest {
  joined: Pet
  options: SeparationOptions
}

/** Both participants must be controllable. Prefer the deployed partner for 'either'. */
export function fusionPartner(
  actor: Pet,
  partner: unknown,
  position: FusionGuard['partnerPosition'] = 'reserve',
  reserved?: string,
): Pet | undefined {
  const owner = actor.owner
  if (
    !owner?.battle?.fusion ||
    !actor.isAlive ||
    actor.currentHp <= 0 ||
    actor.fusion ||
    actor === owner.doubles?.ally ||
    !owner.team.includes(actor) ||
    actor.species !== actor.originalSpecies
  )
    return
  if (typeof partner !== 'string' || !partner) return
  const field = owner.doubles?.slots
  const eligible = (pet: Pet) =>
    pet.id !== reserved &&
    pet !== actor &&
    pet.isAlive &&
    pet.currentHp > 0 &&
    !pet.fusion &&
    pet !== owner.doubles?.ally &&
    pet.species === pet.originalSpecies &&
    pet.species.id === partner
  if (position !== 'reserve' && field?.includes(actor)) {
    const partnerOnField = field.find(eligible)
    if (partnerOnField) return partnerOnField
  }
  if (position !== 'field') return owner.team.find(pet => !field?.includes(pet) && eligible(pet))
}

export function jointAction(player: Player, choice?: PlayerSelection | null) {
  if (choice?.type !== 'use-skill') return false
  const plan = player.doubles?.fusionPartners?.get(choice.skill)
  return typeof plan === 'object' && plan.action === 'both'
}

export function fieldPartner(actor: Pet, plan: FieldPlan) {
  const partner = actor.owner?.doubles?.slots.find(p => p.id === plan.partner)
  if (
    partner &&
    partner.currentRage >= plan.partnerRageCost &&
    fusionPartner(actor, partner.species.id, 'field') === partner
  )
    return partner
}

export function canSwitchOut(pet: Pet) {
  return !pet.isAlive || pet.fusionData?.field?.switchOut !== 'locked'
}

export function reservedPartner(actor: Pet) {
  const owner = actor.owner
  const first = owner?.doubles?.firstSelection
  if (!owner || !first || !('actor' in first) || first.actor === actor.id) return
  if (first.type === 'switch-pet') return first.pet
  if (first.type !== 'use-skill') return
  const partner = owner.doubles?.fusionPartners?.get(first.skill)
  const lead = owner.team.find(pet => pet.id === first.actor)
  return lead && typeof partner === 'string' ? fusionPartner(lead, partner)?.id : undefined
}

/** Resolve content while the requesting effect can still report a validation failure. */
export function prepareFusion(
  source: EffectContext<EffectTrigger>,
  actor: Pet,
  partner: Pet,
  options: FusionRequest['options'],
): FusionRequest {
  const battle = source.battle
  const species = battle.lookupSpecies?.(options.species)
  if (!species?.battleOnly || !battle.lookupSkill || !battle.lookupMark)
    throw new Error('Fusion requires a battle-only species: ' + options.species)
  const skills = options.skills.map(battle.lookupSkill)
  const lookup = battle.lookupMark
  const innate = (key: string | null | undefined, fallback?: BaseMark) =>
    key === undefined ? fallback : key === null ? undefined : lookup(key)
  const marks = (options.marks ?? []).map(lookup)
  const ability = innate(options.ability, species.ability?.[0])
  const emblem = innate(options.emblem, species.emblem?.[0])
  for (const key of [options.element, ...(options.elements ?? [])]) {
    if (key && !Object.hasOwn(battle.elementMultipliers ?? {}, key)) throw new Error('Unknown fusion element: ' + key)
  }
  for (const mark of [ability, emblem, ...marks]) if (mark) assertMarkScope(mark, actor)
  return {
    source,
    actor,
    partner,
    position: partner.isActive() ? 'field' : 'reserve',
    options,
    species,
    skills,
    ability,
    emblem,
    marks,
  }
}

/** A cast finishes resolving against its original participants. */
export function completeFusion({
  actor,
  partner,
  position,
  options,
  source,
  species,
  skills,
  ability,
  emblem,
  marks,
}: FusionRequest) {
  const owner = actor.owner
  const battle = owner?.battle
  if (!owner || !battle || !actor.isActive() || fusionPartner(actor, partner.species.id, position) !== partner) return
  const result = new Pet(
    species.id,
    battle.allocateRosterId('fusion') as petId,
    species,
    actor.level,
    actor.evs,
    actor.ivs,
    actor.nature,
    skills,
    ability,
    emblem,
    undefined,
    undefined,
    undefined,
    options.maxHp,
    actor.natureMultipliers,
  )
  result.fusion = { members: [actor.id, partner.id] }
  // Share the original order even when multiple pairs separate in a different order.
  const order = owner.team.find(p => p.fusionData)?.fusionData?.order ?? owner.team.map(p => p.id)
  result.fusionData = { order, baseStats: options.baseStats, element: options.element, elements: options.elements }
  result.appeared = true
  result.setOwner(owner, battle.emitter)
  const fraction = (actor.currentHp + partner.currentHp) / (actor.stat.maxHp + partner.stat.maxHp)
  const maxHp = result.stat.maxHp
  result.currentHp = Math.min(maxHp, options.currentHp ?? Math.max(1, Math.ceil(maxHp * fraction)))
  if (position === 'field' && owner.doubles) {
    result.fusionData.field = {
      primary: owner.doubles.slots[0] === actor ? 0 : 1,
      rage: [actor.currentRage, partner.currentRage],
      maxRage: [actor.maxRage, partner.maxRage],
      switchOut: options.switchOut ?? 'locked',
    }
  }
  actor.frozenBy = partner.frozenBy = result.id
  owner.team[owner.team.indexOf(actor)] = result
  owner.team.splice(owner.team.indexOf(partner), 1)
  if (owner.doubles) {
    if (result.fusionData.field) owner.doubles.slots = [result, result]
    else owner.doubles.slots[owner.doubles.slots.indexOf(actor)] = result
  }
  if (owner.activePet === actor || owner.activePet === partner) owner.activePet = result
  if (options.rage !== undefined) result.currentRage = options.rage
  battle.petMap.set(result.id, result)
  for (const skill of result.skills) battle.skillMap.set(skill.id, skill)
  battle.emitMessage(BattleMessageType.PetSwitch, {
    player: owner.id,
    fromPet: actor.id,
    toPet: result.id,
    currentHp: result.currentHp,
  })
  battle.applyEffects(battle, EffectTrigger.OnBattleStart, ...result.marks, ...result.skills)
  for (const mark of marks) {
    if (!result.fusion || !result.isAlive) return
    addMark(new AddMarkContext(source, result, mark, undefined, undefined, undefined, undefined, result))
  }
  if (!result.fusion || !result.isAlive) return
  const entry = new SwitchPetContext(battle, owner, result, actor)
  battle.applyEffects(entry, EffectTrigger.OnSwitchIn)
  if (result.marks.length) battle.applyEffects(entry, EffectTrigger.OnOwnerSwitchIn, ...result.marks)
}

export function frozenMembers(joined: Pet) {
  const battle = joined.owner?.battle
  if (!joined.fusion || !battle) return
  const [first, second] = joined.fusion.members.map(id => battle.petMap.get(id))
  if (first?.frozenBy !== joined.id || second?.frozenBy !== joined.id) throw new Error('Invalid frozen members')
  return [first, second] as const
}

function restoreMember(pet: Pet, options: SeparationOptions['first']) {
  const battle = pet.owner!.battle!
  pet.frozenBy = undefined
  const keep = options?.marks
  for (const mark of [...pet.marks]) {
    const discard =
      mark instanceof StatLevelMarkInstanceImpl
        ? options?.stages === 'clear'
        : mark.base !== pet.ability &&
          mark.base !== pet.emblem &&
          (keep === 'clear' || (Array.isArray(keep) && !keep.includes(mark.baseId)))
    if (discard) detachMark(battle, mark)
    else rearmMarkClock(battle, mark)
  }
  pet.currentHp = Math.min(pet.stat.maxHp, options?.hp ?? pet.currentHp)
  pet.isAlive = pet.currentHp > 0
}

/** Restore the original instances without firing a second defeat or a voluntary switch. */
export function completeSeparation({ joined, options }: SeparationRequest, incoming?: Pet) {
  const owner = joined.owner
  const battle = owner?.battle
  const members = frozenMembers(joined)
  if (!owner || !battle || !members || !joined.fusionData || !owner.team.includes(joined)) return
  const [first, second] = members
  const { order, field } = joined.fusionData
  const slot = owner.doubles?.slots.indexOf(joined) ?? -1
  const active = slot >= 0 || owner.activePet === joined
  for (const mark of [...joined.marks]) detachMark(battle, mark)
  for (const skill of joined.skills) battle.configSystem.releaseScope(skill)
  joined.isAlive = false
  joined.currentHp = 0
  delete joined.fusion
  delete joined.fusionData
  restoreMember(first, options.first)
  restoreMember(second, options.second)
  owner.team.splice(owner.team.indexOf(joined), 1, first, second)
  const rank = (p: Pet) => order.indexOf(p.fusion?.members[0] ?? p.id)
  owner.team.sort((a, b) => rank(a) - rank(b))
  if (!active) return
  if (field && owner.doubles) {
    const { primary, rage } = field
    const slots = owner.doubles.slots
    slots[primary] = first
    slots[1 - primary] = second
    first.currentRage = options.first?.rage ?? rage[0]
    second.currentRage = options.second?.rage ?? rage[1]
    if (incoming) {
      slots[primary] = incoming
      owner.activePet = incoming
      return
    }
  }
  const preferred = options.active === 'second' ? second : first
  const next = preferred.isAlive ? preferred : (members.find(p => p.isAlive) ?? preferred)
  next.appeared = true
  if (!field) {
    if (slot >= 0 && owner.doubles) owner.doubles.slots[slot] = next
    const rage = (next === first ? options.first : options.second)?.rage
    if (rage !== undefined) next.currentRage = rage
  }
  if (owner.activePet === joined) owner.activePet = next
  battle.emitMessage(BattleMessageType.PetSwitch, {
    separated: true,
    player: owner.id,
    fromPet: joined.id,
    toPet: next.id,
    currentHp: next.currentHp,
  })
}
