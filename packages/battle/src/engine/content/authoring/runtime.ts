import {
  completeFusion,
  completeSeparation,
  prepareFusion,
  fixedFusionOptions,
  frozenMembers,
  fusionOptions,
  fusionPartner,
  fusionView,
  separationOptions,
} from '../../fusion'
import { transferMarksWithStackBonus } from '../../phase/MarkTransferPhase'
import { heal } from '../../phase/heal'
import { consumeMarkStacks } from '../../phase/consumeStack'
import { addMarkStacks } from '../../phase/MarkStackPhase'
import { removeMark, reverseStatStages } from '../../phase/RemoveMarkPhase'
import { addMark, addStatStage, reapplyStatStage } from '../../phase/AddMarkPhase'
import {
  dealDamage,
  setEffectHp,
  assertEvaluationOperation,
  damageRuleId,
  getDamageEvaluation,
} from '../../phase/damage'
import { deferSkillDamage } from '../../phase/skill'
import { markInCountingRound, rearmMarkClock } from '../../markClock'
import { markOwnerBattle, type MarkOwner } from '../../markOwner'
import { eventModifierKey, normalizeEventModifier, normalizeMarkFilter } from '../../eventModifiers'
import { normalizeSkillFilter, normalizeEffectParameterFilter, parameterEntries } from '../../skillModifiers'
import { nanoid } from 'nanoid'
import type { ZodType } from 'zod'
import { isParameterScalar } from '../parameters'
import type { ParameterScalar } from '../scalar-parameter-schema'
import { ConfigModifier, ConfigDurationType, ConfigModifierType, PhaseType } from '../../config'
import { AttributeModifierInvariantError, Modifier, DurationType } from '../../attributeSystem'
import {
  DamageType,
  matchesMarkFilter,
  normalizeMarkSelection,
  type effectId,
  EffectTrigger,
  StatTypeWithoutHp,
  type CleanStageStrategy,
  IgnoreStageStrategy,
} from '@arcadia-eternity/const'
import {
  AddMarkContext,
  DamageContext,
  DefeatContext,
  HealContext,
  UseSkillContext,
  SwitchPetContext,
  TurnContext,
  DetermineSelectionsContext,
  type AllContext,
  EffectContext,
  RageContext,
  StackContext,
  ConsumeStackContext,
  RemoveMarkContext,
} from '../../context'
import { Pet } from '../../pet'
import type { ParameterTarget } from '../../values/dependencies'
import { Player } from '../../player'
import { changeRage } from '../../phase/rage'
import { finiteMagnitude, settleMagnitude } from '../../modifierMath'
import { BaseSkill, SkillInstance } from '../../skill'
import { BaseMark, BaseStatLevelMark, MarkInstanceImpl, type MarkInstance } from '../../mark'
import { requireBattleInteger } from '../../numericDomain'
import { defineNativeEffect } from '../../content/native-effect'
import type { SnapshotCatalog } from '../../snapshot'
import { Effect, effectiveEffects } from '../../effect'
import type { Battle } from '../../battle'
import type { ValueDefinition } from '../../values/plan'
import { Evaluation, ValuePlan, defineValue, values as planValues } from '../../values/plan'
import { BindingInputUnavailable, bindValue, installValueModifier } from '../../values/binding'
import type * as C from './contracts'
import { activationCost, AuthoringParameters, compiledParameters, declareParameter } from './parameters'
import { literalValues, numericLiteral, prepareInputs, resolveInputs, trackFormula } from './parameter-inputs'
import { isEffectRole } from './parameter-roles'
import {
  combinedConditions,
  applyRelations,
  branchRelations,
  chanceCondition,
  checkMark,
  chooseValue,
  combineRelations,
  compileMarkRelations,
  operatorDescriptions,
  effectHasRelation,
  effectRelations,
  matchesRelation,
  markChoices,
  markIds,
  markList,
  projectedMarks,
  snapshotMarkRelations,
  type MarkSelection,
} from './mark-relations'
import {
  applyOperation,
  combineOperations,
  compileOperations,
  effectHasOperation,
  effectOperations,
  matchesOperation,
  normalizeOperation,
  registerOperator,
  snapshotOperations,
} from './operations'
import { isOwnerContribution, registerOwnerContribution } from '../owner-contributions'
import { damageFraction } from './damage-fraction'
import { damagePoints } from './damage-points'
import { stageDelta, stageLevel, type StageDelta, type StageLevel } from './stages'

import { getBoundMarkEffectState, getEffectState, setEffectState } from '../effect-state'

import type {
  BaseSkill as BaseSkillView,
  EngineValue,
  SkillInstance as SkillView,
  BaseMark as BaseMarkView,
  MarkInstance as MarkView,
  Effect as EffectView,
} from './domain'

type HostArgument<T> = T extends C.Value<infer V, infer P> ? C.Value<EngineValue<V>, P> : EngineValue<T>
type LegacyMultihitOperator = (input: Parameters<typeof C.ops.addPower>[0]) => C.Operator<UseSkillContext>
type MultihitOperatorName = 'addMultihitResult' | 'setMultihit'
type OperatorFactories = {
  [K in Exclude<keyof typeof C.ops, MultihitOperatorName>]: (typeof C.ops)[K] extends (
    ...args: infer A
  ) => C.Operator<infer V, infer F>
    ? (...args: { [I in keyof A]: HostArgument<A[I]> }) => C.Operator<EngineValue<V>, F>
    : never
} & Record<MultihitOperatorName, LegacyMultihitOperator>
type Frame = C.EffectFrame
type Reader = (ctx: Frame) => unknown
type BoundReader = (ctx: Frame, evaluation: Evaluation) => { value: unknown; anchor: string }
const readers = new WeakMap<object, Reader>()
const plans = new WeakMap<object, BoundReader>()
const engines = new WeakMap<Frame, EffectContext<EffectTrigger>>()
interface BindingArgs {
  source: MarkInstanceImpl
}
interface BindingDeclaration {
  key: string
  value: C.BindingValue<number, C.Presence>
}
interface CompiledBinding extends BindingDeclaration {
  definition: ValueDefinition<BindingArgs>
}
const scopes = new WeakMap<Frame, { source: EffectContext<EffectTrigger>['source']; battle: Battle }>()
const actionBindings = new WeakMap<object, readonly BindingDeclaration[]>()
const frameBindings = new WeakMap<Frame, ReadonlyMap<string, CompiledBinding>>()
const effectBindings = new WeakMap<Effect<EffectTrigger>, readonly CompiledBinding[]>()
const frameParameters = new WeakMap<Frame, AuthoringParameters>()
function scope(ctx: Frame) {
  const result = scopes.get(ctx)
  if (!result) throw new Error('Foreign authoring scope')
  return result
}
/** Persistent evaluation carries only domain identity, never a transient trigger context. */
function bindingFrame(source: MarkInstanceImpl, parameters: AuthoringParameters): Frame {
  if (!(source instanceof MarkInstanceImpl)) throw new Error('Invalid authored binding source')
  const battle = markOwnerBattle(source.owner)
  if (!battle) throw new Error('Authored binding source requires a Battle')
  const unavailable = () => {
    throw new Error('Persistent queries cannot access a trigger event or perform actions')
  }
  const frame = {
    get trigger() {
      return unavailable()
    },
    get parent() {
      return unavailable()
    },
    read: (input: unknown) => read(frame as Frame, input),
    getEffectState: (definition: Parameters<C.EffectFrame['getEffectState']>[0]) =>
      getBoundMarkEffectState(battle, source, definition),
    ops: { modifyDamage: unavailable, setEffectState: unavailable, disableSelections: unavailable },
  } as Frame
  scopes.set(frame, { source, battle })
  frameParameters.set(frame, parameters)
  return frame
}
function compileBindings(
  effectId: string,
  declarations: readonly BindingDeclaration[],
  parameters: AuthoringParameters,
): Map<string, CompiledBinding> {
  const result = new Map<string, CompiledBinding>()
  for (const declaration of declarations) {
    const previous = result.get(declaration.key)
    if (previous) {
      if (previous.value !== declaration.value) throw new Error(`Conflicting authored binding: ${declaration.key}`)
      continue
    }
    if (!declaration.key) throw new Error('Binding needs a stable key')
    const plan = plans.get(declaration.value)
    if (!plan) throw new Error('Expected a persistent plan')
    const definition = defineValue(
      `authoring/${JSON.stringify([effectId, declaration.key])}`,
      (args: BindingArgs) => {
        const frame = bindingFrame(args.source, parameters)
        return new ValuePlan(evaluation => {
          const value = plan(frame, evaluation).value
          if (value === undefined) throw new BindingInputUnavailable('Missing bound input')
          if (typeof value !== 'number')
            throw new AttributeModifierInvariantError('Expected numeric bound modifier input')
          return value
        })
      },
      { source: args => args?.source },
    )
    result.set(declaration.key, { ...declaration, definition })
  }
  return result
}
/** Register code identity and its static value factories together in a host-owned catalog. */
export function registerEffect(catalog: SnapshotCatalog, effect: Effect<EffectTrigger>): SnapshotCatalog {
  const bindings = effectBindings.get(effect)
  if (!bindings) throw new Error('Expected an authored effect')
  return catalog.registerEffectWithBindings(
    effect.id,
    effect,
    bindings.map(binding => binding.definition),
  )
}
/** Identify compiled metadata without treating unrecognized effects as authored. */
export function hasAuthoredParameters(effect: object): boolean {
  return compiledParameters.has(effect)
}
/** Resolve the effect's catalog from its compiled definition or the current callback frame. */
export function effectParameters(effect: object) {
  const parameters = compiledParameters.get(effect) ?? frameParameters.get(effect as Frame)
  if (!parameters) throw new Error('Expected an authored effect')
  return parameters.catalog
}
type OperationSource = BaseSkillView | SkillView | BaseMarkView | MarkView | EffectView<EffectTrigger>

function operationSources(source: OperationSource) {
  if (source instanceof Effect) return [source]
  if (
    source instanceof BaseSkill ||
    source instanceof SkillInstance ||
    source instanceof BaseMark ||
    source instanceof MarkInstanceImpl
  )
    return effectiveEffects(source)
  throw new Error('Expected an effect, skill or mark')
}

export function operationsOf(source: OperationSource, filter?: C.OperationFilter): readonly C.EffectOperation[] {
  const query = filter === undefined ? undefined : normalizeOperation(filter)
  const rows = new Set(operationSources(source).flatMap(effectOperations))
  return [...rows].filter(row => !query || matchesOperation(row, query))
}

export function hasOperation(filter: C.OperationFilter) {
  const query = normalizeOperation(filter)
  return (source: OperationSource) => operationSources(source).some(effect => effectHasOperation(effect, query))
}

function skillEffects(skill: BaseSkillView | SkillView) {
  if (!(skill instanceof BaseSkill || skill instanceof SkillInstance)) throw new Error('Expected a skill')
  return effectiveEffects(skill)
}

export function markRelationsOf(mark: BaseMarkView) {
  return operationSources(mark).flatMap(effect => effectRelations(effect, mark))
}

export function skillMarkRelations(
  skill: BaseSkillView | SkillView,
  filter: C.MarkRelationFilter = {},
): readonly C.SkillMarkRelation[] {
  const base = skill instanceof SkillInstance ? skill.base : skill
  return [...new Set(skillEffects(skill).flatMap(effect => effectRelations(effect, base)))].filter(row =>
    matchesRelation(base, row, filter),
  )
}

export function hasMarkRelation(filter: C.MarkRelationFilter) {
  return (skill: BaseSkillView | SkillView) => {
    const base = skill instanceof SkillInstance ? skill.base : skill
    return skillEffects(skill).some(effect => effectHasRelation(effect, base, filter))
  }
}

