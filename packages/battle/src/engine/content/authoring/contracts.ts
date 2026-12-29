import type { FusionOptions, FusionBuilder, SeparationOptions, SeparationBuilder } from '../../fusion'
export type { FusionView, FusionOptions, FusionBuilder, SeparationOptions, SeparationBuilder } from '../../fusion'
import type { EffectStateDefinition, EffectStateValues } from '../effect-state'
type EffectStateKind = keyof EffectStateValues
import type { DeferredDamageOptions } from '../../phase/skill'
import type { EffectDamageOptions, TriggerContextMap } from '../../context'
import type {
  AddMarkContext,
  MarkTargetContext,
  EffectContext,
  StackContext,
  ConsumeStackContext,
  DamageContext,
  HealContext,
  RageContext,
  UseSkillContext,
  SwitchPetContext,
  BaseMark,
  MarkInstance,
  Pet,
  Player,
  BaseSkill,
  SkillInstance,
  Battle,
  Effect,
  ParameterCatalog,
  EffectView,
} from './domain'
import type { Category, EffectTrigger, Element, PlayerSelection } from '@arcadia-eternity/const'
import type { NativeEffectTrigger } from '../native-effect'
import type { DamageFractionInput } from './damage-fraction'
import type { DamagePointsInput } from './damage-points'
import type { StageDeltaInput, StageLevelInput } from './stages'
import type { IntegerHitCounts, RolledHitCount } from '../../multihit'
import type { ModifierOperandWrite } from '../../attributeSystem'
import type { AttributeModifierPoints } from './attribute-modifier-points'
import type { ConfigModifierType, ConfigTagFilter } from '../../config'
import type { EventModifierSpec, MarkModifierFilter, MarkSwitchField } from '../../eventModifiers'
import type {
  EffectParameterModifierFilter,
  SkillModifierFilter,
  SkillParameterModifierFilter,
} from '../../skillModifiers'
export type {
  EventModifierSpec,
  MarkModifierFilter,
  MarkSwitchField,
  SkillModifierFilter,
  SkillParameterModifierFilter,
  EffectParameterModifierFilter,
}
import type { ScalarParameterSchema } from '../scalar-parameter-schema'
import type { MarkFilter, MarkOperation, MarkTarget, MarkRelationFilter } from '@arcadia-eternity/const'

export type { MarkFilter, MarkOperation, MarkTarget, MarkRelationFilter }

export type OperationName = keyof typeof ops
type StageStat = 'atk' | 'def' | 'spa' | 'spd' | 'spe'
export type OperationDeclaration = { readonly target?: MarkTarget } & (
  | {
      readonly operation: 'changeStatStage'
      readonly stat?: StageStat
      readonly direction?: 'up' | 'down'
    }
  | { readonly operation: OperationName; readonly stat?: never; readonly direction?: never }
)
export type OperationFilter = OperationName | OperationDeclaration
export type AuthoredOperation =
  | OperationName
  | (OperationDeclaration & { readonly parameters?: Partial<Record<SkillParameterRole, Parameter<number>>> })
export type EffectOperation = OperationDeclaration & { readonly effectId: string; readonly priorityDelta?: number }

export type EventMap = { [K in NativeEffectTrigger]: EffectView<TriggerContextMap[K]> }
export type Trigger = keyof EventMap
export type Presence = 'required' | 'optional'
type Scalar = number | string | boolean
type ParameterTarget = Pet | Player | SkillInstance
type ReadResult<T, P extends Presence> = P extends 'optional' ? T | undefined : T

declare const valueType: unique symbol
declare const bindingType: unique symbol
declare const referenceType: unique symbol

type PetAttributes = { [K in keyof Pet['stat'] as `${K}`]: Pet['stat'][K] }
type Attributes<T> = T extends Pet ? PetAttributes : T extends MarkInstance ? { stack: number } : Record<never, never>
type AttributeReadOptions<K> = K extends 'atk' | 'def' | 'spa' | 'spd' | 'spe'
  ? { readonly ignoreStageStrategy: StageStrategy }
  : never

/** Reusable single-value query. A map skips an absent input; it never supplies an invented zero. */
export interface Value<T, P extends Presence = 'required'> {
  readonly [valueType]: { readonly value: T; readonly presence: P }
  readonly map: <U>(project: (value: T) => U) => Value<U, P>
  readonly attribute: <K extends keyof Attributes<T>>(
    key: K,
    options?: AttributeReadOptions<K>,
  ) => Value<Attributes<T>[K], P>
  readonly capture: (options: { key: string; scope: 'binding' }) => BindingValue<T, P>
  readonly follow: (options: { key: string }) => BindingValue<T, P>
}

/** Explicit persistent plan, not a value readable with ctx.read or an arbitrary serializable closure. */
export interface BindingValue<T, P extends Presence = 'required'> {
  readonly [bindingType]: { readonly value: T; readonly presence: P }
  /** Pure scalar projection, recomputed when this input changes; no new temporal step. */
  readonly map: <U extends Scalar>(
    this: T extends Scalar ? BindingValue<T, P> : never,
    project: (value: T) => U,
  ) => BindingValue<U, P>
  readonly attribute: <K extends keyof Attributes<T>>(
    key: K,
    options?: AttributeReadOptions<K>,
  ) => BindingStep<Attributes<T>[K], P>
}

