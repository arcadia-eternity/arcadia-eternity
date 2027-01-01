import { getDamageEvaluation } from './phase/damage'
import { AttributeStore, type AttributeData } from '../systems/attributes'
import {
  Modifier as BaseModifier,
  AttributeModifierInvariantError,
  requireAttributeNumber,
  type AttributeValue,
  type ModifierOperation,
} from '../systems/modifier'
import type { SignedStageWrite, StoredStageLevel } from './numericDomain'
import type { Integer } from 'type-fest'
import { describeCleanup } from './snapshotBindings'
import { Signal, ReactiveValue, derived } from './reactiveValue'
import type {
  StatOnBattle,
  StatTypeOnBattle,
  EntityModifierState,
  AttributeModifierInfo,
  ModifierInfo,
} from '@arcadia-eternity/const'
import { floorBattleInteger, floorNonnegativeBattleInteger, IgnoreStageStrategy } from '@arcadia-eternity/const'
import { type MarkInstance, StatLevelMarkInstanceImpl } from './mark'
import type { SkillInstance } from './skill'
import { matchingSkillModifiers } from './skillModifiers'
import { ConfigSystem, type PhaseTypeSpec } from './config'

export { AttributeModifierInvariantError, type AttributeData }

// Keep the historical helper entrypoints, backed by synchronous battle values.
export function computed<T>(computeFn: () => T, dependencies: ReactiveValue<any>[]): ReactiveValue<T> {
  return derived(computeFn, dependencies)
}
export function ref<T>(initialValue: T): Signal<T> {
  return new Signal(initialValue)
}

type AttributeKey = string
type ModifierFilter = (modifier: Modifier) => boolean
const integerAttributeKeys = [
  'atk',
  'def',
  'spa',
  'spd',
  'spe',
  'maxHp',
  'currentHp',
  'maxRage',
  'currentRage',
  'power',
  'rage',
  'priority',
] as const
const continuousAttributeKeys = ['accuracy', 'evasion', 'critRate', 'ragePerTurn', 'weight', 'height'] as const
type IntegerAttribute = (typeof integerAttributeKeys)[number]
type ContinuousAttribute = (typeof continuousAttributeKeys)[number]
export type AttributeNumericPolicy = 'mark' | 'stage'
type MarkCountKey = 'stack' | 'duration' | 'level'
type StoreIntegerKeys<T> = T extends LevelAttributes ? 'level' : T extends MarkAttributes ? 'stack' | 'duration' : never
type StoreModifierOperandWrite<T, Key, Operation, Value> = [Extract<Key, StoreIntegerKeys<T>>] extends [never]
  ? ModifierOperandWrite<Key, Operation, Value>
  : IntegerModifierOperandWrite<Operation, Value>
export type ModifierOperandWrite<Key, Operation, Value> = [Extract<Key, IntegerAttribute>] extends [never]
  ? [Extract<Key, ContinuousAttribute>] extends [never]
    ? unknown
    : [Value] extends [number]
      ? unknown
      : never
  : IntegerModifierOperandWrite<Operation, Value>
type IntegerModifierOperandWrite<Operation, Value> = [Value] extends [number]
  ? [Operation] extends ['percent']
    ? unknown
    : number extends Value
      ? unknown
      : [Value] extends [Integer<Value>]
        ? unknown
        : never
  : never

const integerAttributes = new Set<string>(integerAttributeKeys)
const continuousAttributes = new Set<string>(continuousAttributeKeys)

function markCountKey(policy: AttributeNumericPolicy | undefined, key: string): MarkCountKey | undefined {
  if (policy === 'mark' && (key === 'stack' || key === 'duration')) return key
  if (policy === 'stage' && key === 'level') return key
  return undefined
}