export function parametersOf(
  source: BaseSkillView | SkillView | BaseMarkView | MarkView,
  filter?:
    | string
    | (C.MarkRelationFilter & {
        readonly tag?: string
        readonly role?: C.SkillParameterRole
        readonly ofOperation?: C.OperationFilter
      }),
): readonly C.SkillEffectParameter[] {
  const { tag, role, ofOperation, ...relation } = typeof filter === 'string' ? { tag: filter } : (filter ?? {})
  const query = ofOperation === undefined ? undefined : normalizeOperation(ofOperation)
  const { operation, from, target, mark, markId } = relation
  const entries = new Map<string, C.SkillEffectParameter>()
  if (!(
    source instanceof BaseSkill ||
    source instanceof SkillInstance ||
    source instanceof BaseMark ||
    source instanceof MarkInstanceImpl
  ))
    throw new Error('Expected a skill or mark')
  const related = operation || from || target || mark || (role && markId)
  for (const entry of parameterEntries(source, role, related ? relation : undefined, query)) {
    if (!related && markId !== undefined && entry.markId !== markId) continue
    if (tag === undefined || entry.tags.includes(tag)) entries.set(entry.address, entry)
  }
  return [...entries.values()]
}
export const skillParameters = parametersOf
const writes = new WeakMap<
  object,
  {
    target: Pet | UseSkillContext
    key: 'currentHp' | 'rage' | 'evasion' | 'priority'
    get: () => number
    set: (value: number) => void
  }
>()
function engine(ctx: Frame) {
  const result = engines.get(ctx)
  if (!result) throw new Error('Persistent queries cannot access a trigger event or perform actions')
  return result
}
/** Keep nested SDK calls in the same root, including calls from custom TS callbacks. */
function runAction<T extends C.Trigger>(ctx: C.EffectFrame<T>, operation: () => void): void {
  const { battle } = engine(ctx as Frame)
  battle.executionBudget.action(battle.currentTurn, operation)
}
function read(ctx: Frame, input: unknown): unknown {
  if (input !== null && typeof input === 'object') {
    const initial = literalValues.get(input)
    if (initial !== undefined) {
      const parameters = frameParameters.get(ctx)
      if (!parameters?.has(input)) return initial
      const { battle, source } = scope(ctx)
      return parameters.read(input, battle.configSystem, source)
    }
    const reader = readers.get(input)
    if (!reader) throw new Error('Expected an immediate value')
    scope(ctx).battle.executionBudget.chargeComputation()
    return reader(ctx)
  }
  return input
}
function stageStrategy(strategy: unknown): IgnoreStageStrategy {
  if (!Object.values(IgnoreStageStrategy).includes(strategy as IgnoreStageStrategy))
    throw new Error('Invalid stage strategy')
  return strategy as IgnoreStageStrategy
}
function attributeStrategy(key: string, options?: { ignoreStageStrategy: unknown }) {
  if (options === undefined) return IgnoreStageStrategy.none
  if (!Object.hasOwn(StatTypeWithoutHp, key)) throw new Error(`Attribute has no stat stages: ${key}`)
  return stageStrategy(options.ignoreStageStrategy)
}
function attribute(input: unknown, key: string, strategy: IgnoreStageStrategy): unknown {
  if (input === undefined) return undefined
  if (input instanceof MarkInstanceImpl) return input.isActive && key === 'stack' ? input.getStack$().value : undefined
  if (input instanceof Pet) {
    if (strategy === IgnoreStageStrategy.none) return input.attributeSystem.getAttribute$(key).value
    return input.attributeSystem.getStat(key as StatTypeWithoutHp, strategy)
  }
  throw new Error('Attribute input must be a domain entity')
}
function formula<Result extends object>(result: Result, ...parts: object[]) {
  trackFormula(result, parts)
  return combineRelations(result, ...parts)
}
function value<T, P extends C.Presence = 'required'>(reader: Reader): C.Value<T, P> {
  const result = {
    map: (project: (input: unknown) => unknown) =>
      formula(
        value(ctx => {
          const input = reader(ctx)
          return input === undefined ? undefined : project(input)
        }),
        result,
      ),
    attribute: (key: string, options?: { ignoreStageStrategy: unknown }) => {
      const strategy = attributeStrategy(key, options)
      return combineRelations(
        value(ctx => attribute(reader(ctx), key, strategy)),
        result,
      )
    },
    capture: ({ key }: { key: string }) => combineRelations(rootPlan(reader, key, true), result),
    follow: ({ key }: { key: string }) => combineRelations(rootPlan(reader, key, false), result),
  }
  readers.set(result, reader)
  // Opaque public contracts are minted only here; implementation metadata stays private.
  return result as unknown as C.Value<T, P>
}
function rootPlan(reader: Reader, key: string, capture: boolean) {
  return binding((ctx, evaluation) => {
    evaluation.node(key, 'selection')
    const input = capture ? evaluation.capture(key, 'binding', () => reader(ctx)) : reader(ctx)
    const identity =
      input !== undefined &&
      typeof input === 'object' &&
      input !== null &&
      'id' in input &&
      typeof input.id === 'string'
        ? input.id
        : 'scalar'
    const members = evaluation.members(key, input === undefined ? [] : [{ id: identity }])
    return { value: input, anchor: members.length ? String(members[0].generation) : 'absent' }
  })
}
function binding(reader: BoundReader, ...inputs: object[]): C.BindingValue<unknown, C.Presence> {
  const memoNode = {}
  const memo: BoundReader = (ctx, evaluation) => evaluation.memo(memoNode, () => reader(ctx, evaluation))
  const result = {
    map: (project: (input: unknown) => unknown) =>
      binding((ctx, evaluation) => {
        const input = memo(ctx, evaluation)
        return { ...input, value: input.value === undefined ? undefined : project(input.value) }
      }, result),
    attribute: (key: string, readOptions?: { ignoreStageStrategy: unknown }) => {
      const strategy = attributeStrategy(key, readOptions)
      const step = (input: { key: string; scope?: 'binding' | 'input' }, capture: boolean) => {
        const options = { ...input }
        return binding((ctx, evaluation) => {
          evaluation.node(options.key, 'attribute')
          const get = () => {
            const input = memo(ctx, evaluation)
            const readAttribute = () => attribute(input.value, key, strategy)
            return {
              ...input,
              value:
                capture && options.scope === 'input'
                  ? evaluation.capture(options.key, input.anchor, readAttribute)
                  : readAttribute(),
            }
          }
          return capture && options.scope === 'binding' ? evaluation.capture(options.key, 'binding', get) : get()
        }, result)
      }
      return {
        capture: (options: { key: string; scope: 'binding' | 'input' }) => step(options, true),
        follow: (options: { key: string }) => step(options, false),
      }
    },
  }
  plans.set(result, memo)
  return combineRelations(result, ...inputs) as unknown as C.BindingValue<unknown, C.Presence>
}
export const selectFrom: typeof C.selectFrom = members => {
  const snapshot = [...members]
  return selector(() => snapshot, {
    candidates: snapshot.flatMap(member => (member instanceof BaseMark ? [member.id] : [])),
    ordered: true,
  })
}
function selector<T>(
  query: (ctx: Frame) => readonly T[],
  selection: MarkSelection = {},
  property?: string,
): C.Selector<T> {
  return {
    byMarkId: input => {
      const requested = markIds(input)
      const ids = selection.ids ? new Set([...selection.ids].filter(id => requested.has(id))) : requested
      return selector(
        ctx =>
          (query(ctx) as readonly unknown[]).filter(
            (mark): mark is MarkInstance => mark instanceof MarkInstanceImpl && ids.has(mark.baseId),
          ),
        { ...selection, ids },
      )
    },
    byMark: input => {
      const filter = normalizeMarkSelection(input)
      return selector(
        ctx =>
          (query(ctx) as readonly unknown[]).filter(
            (mark): mark is MarkInstance =>
              mark instanceof MarkInstanceImpl && matchesMarkFilter(mark.baseId, mark, filter),
          ),
        { ...selection, filters: [...(selection.filters ?? []), filter] },
      )
    },
    // Array callbacks also receive the index and source array. Only the member crosses the effect bridge.
    where: predicate =>
      selector(ctx => query(ctx).filter(item => predicate(item)), { ...selection, ordered: false, filtered: true }),
    select: project => selector(ctx => query(ctx).map(item => project(item)), projectedMarks(selection)),
    flatMap: project => selector(ctx => query(ctx).flatMap(item => [...project(item)]), projectedMarks(selection)),
    shuffled: () => selector(ctx => engine(ctx).battle.shuffle([...query(ctx)]), { ...selection, ordered: false }),
    first: () =>
      markChoices(
        checkMark(
          value(ctx => query(ctx)[0]),
          selection,
        ),
        selection.ordered ? selection.candidates?.slice(0, 1) : selection.candidates,
      ),
    all: () =>
      markList(
        value(ctx => [...query(ctx)]),
        selection,
      ),
    condition: evaluate => checkMark(ctx => evaluate(ctx, query(ctx as Frame)), selection),
    apply: operator => {
      const action = (ctx: Parameters<typeof operator>[0]) => {
        runAction(ctx as Frame, () => {
          engine(ctx as Frame).battle.executionBudget.chargeComputation()
          operator(ctx, query(ctx as Frame))
        })
      }
      actionBindings.set(action, actionBindings.get(operator) ?? [])
      applyOperation(action, operator, selection.target, property)
      applyRelations(action, operator, selection)
      return action
    },
    property: function (key) {
      return selector(
        ctx =>
          query(ctx).map(target => {
            const ref = {} as C.WritableRef<number>
            if (target instanceof Pet && key === 'currentHp') {
              writes.set(ref, {
                target,
                key,
                get: () => target.currentHp,
                set: value => setEffectHp(engine(ctx), target, value),
              })
            } else if (
              target instanceof UseSkillContext &&
              (key === 'rage' || key === 'evasion' || key === 'priority')
            ) {
              const property: 'rage' | 'evasion' | 'priority' = key
              const event: UseSkillContext = target
              writes.set(ref, {
                target,
                key,
                get: () => event[property],
                set: value => {
                  event[property] = value
                },
              })
            } else throw new Error('Unsupported numeric write reference')
            return ref
          }),
        selection,
        key,
      )
    },
  }
}
function owner(ctx: Frame): Pet | undefined {
  const source = scope(ctx).source
  return source.owner instanceof Pet ? source.owner : undefined
}
function ownerPlayer(ctx: Frame): Player | undefined {
  const holder = scope(ctx).source.owner
  return holder instanceof Player ? holder : holder instanceof Pet ? (holder.owner ?? undefined) : undefined
}
function directSkillEvent(ctx: Frame): UseSkillContext | undefined {
  const event = engines.get(ctx)?.parent
  return event instanceof UseSkillContext ? event : undefined
}
function skillPet(field: 'pet' | 'actualTarget' | 'hitTarget') {
  return selector(
    ctx => {
      const pet = nearestContext(ctx, UseSkillContext)?.[field]
      return pet ? [pet] : []
    },
    { target: field === 'pet' ? 'self' : field === 'actualTarget' ? 'skillTarget' : 'hitTarget' },
  )
}