/** A new step must choose its temporal policy before an operator can consume it. */
export interface BindingStep<T, P extends Presence> {
  readonly capture: (options: { key: string; scope: 'binding' | 'input' }) => BindingValue<T, P>
  readonly follow: (options: { key: string }) => BindingValue<T, P>
}

/** Opaque, invariant write location. A number is not a number reference. */
export interface WritableRef<T> {
  readonly [referenceType]: (value: T) => T
}

export type MarkIds = string | readonly string[] | ReadonlySet<string>
export interface Selector<T> {
  readonly byMarkId: (this: Selector<MarkInstance>, ids: MarkIds) => Selector<MarkInstance>
  readonly byMark: (this: Selector<MarkInstance>, filter: MarkFilter) => Selector<MarkInstance>
  readonly where: (predicate: (value: T) => boolean) => Selector<T>
  readonly select: <U>(project: (value: T) => U) => Selector<U>
  /** Expand each current member in order; membership is queried again on every use. */
  readonly flatMap: <U>(project: (value: T) => readonly U[]) => Selector<U>
  /** Requery and fully shuffle on each use with battle RNG. Requires an immediate trigger frame. */
  readonly shuffled: () => Selector<T>
  readonly first: () => Value<T, 'optional'>
  /** Fresh ordered membership snapshot at each read. */
  readonly all: () => Value<readonly T[]>
  readonly condition: <K extends Trigger = Trigger>(evaluate: Evaluator<T, K>) => Condition<K>
  readonly apply: <K extends Trigger = Trigger>(operator: Operator<T, K>) => Action<K>
  // Deliberately bounded writable surface; does not make every Pet key writable.
  readonly property: (
    key: [T] extends [Pet] ? 'currentHp' : [T] extends [UseSkillContext] ? 'rage' | 'evasion' | 'priority' : never,
  ) => Selector<WritableRef<number>>
}

/** Copy a fixed membership list at definition time; members retain their domain identity. */
export declare function selectFrom<T>(members: readonly T[]): Selector<T>

interface FrameServices {
  readonly getEffectState: <K extends EffectStateKind>(definition: EffectStateDefinition<K>) => EffectStateValues[K]
  readonly read: <T, P extends Presence>(value: Value<T, P>) => ReadResult<T, P>
  readonly ops: {
    readonly setEffectState: <K extends EffectStateKind>(
      definition: EffectStateDefinition<K>,
      value: EffectStateValues[K],
    ) => void
    readonly modifyDamage: (event: DamageContext, change: { delta: number; percent: number }) => void
    readonly disableSelections: (predicate: (option: Readonly<PlayerSelection>) => boolean) => void
  }
}

/** Discriminated by trigger, including multi-trigger definitions. Parent is the direct triggering event. */
export type EffectFrame<T extends Trigger = Trigger> = {
  [K in T]: FrameServices & { readonly trigger: K; readonly parent: EventMap[K] }
}[T]
export type Condition<T extends Trigger = Trigger> = (ctx: EffectFrame<T>) => boolean
export type Action<T extends Trigger = Trigger> = (ctx: EffectFrame<T>) => void
export type Evaluator<T, K extends Trigger = Trigger> = (ctx: EffectFrame<K>, values: readonly T[]) => boolean
export type Operator<T, K extends Trigger = Trigger> = (ctx: EffectFrame<K>, targets: readonly T[]) => void

export interface Parameter<T> extends Value<T> {
  readonly parameter: true
}
export interface SkillEffectParameter {
  readonly effectId: string
  readonly name: string
  readonly address: string
  readonly defaultValue: Scalar
  readonly tags: readonly string[]
  readonly markId?: string
  readonly operations: readonly ConfigModifierType[]
  readonly roles?: readonly SkillParameterRole[]
}
export type MarkParameterRole =
  'probability' | 'probabilityMultiplier' | 'stack' | 'stackMultiplier' | 'stackLimit' | 'cost' | 'duration'
export type EffectParameterRole = keyof typeof import('./parameter-roles').effectRoles
export type SkillParameterRole = MarkParameterRole | EffectParameterRole
interface MarkRelation {
  readonly operation: MarkOperation
  readonly from?: MarkTarget
  readonly target?: MarkTarget
}
export type MarkRelationDeclaration = (
  | { readonly operation: 'transfer'; readonly from: MarkTarget; readonly target: MarkTarget }
  | { readonly operation: Exclude<MarkOperation, 'transfer'>; readonly from?: never; readonly target?: MarkTarget }
) & {
  readonly parameters?: Partial<Record<MarkParameterRole, Parameter<number>>>
} & ({ readonly markId: MarkIds; readonly mark?: never } | { readonly mark: MarkFilter; readonly markId?: never })
export interface SkillMarkRelation extends MarkRelation {
  readonly markId: string
  readonly effectId: string
  readonly stackAmounts?: readonly (number | 'default')[]
  readonly parameters: Readonly<Partial<Record<MarkParameterRole, readonly SkillEffectParameter[]>>>
}
export type AuthoredParameterOptions<T extends Scalar> = {
  readonly role?: T extends number ? EffectParameterRole : never
  readonly markId?: string
  readonly effectiveSchema?: ScalarParameterSchema<T>
  readonly operations?: readonly ConfigModifierType[]
  readonly tags?: readonly string[]
  readonly legacyAliases?: readonly string[]
} & (
  | { readonly default: T; readonly schema?: ScalarParameterSchema<T> }
  | { readonly default?: T; readonly schema: ScalarParameterSchema<T> }
)
export declare function numberParam(
  options: AuthoredParameterOptions<number> & {
    /** Retain an existing canonical address while migrating a native effect to the SDK. */
    readonly legacyAddress?: string
  },
): Parameter<number>
export declare function booleanParam(options: AuthoredParameterOptions<boolean>): Parameter<boolean>