function resolveAttributeValue(
  key: string,
  value: AttributeValue,
  policy?: AttributeNumericPolicy,
  effective = false,
): AttributeValue {
  const count = markCountKey(policy, key)
  if (count) {
    requireAttributeNumber(key, value, effective ? 'discrete-result' : 'integer')
    if ((count === 'stack' && value < 0) || (count === 'duration' && value < -1))
      throw new AttributeModifierInvariantError(`Attribute '${key}' is below its minimum count`)
    return floorBattleInteger(value)
  }
  if (integerAttributes.has(key)) {
    requireAttributeNumber(key, value, 'discrete-result')
    return key === 'priority' ? floorBattleInteger(value) : floorNonnegativeBattleInteger(value)
  }
  if (typeof value === 'number' || continuousAttributes.has(key)) requireAttributeNumber(key, value)
  return value
}
type BaseAttributeWrite<T, Key, Value> = T extends LevelAttributes
  ? 'level' extends Key
    ? SignedStageWrite<Value>
    : unknown
  : unknown
// type Modifier = <T extends number | boolean | string>(base: T) => T
export enum DurationType {
  instant = 'instant',
  binding = 'binding',
  phaseType = 'phaseType', // Bound to specific phase type completion
}

export class Modifier<
  const T extends AttributeValue = any,
  const Operation extends ModifierOperation = ModifierOperation,
> extends BaseModifier<T, Operation, MarkInstance | SkillInstance> {
  public followsMarkOwner = false
  constructor(
    public durationType: DurationType,
    id: string,
    initialValue: T | ReactiveValue<T>,
    type: Operation,
    priority: number,
    source?: MarkInstance | SkillInstance,
    minValue?: number,
    maxValue?: number,
    public phaseTypeSpec?: PhaseTypeSpec, // For phaseType duration type
  ) {
    super(id, initialValue, type, priority, source, minValue, maxValue)
  }

  apply(current: number, attribute?: string, policy?: AttributeNumericPolicy): number
  apply(current: string, attribute?: string, policy?: AttributeNumericPolicy): string
  apply(current: boolean, attribute?: string, policy?: AttributeNumericPolicy): boolean
  apply(current: AttributeValue, attribute?: string, policy?: AttributeNumericPolicy): AttributeValue
  apply(current: AttributeValue, attribute = '', policy?: AttributeNumericPolicy): AttributeValue {
    const integer = integerAttributes.has(attribute) || !!markCountKey(policy, attribute)
    const permanent = policy === 'mark' && attribute === 'duration' && current === -1
    return this.applyValue(current, attribute, integer, permanent)
  }
}