export const targets: typeof C.targets = {
  skillActor: skillPet('pet'),
  skillTarget: skillPet('actualTarget'),
  hitTarget: skillPet('hitTarget'),
  skillTargetMarks: selector(ctx => [...(nearestContext(ctx, UseSkillContext)?.actualTarget?.marks ?? [])], {
    target: 'skillTarget',
  }),
  hitTargetMarks: selector(ctx => [...(nearestContext(ctx, UseSkillContext)?.hitTarget?.marks ?? [])], {
    target: 'hitTarget',
  }),
  fieldMarks: selector(ctx => [...scope(ctx).battle.marks], { target: 'field' }),
  sourceSkill: selector(ctx => {
    const source = scope(ctx).source
    return source instanceof SkillInstance ? [source] : []
  }),
  damageOriginPet: selector(ctx => {
    const event = nearestContext(ctx, DamageContext)
    const petId = event?.origin.petId
    const pet = petId && engine(ctx).battle.petMap.get(petId)
    return pet ? [pet] : []
  }),
  selfTeam: selector(ctx => [...(ownerPlayer(ctx)?.team ?? [])], { target: 'ally' }),
  selfActive: selector(ctx => {
    const player = ownerPlayer(ctx)
    return player ? [player.activePet] : []
  }),
  selfPlayerMarks: selector(ctx => [...(ownerPlayer(ctx)?.marks ?? [])], { target: 'selfPlayer' }),
  opponentPlayerMarks: selector(
    ctx => {
      const player = ownerPlayer(ctx)
      return player ? [...scope(ctx).battle.getOpponent(player).marks] : []
    },
    { target: 'opponentPlayer' },
  ),
  selfSkills: selector(ctx => [...(owner(ctx)?.skills ?? [])]),
  selfAvailableSkills: selector(ctx => {
    const pet = owner(ctx)
    return pet ? pet.skills.filter(skill => skill.rage <= pet.currentRage) : []
  }),
  ownerPet: selector(
    ctx => {
      const pet = owner(ctx)
      return pet ? [pet] : []
    },
    { target: 'self' },
  ),
  selfPlayer: selector(
    ctx => {
      const player = ownerPlayer(ctx)
      return player ? [player] : []
    },
    { target: 'selfPlayer' },
  ),
  opponentPlayer: selector(
    ctx => {
      const player = ownerPlayer(ctx)
      return player ? [scope(ctx).battle.getOpponent(player)] : []
    },
    { target: 'opponentPlayer' },
  ),
  opponentActive: selector(
    ctx => {
      const player = ownerPlayer(ctx)
      return player ? [scope(ctx).battle.getOpponent(player).activePet] : []
    },
    { target: 'opponent' },
  ),
  opponentMarks: selector(
    ctx => {
      const player = ownerPlayer(ctx)
      return player ? [...scope(ctx).battle.getOpponent(player).activePet.marks] : []
    },
    { target: 'opponent' },
  ),
  ownerMarks: selector(ctx => [...(scope(ctx).source.owner?.marks ?? [])], { target: 'self' }),
  sourceMark: selector(ctx => {
    const source = scope(ctx).source
    return source instanceof MarkInstanceImpl ? [source] : []
  }),
  markApplier: selector(ctx => {
    const { source, battle } = scope(ctx)
    const petId = source instanceof MarkInstanceImpl && source.appliedBy?.petId
    const pet = petId && battle.petMap.get(petId)
    return pet ? [pet] : []
  }),
}
function nearestContext<T extends AllContext>(ctx: Frame, kind: abstract new (...args: never[]) => T): T | undefined {
  let event: AllContext | null = engine(ctx).parent
  while (event) {
    if (event instanceof kind) return event
    event = event.parent
  }
  return undefined
}
export const contexts: typeof C.contexts = {
  battle: selector(ctx => [engine(ctx).battle], { target: 'field' }),
  effect: selector(ctx => {
    const event = nearestContext(ctx, EffectContext)
    return event ? [event] : []
  }),
  addMark: selector(ctx => {
    const event = nearestContext(ctx, AddMarkContext)
    return event ? [event] : []
  }),
  stack: selector(ctx => {
    const event = nearestContext(ctx, StackContext)
    return event ? [event] : []
  }),
  damage: selector(ctx => {
    const event = nearestContext(ctx, DamageContext)
    return event ? [event] : []
  }),
  damageSkill: selector(ctx => {
    const event = nearestContext(ctx, DamageContext)
    const origin = event?.origin
    if (!origin?.skillId || !origin.skillCategory) return []
    return [
      {
        id: origin.skillId,
        category: origin.skillCategory,
        element: event?.element ?? origin.skillElement,
        tags: origin.skillTags ?? [],
        hits: origin.hitCount ?? 1,
      },
    ]
  }),
  damageResult: selector(ctx => {
    const result = nearestContext(ctx, DamageContext)?.result
    return result ? [result] : []
  }),
  rage: selector(ctx => {
    const event = nearestContext(ctx, RageContext)
    return event ? [event] : []
  }),
  heal: selector(ctx => {
    const event = nearestContext(ctx, HealContext)
    return event ? [event] : []
  }),
  skillUse: selector(ctx => {
    const event = nearestContext(ctx, UseSkillContext)
    return event ? [event] : []
  }),
  switchPet: selector(ctx => {
    const event = nearestContext(ctx, SwitchPetContext)
    return event ? [event] : []
  }),
  consumeStack: selector(ctx => {
    const event = nearestContext(ctx, ConsumeStackContext)
    return event ? [event] : []
  }),
  nearestSkillUse: ctx => nearestContext(ctx, UseSkillContext),
}
function skillOrder(position: 'first' | 'last'): C.Condition {
  return ctx => {
    const skill = contexts.nearestSkillUse(ctx)
    const turn = nearestContext(ctx, TurnContext)
    if (!skill || !turn) return false
    const entries = position === 'first' ? turn.appledContexts : turn.contexts
    return entries.find(entry => entry instanceof UseSkillContext) === skill
  }
}
const healthTests = new WeakMap<object, C.SkillHealthTest>()
export function skillHealthTest(effect: object) {
  return healthTests.get(effect)
}
export const conditions: typeof C.conditions = {
  petHealth(subject, test) {
    const condition = subject.condition((_, pets) => pets.some(pet => test(pet.currentHp, pet.stat.maxHp)))
    if (subject === targets.ownerPet) healthTests.set(condition, (hp, _, max) => test(hp, max))
    if (subject === targets.skillTarget) healthTests.set(condition, (_, hp, __, max) => test(hp, max))
    return condition
  },
  skillHealth(test) {
    const condition: C.Condition = ctx => {
      const owner = ctx.read(targets.ownerPet.first())
      const target = ctx.read(targets.skillTarget.first())
      return !!owner && !!target && test(owner.currentHp, target.currentHp, owner.stat.maxHp, target.stat.maxHp)
    }
    healthTests.set(condition, test)
    return condition
  },
  markInCountingRound(ctx) {
    const { source, battle } = engine(ctx)
    return source instanceof MarkInstanceImpl && markInCountingRound(source, battle.currentTurn)
  },
  all<T extends C.Trigger>(...items: readonly C.Condition<T>[]) {
    const result = combinedConditions<C.Condition<T>>(ctx => items.every(item => item(ctx)), items)
    // Only conjuncts are necessary conditions. Never infer a gate across any/not.
    const tests = items.flatMap(item => healthTests.get(item) ?? [])
    if (tests.length) healthTests.set(result, (...args) => tests.every(test => test(...args)))
    return result
  },
  any: (...items) => combinedConditions(ctx => items.some(item => item(ctx)), items),
  not: item => combineRelations(ctx => !item(ctx), item),
  selfUsesSkill(ctx) {
    const source = engine(ctx).source
    if (ctx.parent instanceof DamageContext) {
      const origin = ctx.parent.origin
      return (
        !ctx.parent.isMarkDamage &&
        !!origin.skillId &&
        source.owner instanceof Pet &&
        source.owner.id === origin.petId &&
        (!(source instanceof SkillInstance) || source.id === origin.skillInstanceId)
      )
    }
    if (ctx.parent instanceof DefeatContext) {
      return (
        !!ctx.parent.skill &&
        source.owner === ctx.parent.killer &&
        (!(source instanceof SkillInstance) || source === ctx.parent.skill)
      )
    }
    const skill = contexts.nearestSkillUse(ctx)
    return !!skill && source.owner === skill.pet && (!(source instanceof SkillInstance) || source === skill.skill)
  },
  skillActorDiffersFromOwner(ctx) {
    if (ctx.parent instanceof DamageContext) {
      const origin = ctx.parent.origin
      return !ctx.parent.isMarkDamage && !!origin.skillId && !!origin.petId && owner(ctx)?.id !== origin.petId
    }
    const skill = contexts.nearestSkillUse(ctx)
    return !!skill && engine(ctx).source.owner !== skill.pet
  },
  ownerReceivesRage(ctx) {
    const event = ctx.parent
    return (
      event instanceof RageContext &&
      ownerPlayer(ctx) === event.target &&
      (!event.target.doubles || !owner(ctx) || owner(ctx) === event.pet)
    )
  },
  ownerReceivesDamageRage(ctx) {
    const event = ctx.parent,
      sourceOwner = engine(ctx).source.owner
    return (
      event instanceof RageContext &&
      event.reason === 'damage' &&
      event.parent instanceof DamageContext &&
      sourceOwner instanceof Pet &&
      sourceOwner === event.parent.target
    )
  },
  ownerUsesSkill: ctx => ctx.parent instanceof UseSkillContext && owner(ctx) === ctx.parent.pet,
  sourceOwnsEvent: ctx => {
    const event = ctx.parent,
      sourceOwner = engine(ctx).source.owner
    if (event instanceof UseSkillContext) return sourceOwner === event.pet
    if (event instanceof DamageContext || event instanceof HealContext) return sourceOwner === event.target
    if (
      event instanceof RageContext &&
      event.reason === 'damage' &&
      event.parent instanceof DamageContext &&
      sourceOwner instanceof Pet
    )
      return event.target.doubles ? sourceOwner === event.pet : sourceOwner.owner === event.target
    if (event instanceof EffectContext) return sourceOwner === event.source.owner
    if (event instanceof SwitchPetContext) return sourceOwner === event.switchInPet
    if (event instanceof StackContext) return sourceOwner === event.existingMark.owner
    if (event instanceof ConsumeStackContext) return sourceOwner === event.mark.owner
    return false
  },
  ownerIsDefeated: ctx => ctx.parent instanceof DefeatContext && owner(ctx) === ctx.parent.target,
  ownerIsSkillTarget: ctx => {
    const pet = owner(ctx)
    return pet !== undefined && pet === directSkillEvent(ctx)?.actualTarget
  },
  ownerIsHitTarget: ctx => {
    const pet = owner(ctx)
    return pet !== undefined && pet === directSkillEvent(ctx)?.hitTarget
  },
  ownerSwitchesIn: ctx => ctx.parent instanceof SwitchPetContext && owner(ctx) === ctx.parent.switchInPet,
  ownerLosesSwitchRage: ctx => {
    const pet = owner(ctx),
      event = ctx.parent
    return (
      pet !== undefined &&
      event instanceof RageContext &&
      event.modifiedType === 'reduce' &&
      event.reason === 'switch' &&
      event.parent instanceof SwitchPetContext &&
      event.target === event.parent.origin &&
      pet === event.parent.switchOutPet &&
      pet.owner === event.target
    )
  },
  ownerSwitchesOut: ctx => {
    const pet = owner(ctx)
    return pet !== undefined && ctx.parent instanceof SwitchPetContext && pet === ctx.parent.switchOutPet
  },
  ownerIsActive: ctx => owner(ctx)?.isActive() ?? false,
  firstSkillThisTurn: skillOrder('first'),
  lastSkillThisTurn: skillOrder('last'),
  ownerAddsMark: ctx =>
    ctx.parent instanceof AddMarkContext && engine(ctx).source.owner === ctx.parent.parent.source.owner,
  ownerReceivesMark: ctx => ctx.parent instanceof AddMarkContext && engine(ctx).source.owner === ctx.parent.target,
  statStageChange: (stat, direction) => ctx => {
    if (!(ctx.parent instanceof AddMarkContext)) return false
    const mark = ctx.parent.baseMark
    return (
      mark instanceof BaseStatLevelMark &&
      (stat === undefined ? ['atk', 'def', 'spa', 'spd', 'spe'].includes(mark.statType) : mark.statType === stat) &&
      mark.initialLevel !== 0 &&
      (direction === 'all' || (direction === 'up' ? mark.initialLevel > 0 : mark.initialLevel < 0))
    )
  },
  thisEffectCausedDamage: ctx => {
    const origin = nearestContext(ctx, DamageContext)?.result?.origin
    const source = engine(ctx)
    return (
      origin?.trigger === 'effect' && origin.executorId === source.source.id && origin.effectId === source.effect?.id
    )
  },
  thisEffectModifiedDamage: ctx => {
    const trace = nearestContext(ctx, DamageContext)?.result?.trace
    const id = damageRuleId(engine(ctx))
    return trace?.some(entry => entry.kind === 'modifier' && entry.id === id) ?? false
  },
  damageTargetBelongsToOtherPlayer: ctx => {
    const player = ownerPlayer(ctx),
      event = nearestContext(ctx, DamageContext)
    return !!player && !!event && player !== event.target.owner
  },
  selfBeDamaged: ctx => ctx.parent instanceof DamageContext && owner(ctx) === ctx.parent.target,
  selfBeHealed: ctx => ctx.parent instanceof HealContext && owner(ctx) === ctx.parent.target,
  chance: percent => {
    if (typeof percent === 'number' && !Number.isFinite(percent)) throw new Error('Expected finite probability')
    const args = [percent]
    const register = prepareInputs('chance', args)
    const result = chanceCondition<C.Condition>(ctx => {
      const amount = read(ctx, args[0])
      if (typeof amount !== 'number' || !Number.isFinite(amount)) throw new Error('Expected finite probability')
      return engine(ctx).battle.random() < amount / 100
    }, args[0])
    register(result)
    return result
  },
}
export const checks: typeof C.checks = { exists: () => (_ctx, selected) => selected.length > 0 }
function describeActions<T extends C.Trigger>(action: C.Action<T>, children: readonly C.Action<T>[]) {
  actionBindings.set(
    action,
    children.flatMap(item => actionBindings.get(item) ?? []),
  )
  combineOperations(action, children)
  return combineRelations(action, ...children)
}
export const actions: typeof C.actions = {
  custom: (parts, apply) => describeActions(ctx => apply(ctx), [...new Set([...parts, apply])]),
  choose: (condition, whenTrue, whenFalse) => {
    const action: typeof whenTrue = ctx => {
      engine(ctx as Frame).battle.executionBudget.chargeComputation()
      if (condition(ctx)) runAction(ctx as Frame, () => whenTrue(ctx))
      else if (whenFalse) runAction(ctx as Frame, () => whenFalse(ctx))
    }
    actionBindings.set(action, [
      ...(actionBindings.get(whenTrue) ?? []),
      ...(whenFalse ? (actionBindings.get(whenFalse) ?? []) : []),
    ])
    branchRelations(action, condition, whenTrue, whenFalse)
    combineOperations(action, [whenTrue, whenFalse])
    return action
  },
  sequence: (...actions) => {
    return describeActions(ctx => {
      for (const apply of actions) runAction(ctx as Frame, () => apply(ctx))
    }, actions)
  },
}
export const bindings: typeof C.bindings = {
  combine<A, B, R extends number | string | boolean, PA extends C.Presence, PB extends C.Presence>(
    left: C.BindingValue<A, PA>,
    right: C.BindingValue<B, PB>,
    project: (left: A, right: B) => R,
  ) {
    const a = plans.get(left),
      b = plans.get(right)
    if (!a || !b) throw new Error('Expected persistent plans')
    const reader: BoundReader = (ctx, evaluation) =>
      planValues
        .combine(
          {
            left: new ValuePlan(frame => a(ctx, frame)),
            right: new ValuePlan(frame => b(ctx, frame)),
          },
          ({ left: l, right: r }) => ({
            anchor: JSON.stringify([l.anchor, r.anchor]),
            value: l.value === undefined || r.value === undefined ? undefined : project(l.value as A, r.value as B),
          }),
        )
        .evaluate(evaluation)
    return binding(reader, left, right) as C.BindingValue<R, 'optional' extends PA | PB ? 'optional' : 'required'>
  },
}
export const values: typeof C.values = {
  effectState: field => value(ctx => ctx.getEffectState(field)),
  randomInt: (min, max) => {
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max || !Number.isSafeInteger(max - min + 1))
      throw new Error('Invalid random integer range')
    return value(ctx => engine(ctx).battle.randomInt(min, max))
  },
  combine<A, B, R, PA extends C.Presence, PB extends C.Presence>(
    left: C.Value<A, PA>,
    right: C.Value<B, PB>,
    project: (a: A, b: B) => R,
  ) {
    return formula(
      value<R, 'optional' extends PA | PB ? 'optional' : 'required'>(ctx => {
        const a = read(ctx, left) as A | undefined,
          b = read(ctx, right) as B | undefined
        return a === undefined || b === undefined ? undefined : project(a, b)
      }),
      left,
      right,
    )
  },
  choose: (condition, yes, no) => {
    const left = numericLiteral(yes)
    const right = numericLiteral(no)
    return chooseValue(
      value(ctx => {
        const selected = condition(ctx) ? left : right
        return selected !== null &&
          typeof selected === 'object' &&
          (readers.has(selected) || literalValues.has(selected))
          ? read(ctx, selected)
          : selected
      }),
      condition,
      left,
      right,
    )
  },
}
export const defineEffect: typeof C.defineEffect = definition =>
  Object.freeze({
    ...definition,
    triggers: Object.freeze([...definition.triggers]),
    tags: definition.tags ? Object.freeze([...definition.tags]) : undefined,
    parameters: definition.parameters ? Object.freeze({ ...definition.parameters }) : undefined,
    operations: snapshotOperations(definition.operations),
    markRelations: snapshotMarkRelations(definition.markRelations),
    bindings: definition.bindings ? Object.freeze({ ...definition.bindings }) : undefined,
  })