export declare function stringParam(options: AuthoredParameterOptions<string>): Parameter<string>

type Parameters = Readonly<Record<string, Parameter<unknown>>>
export interface EffectDefinition<T extends Trigger, P extends Parameters> {
  readonly id: string
  readonly triggers: readonly T[]
  readonly priority?: number
  /** Damage evaluation reserves this cost. Other mark triggers pay before executing. */
  readonly consumesStacks?: number | 'all'
  /** Contribution-only OnMarkCreated initializer: rebuild for the new owner on transfer, without replaying creation events. */
  readonly rebindOnOwnerTransfer?: boolean
  readonly tags?: readonly string[]
  readonly parameters?: P
  readonly operations?: readonly AuthoredOperation[]
  readonly markRelations?: readonly MarkRelationDeclaration[]
  /** Declare plans used inside custom apply callbacks; composed actions are discovered automatically. */
  readonly bindings?: Readonly<Record<string, BindingValue<number, Presence>>>
  readonly when?: (ctx: NoInfer<EffectFrame<T>>, params: P) => boolean
  readonly apply: (ctx: NoInfer<EffectFrame<T>>, params: P) => void
}
export declare function defineEffect<
  const T extends Trigger,
  const P extends Parameters = Record<never, never>,
  const Id extends string = string,
>(definition: EffectDefinition<T, P> & { readonly id: Id }): EffectDefinition<T, P> & { readonly id: Id }

