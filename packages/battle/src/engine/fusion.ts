import { z } from 'zod'
import {
  BattleMessageType,
  dualElementsSchema,
  EffectTrigger,
  maxEquippedSkills,
  type petId,
} from '@arcadia-eternity/const'
import { AddMarkContext, SwitchPetContext, type EffectContext, type TurnContext } from './context'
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
const resources = z.strictObject({ rage: stat, maxRage: stat, deployed: z.boolean() })
function captureResources(pet: Pet) {
  return { rage: pet.currentRage, maxRage: pet.maxRage, deployed: pet.isActive() }
}
export const fusionData = form.extend({
  order: z.array(id).min(2),
  resources: z.tuple([resources, resources]),
})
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
  rage: stat.optional(),
  currentHp: z.int().positive().optional(),
})
export const fusionOptions = fixedFusionOptions.extend({ species: id })
const recovery = z.strictObject({
  hp: stat.optional(),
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
    ...(joined?.fusionData?.resources[index] ?? captureResources(pet)),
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
  turn?: TurnContext
  source: EffectContext<EffectTrigger>
  actor: Pet
  partner: Pet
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

/** Effects select the exact instance. Never substitute another teammate of the same species. */
export function fusionPartner(actor: Pet, partner: unknown): Pet | undefined {
  const owner = actor.owner
  if (!owner?.battle?.fusion || !actor.isActive() || !(partner instanceof Pet) || actor === partner) return
  for (const pet of [actor, partner]) {
    if (
      pet.owner !== owner ||
      !owner.team.includes(pet) ||
      !pet.isAlive ||
      pet.currentHp <= 0 ||
      pet.fusion ||
      pet === owner.doubles?.ally ||
      pet.species !== pet.originalSpecies
    )
      return
  }
  return partner
}

export function reservedPartner(actor: Pet) {
  const owner = actor.owner
  const first = owner?.doubles?.firstSelection
  if (!owner || !first || !('actor' in first) || first.actor === actor.id) return
  if (first.type === 'switch-pet') return first.pet
  if (first.type !== 'use-skill') return
  return owner.doubles?.fusionPartners?.get(first.skill)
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
  return { source, actor, partner, options, species, skills, ability, emblem, marks }
}

/** A cast finishes resolving against its original participants. */
export function completeFusion({
  turn,
  actor,
  partner,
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
  if (!owner || !battle || !fusionPartner(actor, partner)) return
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
  result.fusionData = {
    order,
    resources: [captureResources(actor), captureResources(partner)],
    baseStats: options.baseStats,
    element: options.element,
    elements: options.elements,
  }
  result.appeared = true
  result.setOwner(owner, battle.emitter)
  const fraction = (actor.currentHp + partner.currentHp) / (actor.stat.maxHp + partner.stat.maxHp)
  const maxHp = result.stat.maxHp
  result.currentHp = Math.min(maxHp, options.currentHp ?? Math.max(1, Math.ceil(maxHp * fraction)))
  // Even an immediate separation cannot reinstate the old queued actions.
  if (turn) (turn.fusionParticipants ??= new Set()).add(actor).add(partner)
  actor.frozenBy = partner.frozenBy = result.id
  owner.team[owner.team.indexOf(actor)] = result
  owner.team.splice(owner.team.indexOf(partner), 1)
  if (owner.doubles) {
    const { slots } = owner.doubles
    slots[slots.indexOf(actor)] = result
    const other = slots.indexOf(partner)
    if (other >= 0) slots[other] = null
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
export function completeSeparation({ joined, options }: SeparationRequest) {
  const owner = joined.owner
  const battle = owner?.battle
  const members = frozenMembers(joined)
  if (!owner || !battle || !members || !joined.fusionData || !owner.team.includes(joined)) return
  const [first, second] = members
  const { order, resources } = joined.fusionData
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
  const preferred = options.active === 'second' ? second : first
  const next = preferred.isAlive ? preferred : (members.find(p => p.isAlive) ?? preferred)
  next.appeared = true
  const slots = owner.doubles?.slots
  if (slots && slot >= 0 && slots[1 - slot] === null) {
    slots[slot] = first
    slots[1 - slot] = second
    first.appeared = second.appeared = true
    first.currentRage = options.first?.rage ?? resources[0].rage
    second.currentRage = options.second?.rage ?? resources[1].rage
  } else {
    if (slots && slot >= 0) slots[slot] = next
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