export const numberParam: typeof C.numberParam = options => parameter<number>(options, 'number')
export const booleanParam: typeof C.booleanParam = options => parameter<boolean>(options, 'boolean')
export const stringParam: typeof C.stringParam = options => parameter<string>(options, 'string')
function parameter<T extends ParameterScalar>(
  options: C.AuthoredParameterOptions<T> & { readonly legacyAddress?: string },
  kind: Parameters<typeof declareParameter>[2],
): C.Parameter<T> {
  if (options.role !== undefined && (kind !== 'number' || !isEffectRole(options.role)))
    throw new Error('Invalid effect parameter role')
  const result: C.Parameter<T> = Object.freeze(
    Object.assign(
      value<T>(ctx => {
        const parameters = frameParameters.get(ctx)
        if (!parameters) throw new Error('Missing authored parameter context')
        const { battle, source } = scope(ctx)
        return parameters.read(result, battle.configSystem, source)
      }),
      { parameter: true as const },
    ),
  )
  declareParameter(result, options, kind)
  return result
}

function assertWriteTarget(ctx: Frame, input: unknown): void {
  const target = input !== null && typeof input === 'object' ? (writes.get(input)?.target ?? input) : input
  const owner =
    target instanceof Pet || target instanceof MarkInstanceImpl || target instanceof SkillInstance
      ? target.owner
      : undefined
  const battle =
    target instanceof Player || target instanceof UseSkillContext
      ? target.battle
      : target instanceof Pet
        ? target.owner?.battle
        : owner && markOwnerBattle(owner)
  if ((target instanceof Pet && target.frozenBy) || (owner instanceof Pet && owner.frozenBy))
    throw new Error('Cannot change a frozen fusion member')
  if (battle !== engine(ctx).battle) throw new Error('Cross-battle or unowned write target')
}
/** Source identity survives detachment; only source lifecycle operations may use this exception. */
function assertMarkLifecycleTarget(ctx: Frame, mark: MarkInstance): void {
  if (mark instanceof MarkInstanceImpl && mark.owner === null && mark === engine(ctx).source) return
  assertWriteTarget(ctx, mark)
}
function finiteNumericInput(amount: unknown): number {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) throw new Error('Expected finite numeric input')
  return amount
}
function numeric<T>(
  input: number | C.Value<number, C.Presence>,
  apply: (ctx: Frame, target: T, amount: number) => void,
  validate?: (ctx: Frame, target: T) => void,
): C.Operator<T>
function numeric<T, Amount extends number>(
  input: number | C.Value<number, C.Presence>,
  apply: (ctx: Frame, target: T, amount: Amount) => void,
  validate: (ctx: Frame, target: T) => void,
  parseAmount: (amount: unknown) => Amount,
): C.Operator<T>
function numeric<T>(
  input: number | C.Value<number, C.Presence>,
  apply: (ctx: Frame, target: T, amount: number) => void,
  validate: (ctx: Frame, target: T) => void = assertWriteTarget,
  parseAmount?: (amount: unknown) => number,
): C.Operator<T> {
  return (ctx, selected) => {
    for (const target of selected) validate(ctx, target)
    const amount = read(ctx, input)
    if (amount === undefined && (input !== undefined || !parseAmount)) return
    const value = (parseAmount ?? finiteNumericInput)(amount)
    for (const target of selected) {
      validate(ctx, target)
      apply(ctx, target, value)
    }
  }
}
/** Context modifiers share ordering, missing-input and battle ownership rules. */
function modifyContext<T extends DamageContext | HealContext | RageContext>(
  input: { percent: number | C.Value<number, C.Presence>; delta: number | C.Value<number, C.Presence> },
  kind: string,
): C.Operator<T> {
  const { percent, delta } = input
  return (ctx, selected) => {
    for (const event of selected)
      if (event.battle !== engine(ctx).battle) throw new Error(`Cross-battle ${kind} context`)
    const p = read(ctx, percent)
    const d = read(ctx, delta)
    if (p === undefined || d === undefined) return
    if (typeof p !== 'number' || !Number.isFinite(p) || typeof d !== 'number' || !Number.isFinite(d))
      throw new Error('Expected finite numeric input')
    for (const event of selected) {
      if (event.battle !== engine(ctx).battle) throw new Error(`Cross-battle ${kind} context`)
      if (event instanceof DamageContext) event.addModified(p, d, damageRuleId(engine(ctx)))
      else event.addModified(p, d)
    }
  }
}
type DamageChange = Parameters<DamageContext['addRule']>[0]['change']
type StackPayment = number | 'all'
function damageReplacement(
  change: (ctx: Frame) => DamageChange | undefined,
  payment?: StackPayment,
): C.Operator<DamageContext> {
  return (ctx, selected) => {
    const source = engine(ctx)
    for (const event of selected) {
      if (event.battle !== source.battle) throw new Error('Cross-battle damage context')
      if (event !== source.parent || ![EffectTrigger.OnDamageReplacement, EffectTrigger.Shield].includes(ctx.trigger))
        throw new Error('Replacement requires the current proposed damage')
    }
    if (!selected.length) return
    const proposal = change(ctx)
    if (!proposal) return
    const stacks =
      payment !== undefined
        ? read(ctx, payment)
        : source.effect && activationCost(source.effect, source.battle.configSystem, source.source)
    if (stacks !== undefined && !(source.source instanceof MarkInstanceImpl))
      throw new Error('Damage replacement stack payment requires a mark')
    if (
      stacks !== undefined &&
      stacks !== 'all' &&
      (typeof stacks !== 'number' || !Number.isSafeInteger(stacks) || stacks < 0)
    )
      throw new Error('Expected nonnegative damage replacement cost')
    const cost: { mark: MarkInstance; stacks: StackPayment } | undefined =
      source.source instanceof MarkInstanceImpl && stacks !== undefined && stacks !== 0
        ? { mark: source.source, stacks }
        : undefined
    for (const event of selected) {
      event.addRule({
        id: damageRuleId(source),
        priority: source.effect?.priority,
        target: event.target,
        change: proposal,
        cost,
      })
    }
  }
}
function readDamageAmount(ctx: Frame, input: unknown): number | undefined {
  const result = read(ctx, input)
  if (result === undefined) return
  if (typeof result !== 'number' || !Number.isFinite(result) || result < 0)
    throw new Error('Expected a nonnegative finite damage amount')
  return result
}
/** Skill numeric actions read separately for every target, preserving list order. */
function modifySkillValues(
  input: Parameters<typeof C.ops.addPower>[0],
  apply: (event: UseSkillContext, amount: number) => void,
  consumption: 'all' | 'first' = 'all',
): C.Operator<UseSkillContext> {
  return (ctx, selected) => {
    selected.forEach(event => {
      if (event.battle !== engine(ctx).battle) throw new Error('Cross-battle skill context')
      const result = read(ctx, input)
      if (result === undefined) return
      const amounts = Array.isArray(result) ? result : [result]
      ;(consumption === 'first' ? amounts.slice(0, 1) : amounts).forEach(amount => {
        if (event.battle !== engine(ctx).battle) throw new Error('Cross-battle skill context')
        if (typeof amount !== 'number' || !Number.isFinite(amount)) throw new Error('Expected finite numeric input')
        apply(event, amount)
      })
    })
  }
}
/** Mark application setters read once and cycle values over targets, rather than re-reading per target. */
function setMarkApplicationValue(
  input: Parameters<typeof C.ops.setMarkDuration>[0],
  apply: (event: AddMarkContext, value: number) => void,
): C.Operator<AddMarkContext>
function setMarkApplicationValue<Amount extends number>(
  input: Parameters<typeof C.ops.setMarkDuration>[0],
  apply: (event: AddMarkContext, value: Amount) => void,
  parseAmount: (amount: unknown) => Amount,
): C.Operator<AddMarkContext>
function setMarkApplicationValue(
  input: Parameters<typeof C.ops.setMarkDuration>[0],
  apply: (event: AddMarkContext, value: number) => void,
  parseAmount?: (amount: unknown) => number,
): C.Operator<AddMarkContext> {
  return (ctx, selected) => {
    const validate = (event: AddMarkContext) => {
      if (event.battle !== engine(ctx).battle) throw new Error('Cross-battle mark application context')
    }
    selected.forEach(validate)
    const result = read(ctx, input)
    if (result === undefined && (input !== undefined || !parseAmount)) return
    const values = Array.isArray(result) ? result : [result]
    const amounts = parseAmount ? Array.from(values, parseAmount) : values
    selected.forEach((event, index) => {
      const amount = amounts[index % amounts.length]
      if (amount === undefined) return
      validate(event)
      apply(event, parseAmount ? amount : finiteNumericInput(amount))
    })
  }
}
/** Accuracy consumes the first value once, even when more than one context is selected. */
function modifyAccuracy(input: Parameters<typeof C.ops.addAccuracy>[0], set: boolean): C.Operator<UseSkillContext> {
  return (ctx, selected) => {
    for (const event of selected) if (event.battle !== engine(ctx).battle) throw new Error('Cross-battle skill context')
    const result = read(ctx, input)
    const amount = Array.isArray(result) ? result[0] : result
    if (amount === undefined) return
    if (typeof amount !== 'number' || !Number.isFinite(amount)) throw new Error('Expected finite numeric input')
    for (const event of selected) {
      if (event.battle !== engine(ctx).battle) throw new Error('Cross-battle skill context')
      if (set) event.setAccuracy(amount)
      else event.addAccuracy(amount)
    }
  }
}
/** Shared single read for non-numeric skill context changes. */
function skillContextInput<T>(
  input: unknown,
  parse: (ctx: Frame, value: unknown) => T,
  apply: (event: UseSkillContext, value: T) => void,
): C.Operator<UseSkillContext> {
  return (ctx, selected) => {
    for (const event of selected) if (event.battle !== engine(ctx).battle) throw new Error('Cross-battle skill context')
    const value = read(ctx, input)
    if (value === undefined) return
    const parsed = parse(ctx, value)
    for (const event of selected) {
      if (event.battle !== engine(ctx).battle) throw new Error('Cross-battle skill context')
      apply(event, parsed)
    }
  }
}
function skillOverride(
  priority: number,
  apply: (event: UseSkillContext, priority: number) => void,
): C.Operator<UseSkillContext> {
  if (!Number.isFinite(priority)) throw new Error('Expected finite override priority')
  return (ctx, selected) => {
    for (const event of selected) if (event.battle !== engine(ctx).battle) throw new Error('Cross-battle skill context')
    for (const event of selected) apply(event, priority)
  }
}
/** Static contributions sample inputs per target, and append on repeated execution. */
function addAttributeModifier<T extends Pet | SkillInstance>(
  attribute: string,
  operation: C.AttributeModifierOperation,
  amount: number | C.Value<number, C.Presence>,
  priority: Parameters<typeof C.ops.addAttributeModifier>[3] = 0,
  lifetime: 'sourceMark' | 'sourceMarkOrTargetSkill' = 'sourceMark',
): C.Operator<T> {
  assertAttributeModifierOperation(operation)
  return (ctx, selected) => {
    for (const target of selected) {
      assertWriteTarget(ctx, target)
      const value = read(ctx, amount),
        rank = read(ctx, priority)
      if (value === undefined) continue
      if (
        typeof value !== 'number' ||
        !Number.isFinite(value) ||
        (rank !== undefined && (typeof rank !== 'number' || !Number.isFinite(rank)))
      )
        throw new Error('Expected finite modifier input')
      assertWriteTarget(ctx, target)
      const source = engine(ctx).source
      const modifier = new Modifier(
        DurationType.binding,
        `${source.id}_${attribute}_${nanoid()}`,
        value,
        operation,
        rank ?? 0,
        source instanceof MarkInstanceImpl
          ? source
          : lifetime === 'sourceMarkOrTargetSkill' && target instanceof SkillInstance
            ? target
            : undefined,
      )
      const cleanup = target.attributeSystem.addModifier(attribute, modifier)
      modifier.followsMarkOwner = isOwnerContribution(engine(ctx).effect)
      if (source instanceof MarkInstanceImpl) source.attributeModifierCleanups.push(cleanup)
    }
  }
}
/** Shared sample order, ownership checks and source lifetime for parameter modifier operations. */
function parameterModifier<T extends ParameterTarget | MarkInstance = ParameterTarget>(
  amount: Parameters<typeof C.ops.addParameterModifier>[3],
  priority: Parameters<typeof C.ops.addParameterModifier>[4],
  install: (source: EffectContext<EffectTrigger>, target: T, value: ParameterScalar, rank: number) => () => void,
): C.Operator<T> {
  return (ctx, selected) => {
    for (const target of selected) {
      assertWriteTarget(ctx, target)
      const value = read(ctx, amount),
        rank = read(ctx, priority) ?? 0
      if (value === undefined) continue
      if (!isParameterScalar(value) || typeof rank !== 'number' || !Number.isFinite(rank))
        throw new Error('Expected finite parameter modifier input')
      assertWriteTarget(ctx, target)
      const source = engine(ctx)
      const cleanup = install(source, target, value, rank)
      if (source.source instanceof MarkInstanceImpl) source.source.attributeModifierCleanups.push(cleanup)
    }
  }
}
function installRule(
  source: EffectContext<EffectTrigger>,
  target: ParameterTarget | MarkInstance,
  key: string,
  filter: Pick<ConfigModifier, 'eventFilter' | 'skillFilter' | 'parameterFilter'>,
  operation: C.AttributeModifierOperation,
  value: number | boolean,
  priority: number,
) {
  const modifier = new ConfigModifier(
    ConfigDurationType.binding,
    nanoid(),
    value,
    ConfigModifierType[operation],
    priority,
    source.source,
  )
  Object.assign(modifier, filter)
  if (isOwnerContribution(source.effect)) modifier.followsMarkOwner = true
  return source.battle.configSystem.addScopedConfigModifier(key, modifier, target)
}