export declare const targets: {
  readonly ownerPet: Selector<Pet>
  /** Caster of the nearest skill use, even for effects owned by another pet. */
  readonly skillActor: Selector<Pet>
  /** Recipient of the nearest skill use after redirection. */
  readonly skillTarget: Selector<Pet>
  /** Pet tested for a hit or miss. Empty for uncontested self buffs. */
  readonly hitTarget: Selector<Pet>
  readonly skillTargetMarks: Selector<MarkInstance>
  readonly hitTargetMarks: Selector<MarkInstance>
  readonly fieldMarks: Selector<MarkInstance>
  /** Original damage actor, including a caster currently on the bench. */
  readonly damageOriginPet: Selector<Pet>
  readonly selfTeam: Selector<Pet>
  readonly selfActive: Selector<Pet>
  readonly selfPlayerMarks: Selector<MarkInstance>
  readonly opponentPlayerMarks: Selector<MarkInstance>
  readonly selfSkills: Selector<SkillInstance>
  /** Skills affordable by the source pet. */
  readonly selfAvailableSkills: Selector<SkillInstance>
  readonly sourceSkill: Selector<SkillInstance>
  /** Player controlling the source pet, independent of the skill actor. */
  readonly selfPlayer: Selector<Player>
  /** Opponent of the source pet's owner, independent of the skill target. */
  readonly opponentPlayer: Selector<Player>
  /** Opposing lead. A defeated lead keeps its position through SkillUseEnd. Use skillTarget for the actual recipient. */
  readonly opponentActive: Selector<Pet>
  /** Marks on the source pet's opposing active pet, independent of the skill target. */
  readonly opponentMarks: Selector<MarkInstance>
  readonly ownerMarks: Selector<MarkInstance>
  readonly sourceMark: Selector<MarkInstance>
  readonly markApplier: Selector<Pet>
}
export declare const contexts: {
  readonly battle: Selector<Battle>
  /** Nearest outer effect; excludes the effect currently executing. */
  readonly effect: Selector<EffectContext<EffectTrigger>>
  /** Nearest mark-application ancestor, queried independently on every read. */
  readonly addMark: Selector<AddMarkContext>
  /** Nearest stacking ancestor, queried independently on each use. */
  readonly stack: Selector<StackContext>
  readonly consumeStack: Selector<ConsumeStackContext>
  /** Nearest damage ancestor, queried independently on each use. */
  readonly damage: Selector<DamageContext>
  /** Skill metadata for this damage, including a mark-held deferred strike. */
  readonly damageSkill: Selector<{
    readonly id: string
    readonly category: Category
    readonly element?: Element
    readonly tags: readonly string[]
    readonly hits: number
  }>
  /** Immutable result of the nearest damage ancestor, available after commit. */
  readonly damageResult: Selector<NonNullable<DamageContext['result']>>
  readonly heal: Selector<HealContext>
  readonly rage: Selector<RageContext>
  readonly skillUse: Selector<UseSkillContext>
  /** Nearest switch ancestor, requeried independently on each use. */
  readonly switchPet: Selector<SwitchPetContext>
  /** Searches ancestry; unlike parent, a matching ancestor is not guaranteed. */
  readonly nearestSkillUse: (ctx: EffectFrame) => UseSkillContext | undefined
}
/** Pure predicate shared by skill resolution and the public decision view. */
export type SkillHealthTest = (ownerHp: number, targetHp: number, ownerMax: number, targetMax: number) => boolean
export declare const conditions: {
  readonly petHealth: (subject: Selector<Pet>, test: (hp: number, max: number) => boolean) => Condition
  readonly skillHealth: (test: SkillHealthTest) => Condition
  /** True for a source mark whose global round countdown is eligible in the current round. */
  readonly markInCountingRound: Condition
  readonly all: <T extends Trigger = Trigger>(...items: readonly Condition<T>[]) => Condition<T>
  readonly any: <T extends Trigger = Trigger>(...items: readonly Condition<T>[]) => Condition<T>
  readonly not: <T extends Trigger = Trigger>(item: Condition<T>) => Condition<T>
  readonly selfUsesSkill: Condition
  /** Nearest skill actor differs from source.owner; includes same-player bench and global owners. */
  readonly skillActorDiffersFromOwner: Condition
  /** Direct skill event owned by this source; unlike selfUsesSkill, no skill identity restriction. */
  readonly ownerUsesSkill: Condition
  /** Damage-derived rage belongs to the pet that lost HP, including redirected and deferred damage. */
  readonly ownerReceivesDamageRage: Condition
  /** Legacy checkSelf: compare source ownership with the subject of the direct event. */
  readonly sourceOwnsEvent: Condition
  /** Source pet is the target of BeforeDefeat or OnDefeat. */
  readonly ownerIsDefeated: Condition
  /** Owner is the direct skill event's effect recipient, independent of the hit check. */
  readonly ownerIsSkillTarget: Condition
  /** Owner is the direct skill event's hit target. Use OnHit or OnMiss to distinguish the result. */
  readonly ownerIsHitTarget: Condition
  /** Source pet is the incoming pet of the direct switch context. */
  readonly ownerSwitchesIn: Condition
  /** Source pet is the outgoing pet of the direct switch context. */
  readonly ownerSwitchesOut: Condition
  /** Direct switch-rage loss belongs to the source pet that is being switched out. */
  readonly ownerLosesSwitchRage: Condition
  /** Source pet currently occupies its player's active position. */
  readonly ownerIsActive: Condition
  /** Nearest skill and turn ancestors; first executed skill / last planned skill in queue order. */
  readonly firstSkillThisTurn: Condition
  readonly lastSkillThisTurn: Condition
  /** Direct mark application initiated by a source with the same owner; not target ownership. */
  readonly ownerAddsMark: Condition
  /** Direct application target equals the source owner, including a battle owner. */
  readonly ownerReceivesMark: Condition
  /** Direct event base-mark identity and initial sign; undefined stat accepts all five battle stats. */
  readonly statStageChange: (stat: StageStat | undefined, direction: 'up' | 'down' | 'all') => Condition
  /** This instance contributed a numeric modifier to the committed damage ancestor. */
  readonly thisEffectModifiedDamage: Condition
  /** The current effect and its source instance proposed the committed damage. */
  readonly thisEffectCausedDamage: Condition
  /** Nearest damage target belongs to a different player than the source pet. */
  readonly damageTargetBelongsToOtherPlayer: Condition
  /** Matches the recipient pet in doubles, or the whole side for a player-owned source. */
  readonly ownerReceivesRage: Condition
  readonly selfBeDamaged: Condition
  readonly selfBeHealed: Condition
  /** One battle RNG draw on each call, including 0 and 100; short-circuiting is owned by the caller. */
  readonly chance: (percent: number | Value<number>) => Condition
}
export declare const checks: {
  readonly exists: <T>() => Evaluator<T>
}
export declare const actions: {
  readonly custom: <T extends Trigger = Trigger>(parts: readonly Action<T>[], apply: Action<T>) => Action<T>
  /** Evaluate once at execution and run only the chosen action. Missing else is a no-op. */
  readonly choose: <T extends Trigger = Trigger>(
    condition: Condition<T>,
    whenTrue: Action<T>,
    whenFalse?: Action<T>,
  ) => Action<T>
  /** Each action queries independently, in order; no implicit success gate or shared capture. */
  readonly sequence: <T extends Trigger = Trigger>(...actions: readonly Action<T>[]) => Action<T>
}
export declare const bindings: {
  /** Evaluate both plans left to right; preserve each input's capture/follow policy. */
  readonly combine: <A, B, R extends Scalar, PA extends Presence, PB extends Presence>(
    left: BindingValue<A, PA>,
    right: BindingValue<B, PB>,
    project: (left: A, right: B) => R,
  ) => BindingValue<R, 'optional' extends PA | PB ? 'optional' : 'required'>
}
export declare const values: {
  /** Read the source entity's state. Mark bindings can capture it without a trigger event. */
  readonly effectState: <K extends EffectStateKind>(field: EffectStateDefinition<K>) => Value<EffectStateValues[K]>
  /** Inclusive safe-integer bounds; draw once on each immediate read, never in a persistent plan. */
  readonly randomInt: (min: number, max: number) => Value<RolledHitCount>

  /** Read left then right once, including an absent left; project only when both exist. */
  readonly combine: <A, B, R, PA extends Presence, PB extends Presence>(
    left: Value<A, PA>,
    right: Value<B, PB>,
    project: (left: A, right: B) => R,
  ) => Value<R, 'optional' extends PA | PB ? 'optional' : 'required'>
  /** Lazy branches, freshly evaluated at the consumer's read. */
  readonly choose: <T>(condition: Condition, yes: T | Value<T>, no: T | Value<T>) => Value<T>
}

