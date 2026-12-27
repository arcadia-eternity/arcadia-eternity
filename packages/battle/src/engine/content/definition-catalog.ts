import {
  prepareSkillParameters,
  type SkillParameterPolicy,
  BattlePhase,
  BattleStatus,
  type EffectTrigger,
  type effectId,
} from '@arcadia-eternity/const'
import { createBattle, type BattleOptions } from '../api'
import type { Battle } from '../battle'
import { ConfigSystem } from '../config'
import { Effect } from '../effect'
import type { BaseMark } from '../mark'
import type { Species } from '../pet'
import type { Player } from '../player'
import type { RegisteredBattleAction } from '../phase/battleActions'
import type { BattlePolicy } from '../controller'
import type { BaseSkill } from '../skill'
import { SnapshotCatalog, snapshotBattle, restoreBattle } from '../snapshot'
import { effectParameters as authoredParameters, hasAuthoredParameters, registerEffect } from './authoring/runtime'
import { bindMarkCatalog, effectRelations } from './authoring/mark-relations'
import { freezeContent } from './immutable'
import type { PrototypeLookup } from './prototype-lookup'
import type { ParameterCatalog } from './parameters'
import {
  BehaviorCompilationError,
  behaviorEffectId,
  normalizeBehaviorDefinitions,
  normalizeBehaviorUses,
  validateBehaviorUse,
  compilePreparedBehaviorUse,
  type BehaviorOwner,
  type NativeBehaviorExport,
} from './behaviors'
import {
  requireElementChart,
  validateElementReferences,
  readEnhancementStages,
  readNatureCatalog,
} from '@arcadia-eternity/const'
import { MarkParser } from './parsers/mark'
import { SkillParser } from './parsers/skill'
import { SpeciesParser } from './parsers/species'
import { PlayerParser } from './parsers/player'
import { MarkSchema } from './schema/mark'
import { SkillSchema } from './schema/skill'
import { playerSchemaFor } from './schema/player'
import { SpeciesSchema } from './schema/species'

/** Serializable metadata shared by file adapters, editors and trusted content packages. */
export interface ContentPrototypeData {
  readonly parameterGroups?: readonly unknown[]
  readonly parameterProfiles?: readonly unknown[]
  readonly ruleSets?: readonly unknown[]
  readonly presets?: readonly unknown[]
  readonly parameterBindings?: readonly unknown[]
  readonly elements?: readonly unknown[]
  readonly matchupTables?: readonly unknown[]
  readonly enhancements?: readonly unknown[]
  readonly natures?: readonly unknown[]
  readonly marks: readonly unknown[]
  readonly skills: readonly unknown[]
  readonly species: readonly unknown[]
  readonly behaviors?: readonly unknown[]
}
/** Executable exports are supplied by the trusted host, never metadata. */
export interface BehaviorCatalogRegistrations {
  readonly nativeExports?: readonly NativeBehaviorExport[]
  readonly actions?: readonly RegisteredBattleAction[]
  readonly policies?: Readonly<Record<string, BattlePolicy>>
}
/** Trusted registration may reference the canonical marks allocated from saved metadata. */
export type BehaviorCatalogOptions =
  | BehaviorCatalogRegistrations
  | ((content: {
      readonly marks: ReadonlyMap<string, BaseMark>
      readonly skillIds: ReadonlySet<string>
    }) => BehaviorCatalogRegistrations)
export interface TrustedEffectCatalog {
  readonly effects: ReadonlyMap<string, Effect<EffectTrigger>>
  readonly parameters: ReadonlyMap<string, ParameterCatalog>
}
/** Only a host may supply executable factories. Received content documents cannot select one. */
export type TrustedEffectFactory = (marks: ReadonlyMap<string, BaseMark>) => TrustedEffectCatalog
const installed = new WeakMap<Battle, object>()
const emptyFactory: TrustedEffectFactory = () => ({ effects: new Map(), parameters: new Map() })

/** Assemble metadata and trusted effects into one immutable set of prototypes.
 * The host's revision must identify every input, including trusted code and content data.
 * Marks are allocated before effects, so ordinary content-reference cycles remain valid.
 */