// Helper functions for creating clamp modifiers
export const ModifierHelpers = {
  /**
   * Create a clampMax modifier that limits the maximum value
   * @param id Unique identifier for the modifier
   * @param maxValue Maximum allowed value
   * @param priority Priority for modifier application (higher = applied first)
   * @param source Optional source (mark or skill instance)
   * @param durationType Duration type (instant or binding)
   */
  createClampMax: <const Value extends number>(
    id: string,
    maxValue: Value | ReactiveValue<Value>,
    priority: number = 0,
    source?: MarkInstance | SkillInstance,
    durationType: DurationType = DurationType.binding,
  ): Modifier<Value, 'clampMax'> => {
    return new Modifier(durationType, id, maxValue, 'clampMax', priority, source)
  },

  /**
   * Create a clampMin modifier that limits the minimum value
   * @param id Unique identifier for the modifier
   * @param minValue Minimum allowed value
   * @param priority Priority for modifier application (higher = applied first)
   * @param source Optional source (mark or skill instance)
   * @param durationType Duration type (instant or binding)
   */
  createClampMin: <const Value extends number>(
    id: string,
    minValue: Value | ReactiveValue<Value>,
    priority: number = 0,
    source?: MarkInstance | SkillInstance,
    durationType: DurationType = DurationType.binding,
  ): Modifier<Value, 'clampMin'> => {
    return new Modifier(durationType, id, minValue, 'clampMin', priority, source)
  },

  /**
   * Create a clamp modifier that limits both minimum and maximum values
   * @param id Unique identifier for the modifier
   * @param minValue Minimum allowed value
   * @param maxValue Maximum allowed value
   * @param priority Priority for modifier application (higher = applied first)
   * @param source Optional source (mark or skill instance)
   * @param durationType Duration type (instant or binding)
   */
  createClamp: (
    id: string,
    minValue: number,
    maxValue: number,
    priority: number = 0,
    source?: MarkInstance | SkillInstance,
    durationType: DurationType = DurationType.binding,
  ): Modifier<number> => {
    // For clamp modifier, we use 0 as the initialValue since it's not used in the clamp operation
    const modifier = new Modifier<number>(durationType, id, 0 as number, 'clamp', priority, source, minValue, maxValue)
    return modifier
  },

  /**
   * Create a reactive clamp modifier with observable min/max values
   * @param id Unique identifier for the modifier
   * @param minValue$ ReactiveValue minimum value
   * @param maxValue$ ReactiveValue maximum value
   * @param priority Priority for modifier application (higher = applied first)
   * @param source Optional source (mark or skill instance)
   * @param durationType Duration type (instant or binding)
   */
  createReactiveClamp: (
    id: string,
    minValue$: ReactiveValue<number>,
    maxValue$: ReactiveValue<number>,
    priority: number = 0,
    source?: MarkInstance | SkillInstance,
    durationType: DurationType = DurationType.binding,
  ): { modifier: Modifier<number>; cleanup: () => void } => {
    // Create a custom modifier that applies both min and max clamping
    const modifier = new Modifier<number>(durationType, id, 0 as number, 'clamp', priority, source)

    // Set up reactive min/max values
    const minSub = minValue$.subscribe(val => {
      modifier.minValue = val
    })

    const maxSub = maxValue$.subscribe(val => {
      modifier.maxValue = val
    })

    const binding = { type: 'clamp', modifier, min: minValue$, max: maxValue$, active: true }
    const cleanup = () => {
      binding.active = false
      minSub.unsubscribe()
      maxSub.unsubscribe()
    }

    describeCleanup(cleanup, binding)
    modifier.addCleanup(cleanup)
    return { modifier, cleanup }
  },

  /**
   * Create a phase-type bound modifier
   * @param id Unique identifier for the modifier
   * @param value Modifier value
   * @param type Modifier type
   * @param phaseTypeSpec Phase type specification
   * @param priority Priority for modifier application (higher = applied first)
   * @param source Optional source (mark or skill instance)
   */
  createPhaseTypeModifier: <T extends number | boolean | string>(
    id: string,
    value: T | ReactiveValue<T>,
    type: 'percent' | 'delta' | 'override' | 'clampMax' | 'clampMin' | 'clamp',
    phaseTypeSpec: PhaseTypeSpec,
    priority: number = 0,
    source?: MarkInstance | SkillInstance,
  ): Modifier<T> => {
    return new Modifier(DurationType.phaseType, id, value, type, priority, source, undefined, undefined, phaseTypeSpec)
  },

  /**
   * Create a phase-type bound delta modifier (most common case)
   * @param id Unique identifier for the modifier
   * @param value Delta value to add
   * @param phaseTypeSpec Phase type specification
   * @param priority Priority for modifier application (higher = applied first)
   * @param source Optional source (mark or skill instance)
   */
  createPhaseTypeDelta: (
    id: string,
    value: number | ReactiveValue<number>,
    phaseTypeSpec: PhaseTypeSpec,
    priority: number = 0,
    source?: MarkInstance | SkillInstance,
  ): Modifier<number> => {
    return new Modifier(
      DurationType.phaseType,
      id,
      value,
      'delta',
      priority,
      source,
      undefined,
      undefined,
      phaseTypeSpec,
    )
  },

  /**
   * Create a phase-type bound percent modifier
   * @param id Unique identifier for the modifier
   * @param percentage Percentage value (50 = +50%, -25 = -25%, 0 = no change)
   * @param phaseTypeSpec Phase type specification
   * @param priority Priority for modifier application (higher = applied first)
   * @param source Optional source (mark or skill instance)
   */
  createPhaseTypePercent: (
    id: string,
    percentage: number | ReactiveValue<number>,
    phaseTypeSpec: PhaseTypeSpec,
    priority: number = 0,
    source?: MarkInstance | SkillInstance,
  ): Modifier<number> => {
    return new Modifier(
      DurationType.phaseType,
      id,
      percentage,
      'percent',
      priority,
      source,
      undefined,
      undefined,
      phaseTypeSpec,
    )
  },
}