export type NumericInput = number | Value<number, Presence>
type SelectedNumber<I extends NumericInput> = I extends number
  ? I
  : I extends Value<infer N extends number, Presence>
    ? N
    : never
type StringInput = string | Value<string, Presence>
type ScalarInput = Scalar | Value<Scalar, Presence>
type ParameterModifierArguments =
  | [operation: 'delta' | 'percent', amount: NumericInput, priority?: NumericInput]
  | [operation: 'append' | 'prepend', amount: StringInput, priority?: NumericInput]
  | [operation: 'override', amount: ScalarInput, priority?: NumericInput]
// Mark options treat an absent queried property as a request for the mark default.
type DefaultedNumericInput = NumericInput | Value<number | undefined, Presence>
type StageStrategy = 'none' | 'all' | 'positive' | 'negative'
type PowerInput = NumericInput | Value<readonly number[], Presence>
type SelectedPowerNumber<I extends PowerInput> =
  I extends Value<readonly (infer N extends number)[], Presence> ? N : SelectedNumber<Extract<I, NumericInput>>

export type AttributeModifierOperation = 'delta' | 'percent' | 'override'
export type SkillAttribute = 'accuracy' | 'power' | 'rage' | 'priority'
// A fractional literal lets the engine's operand contract classify the key and operation.
type DiscreteModifier<A, O> = ModifierOperandWrite<A, O, 0.5> extends never ? true : false
type ValidModifierNumber<A, O, N extends number> = N extends AttributeModifierPoints
  ? DiscreteModifier<A, O> extends true
    ? N
    : never
  : N extends object
    ? never
    : number extends N
      ? DiscreteModifier<A, O> extends true
        ? never
        : N
      : ModifierOperandWrite<A, O, N> extends never
        ? never
        : N
type CheckedModifierNumber<A, O, N extends number> = [N] extends [ValidModifierNumber<A, O, N>] ? unknown : never
type CheckedAttributeBinding<
  A extends string,
  O extends AttributeModifierOperation,
  N extends number,
> = AttributeBindingOptions<A, O, N> & { value: NoInfer<CheckedModifierNumber<A, O, N>> }

export type SkillModifierArguments<
  A extends SkillAttribute,
  O extends AttributeModifierOperation,
  I extends NumericInput,
> = [
  filter: SkillModifierFilter,
  attribute: A,
  operation: O,
  amount: I & NoInfer<CheckedModifierNumber<A, O, SelectedNumber<I>>>,
  priority?: NumericInput,
]