function percentageOf(base: number, percent: number) {
  if (percent < 0) throw new Error('Expected non-negative percentage')
  return settleMagnitude((base * percent) / 100, 'percentage amount')
}

function damageShare(percent: C.NumericInput) {
  return value<number, 'optional'>(ctx => {
    const result = nearestContext(ctx, DamageContext)?.result
    if (!result) return
    const rate = read(ctx, percent)
    if (rate !== undefined) return percentageOf(result.hpLoss, finiteNumericInput(rate))
  })
}

function healPet(ctx: Frame, pet: Pet, amount: number) {
  const source = engine(ctx)
  heal(new HealContext(source, source.source, pet, amount))
}

const operatorFactories: OperatorFactories = {
  castSkill:
    (input, { target = 'skill', rageCost = 'normal' } = {}) =>
    (ctx, selected) => {
      const effect = engine(ctx)
      if (!['skill', 'same'].includes(target) || !['normal', 'free'].includes(rageCost))
        throw new Error('Invalid follow-up skill options')
      const requested = read(ctx, input)
      if (requested === undefined) return
      for (const cast of selected) {
        if (effect.trigger !== EffectTrigger.SkillUseEnd || effect.parent !== cast)
          throw new Error('A follow-up cast requires the current SkillUseEnd context')
        if (cast.triggered) continue
        const skill = typeof requested === 'string' ? cast.battle.skillForCast(cast.pet, requested) : requested
        if (!(skill instanceof SkillInstance) || skill.owner !== cast.pet)
          throw new Error('Expected a skill of the caster')
        cast.followUpCasts.push({
          skill,
          target: target === 'same' ? cast.actualTarget : undefined,
          freeRage: rageCost === 'free',
        })
      }
    },
  deferSkillDamage: (holder, options) => (ctx, selected) => {
    if (!selected.length) return
    const timing =
      'afterTurns' in options
        ? { ...options, afterTurns: finiteNumericInput(read(ctx, options.afterTurns)) }
        : { ...options, afterActions: finiteNumericInput(read(ctx, options.afterActions)) }
    for (const cast of selected) deferSkillDamage(engine(ctx), cast, holder, timing)
  },
  setSkill:
    (input, updateConfig = false) =>
    (ctx, selected) => {
      for (const event of selected) assertWriteTarget(ctx, event)
      const skill = read(ctx, input) as SkillInstance | undefined
      if (skill === undefined) return
      if (!(skill instanceof SkillInstance)) throw new Error('Expected skill instance')
      assertWriteTarget(ctx, skill)
      for (const event of selected) {
        assertWriteTarget(ctx, event)
        assertWriteTarget(ctx, skill)
        event.setSkill(skill, updateConfig)
      }
    },
  executeKill: () => (ctx, selected) => {
    for (const target of selected) assertWriteTarget(ctx, target)
    for (const target of selected) {
      assertWriteTarget(ctx, target)
      if (target.isAlive && target.currentHp > 0) setEffectHp(engine(ctx), target, 0)
    }
  },
  addTemporaryEffect: input => (ctx, selected) => {
    const { battle } = engine(ctx)
    const phase =
      battle.configSystem.getCurrentPhaseOfType(PhaseType.Skill) ??
      battle.configSystem.getCurrentPhaseOfType(PhaseType.Turn) ??
      battle.phaseManager.getCurrentPhase()
    if (!phase) return
    for (const target of selected) assertWriteTarget(ctx, target)
    const effect = input instanceof Effect ? input : read(ctx, input)
    if (effect === undefined) return
    if (!(effect instanceof Effect)) throw new Error('Expected effect input')
    for (const target of selected) phase.addTemporaryEffect(target, effect)
  },
  setRage: amount =>
    numeric(amount, (ctx, target, n) => {
      const source = engine(ctx)
      if (target instanceof Player || target.owner) changeRage(new RageContext(source, target, 'effect', 'setting', n))
    }),
  setIgnoreShield: () => (ctx, selected) => {
    for (const event of selected) if (event.battle !== engine(ctx).battle) throw new Error('Cross-battle skill context')
    for (const event of selected) event.setIgnoreShield()
  },
  setSkillSureHit: input => (ctx, selected) => {
    for (const skill of selected) assertWriteTarget(ctx, skill)
    const flag = read(ctx, input)
    if (flag === undefined) return
    if (typeof flag !== 'boolean') throw new Error('Expected boolean input')
    for (const skill of selected) {
      assertWriteTarget(ctx, skill)
      skill.sureHit = flag
    }
  },
  addAttributeModifier,
  addSkillAttributeModifier: (attribute, operation, amount, options = {}) =>
    addAttributeModifier(attribute, operation, amount, options.priority, options.lifetime),
  win: () => (ctx, selected) => {
    if (!selected.length) return
    if (selected.length !== 1) throw new Error('Victory requires a single player')
    engine(ctx).battle.declareVictory(selected[0]!)
  },
  disableSelections: predicate => (ctx, selected) => {
    const event = engine(ctx).parent
    if (!(event instanceof DetermineSelectionsContext))
      throw new Error('Selection restrictions require OnDetermineSelections')
    for (const player of selected) assertWriteTarget(ctx, player)
    if (selected.includes(event.player)) ctx.ops.disableSelections(option => predicate(option, event.player))
  },
  disableContext: () => (ctx, selected) => {
    for (const event of selected)
      if (event.battle !== engine(ctx).battle) throw new Error('Cross-battle cancellable context')
    for (const event of selected) {
      if (event.battle !== engine(ctx).battle) throw new Error('Cross-battle cancellable context')
      event.available = false
    }
  },
  addMark: (mark, input = {}) => {
    const { stack, duration } = input
    return (ctx, selected) => {
      const source = engine(ctx)
      const validate = (target: MarkOwner) => {
        if (target !== source.battle) assertWriteTarget(ctx, target)
      }
      selected.forEach(validate)
      const base = mark instanceof BaseMark ? mark : read(ctx, mark)
      if (base === undefined) return
      if (!(base instanceof BaseMark)) throw new Error('Expected a base mark')
      const count = read(ctx, stack)
      const turns = read(ctx, duration)
      for (const amount of [count, turns])
        if (amount !== undefined && (typeof amount !== 'number' || !Number.isFinite(amount)))
          throw new Error('Expected finite numeric input')
      for (const target of selected) {
        validate(target)
        const event = new AddMarkContext(source, target, base, count as number | undefined, turns as number | undefined)
        if (input.start === 'nextRound')
          event.overrideConfig({ durationClock: { kind: 'globalRound', start: 'nextRound' } })
        addMark(event)
      }
    }
  },
  setMarkDuration: input => setMarkApplicationValue(input, (event, amount) => event.setDuration(amount)),
  setMarkStack: input => setMarkApplicationValue(input, (event, amount) => event.setStack(amount)),
  setStatLevelMarkLevel: input =>
    setMarkApplicationValue<StageLevel>(
      input,
      (event, amount) => {
        if (!(event.baseMark instanceof BaseStatLevelMark)) return
        event.baseMark = new BaseStatLevelMark(event.baseMark.statType, amount, event.baseMark.id)
        event.stack = Math.abs(amount)
      },
      raw => stageLevel(raw as number),
    ),
  setMarkMaxStack: input => setMarkApplicationValue(input, (event, amount) => event.setMaxStack(amount)),
  setMarkTransferOnSwitch: input => (ctx, selected) => {
    const validate = (event: AddMarkContext) => {
      if (event.battle !== engine(ctx).battle) throw new Error('Cross-battle mark application context')
    }
    selected.forEach(validate)
    const transfer = read(ctx, input)
    if (transfer === undefined) return
    if (typeof transfer !== 'boolean') throw new Error('Expected boolean mark configuration')
    for (const event of selected) {
      validate(event)
      event.setTransferOnSwitch(transfer)
    }
  },
  addPower: input => modifySkillValues(input, (event, amount) => event.addPower(amount)),
  amplifyPower: input => modifySkillValues(input, (event, amount) => event.amplifyPower(amount)),
  setMinimumTypeMultiplier: amount =>
    modifySkillValues(amount, (event, value) => {
      event.minimumTypeMultiplier = Math.max(event.minimumTypeMultiplier ?? 0, value)
    }),
  addCritRate: input => modifySkillValues(input, (event, amount) => event.addCritRate(amount)),
  addMultihitResult: input =>
    modifySkillValues(input, (event, amount) => {
      // The JS SDK retains its historical numeric behavior for old effects.
      const legacyEvent = event as { addMultihitResult(delta: number): void }
      legacyEvent.addMultihitResult(amount)
    }),
  setMultihit: input =>
    modifySkillValues(
      input,
      (event, amount) => {
        event.multihit = amount
      },
      'first',
    ),
  addAccuracy: input => modifyAccuracy(input, false),
  setAccuracy: input => modifyAccuracy(input, true),
  setSureHit: (priority = 0) => skillOverride(priority, (event, p) => event.setSureHit(p)),
  setSureMiss: (priority = -1) => skillOverride(priority, (event, p) => event.setSureMiss(p)),
  setSureCrit: (priority = 0) => skillOverride(priority, (event, p) => event.setSureCrit(p)),
  setSureNoCrit: (priority = -1) => skillOverride(priority, (event, p) => event.setSureNoCrit(p)),
  setActualTarget: input =>
    skillContextInput(
      input,
      (ctx, target) => {
        if (!(target instanceof Pet)) throw new Error('Expected Pet target')
        assertWriteTarget(ctx, target)
        return target
      },
      (event, target) => event.setActualTarget(target),
    ),
  setIgnoreStageStrategy: input =>
    skillContextInput(
      input,
      (_ctx, strategy) => stageStrategy(strategy),
      (event, strategy) => event.setIgnoreStageStrategy(strategy),
    ),
  cancelDamage: () => (ctx, selected) => {
    const evaluation = getDamageEvaluation()
    if (
      !evaluation ||
      engine(ctx).parent !== evaluation ||
      ![EffectTrigger.OnBeforeCalculateDamage, EffectTrigger.OnDamageReplacement].includes(ctx.trigger) ||
      selected.some(event => event !== evaluation)
    )
      throw new Error('Cancellation requires the current damage proposal')
    if (selected.length) evaluation.available = false
  },
  preventDamage: (options = {}) =>
    damageReplacement(ctx => {
      if (options.amount !== undefined && options.fraction !== undefined)
        throw new Error('Specify a prevention amount or fraction')
      const amount = readDamageAmount(ctx, options.amount)
      const fraction = readDamageAmount(ctx, options.fraction)
      if (
        (options.amount !== undefined && amount === undefined) ||
        (options.fraction !== undefined && fraction === undefined)
      )
        return
      if (fraction !== undefined && fraction > 1) throw new Error('Expected prevention fraction at most one')
      return { kind: 'prevent', amount, fraction }
    }, options.stacks),
  preventDamagePoints: (input, stacks) =>
    damageReplacement(ctx => {
      const amount = readDamageAmount(ctx, input)
      return amount === undefined ? undefined : { kind: 'prevent', amount: damagePoints(amount) }
    }, stacks),
  preventDamageFraction: (input, stacks) =>
    damageReplacement(ctx => {
      const fraction = readDamageAmount(ctx, input)
      return fraction === undefined ? undefined : { kind: 'prevent', fraction: damageFraction(fraction) }
    }, stacks),
  replaceDamageWithHeal: (fraction, stacks) =>
    damageReplacement(ctx => {
      const value = readDamageAmount(ctx, fraction)
      return value === undefined ? undefined : { kind: 'heal', fraction: value, source: engine(ctx) }
    }, stacks),
  surviveDamage: (hp, stacks) =>
    damageReplacement(ctx => {
      const value = readDamageAmount(ctx, hp)
      return value === undefined ? undefined : { kind: 'survive', hp: value }
    }, stacks),
  redirectDamage: target =>
    damageReplacement(ctx => {
      const recipient = read(ctx, target)
      if (recipient === undefined) return
      if (!(recipient instanceof Pet)) throw new Error('Expected damage redirect pet')
      assertWriteTarget(ctx, recipient)
      return { kind: 'redirect', target: recipient }
    }),
  spendRageForHit: coefficient => (ctx, selected) => {
    const frame = engine(ctx)
    if (ctx.trigger !== EffectTrigger.PreDamage || selected.length !== 1 || selected[0] !== ctx.parent)
      throw new Error('Hit payment requires the current PreDamage context')
    const factor = readDamageAmount(ctx, coefficient)
    if (factor === undefined) return
    const cast = selected[0]
    const caster = cast.pet
    if (caster.currentRage <= 0) return
    if (!Number.isFinite(caster.maxRage * factor)) throw new Error('Rage damage bonus must be finite')
    const payment = new RageContext(frame, caster, 'effect', 'reduce', caster.currentRage)
    changeRage(payment)
    if (payment.rageSpent > 0) {
      cast.paidDamageBonuses.push({ sourceId: damageRuleId(frame), delta: Math.floor(payment.rageSpent * factor) })
    }
  },
  payDamageStacks: (amount, fallback, paid) => (ctx, selected) => {
    const event = engine(ctx).parent
    if (!(event instanceof DamageContext) || ctx.trigger !== EffectTrigger.OnBeforeCalculateDamage)
      throw new Error('Stack payment requires damage evaluation')
    for (const mark of selected) assertWriteTarget(ctx, mark)
    let cost: number | 'all' = 'all'
    if (amount !== 'all') {
      const value = read(ctx, amount)
      if (value === undefined && amount !== undefined) return
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
        throw new Error('Expected nonnegative stack payment')
      cost = value
    }
    const modifier = selected.some(mark => (cost === 0 ? mark.isActive : event.reserveModifierCost(mark, cost)))
      ? paid
      : fallback
    if (modifier)
      event.addModified(
        finiteNumericInput(read(ctx, modifier.percent)),
        finiteNumericInput(read(ctx, modifier.delta)),
        damageRuleId(engine(ctx)),
      )
  },
  modifyDamage: input => modifyContext(input, 'damage'),
  setDamageThreshold:
    ({ min, max }) =>
    (ctx, selected) => {
      for (const event of selected)
        if (event.battle !== engine(ctx).battle) throw new Error('Cross-battle damage context')
      const lower = min === undefined ? undefined : read(ctx, min)
      const upper = max === undefined ? undefined : read(ctx, max)
      if (lower !== undefined && (typeof lower !== 'number' || !Number.isFinite(lower)))
        throw new Error('Expected finite numeric input')
      if (upper !== undefined && (typeof upper !== 'number' || !Number.isFinite(upper)))
        throw new Error('Expected finite numeric input')
      if (lower === undefined && upper === undefined) return
      for (const event of selected) {
        if (event.battle !== engine(ctx).battle) throw new Error('Cross-battle damage context')
        event.addThreshold(lower, upper, damageRuleId(engine(ctx)))
      }
    },
  modifyHeal: input => modifyContext(input, 'heal'),
  modifyRage: input => modifyContext(input, 'rage'),
  setMinimumRageBalance: minimum =>
    numeric(
      minimum,
      (_ctx, event, floor) => {
        if (floor < 0) throw new Error('Expected non-negative minimum rage')
        event.minimumBalance = Math.max(event.minimumBalance, floor)
      },
      (ctx, event) => {
        if (event.battle !== engine(ctx).battle) throw new Error('Cross-battle rage context')
      },
    ),
  limitRageGain: maximum =>
    numeric(
      maximum,
      (_ctx, event, amount) => event.limitGain(amount),
      (ctx, event) => {
        if (event.battle !== engine(ctx).battle) throw new Error('Cross-battle rage context')
      },
    ),
  heal: amount => numeric(amount, healPet),
  lifesteal: percent => operatorFactories.heal(damageShare(percent)),
  healByMaxHp: percent =>
    numeric<Pet>(percent, (ctx, pet, rate) => healPet(ctx, pet, percentageOf(pet.stat.maxHp, rate))),
  healByLostHp: percent =>
    numeric<Pet>(percent, (ctx, pet, rate) =>
      healPet(ctx, pet, percentageOf(Math.max(0, pet.stat.maxHp - pet.currentHp), rate)),
    ),
  reflectDamage: percent => operatorFactories.dealDamage(damageShare(percent)),
  dealDamage: (amount, options = {}) => {
    const { damageType = DamageType.Effect, element, policy = {}, credit } = options
    if (credit !== undefined && credit !== 'markApplier') throw new Error('Invalid effect damage credit')
    if (!Object.values(DamageType).includes(damageType) || (element !== undefined && typeof element !== 'string'))
      throw new Error('Invalid effect damage category or element')
    for (const [key, value] of Object.entries(policy)) {
      if (!['skillModifiers', 'shields', 'skillReactions'].includes(key) || typeof value !== 'boolean')
        throw new Error('Invalid effect damage policy')
    }
    const proposal = { damageType, element, policy: { ...policy }, credit }
    return numeric(amount, (ctx, pet, n) => {
      const source = engine(ctx)
      dealDamage(DamageContext.fromEffect(source, pet, n, proposal))
    })
  },
  addRage: amount =>
    numeric(amount, (ctx, target, n) => {
      const source = engine(ctx)
      if (target instanceof Player || target.owner)
        changeRage(new RageContext(source, target, 'effect', n < 0 ? 'reduce' : 'add', Math.abs(n)))
    }),
  reduceRage: amount =>
    numeric(amount, (ctx, target, n) => {
      const source = engine(ctx)
      if (target instanceof Player || target.owner) changeRage(new RageContext(source, target, 'effect', 'reduce', n))
    }),
  removeMark: () => (ctx, selected) => {
    for (const mark of selected) if (mark.isActive) assertMarkLifecycleTarget(ctx, mark)
    for (const mark of selected) {
      if (!mark.isActive) continue
      assertMarkLifecycleTarget(ctx, mark)
      const source = engine(ctx)
      removeMark(new RemoveMarkContext(source, mark))
    }
  },
  refreshMarkDuration: () => (ctx, marks) => {
    for (const mark of marks) assertMarkLifecycleTarget(ctx, mark)
    for (const mark of marks) {
      const duration = mark.config.duration
      if (mark.isActive && !mark.config.persistent && duration !== undefined) {
        rearmMarkClock(engine(ctx).battle, mark)
        mark.duration = duration
      }
    }
  },
  addMarkDuration: amount =>
    numeric(
      amount,
      (_ctx, mark, delta) => {
        if (mark.isActive && !mark.config.persistent) mark.duration = Math.max(0, mark.baseDuration + delta)
      },
      assertMarkLifecycleTarget,
    ),
  addStacks: amount => numeric(amount, (_ctx, mark, n) => addMarkStacks(mark, n), assertMarkLifecycleTarget),
  consumeStacks: (amount, onPaid) => {
    const operator: C.Operator<MarkInstance> = (ctx, selected) => {
      // A removal callback may detach a later member of this operation's selected collection.
      // Keep that identity valid only for this invocation, after initial ownership validation.
      const marks = [...selected]
      for (const mark of marks) assertMarkLifecycleTarget(ctx, mark)
      const requested = amount === 'all' ? 'all' : read(ctx, amount)
      if (requested === undefined) return
      const count = amount === 'all' ? 'all' : finiteNumericInput(requested)
      for (const mark of marks) {
        if (mark.isActive || mark.owner !== null) assertMarkLifecycleTarget(ctx, mark)
        const paid =
          count === 0
            ? mark.isActive
            : consumeMarkStacks(engine(ctx), mark, count === 'all' ? mark.stack : count, onPaid !== undefined) > 0
        if (onPaid && paid) runAction(ctx, () => onPaid(ctx))
      }
    }
    if (onPaid) actionBindings.set(operator, actionBindings.get(onPaid) ?? [])
    return operator
  },
  reverseStatStages: (options = {}) => {
    const stats = [...(options.stats ?? [])] as StatTypeWithoutHp[]
    const strategy = (options.strategy ?? 'positive') as CleanStageStrategy
    return (ctx, selected) => {
      for (const pet of selected) assertWriteTarget(ctx, pet)
      for (const pet of selected) {
        assertWriteTarget(ctx, pet)
        reverseStatStages(engine(ctx), pet, strategy, stats)
      }
    }
  },
  clearStatStages: (options = {}) => {
    const stats = [...(options.stats ?? [])] as StatTypeWithoutHp[]
    const strategy = (options.strategy ?? 'positive') as CleanStageStrategy
    return (ctx, selected) => {
      for (const pet of selected) assertWriteTarget(ctx, pet)
      for (const pet of selected) {
        assertWriteTarget(ctx, pet)
        for (const mark of pet.getClearableStatStageMarks(strategy, ...stats)) {
          assertWriteTarget(ctx, pet)
          ops.removeMark()(ctx, [mark])
        }
      }
    }
  },
  transferMarks:
    (input, { stackBonus = 0 } = {}) =>
    (ctx, selected) => {
      const target = selected[0]
      if (!target) return
      if (target !== engine(ctx).battle) assertWriteTarget(ctx, target)
      const marks = read(ctx, input) as readonly MarkInstance[]
      if (!Array.isArray(marks)) throw new Error('Expected a mark list')
      for (const mark of marks) assertMarkLifecycleTarget(ctx, mark)
      transferMarksWithStackBonus(engine(ctx), target, marks, finiteNumericInput(read(ctx, stackBonus)))
    },
  transferStatStages: (input, options = {}) => {
    const stats = [...(options.stats ?? [])] as StatTypeWithoutHp[]
    const strategy = (options.strategy ?? 'negative') as CleanStageStrategy
    return (ctx, selected) => {
      const source = read(ctx, input) as Pet | undefined
      const target = selected[0]
      if (!source || !target) return
      assertWriteTarget(ctx, source)
      assertWriteTarget(ctx, target)
      for (const mark of source.getClearableStatStageMarks(strategy, ...stats)) {
        assertWriteTarget(ctx, source)
        assertWriteTarget(ctx, target)
        reapplyStatStage(engine(ctx), target, mark)
        ops.removeMark()(ctx, [mark])
      }
    }
  },
  changeStatStage: (stat, amount) =>
    numeric<Pet, StageDelta>(
      amount,
      (ctx, pet, n) => addStatStage(engine(ctx), pet as Pet, stat as StatTypeWithoutHp, n),
      assertWriteTarget,
      raw => stageDelta(raw as number),
    ),
  add: amount => (ctx, selected) => {
    for (const ref of selected) assertWriteTarget(ctx, ref)
    const delta = read(ctx, amount)
    if (delta === undefined) return
    if (typeof delta !== 'number' || !Number.isFinite(delta)) throw new Error('Expected finite numeric input')
    for (const ref of selected) {
      assertWriteTarget(ctx, ref)
      const write = writes.get(ref)
      if (!write) throw new Error('Foreign write reference')
      let adjustment = delta
      if (write.key === 'currentHp') adjustment = Math.sign(delta) * settleMagnitude(Math.abs(delta), 'HP adjustment')
      if (write.key === 'priority') requireBattleInteger(delta, 'Skill priority adjustment')
      write.set(finiteMagnitude(write.get() + adjustment, 'modified value'))
    }
  },
  assign: amount =>
    numeric(amount, (_ctx, ref, n) => {
      const write = writes.get(ref)
      if (!write) throw new Error('Foreign write reference')
      write.set(n)
    }),
  setParameter: (catalog, reference, amount) => {
    const address = catalog.addressOf(reference)
    return (ctx, selected) => {
      for (const target of selected) assertWriteTarget(ctx, target)
      const value = read(ctx, amount)
      if (value === undefined) return
      if (!isParameterScalar(value)) throw new Error('Expected finite parameter value')
      for (const target of selected) assertWriteTarget(ctx, target)
      for (const target of selected) catalog.set(engine(ctx).battle.configSystem, address, value, target)
    }
  },
  addParameterModifier: (catalog, reference, operation, amount, priority = 0) => {
    const address = catalog.addressOf(reference)
    if (!['override', 'delta', 'percent', 'append', 'prepend'].includes(operation))
      throw new Error('Invalid parameter modifier operation')
    return parameterModifier(amount, priority, (source, target, value, rank) => {
      if (
        operation !== 'override' &&
        typeof value !== (operation === 'delta' || operation === 'percent' ? 'number' : 'string')
      )
        throw new Error('Invalid parameter modifier value')
      return catalog.modify(
        source.battle.configSystem,
        address,
        new ConfigModifier(
          ConfigDurationType.binding,
          nanoid(),
          value,
          ConfigModifierType[operation],
          rank,
          source.source,
        ),
        target,
      )
    })
  },
  addTaggedParameterModifier: (filter, operation, amount, priority = 0) => {
    const { tag, markId } = typeof filter === 'string' ? { tag: filter } : filter
    if (!tag) throw new Error('Expected parameter tag')
    if (!['delta', 'percent', 'override'].includes(operation)) throw new Error('Invalid tagged parameter operation')
    return parameterModifier(amount, priority, (source, target, value, rank) => {
      if (typeof value !== 'number') throw new Error('Expected finite parameter modifier input')
      return source.battle.configSystem.addTaggedConfigModifierSingle(
        { tag, markId },
        ConfigModifierType[operation],
        value,
        rank,
        ConfigDurationType.binding,
        source.source,
        target,
      )
    })
  },
  addSkillParameterModifier: (input, operation, amount, priority) =>
    operatorFactories.addEffectParameterModifier({ ...input, kind: 'skill' }, operation, amount, priority),
  addEffectParameterModifier: (input, operation, amount, priority = 0) => {
    if (!['delta', 'percent', 'override'].includes(operation)) throw new Error('Invalid effect parameter operation')
    const filter = normalizeEffectParameterFilter(input)
    return parameterModifier(amount, priority, (source, target, value, rank) => {
      if (typeof value !== 'number') throw new Error('Invalid effect parameter modifier input')
      return installRule(source, target, 'effectParameter', { parameterFilter: filter }, operation, value, rank)
    })
  },
  addSkillModifier: (input, attribute, operation, amount, priority = 0) => {
    assertAttributeModifierOperation(operation)
    if (!['power', 'accuracy', 'rage', 'priority'].includes(attribute)) throw new Error('Invalid skill attribute')
    const filter = normalizeSkillFilter(input)
    return parameterModifier(amount, priority, (source, target, value, rank) => {
      if (target instanceof SkillInstance || typeof value !== 'number') throw new Error('Invalid skill rule')
      if (operation !== 'percent' && attribute !== 'accuracy') requireBattleInteger(value, 'Skill modifier')
      return installRule(source, target, `skillAttribute:${attribute}`, { skillFilter: filter }, operation, value, rank)
    })
  },
  addMarkModifier: (input, field, operation, amount, priority = 0) => {
    if (operation !== 'override' || (field !== 'transferOnSwitch' && field !== 'keepOnSwitchOut'))
      throw new Error('Invalid mark switch rule')
    const filter = normalizeMarkFilter(input)
    return parameterModifier(amount, priority, (source, target, value, rank) => {
      if (target instanceof SkillInstance || typeof value !== 'boolean') throw new Error('Invalid mark rule')
      return installRule(source, target, `markSwitch:${field}`, { eventFilter: filter }, operation, value, rank)
    })
  },
  addEventModifier: (spec, operation, amount, priority = 0) => {
    const { event, field, filter } = normalizeEventModifier(spec)
    const key = eventModifierKey(event, field)
    if (operation !== 'delta' && operation !== 'override' && operation !== 'percent')
      throw new Error('Invalid event modifier operation')
    return parameterModifier(amount, priority, (source, target, value, rank) => {
      if (typeof value !== 'number') throw new Error('Invalid event modifier input')
      if (target instanceof SkillInstance && filter.target)
        throw new Error('A skill can only modify events it produces')
      if (event === 'addMark' && operation !== 'percent')
        requireBattleInteger(value, 'Mark modifier', operation === 'delta' ? undefined : field === 'duration' ? -1 : 0)
      return installRule(source, target, key, { eventFilter: filter }, operation, value, rank)
    })
  },
  bindTaggedParameter: input => {
    const options = { ...input }
    if (!options.tag) throw new Error('Expected parameter tag')
    if (!['delta', 'percent', 'override'].includes(options.operation))
      throw new Error('Invalid tagged parameter operation')
    const operator: C.Operator<ParameterTarget> = (ctx, selected) => {
      const source = engine(ctx)
      for (const target of selected) assertWriteTarget(ctx, target)
      if (!(source.source instanceof MarkInstanceImpl)) throw new Error('Binding requires a source mark')
      const binding = frameBindings.get(ctx)?.get(options.key)
      if (!binding || binding.value !== options.value) throw new Error('Undeclared authored binding')
      const config = source.battle.configSystem
      for (const target of selected) {
        assertWriteTarget(ctx, target)
        for (const parameter of config.getConfigKeysByTag(options, ConfigModifierType[options.operation])) {
          const value = bindValue(
            binding.definition,
            { source: source.source },
            { scope: target, parameter },
            undefined,
            false,
            true,
          )
          const modifier = new ConfigModifier(
            ConfigDurationType.binding,
            nanoid(),
            value,
            ConfigModifierType[options.operation],
            0,
            source.source,
          )
          try {
            source.source.attributeModifierCleanups.push(config.addScopedConfigModifier(parameter, modifier, target))
          } catch (error) {
            value.complete()
            throw error
          }
        }
      }
    }
    actionBindings.set(operator, [{ key: options.key, value: options.value }])
    return operator
  },
  shareEffort: (from, to) => (ctx, selected) => {
    if (!Object.hasOwn(StatTypeWithoutHp, from) || !Object.hasOwn(StatTypeWithoutHp, to))
      throw new Error('Expected two training stats')
    const stat = StatTypeWithoutHp[to]
    for (const pet of selected) {
      assertWriteTarget(ctx, pet)
      const effort = Math.min(255, pet.evs[to] + pet.evs[from])
      const bonus = pet.calculateStatWithoutHp(stat, effort) - pet.calculateStatWithoutHp(stat)
      if (bonus > 0) addAttributeModifier<Pet>(to, 'delta', bonus)(ctx, [pet])
    }
  },
  requireFusionPartner: input => (ctx, selected) => {
    const event = engine(ctx).parent
    if (!(event instanceof DetermineSelectionsContext || event instanceof UseSkillContext))
      throw new Error('Fusion check requires a selection or cast')
    const partner = read(ctx, input)
    for (const skill of selected) {
      assertWriteTarget(ctx, skill)
      if (skill.owner !== event.pet) continue
      const available = fusionPartner(event.pet, partner)
      if (event instanceof DetermineSelectionsContext) {
        if (!available) event.disable(option => option.type === 'use-skill' && option.skill === skill.id)
        else if (event.player.doubles) (event.player.doubles.fusionPartners ??= new Map()).set(skill.id, available.id)
      } else if (event.skill === skill) {
        const reserved = event.pet.owner?.doubles?.fusionPartners?.get(skill.id)
        if (!available || (reserved && available.id !== reserved)) event.available = false
      }
    }
  },
  fuse: (input, ...args) => {
    const [result, config] = args
    const build =
      typeof result === 'function'
        ? result
        : fusionOptions.parse({ ...fixedFusionOptions.parse(config), species: result })
    return (ctx, selected) => {
      if (!selected.length) return
      if (selected.length !== 1) throw new Error('Fusion requires one initiator')
      const actor = selected[0]
      assertWriteTarget(ctx, actor)
      const partner = fusionPartner(actor, read(ctx, input))
      const event = nearestContext(ctx, UseSkillContext)
      const reserved = event && actor.owner?.doubles?.fusionPartners?.get(event.skill.id)
      if (!partner || (reserved && partner.id !== reserved)) return
      const options =
        typeof build === 'function' ? fusionOptions.parse(build(fusionView(actor), fusionView(partner))) : build
      const request = prepareFusion(engine(ctx), actor, partner, options)
      request.turn = nearestContext(ctx, TurnContext)
      if (event) event.pendingFusion ??= request
      else completeFusion(request)
    }
  },
  separate: (config = {}) => {
    const build = typeof config === 'function' ? config : separationOptions.parse(config)
    return (ctx, selected) => {
      for (const joined of selected) {
        assertWriteTarget(ctx, joined)
        const pair = frozenMembers(joined)
        if (!pair) continue
        const options =
          typeof build === 'function'
            ? separationOptions.parse(build(fusionView(joined), fusionView(pair[0]), fusionView(pair[1])))
            : build
        const request = { joined, options }
        const event = nearestContext(ctx, DefeatContext)
        const switching = nearestContext(ctx, SwitchPetContext)
        if (event?.target === joined) event.pendingSeparation ??= request
        else if (switching?.switchOutPet === joined && joined.owner?.fieldPets.includes(joined))
          switching.pendingSeparation ??= request
        else completeSeparation(request)
      }
    }
  },
  transformPet: id => (ctx, selected) => {
    const { battle, source } = engine(ctx)
    const species = battle.lookupSpecies?.(id)
    if (!species) throw new Error(`Unknown content species: ${id}`)
    for (const pet of selected) {
      assertWriteTarget(ctx, pet)
      battle.transformationSystem.applyTransformation(pet, species, 'permanent', 0, source)
    }
  },
  replaceSkill: id => (ctx, selected) => {
    const { battle, source } = engine(ctx)
    const skill = battle.lookupSkill?.(id)
    if (!skill) throw new Error(`Unknown content skill: ${id}`)
    for (const target of selected) {
      assertWriteTarget(ctx, target)
      battle.transformationSystem.replaceSkill(target, skill, source)
    }
  },
  transformSkill: base => (ctx, selected) => {
    for (const target of selected) assertWriteTarget(ctx, target)
    const prototype = read(ctx, base)
    if (prototype === undefined) return
    if (!(prototype instanceof BaseSkill)) throw new Error('Expected skill prototype')
    for (const target of selected) assertWriteTarget(ctx, target)
    for (const target of selected) {
      assertWriteTarget(ctx, target)
      const source = engine(ctx)
      source.battle.transformationSystem.applyTransformation(target, prototype, 'temporary', 0, source.source)
    }
  },
  removeSkillTransformation: () => (ctx, selected) => {
    for (const target of selected) assertWriteTarget(ctx, target)
    for (const target of selected) {
      assertWriteTarget(ctx, target)
      engine(ctx).battle.transformationSystem.removeTransformation(target)
    }
  },
  bindAttribute: input => bindAttributeOperator<Pet>(input),
  bindSkillAttribute: input => bindAttributeOperator<SkillInstance>(input),
}
/** Guard at invocation: authors may retain an operator or invoke it without a Selector. */
// The factory map checks each implementation before the entry conversion erases its types.
export const ops: typeof C.ops = Object.fromEntries(
  Object.entries(operatorFactories).map(([name, factory]) => [
    name,
    (...args: never[]) => {
      const register = prepareInputs(name as keyof OperatorFactories, args)
      const operator = (factory as (...args: never[]) => C.Operator<unknown>)(...args)
      const guarded: C.Operator<unknown> = (frame, selected) => {
        if (getDamageEvaluation()) assertEvaluationOperation(name, selected, engine(frame))
        operator(frame, selected)
      }
      const bindings = actionBindings.get(operator)
      if (bindings) actionBindings.set(guarded, bindings)
      const describe = operatorDescriptions[name as keyof OperatorFactories]
      if (describe !== 'none') describe(guarded, ...args)
      registerOperator(guarded, name as keyof OperatorFactories, args, register(guarded))
      return guarded
    },
  ]),
) as unknown as typeof C.ops
function bindAttributeOperator<T extends Pet | SkillInstance>(
  input: C.AttributeBindingOptions<`${keyof Pet['stat']}` | 'power' | 'rage' | 'priority'>,
): C.Operator<T> {
  const options = { ...input }
  assertAttributeModifierOperation(options.operation)
  const operator: C.Operator<T> = (ctx, selected) => {
    const source = engine(ctx)
    for (const target of selected) assertWriteTarget(ctx, target)
    if (!(source.source instanceof MarkInstanceImpl)) throw new Error('Binding requires a source mark')
    const binding = frameBindings.get(ctx)?.get(options.key)
    if (!binding || binding.value !== options.value) throw new Error('Undeclared authored binding')
    for (const target of selected)
      installValueModifier({
        definition: binding.definition,
        args: { source: source.source },
        source: source.source,
        effectId: source.effect?.id ?? binding.definition.id,
        bindingKey: options.key,
        target,
        attribute: options.attribute,
        operation: options.operation,
        allowInitialMissing: true,
        stacking: options.stacking,
        followsMarkOwner: isOwnerContribution(source.effect),
      })
  }
  actionBindings.set(operator, [{ key: options.key, value: options.value }])
  return operator
}