// Strongly typed AttributeSet for Pet stats
export interface PetAttributeSet extends StatOnBattle, AttributeData {
  currentHp: number
}

// Strongly typed AttributeSet for Player rage
export interface PlayerAttributeSet extends AttributeData {
  currentRage: number
  maxRage: number
}

export class AttributeSystem<T extends AttributeData> extends AttributeStore<T, Modifier> {
  private static globalCalculationStack = new Map<string, Set<string>>()
  private static instanceRegistry = new Set<AttributeSystem<any>>()
  private static battleRegistry = new Map<string, Set<AttributeSystem<any>>>() // battleId -> instances
  private battleId?: string // Associated battle ID

  constructor(
    objectName?: string,
    private numericPolicy?: AttributeNumericPolicy,
  ) {
    super(objectName)
    // Initialize global tracking for this object
    if (!AttributeSystem.globalCalculationStack.has(this.objectId)) {
      AttributeSystem.globalCalculationStack.set(this.objectId, new Set())
    }

    // Register this instance for battle-based lifecycle management
    AttributeSystem.instanceRegistry.add(this)
  }

  /** Semantic state only; derived streams and disposers are rebuilt after hydration. */
  public exportSnapshotState() {
    if (this.isDestroyed || this.calculationStack.size)
      throw new Error('Attribute system is not at a snapshot boundary')
    const seen = new Set<Modifier>()
    for (const modifiers of this.modifiers.values())
      for (const modifier of modifiers.value) {
        if (modifier.durationType === DurationType.phaseType)
          throw new Error('Snapshot does not support phase-bound attribute modifiers')
        if (seen.has(modifier)) throw new Error('Snapshot requires distinct modifier registrations per attribute')
        seen.add(modifier)
      }
    return {
      base: new Map([...this.baseAttributes].map(([key, value]) => [key, value.value])),
      modifiers: new Map([...this.modifiers].map(([key, value]) => [key, value.value])),
      fallback: this.fallbackValues,
      maxDepth: this.maxCalculationDepth,
      objectId: this.objectId,
      dependencies: this.dependencyGraph,
      depths: this.calculationDepthCounter,
      ...(this.numericPolicy && { numericPolicy: this.numericPolicy }),
    }
  }
  public restoreSnapshotBase(
    state: ReturnType<AttributeSystem<T>['exportSnapshotState']>,
    battleId: string,
    expectedNumericPolicy?: AttributeNumericPolicy,
  ): void {
    const policy = state.numericPolicy ?? expectedNumericPolicy ?? this.numericPolicy
    if (
      (policy !== undefined && policy !== 'mark' && policy !== 'stage') ||
      (expectedNumericPolicy && expectedNumericPolicy !== policy)
    )
      throw new AttributeModifierInvariantError('Invalid snapshot attribute policy')
    this.numericPolicy = policy
    for (const key of this.baseAttributes.keys()) this.subscriptionCleanups.get(key)?.()
    this.baseAttributes.clear()
    this.modifiers.clear()
    this.subscriptions.clear()
    this.subscriptionCleanups.clear()
    // Hydration replays historical values after the snapshot has erased their attribute types.
    for (const [key, value] of state.base) {
      this.registerBaseAttribute<string, AttributeValue>(
        String(key),
        value as AttributeValue & BaseAttributeWrite<T, string, AttributeValue>,
      )
    }
    this.fallbackValues = new Map(
      [...state.fallback].map(([key, value]) => [key, resolveAttributeValue(String(key), value, this.numericPolicy)]),
    )
    this.maxCalculationDepth = state.maxDepth
    this.dependencyGraph = new Map(state.dependencies)
    this.calculationDepthCounter = new Map(state.depths)
    this.clearCalculationStack()
    this.objectId = state.objectId
    AttributeSystem.globalCalculationStack.set(this.objectId, new Set())
    this.setBattleId(battleId)
  }
  public restoreSnapshotModifiers(state: ReturnType<AttributeSystem<T>['exportSnapshotState']>): void {
    for (const [key, modifiers] of state.modifiers)
      for (const modifier of modifiers) {
        if (modifier.durationType === DurationType.phaseType)
          throw new Error('Snapshot does not support phase-bound attribute modifiers')
        this.installModifier(String(key), modifier, true)
      }
  }

