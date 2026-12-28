import { EffectTrigger, type markId } from '@arcadia-eternity/const'
import { lifeRules } from './life'
import { z } from 'zod'
import type { Battle } from './battle'
import { AddMarkContext, EffectContext } from './context'
import { markParameterContract, type MarkInstanceParams } from './content/mark-parameters'
import { BaseMark, BaseStatLevelMark, type MarkInstance } from './mark'
import { bindMarkClock } from './markClock'
import { assertMarkScope, type MarkOwner } from './markOwner'
import { Pet } from './pet'
import { acceptsMarkTarget } from './phase/AddMarkPhase'

const identity = z.string().min(1).max(256)
const initialMark = z.strictObject({
  baseId: identity,
  stack: z.int().nonnegative().optional(),
  duration: z.int().min(-1).optional(),
  params: z.record(identity, z.union([z.number(), z.boolean(), z.string().max(16384)])).optional(),
})
const marks = z.array(initialMark).max(64).optional()
const playerOpening = z.strictObject({ rage: z.int().nonnegative().optional(), activePet: identity.optional(), marks })
const petOpening = z.strictObject({
  life: lifeRules.optional(),
  hp: z.union([z.int().nonnegative(), z.strictObject({ ratio: z.number().positive().max(1) })]).optional(),
  marks,
})
const openingSchema = z.strictObject({
  players: z.record(identity, playerOpening).optional(),
  pets: z.record(identity, petOpening).optional(),
  marks,
})

export type InitialMark = z.infer<typeof initialMark>
export type BattleOpening = z.infer<typeof openingSchema>
type Installation = { owner: MarkOwner; base: BaseMark; spec: InitialMark; params?: MarkInstanceParams }
const pending = new WeakMap<Battle, { input: BattleOpening; installations: Installation[] }>()

export function pendingOpening(battle: Battle) {
  return pending.get(battle)?.input
}

export function doublesStarters(team: readonly Pet[], lead: Pet = team[0]): [Pet, Pet] {
  const partner = team.find(pet => pet !== lead)
  if (!partner) throw new Error('Doubles requires two living starters')
  return [lead, partner]
}

export function prepareOpening(battle: Battle, input: unknown, resolveMark?: (id: string) => unknown) {
  const opening = openingSchema.parse(input)
  const players = [battle.playerA, battle.playerB]
  const pets = players.flatMap(player => player.team)
  if (players[0].id === players[1].id || new Set(pets.map(pet => pet.id)).size !== pets.length)
    throw new Error('Battle opening requires distinct player and pet identities')
  for (const id of Object.keys(opening.players ?? {}))
    if (!players.some(player => player.id === id)) throw new Error(`Unknown opening player: ${id}`)
  for (const id of Object.keys(opening.pets ?? {}))
    if (!battle.petMap.has(id)) throw new Error(`Unknown opening pet: ${id}`)

  const installations: Installation[] = []
  function plan(owner: MarkOwner, specs: InitialMark[] = []) {
    const ids = new Set<string>(owner.marks.map(mark => mark.baseId))
    const groups = new Set(owner.marks.map(mark => mark.config.mutexGroup))
    for (const spec of specs) {
      const base = resolveMark?.(spec.baseId)
      if (!(base instanceof BaseMark) || base.id !== spec.baseId || base instanceof BaseStatLevelMark)
        throw new Error(`Unknown or unsupported opening mark: ${spec.baseId}`)
      assertMarkScope(base, owner)
      const { mutexGroup, maxStacks, persistent, durationClock } = base.config
      if (ids.has(base.id) || (mutexGroup && groups.has(mutexGroup)))
        throw new Error(`Conflicting opening mark: ${base.id}`)
      if (spec.stack !== undefined && spec.stack > maxStacks) throw new Error(`Invalid opening stack: ${base.id}`)
      if (persistent && spec.duration !== undefined && spec.duration !== -1)
        throw new Error(`Cannot set a finite duration on persistent mark: ${base.id}`)
      bindMarkClock(durationClock, battle, owner, owner instanceof Pet ? owner : undefined)
      const contract = markParameterContract(base)
      let params: MarkInstanceParams | undefined
      if (contract) {
        contract.assertInstalled(battle.configSystem)
        params = contract.normalize(spec.params ?? {}) as MarkInstanceParams
      } else if (spec.params !== undefined) throw new Error(`Unexpected opening parameters: ${base.id}`)
      ids.add(base.id)
      groups.add(mutexGroup)
      installations.push({ owner, base, spec, params })
    }
  }
  plan(battle, opening.marks)
  for (const player of players) {
    const setup = opening.players?.[player.id]
    if (setup?.rage !== undefined && setup.rage > player.maxRage) throw new Error('Invalid opening rage')
    if (setup?.activePet && !player.team.some(pet => pet.id === setup.activePet))
      throw new Error('Opening starter must belong to its player')
    if (player.team.some(pet => opening.pets?.[pet.id]?.hp === 0)) {
      if (player.doubles) throw new Error('Doubles requires two living starters')
      if (!setup?.activePet || opening.pets?.[setup.activePet]?.hp === 0)
        throw new Error('Opening with fainted pets requires a living starter')
    }
    plan(player, setup?.marks)
    for (const pet of player.team) {
      const member = opening.pets?.[pet.id]
      if (typeof member?.hp === 'number' && member.hp > pet.stat.maxHp) throw new Error('Invalid opening HP')
      plan(pet, member?.marks)
    }
  }
  pending.set(battle, { input: opening, installations })
}