function assertAttributeModifierOperation(operation: C.AttributeModifierOperation): void {
  if (operation !== 'delta' && operation !== 'percent' && operation !== 'override')
    throw new Error(`Invalid attribute modifier operation: ${operation}`)
}
/** Compile an inline or reusable authored definition into a battle effect. */
export function compileEffect<
  const T extends C.Trigger,
  const P extends Readonly<Record<string, C.Parameter<unknown>>> = Record<never, never>,
>(
  input: C.EffectDefinition<T, P>,
  options: {
    readonly source?:
      | { readonly kind: 'skill'; readonly id: string }
      | { readonly kind: 'petMark'; readonly id: string; readonly mark: BaseMark }
    readonly parameterSchemas?: Readonly<Record<string, ZodType>>
    readonly rejectLegacyAliases?: boolean
    readonly parameterValues?: Readonly<Record<string, string | number | boolean>>
  } = {},
) {
  const definition = defineEffect(input)
  if (
    definition.rebindOnOwnerTransfer &&
    (definition.triggers.length !== 1 ||
      definition.triggers[0] !== EffectTrigger.OnMarkCreated ||
      definition.when ||
      definition.consumesStacks)
  )
    throw new Error('Owner contributions require an unconditional OnMarkCreated initializer without consumption')
  const resolved = resolveInputs(definition)
  const parameterSet = new AuthoringParameters(
    definition.id,
    resolved.parameters,
    options,
    resolved.roles,
    resolved.negated,
    resolved.activation,
  )
  const source = options.source ? Object.freeze({ ...options.source }) : undefined
  const acceptsSource = (context: EffectContext<EffectTrigger>): boolean =>
    !source ||
    (source.kind === 'skill'
      ? context.source instanceof SkillInstance && context.source.baseId === source.id
      : context.source instanceof MarkInstanceImpl && context.source.base === source.mark)
  const bindings = compileBindings(
    definition.id,
    [
      ...(actionBindings.get(definition.apply) ?? []),
      ...Object.entries(definition.bindings ?? {}).map(([key, value]) => ({ key, value })),
    ],
    parameterSet,
  )
  const frame = (source: EffectContext<EffectTrigger>): C.EffectFrame<T> => {
    const result = {
      trigger: source.trigger,
      parent: source.parent,
      read: (input: unknown) => read(result as Frame, input),
      getEffectState: definition => getEffectState(source, definition),
      ops: {
        disableSelections: predicate =>
          runAction(result as Frame, () => {
            if (
              source.trigger !== EffectTrigger.OnDetermineSelections ||
              !(source.parent instanceof DetermineSelectionsContext)
            )
              throw new Error('Selection restrictions require OnDetermineSelections')
            source.parent.disable(predicate)
          }),
        setEffectState: (definition, value) =>
          runAction(result as Frame, () => setEffectState(source, definition, value)),
        modifyDamage: (event: DamageContext, change: { delta: number; percent: number }) => {
          runAction(result as Frame, () => {
            assertEvaluationOperation('modifyDamage', [event], source)
            if (event.battle !== source.battle) throw new Error('Cross-battle damage context')
            if (!(event instanceof DamageContext)) throw new Error('Expected damage context')
            event.addModified(change.percent, change.delta, damageRuleId(source))
          })
        },
      },
    } as C.EffectFrame<T>
    engines.set(result as Frame, source)
    scopes.set(result as Frame, source)
    frameBindings.set(result as Frame, bindings)
    frameParameters.set(result as Frame, parameterSet)
    return result
  }
  const parameters = definition.parameters ?? ({} as P)
  const effect = defineNativeEffect({
    id: definition.id as effectId,
    triggers: definition.triggers,
    priority: definition.priority,
    consumesStacks: definition.consumesStacks,
    tags: definition.tags,
    when:
      source || definition.when
        ? ctx => acceptsSource(ctx) && (!definition.when || definition.when(frame(ctx), parameters))
        : undefined,
    apply: ctx => {
      if (!acceptsSource(ctx)) throw new Error('Mismatched authored behavior source')
      const current = frame(ctx)
      runAction(current, () => definition.apply(current, parameters))
    },
  })
  effectBindings.set(effect, [...bindings.values()])
  if (definition.rebindOnOwnerTransfer) registerOwnerContribution(effect)
  compiledParameters.set(effect, parameterSet)
  const entries = new Map(parameterSet.descriptions.map(entry => [resolved.parameters[entry.name], entry]))
  const health = definition.when && healthTests.get(definition.when)
  if (health) healthTests.set(effect, health)
  compileOperations(effect, definition, entries)
  compileMarkRelations(effect, definition, resolved.parameters, entries)
  return effect
}