export function createContentCatalog(
  data: ContentPrototypeData,
  revision: string,
  createEffects: TrustedEffectFactory = emptyFactory,
  behaviorRegistrations: BehaviorCatalogOptions = {},
) {
  const catalog = new SnapshotCatalog(revision)
  for (const kind of ['marks', 'skills', 'species'] as const)
    if (!Array.isArray(data[kind])) throw new Error(`Content ${kind} must be an array`)
  const behaviorDefinitions = normalizeBehaviorDefinitions(data.behaviors === undefined ? [] : data.behaviors)
  const readUses = (raw: unknown, owner: BehaviorOwner) => {
    const value = raw && typeof raw === 'object' ? Reflect.get(raw, 'behaviors') : undefined
    return normalizeBehaviorUses(value === undefined ? [] : value, owner)
  }
  // Normalize behavior fields first so their errors retain content/use locations.
  const markEntries = data.marks.map(raw => {
    const id = raw && typeof raw === 'object' ? Reflect.get(raw, 'id') : undefined
    const uses = readUses(raw, { kind: 'petMark', id: typeof id === 'string' ? id : '<mark>' })
    const definition = MarkSchema.parse(raw)
    const owner = { kind: 'petMark' as const, id: definition.id }
    return { definition: structuredClone(definition), owner, uses }
  })
  const skillEntries = data.skills.map(raw => {
    const id = raw && typeof raw === 'object' ? Reflect.get(raw, 'id') : undefined
    const uses = readUses(raw, { kind: 'skill', id: typeof id === 'string' ? id : '<skill>' })
    const definition = SkillSchema.parse(raw)
    const owner = { kind: 'skill' as const, id: definition.id }
    return { definition: structuredClone(definition), owner, uses }
  })
  const inputSpecies = structuredClone(data.species)
  const marks = new Map<string, BaseMark>(),
    skills = new Map<string, BaseSkill>(),
    species = new Map<string, Species>(),
    effects = new Map<string, Effect<EffectTrigger>>(),
    effectParameters = new Map<string, ParameterCatalog>(),
    parameters = new Set<ParameterCatalog>()
  const required = <T>(items: ReadonlyMap<string, T>, kind: string, id: string): T => {
    const item = items.get(id)
    if (!item) throw new Error(`Unknown content ${kind}: ${id}`)
    return item
  }
  const add = <T extends { readonly id: string }>(items: Map<string, T>, kind: string, value: T) => {
    if (items.has(value.id)) throw new Error(`Duplicate content ${kind}: ${value.id}`)
    items.set(value.id, value)
  }
  validateElementReferences(data)
  const stages = new Map(readEnhancementStages(data.enhancements).map(entry => [entry.id, freezeContent(entry)]))
  const natures = new Map(readNatureCatalog(data.natures).map(entry => [entry.id, freezeContent(entry)]))
  const lookup = {
    getEnhancement: (id: string) => required(stages, 'enhancement', id),
    getNature: id => required(natures, 'nature', id),
    getEffect: id => required(effects, 'effect', id),
    getMark: id => required(marks, 'mark', id),
    getSkill: id => required(skills, 'skill', id),
    getSpecies: id => required(species, 'species', id),
  } satisfies PrototypeLookup
  const teamLookup = {
    ...lookup,
    getMark(id) {
      const mark = lookup.getMark(id)
      if (mark.scope && mark.scope !== 'pet') throw new Error(`Mark ${id} cannot be equipped by a pet`)
      return mark
    },
    getSpecies(id) {
      const definition = lookup.getSpecies(id)
      if (definition.battleOnly) throw new Error(`${id} 只能在战斗中变身获得`)
      return definition
    },
  } satisfies PrototypeLookup
  for (const { definition } of markEntries) add(marks, 'mark', MarkParser.parse({ ...definition, effect: [] }, lookup))
  const skillIds = new Set<string>()
  for (const { definition } of skillEntries) {
    if (skillIds.has(definition.id)) throw new Error(`Duplicate content skill: ${definition.id}`)
    skillIds.add(definition.id)
  }
  const behaviorOptions =
    typeof behaviorRegistrations === 'function'
      ? behaviorRegistrations(Object.freeze({ marks: new Map(marks), skillIds: new Set(skillIds) }))
      : behaviorRegistrations
  const behaviorPlans = [...markEntries, ...skillEntries].flatMap(entry =>
    entry.uses.map(use => ({
      owner: entry.owner,
      prepared: validateBehaviorUse(behaviorDefinitions, use, {
        owner: entry.owner,
        sourceMark: entry.owner.kind === 'petMark' ? required(marks, 'mark', entry.owner.id) : undefined,
        nativeExports: behaviorOptions.nativeExports,
        references: { marks: new Set(marks.keys()), skills: skillIds },
      }),
    })),
  )
  const behaviorSources = new Map(behaviorPlans.map(({ owner, prepared }) => [prepared.effectId, owner]))
  for (const { definition, owner } of [...markEntries, ...skillEntries])
    for (const id of definition.effect ?? []) {
      const source = behaviorSources.get(id)
      if (source)
        throw new BehaviorCompilationError([
          {
            code: source.kind === owner.kind && source.id === owner.id ? 'DUPLICATE_ID' : 'CAPABILITY_MISMATCH',
            contentId: owner.id,
            field: 'effect',
            message: `Behavior use ${id} must be referenced through its owning behavior entry`,
          },
        ])
    }
  // All behavior definitions and uses are validated before invoking trusted code builders.
  const compiledBehaviors = new Map<string, Extract<ReturnType<typeof compilePreparedBehaviorUse>, { ok: true }>>()
  for (const { prepared } of behaviorPlans) {
    const compiled = compilePreparedBehaviorUse(prepared)
    if (!compiled.ok) throw new BehaviorCompilationError(compiled.diagnostics)
    compiledBehaviors.set(prepared.effectId, compiled)
  }
  const native = createEffects(marks)
  for (const [id, effect] of native.effects) {
    if (!(effect instanceof Effect) || effect.id !== id) throw new Error(`Invalid content effect: ${id}`)
    add(effects, 'effect', effect)
    const parameter =
      native.parameters.get(id) ?? (hasAuthoredParameters(effect) ? authoredParameters(effect) : undefined)
    if (parameter) {
      effectParameters.set(id, parameter)
      parameters.add(parameter)
    }
  }
  for (const id of native.parameters.keys()) required(effects, 'effect', id)
  for (const { prepared } of behaviorPlans) {
    const compiled = required(compiledBehaviors, 'behavior use', prepared.effectId)
    add(effects, 'effect', compiled.effect)
    effectParameters.set(compiled.effect.id, compiled.parameters)
    parameters.add(compiled.parameters)
  }
  const validateSource = (effect: string, kind: 'skill' | 'petMark', ownerId: string) => {
    const behaviorOwner = behaviorSources.get(effect)
    if (behaviorOwner && (behaviorOwner.kind !== kind || behaviorOwner.id !== ownerId))
      throw new BehaviorCompilationError([
        {
          code: 'CAPABILITY_MISMATCH',
          contentId: ownerId,
          field: 'effect',
          message: `Content behavior source mismatch: ${effect} on ${ownerId}`,
        },
      ])
  }
  for (const { definition, owner, uses } of markEntries) {
    const mark = required(marks, 'mark', definition.id)
    bindMarkCatalog(mark, marks)
    for (const id of [...(definition.effect ?? []), ...uses.map(use => behaviorEffectId(owner, use.useId))]) {
      validateSource(id, 'petMark', definition.id)
      mark.effects.push(lookup.getEffect(id as effectId))
    }
  }
  for (const { definition, owner, uses } of skillEntries) {
    const skill = SkillParser.parse(
      { ...definition, effect: [...(definition.effect ?? []), ...uses.map(use => behaviorEffectId(owner, use.useId))] },
      lookup,
    )
    bindMarkCatalog(skill, marks)
    for (const effect of skill.effects) {
      validateSource(effect.id, 'skill', skill.id)
      for (const row of effectRelations(effect, skill))
        if (!marks.has(row.markId)) throw new Error(`Unknown mark ${row.markId} in effect ${effect.id} on ${skill.id}`)
    }
    add(skills, 'skill', skill)
  }
  for (const raw of inputSpecies) {
    const definition = SpeciesSchema.parse(raw)
    for (const skill of definition.inheritance?.skills ?? []) required(skills, 'skill', skill)
    for (const entry of definition.learnable_skills) required(skills, 'skill', entry.skill_id)
    add(species, 'species', SpeciesParser.parse(definition, teamLookup))
  }
  for (const effect of effects.values()) {
    if (hasAuthoredParameters(effect)) registerEffect(catalog, effect)
    else catalog.registerEffect(effect.id, effect)
    freezeContent(effect)
  }
  for (const [kind, items] of [
    ['mark', marks],
    ['skill', skills],
    ['species', species],
  ] as const)
    for (const [id, prototype] of items) {
      freezeContent(prototype)
      catalog.registerContent(`${kind}:${id}`, prototype)
    }
  for (const action of behaviorOptions.actions ?? []) catalog.registerAction(action)
  for (const [id, policy] of Object.entries(behaviorOptions.policies ?? {})) catalog.registerPolicy(id, policy)
  catalog.seal()
  const token = Object.freeze({})
  return Object.freeze({
    revision,
    async withSkillParameters(policy?: SkillParameterPolicy): Promise<ContentCatalog> {
      const tuned = await prepareSkillParameters(data, revision, policy)
      return tuned.data === data
        ? this
        : createContentCatalog(tuned.data, tuned.revision, createEffects, behaviorRegistrations)
    },
    ...lookup,
    effects: Object.freeze([...effects.values()]),
    marks: Object.freeze([...marks.values()]),
    skills: Object.freeze([...skills.values()]),
    species: Object.freeze([...species.values()]),
    parametersFor: (id: string) => effectParameters.get(id),
    parsePlayer: (raw: unknown) => PlayerParser.parse(raw, teamLookup),
    /** Validate the whole creation batch before allocating any domain instances. */
    parsePlayers(
      raw: readonly unknown[],
      options: {
        aiPlayerIds?: readonly string[]
        alliedPet?: string
        controllers?: Readonly<Record<string, string>>
        actions?: Readonly<Record<string, readonly string[]>>
        enhancementActive?: boolean
        individualValueMax?: number
      } = {},
    ): Player[] {
      const controllers = new Map<string, BattlePolicy>()
      for (const id of options.aiPlayerIds ?? []) controllers.set(id, catalog.resolvePolicy('default'))
      for (const [id, key] of Object.entries(options.controllers ?? {})) controllers.set(id, catalog.resolvePolicy(key))
      const players = raw.map(value => {
        const id = value && typeof value === 'object' && 'id' in value ? value.id : undefined
        return playerSchemaFor(typeof id === 'string' ? controllers.get(id) : undefined, options.alliedPet).parse(value)
      })
      const actions = new Map<string, ReadonlyMap<string, RegisteredBattleAction>>()
      for (const [id, keys] of Object.entries(options.actions ?? {})) {
        if (!players.some(player => player.id === id)) throw new Error(`Unknown action player: ${id}`)
        actions.set(id, catalog.resolveActions(keys))
      }
      for (const id of controllers.keys())
        if (!players.some(player => player.id === id)) throw new Error(`Unknown AI player: ${id}`)
      for (const player of players)
        for (const pet of player.team) {
          // PlayerSchema.parse produced a battle-local copy. A disabled stage is saved training history only.
          if (options.enhancementActive === false) delete pet.enhancement
          else if (pet.enhancement) lookup.getEnhancement(pet.enhancement)
          lookup.getNature(pet.nature)
          teamLookup.getSpecies(pet.species as Parameters<PrototypeLookup['getSpecies']>[0])
          for (const skill of pet.skills) lookup.getSkill(skill as Parameters<PrototypeLookup['getSkill']>[0])
          if (pet.ability) teamLookup.getMark(pet.ability as Parameters<PrototypeLookup['getMark']>[0])
          if (pet.emblem) teamLookup.getMark(pet.emblem as Parameters<PrototypeLookup['getMark']>[0])
        }
      return players.map(player => {
        const instance = PlayerParser.parse(player, teamLookup, {
          controller: controllers.get(player.id),
          alliedPet: options.alliedPet,
          individualValueMax: options.individualValueMax,
        })
        const enabled = actions.get(player.id)
        if (enabled) instance.turnActions = enabled
        return instance
      })
    },
    createBattle(playerA: Player, playerB: Player, options?: BattleOptions): Battle {
      for (const player of [playerA, playerB])
        for (const pet of player.team) {
          if (species.get(pet.originalSpecies.id) !== pet.originalSpecies)
            throw new Error(`Foreign content species: ${pet.originalSpecies.id}`)
          for (const skill of pet.skills)
            if (skills.get(skill.baseId) !== skill.base) throw new Error(`Foreign content skill: ${skill.baseId}`)
          for (const mark of pet.marks)
            if (marks.get(mark.baseId) !== mark.base) throw new Error(`Foreign content mark: ${mark.baseId}`)
        }
      const config = ConfigSystem.createInstance()
      try {
        for (const parameter of parameters) parameter.install(config)
        const battle = createBattle(
          playerA,
          playerB,
          { ...options, elementMultipliers: requireElementChart(data, options?.matchups) },
          config,
          id => marks.get(id),
        )
        battle.lookupMark = id => required(marks, 'mark', id)
        battle.lookupSkill = id => required(skills, 'skill', id)
        battle.lookupSpecies = id => required(species, 'species', id)
        installed.set(battle, token)
        return battle
      } catch (error) {
        config.destroy()
        throw error
      }
    },
    snapshot(battle: Battle) {
      if (installed.get(battle) !== token) throw new Error('Battle belongs to a different content directory')
      return snapshotBattle(
        battle,
        catalog,
        battle.status === BattleStatus.Unstarted
          ? { boundary: battle.currentPhase === BattlePhase.TeamSelectionPhase ? 'team-selection' : 'initial' }
          : undefined,
      )
    },
    restore(data: unknown): Battle {
      const battle = restoreBattle(data, catalog)
      installed.set(battle, token)
      return battle
    },
  })
}
export type ContentCatalog = ReturnType<typeof createContentCatalog>