  private get phaseConfig() {
    return this.battleId ? ConfigSystem.getBattleConfig(this.battleId) : ConfigSystem.getInstance()
  }

  static notifyPhaseChange(): void {
    ConfigSystem.getInstance().notifyPhaseChange()
  }
  protected get trackingStack() {
    return AttributeSystem.globalCalculationStack.get(this.objectId)
  }
  private clearCalculationStack() {
    AttributeSystem.globalCalculationStack.delete(this.objectId)
  }

  protected resolve(key: string, value: AttributeValue, effective = false): AttributeValue {
    return resolveAttributeValue(key, value, this.numericPolicy, effective)
  }

  protected scaledPenalty(_key: string, _modifier: Modifier): number | undefined {
    return undefined
  }

  protected apply(modifier: Modifier, value: AttributeValue, key: string): AttributeValue {
    const penalty = this.scaledPenalty(key, modifier)
    if (penalty !== undefined && typeof value === 'number') return value + penalty
    return modifier.apply(value, key, this.numericPolicy)
  }

  protected assertWritable(): void {
    if (getDamageEvaluation()) throw new Error('Cannot change attributes during damage evaluation')
  }

  protected applicable(modifier: Modifier): boolean {
    return super.applicable(modifier) && this.isModifierApplicableInCurrentPhase(modifier)
  }

  protected track(modifier: Modifier, cleanup: () => void) {
    if (modifier.durationType === DurationType.phaseType && modifier.phaseTypeSpec)
      return this.phaseConfig?.trackPhaseModifier(modifier, modifier.phaseTypeSpec, cleanup)
  }

  // 注册基础属性
  registerBaseAttribute<Key extends AttributeKey, Value extends AttributeValue>(
    key: Key,
    initialValue: Value & NoInfer<BaseAttributeWrite<T, Key, Value>>,
  ): void {
    this.register(key, initialValue)
  }
  private skillScope?: Signal<{ skill: SkillInstance }>

  bindSkill(skill: SkillInstance): void {
    if (this.skillScope) this.skillScope.next({ skill })
    else this.skillScope = new Signal({ skill })
  }

  get boundSkill(): SkillInstance | undefined {
    return this.skillScope?.value.skill
  }

  protected contributions(key: string, modifiers: Modifier[]): Modifier[] {
    if (key === 'appeared') return modifiers
    const skill = this.boundSkill
    if (!skill) return modifiers
    const rules = matchingSkillModifiers(skill, key)
    return rules.length ? [...modifiers, ...rules] : modifiers
  }

  /**
   * Check if a modifier should be applied in the current phase context
   */
  private isModifierApplicableInCurrentPhase(modifier: Modifier): boolean {
    // Always apply non-phase-type modifiers
    if (modifier.durationType !== DurationType.phaseType) {
      return true
    }

    const config = this.phaseConfig
    return config?.isPhaseModifierApplicable(modifier) ?? false
  }

  addModifier<
    const Key extends AttributeKey,
    const Value extends AttributeValue,
    const Operation extends ModifierOperation,
  >(
    key: Key,
    modifier: Modifier<Value, Operation> & NoInfer<StoreModifierOperandWrite<T, Key, Operation, Value>>,
  ): () => void {
    return this.installModifier(key, modifier)
  }