export function installOpening(battle: Battle) {
  const plan = pending.get(battle)
  if (!plan) return []
  pending.delete(battle)
  const created: MarkInstance[] = []
  for (const player of [battle.playerA, battle.playerB]) {
    const setup = plan.input.players?.[player.id]
    if (setup?.rage !== undefined) for (const pet of player.activePets) pet.currentRage = setup.rage
    const starter = player.team.find(pet => pet.id === setup?.activePet)
    if (starter) {
      player.activePet = starter
      if (player.doubles) player.doubles.slots = doublesStarters(player.team, starter)
      for (const pet of player.team) pet.appeared = player.fieldPets.includes(pet)
    }
    for (const pet of player.team) {
      const rules = plan.input.pets?.[pet.id]?.life
      if (rules) pet.life = { rules, broken: [] }
      const hp = plan.input.pets?.[pet.id]?.hp
      if (hp !== undefined) {
        pet.currentHp = typeof hp === 'number' ? hp : Math.max(1, Math.round(pet.stat.maxHp * hp.ratio))
        if (hp === 0) pet.isAlive = false
      }
    }
  }
  for (const { owner, base, spec, params } of plan.installations) {
    if (owner instanceof Pet && !battle.petMap.has(owner.id)) continue
    const mark = base.createInstance({
      id: battle.allocateEventId('mark') as markId,
      stack: spec.stack,
      duration: spec.duration,
      instanceParams: params,
    })
    mark.setOwner(owner, battle.emitter)
    if (
      mark.getEffects(EffectTrigger.OnCheckMarkTarget).length &&
      !acceptsMarkTarget(creationContext(battle, mark), mark, owner)
    )
      throw new Error(`Rejected opening mark target: ${base.id}`)
    markParameterContract(base)?.installScope(battle.configSystem, mark)
    owner.marks.push(mark)
    created.push(mark)
  }
  return created
}

function creationContext(battle: Battle, mark: MarkInstance) {
  const source = new EffectContext(battle, EffectTrigger.OnBattleStart, mark)
  return new AddMarkContext(source, mark.owner!, mark.base, mark.stack, mark.duration, mark.config, mark.instanceParams)
}

export function initializeOpeningMarks(battle: Battle, marks: MarkInstance[]) {
  for (const mark of marks) {
    if (!mark.isActive || !mark.owner || !mark.getEffects(EffectTrigger.OnMarkCreated).length) continue
    battle.applyEffects(creationContext(battle, mark), EffectTrigger.OnMarkCreated, mark)
  }
}