export declare const ops: {
  /**
   * Queue a catalog skill ID or owned instance after the primary cast. Each queued cast uses
   * its normal target and rage cost by default and cannot enqueue further casts.
   */
  readonly castSkill: (
    skill: string | Value<string | SkillInstance, Presence>,
    options?: { target?: 'skill' | 'same'; rageCost?: 'normal' | 'free' },
  ) => Operator<UseSkillContext, EffectTrigger.SkillUseEnd>
  readonly deferSkillDamage: (
    mark: BaseMark,
    options: DeferredDamageOptions,
  ) => Operator<UseSkillContext, EffectTrigger.BeforeHit>
  /** Bind one effect to Skill, then Turn, then current phase; no phase means no value read. */
  readonly addTemporaryEffect: (
    effect: Effect<EffectTrigger> | Value<Effect<EffectTrigger>, Presence>,
  ) => Operator<SkillInstance | MarkInstance>
  /** Apply a floor to the element matchup of this use. */
  readonly setMinimumTypeMultiplier: (amount: NumericInput) => Operator<UseSkillContext>
  /** Bypass shields for the selected skill uses; leaves the skill instance default unchanged. */
  readonly setIgnoreShield: () => Operator<UseSkillContext>
  /** Assign through a rage phase, retaining the RageChange event and clamping rules. */
  readonly setRage: (value: NumericInput) => Operator<Pet | Player>
  /** Assign a persistent instance flag; unlike setSureHit this does not create a use-context override. */
  readonly setSkillSureHit: (value: boolean | Value<boolean, Presence>) => Operator<SkillInstance>
  /** Sample once, then replace the scoped base parameter; this is not a source-owned modifier. */
  readonly setParameter: (
    catalog: ParameterCatalog,
    reference: string,
    value: ScalarInput,
  ) => Operator<ParameterTarget | MarkInstance>
  /** Resolve a parameter alias at construction; sample amount and priority per target at execution. */
  readonly addParameterModifier: (
    catalog: ParameterCatalog,
    reference: string,
    ...modifier: ParameterModifierArguments
  ) => Operator<ParameterTarget | MarkInstance>
  /** Sample amount and priority per target; match currently registered tagged parameters and bind cleanup to source marks. */
  readonly addTaggedParameterModifier: (
    filter: ConfigTagFilter,
    operation: AttributeModifierOperation,
    amount: NumericInput,
    priority?: NumericInput,
  ) => Operator<ParameterTarget | MarkInstance>
  readonly addSkillParameterModifier: (
    filter: SkillParameterModifierFilter,
    operation: 'delta' | 'percent' | 'override',
    amount: NumericInput,
    priority?: NumericInput,
  ) => Operator<ParameterTarget>
  readonly addEffectParameterModifier: (
    filter: EffectParameterModifierFilter,
    operation: 'delta' | 'percent' | 'override',
    amount: NumericInput,
    priority?: NumericInput,
  ) => Operator<ParameterTarget | MarkInstance>
  readonly addEventModifier: (
    spec: EventModifierSpec,
    operation: AttributeModifierOperation,
    amount: NumericInput,
    priority?: NumericInput,
  ) => Operator<ParameterTarget>
  readonly addSkillModifier: <
    const A extends SkillAttribute,
    const O extends AttributeModifierOperation,
    const I extends NumericInput,
  >(
    ...args: SkillModifierArguments<A, O, I>
  ) => Operator<Pet | Player>
  readonly addMarkModifier: (
    filter: MarkModifierFilter,
    field: MarkSwitchField,
    operation: 'override',
    amount: boolean | Value<boolean, Presence>,
    priority?: NumericInput,
  ) => Operator<Pet | Player>
  /** Append a source-mark-owned value plan to each currently tagged parameter; later registrations do not join. */
  readonly bindTaggedParameter: (options: {
    key: string
    tag: string
    markId?: string
    operation: AttributeModifierOperation
    value: BindingValue<number, Presence>
  }) => Operator<ParameterTarget>
  /** Read a prototype once, then install a temporary priority-zero transformation preserving effects. */
  readonly transformSkill: (base: Value<BaseSkill, Presence>) => Operator<SkillInstance>
  /** Disable a fusion-only skill while no eligible partner is available. */
  readonly requireFusionPartner: (
    partner: Value<Pet, Presence>,
  ) => Operator<SkillInstance, EffectTrigger.OnDetermineSelections | EffectTrigger.BeforeUseSkillCheck>
  /** Fuse a deployed pet with a living teammate selected by the effect. Skill triggers commit after SkillUseEnd. */
  readonly fuse: (
    partner: Value<Pet, Presence>,
    ...result: [species: string, options: FusionOptions] | [build: FusionBuilder]
  ) => Operator<Pet>
  /** Restore the original pets, optionally choosing HP, retained marks, stages and field occupant. */
  readonly separate: (options?: SeparationOptions | SeparationBuilder) => Operator<Pet>
  /** Change form for the rest of this battle, preserving existing mark contributions. */
  readonly transformPet: (speciesId: string) => Operator<Pet>
  /** Replace an equipped skill in place, including its effects, for the rest of this battle. */
  readonly replaceSkill: (skillId: string) => Operator<SkillInstance>
  /** Add the trained stat difference from sharing another stat's effort, without editing team data. */
  readonly shareEffort: (
    from: 'atk' | 'def' | 'spa' | 'spd' | 'spe',
    to: 'atk' | 'def' | 'spa' | 'spd' | 'spe',
  ) => Operator<Pet>
  /** Remove the latest transformation record through the existing lifecycle; older records can remain. */
  readonly removeSkillTransformation: () => Operator<SkillInstance>
  /** Sample amount then priority separately per target; source marks own cleanup. */
  readonly addAttributeModifier: <
    const A extends keyof PetAttributes,
    const O extends AttributeModifierOperation,
    const I extends NumericInput,
  >(
    attribute: A,
    operation: O,
    amount: I & NoInfer<CheckedModifierNumber<A, O, SelectedNumber<I>>>,
    priority?: NumericInput,
  ) => Operator<Pet>
  readonly addSkillAttributeModifier: <
    const A extends SkillAttribute,
    const O extends AttributeModifierOperation,
    const I extends NumericInput,
  >(
    attribute: A,
    operation: O,
    amount: I & NoInfer<CheckedModifierNumber<A, O, SelectedNumber<I>>>,
    options?: { priority?: NumericInput; lifetime?: 'sourceMark' | 'sourceMarkOrTargetSkill' },
  ) => Operator<SkillInstance>

  readonly win: () => Operator<Player>
  readonly disableSelections: (
    predicate: (option: Readonly<PlayerSelection>, player: Player) => boolean,
  ) => Operator<Player>
  /** Cancel a pending skill, mark application, rage change, stack consumption or outer effect; no rollback of prior writes. */
  readonly disableContext: () => Operator<
    | UseSkillContext
    | AddMarkContext
    | MarkTargetContext
    | HealContext
    | RageContext
    | ConsumeStackContext
    | EffectContext<EffectTrigger>
  >
  /** Restore the configured duration on active, timed marks. */
  readonly refreshMarkDuration: () => Operator<MarkInstance>
  /** Adjust the remaining base duration. Negative values shorten it. Expiry runs at the mark's next eligible tick. */
  readonly addMarkDuration: (amount: NumericInput) => Operator<MarkInstance>
  /** Read mark, stack, duration once, in that order. Missing mark skips; missing options use mark defaults. */
  readonly addMark: (
    mark: BaseMark | Value<BaseMark, Presence>,
    options?: { stack?: DefaultedNumericInput; duration?: DefaultedNumericInput; start?: 'nextRound' },
  ) => Operator<Pet | Battle | Player>
  /** Read once per selected context; apply every number in order, with no rounding. */
  readonly addPower: (amount: PowerInput) => Operator<UseSkillContext>
  /** Read once; cycle the supplied values over selected application contexts. Empty input skips. */
  readonly setMarkDuration: (amount: PowerInput) => Operator<AddMarkContext>
  readonly setMarkStack: (amount: PowerInput) => Operator<AddMarkContext>
  /** Read once and cycle signed integer levels across pending stat-stage marks, synchronizing their stack magnitudes. */
  readonly setStatLevelMarkLevel: <const I extends PowerInput>(
    amount: I & NoInfer<[SelectedPowerNumber<I>] extends [StageLevelInput<SelectedPowerNumber<I>>] ? unknown : never>,
  ) => Operator<AddMarkContext>
  readonly setMarkMaxStack: (amount: PowerInput) => Operator<AddMarkContext>
  /** Read once; configure transfer to the incoming pet, independently of keepOnSwitchOut. */
  readonly setMarkTransferOnSwitch: (value: boolean | Value<boolean, Presence>) => Operator<AddMarkContext>
  readonly amplifyPower: (amount: PowerInput) => Operator<UseSkillContext>
  /** Read once per selected skill context and apply every supplied value in order, clamping each update. */
  readonly addCritRate: (amount: PowerInput) => Operator<UseSkillContext>
  /** Read per context; add every supplied integer to the currently resolved hit count. */
  readonly addMultihitResult: <const I extends PowerInput>(
    amount: I & NoInfer<IntegerHitCounts<SelectedPowerNumber<I>>>,
  ) => Operator<UseSkillContext>
  /** Read per context; set the initial scalar hit count from the first integer value. Empty input skips. */
  readonly setMultihit: <const I extends PowerInput>(
    amount: I & NoInfer<IntegerHitCounts<SelectedPowerNumber<I>>>,
  ) => Operator<UseSkillContext>
  /** Read once per invocation; the first value applies to all selected contexts. Empty input skips. */
  readonly addAccuracy: (amount: PowerInput) => Operator<UseSkillContext>
  readonly setAccuracy: (amount: PowerInput) => Operator<UseSkillContext>
  /** Append an override; existing context resolution chooses highest priority, last entry on ties. */
  readonly setSureHit: (priority?: number) => Operator<UseSkillContext>
  readonly setSureMiss: (priority?: number) => Operator<UseSkillContext>
  readonly setSureCrit: (priority?: number) => Operator<UseSkillContext>
  readonly setSureNoCrit: (priority?: number) => Operator<UseSkillContext>
  /** Read once at execution; absent target skips without changing the current target. */
  readonly setActualTarget: (target: Value<Pet, Presence>) => Operator<UseSkillContext>
  /** Read one skill once; optionally refresh the use fields through UseSkillContext.setSkill. */
  readonly setSkill: (skill: Value<SkillInstance, Presence>, updateConfig?: boolean) => Operator<UseSkillContext>
  readonly setIgnoreStageStrategy: (
    strategy: StageStrategy | Value<StageStrategy, Presence>,
  ) => Operator<UseSkillContext>
  /** Cancel the active proposal and release its conditional costs. */
  readonly cancelDamage: () => Operator<DamageContext>
  /** Legacy prevention. With neither amount nor fraction, prevent all remaining damage. */
  readonly preventDamage: (options?: {
    amount?: NumericInput
    fraction?: NumericInput
    stacks?: number | 'all'
  }) => Operator<DamageContext>
  /** Prevent a whole number of damage points. An absent selected value skips the rule and its cost. */
  readonly preventDamagePoints: <const I extends NumericInput>(
    amount: I & NoInfer<DamagePointsInput<SelectedNumber<I>> extends never ? never : unknown>,
    stacks?: number | 'all',
  ) => Operator<DamageContext>
  /** Prevent a fraction of the damage remaining at settlement, in the inclusive range [0, 1]. */
  readonly preventDamageFraction: <const I extends NumericInput>(
    fraction: I &
      NoInfer<
        [I] extends [Value<never, 'optional'>]
          ? unknown
          : DamageFractionInput<SelectedNumber<I>> extends never
            ? never
            : unknown
      >,
    stacks?: number | 'all',
  ) => Operator<DamageContext>
  readonly replaceDamageWithHeal: (fraction: NumericInput, stacks?: number | 'all') => Operator<DamageContext>
  readonly surviveDamage: (hp: NumericInput, stacks?: number | 'all') => Operator<DamageContext>
  readonly redirectDamage: (target: Value<Pet, Presence>) => Operator<DamageContext>
  /** Pay the caster's remaining rage before proposing this hit. Scale the flat bonus by the actual debit. */
  readonly spendRageForHit: (coefficient: NumericInput) => Operator<UseSkillContext, EffectTrigger.PreDamage>
  /** Reserve stacks on one selected mark and apply the matching modifier to this damage proposal. */
  readonly payDamageStacks: (
    amount: NumericInput | 'all',
    fallback?: { percent: number; delta: number },
    paid?: { percent: number; delta: number },
  ) => Operator<MarkInstance>
  /** Floor the resulting balance before notifying observers. Multiple floors combine by maximum. */
  readonly setMinimumRageBalance: (minimum: NumericInput) => Operator<RageContext>
  /** Cap the final gain after modifiers; multiple caps combine by minimum. */
  readonly limitRageGain: (maximum: NumericInput) => Operator<RageContext>
  /** Read percent, then delta, once per invocation; missing input skips all selected contexts. */
  readonly modifyRage: (change: { percent: NumericInput; delta: NumericInput }) => Operator<RageContext>
  readonly modifyHeal: (change: { percent: NumericInput; delta: NumericInput }) => Operator<HealContext>
  readonly modifyDamage: (change: { percent: NumericInput; delta: NumericInput }) => Operator<DamageContext>
  /** Read min then max once; each present bound replaces that bound without recalculating damage. */
  readonly setDamageThreshold: (bounds: { min?: NumericInput; max?: NumericInput }) => Operator<DamageContext>
  /** Evaluate amount once per operator invocation, then apply to its selected targets. Missing skips. */
  readonly heal: (amount: NumericInput) => Operator<Pet>
  readonly lifesteal: (percent: NumericInput) => Operator<Pet>
  readonly healByMaxHp: (percent: NumericInput) => Operator<Pet>
  readonly healByLostHp: (percent: NumericInput) => Operator<Pet>
  readonly reflectDamage: (percent: NumericInput) => Operator<Pet>
  /** Propose a fixed magnitude. Damage category and defense rules can be selected independently of the effect source. */
  readonly dealDamage: (amount: NumericInput, options?: EffectDamageOptions) => Operator<Pet>
  /** Knock out living targets and dispatch the confirmed defeat with the effect source credited. */
  readonly executeKill: () => Operator<Pet>
  readonly addRage: (amount: NumericInput) => Operator<Pet | Player>
  /** Subtract through the normal rage-loss phase, including loss hooks. */
  readonly reduceRage: (amount: NumericInput) => Operator<Pet | Player>
  /** Remove through the mark lifecycle in selection order; already inactive marks are no-ops. */
  readonly removeMark: () => Operator<MarkInstance>
  /** Add directly, capped by current maxStacks; no mark creation or stacking phase. */
  readonly addStacks: (amount: NumericInput) => Operator<MarkInstance>
  /** The current source mark remains consumable after its owner detaches. */
  readonly consumeStacks: (amount: NumericInput | 'all', onPaid?: Action) => Operator<MarkInstance>
  /** Remove stage marks through their lifecycle; omitted/empty stats means all five stats. */
  readonly reverseStatStages: (options?: {
    stats?: readonly ('atk' | 'def' | 'spa' | 'spd' | 'spe')[]
    strategy?: 'positive' | 'negative' | 'all'
  }) => Operator<Pet>
  readonly clearStatStages: (options?: {
    stats?: readonly ('atk' | 'def' | 'spa' | 'spd' | 'spe')[]
    strategy?: 'positive' | 'negative' | 'all'
  }) => Operator<Pet>
  /** Transfer the marks to the first target. A stack bonus applies only to transfers of ordinary marks. */
  readonly transferMarks: (
    marks: Value<readonly MarkInstance[]>,
    options?: { stackBonus?: number },
  ) => Operator<Pet | Player | Battle>
  /** Add each selected source stage to the first target, then remove its original mark even if addition is cancelled. */
  readonly transferStatStages: (
    source: Value<Pet, Presence>,
    options?: {
      stats?: readonly ('atk' | 'def' | 'spa' | 'spd' | 'spe')[]
      strategy?: 'positive' | 'negative' | 'all'
    },
  ) => Operator<Pet>
  readonly changeStatStage: <const I extends NumericInput>(
    stat: StageStat,
    amount: I & NoInfer<[SelectedNumber<I>] extends [StageDeltaInput<SelectedNumber<I>>] ? unknown : never>,
  ) => Operator<Pet>
  /** Read delta once, then read and add to each selected numeric reference. */
  readonly add: (value: NumericInput) => Operator<WritableRef<number>>
  readonly assign: (value: NumericInput) => Operator<WritableRef<number>>
  readonly bindAttribute: <
    const A extends keyof PetAttributes,
    const O extends AttributeModifierOperation,
    const N extends number,
  >(
    options: CheckedAttributeBinding<A, O, N>,
  ) => Operator<Pet>
  readonly bindSkillAttribute: <
    const A extends SkillAttribute,
    const O extends AttributeModifierOperation,
    const N extends number,
  >(
    options: CheckedAttributeBinding<A, O, N>,
  ) => Operator<SkillInstance>
}
export interface AttributeBindingOptions<
  A extends string,
  O extends AttributeModifierOperation = AttributeModifierOperation,
  N extends number = number,
> {
  key: string
  attribute: A
  operation: O
  value: BindingValue<N, Presence>
  /** Replace the existing contribution by default; append preserves repeated installations. */
  stacking?: 'replace' | 'append'
  lifetime: 'sourceMark'
  missing: 'detach'
}