  /**
   * Add a phase-type bound attribute modifier
   */
  addPhaseTypeModifier<
    const Key extends AttributeKey,
    const Value extends AttributeValue,
    const Operation extends ModifierOperation,
  >(
    key: Key,
    modifier: Modifier<Value, Operation> & NoInfer<StoreModifierOperandWrite<T, Key, Operation, Value>>,
    phaseTypeSpec: PhaseTypeSpec,
  ): () => void {
    // Validate that this is a phaseType modifier
    if (modifier.durationType !== DurationType.phaseType) {
      throw new Error('Modifier must have phaseType duration type for phase type binding')
    }

    // Set the phase type spec
    modifier.phaseTypeSpec = phaseTypeSpec

    // Add to regular modifiers
    return this.installModifier(key, modifier)
  }

  // 更新基础值（如等级变化）
  updateBaseValue<Key extends AttributeKey, Value extends AttributeValue>(
    key: Key,
    value: Value & NoInfer<BaseAttributeWrite<T, Key, Value>>,
  ): void {
    this.update(key, value)
  }
  /** Check a proposed base against the currently applicable modifiers without publishing it. */
  validateBaseValueUpdate<Key extends AttributeKey, Value extends AttributeValue>(
    key: Key,
    value: Value & NoInfer<BaseAttributeWrite<T, Key, Value>>,
  ): AttributeValue {
    return this.validate(key, value)
  }
  /**
   * Get global calculation stack for debugging
   */
  static getGlobalCalculationStack(): Map<string, Set<string>> {
    return new Map([...AttributeSystem.globalCalculationStack].map(([id, stack]) => [id, new Set(stack)]))
  }

  /**
   * Clear all global tracking data
   */
  static clearGlobalTracking(): void {
    AttributeSystem.globalCalculationStack.clear()
  }

  /**
   * Associate this AttributeSystem with a battle
   */
  setBattleId(battleId: string): void {
    this.battleId = battleId

    // Register this instance with the battle
    if (!AttributeSystem.battleRegistry.has(battleId)) {
      AttributeSystem.battleRegistry.set(battleId, new Set())
    }
    AttributeSystem.battleRegistry.get(battleId)!.add(this)
  }

  /**
   * Get the associated battle ID
   */
  getBattleId(): string | undefined {
    return this.battleId
  }

  destroy(): void {
    if (this.isDestroyed) return
    super.destroy()
    this.clearCalculationStack()
    // Remove from instance registry
    AttributeSystem.instanceRegistry.delete(this)

    // Remove from battle registry if associated with a battle
    if (this.battleId) {
      const battleInstances = AttributeSystem.battleRegistry.get(this.battleId)
      if (battleInstances) {
        battleInstances.delete(this)
        // If no more instances for this battle, remove the battle entry
        if (battleInstances.size === 0) {
          AttributeSystem.battleRegistry.delete(this.battleId)
        }
      }
    }
  }

  /**
   * Get global memory statistics
   */
  static getGlobalMemoryStats(): {
    totalInstances: number
    activeInstances: number
    destroyedInstances: number
    globalCalculationStackSize: number
    memoryUsageByInstance: ReturnType<AttributeSystem<any>['getMemoryStats']>[]
  } {
    let activeCount = 0
    let destroyedCount = 0
    const instanceStats: ReturnType<AttributeSystem<any>['getMemoryStats']>[] = []

    for (const instance of AttributeSystem.instanceRegistry) {
      const stats = instance.getMemoryStats()
      instanceStats.push(stats)

      if (stats.isDestroyed) {
        destroyedCount++
      } else {
        activeCount++
      }
    }

    return {
      totalInstances: AttributeSystem.instanceRegistry.size,
      activeInstances: activeCount,
      destroyedInstances: destroyedCount,
      globalCalculationStackSize: AttributeSystem.globalCalculationStack.size,
      memoryUsageByInstance: instanceStats,
    }
  }

  /**
   * Force cleanup of all destroyed instances
   */
  static forceCleanupDestroyedInstances(): number {
    const instancesToRemove: AttributeSystem<any>[] = []

    for (const instance of AttributeSystem.instanceRegistry) {
      if (instance.isDestroyed) {
        instancesToRemove.push(instance)
      }
    }

    instancesToRemove.forEach(instance => {
      AttributeSystem.instanceRegistry.delete(instance)
    })

    return instancesToRemove.length
  }

  /**
   * Force cleanup of all non-destroyed instances (for manual cleanup)
   * Note: This method is now primarily for debugging/testing purposes
   * since lifecycle is managed by battle instances
   */
  static forceCleanupAllInstances(): number {
    const instancesToCleanup: AttributeSystem<any>[] = []

    for (const instance of AttributeSystem.instanceRegistry) {
      if (!instance.isDestroyed) {
        instancesToCleanup.push(instance)
      }
    }

    instancesToCleanup.forEach(instance => instance.destroy())

    return instancesToCleanup.length
  }

  /**
   * Clean up all AttributeSystem instances associated with a specific battle
   */
  static cleanupBattle(battleId: string): number {
    const battleInstances = AttributeSystem.battleRegistry.get(battleId)
    if (!battleInstances) {
      return 0
    }

    let cleanedCount = 0
    for (const instance of battleInstances) {
      if (!instance.isDestroyed) {
        instance.destroy()
        cleanedCount++
      }
    }

    // Remove the battle from registry
    AttributeSystem.battleRegistry.delete(battleId)

    return cleanedCount
  }

  /**
   * Get all AttributeSystem instances associated with a battle
   */
  static getBattleInstances(battleId: string): Set<AttributeSystem<any>> | undefined {
    return AttributeSystem.battleRegistry.get(battleId)
  }

  /**
   * Get battle registry for debugging
   */
  static getBattleRegistry(): Map<string, Set<AttributeSystem<any>>> {
    return new Map(AttributeSystem.battleRegistry)
  }

  /**
   * Clean up all battles and their associated instances
   */
  static cleanupAllBattles(): number {
    let totalCleaned = 0

    for (const [, instances] of AttributeSystem.battleRegistry) {
      for (const instance of instances) {
        if (!instance.isDestroyed) {
          instance.destroy()
          totalCleaned++
        }
      }
    }

    AttributeSystem.battleRegistry.clear()
    return totalCleaned
  }

  // 获取详细的修改器状态信息，用于客户端显示
  getDetailedModifierState(): EntityModifierState {
    const attributes: AttributeModifierInfo[] = []
    let hasModifiers = false

    for (const [key, modifiersSubject] of this.modifiers.entries()) {
      const modifiers = this.contributions(String(key), modifiersSubject.value).filter(
        modifier => modifier.value.isAvailable,
      )
      const baseValue = this.baseAttributes.get(key)?.value
      const currentValue = this.getCurrentValue(key as string)

      if (modifiers.length > 0) {
        hasModifiers = true
      }

      // 按优先级排序 modifier（与实际应用顺序一致）
      const sortedModifiers = [...modifiers].sort((a, b) => b.priority - a.priority)

      const modifierInfos: ModifierInfo[] = sortedModifiers.map(modifier => {
        let sourceType: 'mark' | 'skill' | 'other' = 'other'
        let sourceName: string | undefined

        if (modifier.source) {
          // 检查是否是 MarkInstance
          if ('baseId' in modifier.source) {
            sourceType = 'mark'
            sourceName = (modifier.source as any).base?.name || (modifier.source as any).id
          }
          // 检查是否是 SkillInstance
          else if ('baseSkill' in modifier.source) {
            sourceType = 'skill'
            sourceName = (modifier.source as any).baseSkill?.name || (modifier.source as any).id
          }
        }

        return {
          id: modifier.id,
          type: modifier.type,
          value: this.scaledPenalty(String(key), modifier) ?? modifier.getCurrentValue(),
          priority: modifier.priority,
          sourceType,
          sourceId: modifier.source?.id,
          sourceName,
        }
      })

      attributes.push({
        attributeName: key as string,
        baseValue: baseValue ?? 0,
        currentValue: currentValue ?? 0,
        modifiers: modifierInfos,
        isModified: modifiers.length > 0,
      })
    }

    return {
      attributes,
      hasModifiers,
    }
  }
}

export interface MarkAttributes extends AttributeData {
  duration: number
  stack: number
  isActive: boolean
}

export interface LevelAttributes extends AttributeData {
  level: StoredStageLevel
}

export interface SkillAttributes extends AttributeData {
  power: number
  accuracy: number
  rage: number
  priority: number
  appeared: boolean
}

function stageFilter(strategy: IgnoreStageStrategy): ModifierFilter | undefined {
  if (strategy === IgnoreStageStrategy.none) return undefined
  return ({ source, value }) => {
    if (!(source instanceof StatLevelMarkInstanceImpl) || value !== source.stageMultiplier$) return true
    if (strategy === IgnoreStageStrategy.positive) return source.level <= 0
    if (strategy === IgnoreStageStrategy.negative) return source.level >= 0
    return false
  }
}

// Pet-specific AttributeSystem with strongly typed interface
const combatStats = new Set(['atk', 'def', 'spa', 'spd', 'spe'])

export class PetAttributeSystem extends AttributeSystem<PetAttributeSet> {
  statPenaltyLevel?: number

  // Read live bindings on each evaluation so weather suppression and immunity still work.
  protected override scaledPenalty(key: string, modifier: Modifier): number | undefined {
    const level = this.statPenaltyLevel
    if (level === undefined || level >= 100 || modifier.type !== 'delta' || !combatStats.has(key)) return
    const delta = modifier.getCurrentValue()
    if (typeof delta !== 'number' || delta >= 0) return
    requireAttributeNumber(key, delta, 'integer')
    return -Math.max(1, Math.floor((-delta * level) / 100))
  }

  constructor(petId?: string, battleId?: string) {
    super(petId ? `Pet_${petId}` : undefined)
    if (battleId) {
      this.setBattleId(battleId)
    }
  }

  // Initialize all pet attributes
  initializePetAttributes(baseStats: StatOnBattle, currentHp: number) {
    // Register all stat attributes
    Object.entries(baseStats).forEach(([key, value]) => {
      this.registerBaseAttribute(key, value)
    })

    // Register currentHp
    this.registerBaseAttribute('currentHp', currentHp)
  }

  // Get effective stats with stage strategy support
  getEffectiveStats(strategy = IgnoreStageStrategy.none): PetAttributeSet {
    return this.getAllCurrentValues(stageFilter(strategy)) as PetAttributeSet
  }

  // Get specific stat value
  getStat(statType: StatTypeOnBattle, strategy = IgnoreStageStrategy.none): number {
    return this.getCurrentValue(statType, stageFilter(strategy)) as number
  }

  // Update current HP
  setCurrentHp(value: number) {
    requireAttributeNumber('currentHp', value, 'discrete-result')
    this.updateBaseValue('currentHp', Math.max(0, value))
  }

  // Get current HP
  getCurrentHp(): number {
    return this.getCurrentValue('currentHp') as number
  }
}

// Player-specific AttributeSystem with strongly typed interface
export class PlayerAttributeSystem extends AttributeSystem<PlayerAttributeSet> {
  constructor(playerId?: string, battleId?: string) {
    super(playerId ? `Player_${playerId}` : undefined)
    if (battleId) {
      this.setBattleId(battleId)
    }
  }

  // Initialize player rage attributes
  initializePlayerAttributes(currentRage: number, maxRage: number) {
    this.registerBaseAttribute('currentRage', currentRage)
    this.registerBaseAttribute('maxRage', maxRage)
  }

  // Get current rage value
  getCurrentRage(): number {
    return this.getCurrentValue('currentRage') as number
  }

  // Set current rage value with clamping
  setCurrentRage(value: number) {
    requireAttributeNumber('currentRage', value, 'discrete-result')
    const maxRage = this.getMaxRage()
    const clampedValue = Math.max(0, Math.min(value, maxRage))
    this.updateBaseValue('currentRage', clampedValue)
  }

  // Get max rage value
  getMaxRage(): number {
    return this.getCurrentValue('maxRage') as number
  }

  // Set max rage value
  setMaxRage(value: number) {
    this.updateBaseValue('maxRage', value)
  }

  // Get all current rage values
  getRageValues(): PlayerAttributeSet {
    return this.getAllCurrentValues() as PlayerAttributeSet
  }
}
