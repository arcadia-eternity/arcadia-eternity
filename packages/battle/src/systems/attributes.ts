import { nanoid } from 'nanoid'
import { ExecutionBudgetExceeded } from '../engine/execution/budget'
import { rememberModifierCleanup, deactivateCleanup, noopCleanup } from '../engine/snapshotBindings'
import {
  Signal,
  ReactiveValue,
  derived,
  isReactiveValue,
  describeValue,
  isStrictValueRead,
  checkValueRead,
} from '../engine/reactiveValue'
import { createChildLogger } from '../engine/logger'
import {
  Modifier,
  AttributeModifierInvariantError,
  requireAttributeNumber,
  sourceActive,
  type ModifierSource,
  type AttributeValue,
  type ModifierOperation,
} from './modifier'

type AttributeKey = string
export interface AttributeData {
  [key: string]: number | boolean | string
}

export abstract class AttributeStore<T extends AttributeData, Rule extends Modifier> {
  private readonly logger = createChildLogger('AttributeSystem')
  protected baseAttributes = new Map<keyof T, Signal<number | boolean | string>>()
  protected modifiers = new Map<keyof T, Signal<Rule[]>>()
  protected subscriptions = new Map<keyof T, ReactiveValue<number | boolean | string>>()

  // Track modifiers by source to prevent duplicates
  private modifierCleanups = new Map<Rule, () => void>()
  private modifiersBySource = new Map<string, Map<keyof T, Rule[]>>()

  // Circular dependency detection and prevention
  protected calculationStack = new Set<keyof T>()
  protected dependencyGraph = new Map<keyof T, Set<keyof T>>()
  protected fallbackValues = new Map<keyof T, number | boolean | string>()
  protected maxCalculationDepth = 10
  protected calculationDepthCounter = new Map<keyof T, number>()

  protected objectId: string

  // Memory management
  protected isDestroyed = false
  protected subscriptionCleanups = new Map<keyof T, () => void>()

  constructor(objectName?: string) {
    this.objectId = objectName ?? `AttributeSystem_${nanoid(8)}`
  }

  protected resolve(key: string, value: AttributeValue, _effective = false): AttributeValue {
    if (typeof value === 'number') requireAttributeNumber(key, value)
    return value
  }

  protected apply(modifier: Rule, value: AttributeValue, key: string): AttributeValue {
    return modifier.apply(value, key)
  }
  protected contributions(_key: string, modifiers: Rule[]): Rule[] {
    return modifiers
  }
  protected applicable(modifier: Rule): boolean {
    return modifier.value.isAvailable && sourceActive(modifier.source)
  }
  protected assertWritable(): void {}
  protected track(_modifier: Rule, _cleanup: () => void): (() => void) | undefined {
    return undefined
  }
  protected get trackingStack(): Set<string> | undefined {
    return undefined
  }

  private wouldCreateCircularDependency(key: keyof T): boolean {
    return this.calculationStack.has(key)
  }

  /**
   * Get fallback value for an attribute in case of circular dependency
   */
  private getFallbackValue(key: keyof T): number | boolean | string {
    // Use cached fallback value if available
    if (this.fallbackValues.has(key)) {
      return this.fallbackValues.get(key)!
    }

    // Use base value as fallback
    const baseSubject = this.baseAttributes.get(key)
    if (baseSubject) {
      const fallback = this.resolve(String(key), baseSubject.value)
      this.fallbackValues.set(key, fallback)
      return fallback
    }

    // Default fallback values by type
    const baseValue = this.baseAttributes.get(key)?.value
    if (typeof baseValue === 'number') return 0
    if (typeof baseValue === 'boolean') return false
    return ''
  }

  /**
   * Check if there's a cycle in the dependency graph using DFS
   */
  private hasCycleInDependencyGraph(): boolean {
    const visited = new Set<keyof T>()
    const recursionStack = new Set<keyof T>()

    const dfs = (node: keyof T): boolean => {
      if (recursionStack.has(node)) return true
      if (visited.has(node)) return false

      visited.add(node)
      recursionStack.add(node)

      const dependencies = this.dependencyGraph.get(node)
      if (dependencies) {
        for (const dep of dependencies) {
          if (dfs(dep)) return true
        }
      }

      recursionStack.delete(node)
      return false
    }

    for (const node of this.dependencyGraph.keys()) {
      if (!visited.has(node)) {
        if (dfs(node)) return true
      }
    }

    return false
  }

  /**
   * Reset calculation depth counter for an attribute
   */
  private resetCalculationDepth(key: keyof T): void {
    this.calculationDepthCounter.set(key, 0)
  }

  /**
   * Increment and check calculation depth to prevent infinite recursion
   */
  private checkCalculationDepth(key: keyof T): boolean {
    const current = this.calculationDepthCounter.get(key) || 0
    const newDepth = current + 1
    this.calculationDepthCounter.set(key, newDepth)

    return newDepth <= this.maxCalculationDepth
  }

  protected register(key: string, initialValue: AttributeValue): void {
    if (this.isDestroyed) {
      throw new Error(`Cannot register attribute on destroyed AttributeSystem ${this.objectId}`)
    }

    const base = this.resolve(key, initialValue)
    this.baseAttributes.set(key, new Signal(base))
    this.modifiers.set(key, new Signal<Rule[]>([]))

    // Initialize fallback value
    this.fallbackValues.set(key, base)

    const computed$ = derived(() => this.calculateAttributeValueSafely(key))

    describeValue(computed$, { type: 'attribute', target: this, key })
    this.subscriptions.set(key, computed$)

    // Store cleanup function for this subscription
    this.subscriptionCleanups.set(key, () => {
      // Clean up base attribute
      const baseSubject = this.baseAttributes.get(key)
      if (baseSubject) {
        baseSubject.complete()
        this.baseAttributes.delete(key)
      }

      // Clean up modifiers
      const modifierSubject = this.modifiers.get(key)
      if (modifierSubject) {
        // Clean up all modifiers for this attribute
        const currentModifiers = modifierSubject.value
        currentModifiers.forEach(modifier => modifier.destroy())
        modifierSubject.complete()
        this.modifiers.delete(key)
      }

      // Clean up subscription
      this.subscriptions.get(key)?.complete()
      this.subscriptions.delete(key)

      // Clean up fallback value
      this.fallbackValues.delete(key)
    })
  }

  /**
   * Safely calculate attribute value with circular dependency protection
   */
  private calculateAttributeValueSafely(key: keyof T, include?: (modifier: Rule) => boolean): AttributeValue {
    // Check for circular dependency
    if (this.wouldCreateCircularDependency(key)) {
      if (isStrictValueRead()) throw new Error(`Circular attribute dependency: ${String(key)}`)
      this.logger.warn(`Circular dependency detected for attribute '${String(key)}', using fallback value`)
      return this.getFallbackValue(key)
    }

    // Check calculation depth to prevent infinite recursion
    if (!this.checkCalculationDepth(key)) {
      if (isStrictValueRead()) throw new Error(`Attribute calculation depth exceeded: ${String(key)}`)
      this.logger.warn(`Maximum calculation depth exceeded for attribute '${String(key)}', using fallback value`)
      this.resetCalculationDepth(key)
      return this.getFallbackValue(key)
    }

    this.calculationStack.add(key)
    const globalKey = `${this.objectId}.${String(key)}`
    const stack = this.trackingStack
    stack?.add(globalKey)
    try {
      const base = this.baseAttributes.get(key)!.value
      const modifiers = this.modifiers.get(key)!.value
      const result = this.evaluateModifiers(String(key), base, modifiers, include)

      // Update fallback value with successful calculation
      if (!include) this.fallbackValues.set(key, result)

      return result
    } catch (error) {
      if (
        error instanceof AttributeModifierInvariantError ||
        error instanceof ExecutionBudgetExceeded ||
        isStrictValueRead()
      )
        throw error
      this.logger.warn(`Error calculating attribute '${String(key)}':`, error)
      return this.getFallbackValue(key)
    } finally {
      // Remove from calculation stack (both local and global)
      this.calculationStack.delete(key)
      stack?.delete(globalKey)
      // Reset calculation depth on successful completion
      this.resetCalculationDepth(key)
    }
  }

  private evaluateModifiers(
    key: string,
    base: AttributeValue,
    modifiers: Rule[],
    include?: (modifier: Rule) => boolean,
  ): AttributeValue {
    modifiers = this.contributions(key, modifiers)
    let result = this.resolve(key, base)
    for (const modifier of modifiers) {
      if (!isReactiveValue(modifier.value))
        throw new AttributeModifierInvariantError(`Invalid modifier value for attribute '${key}'`)
    }
    const applicable = modifiers.filter(modifier => this.applicable(modifier))
    for (const modifier of applicable) requireAttributeNumber(key, modifier.priority)
    applicable.sort((a, b) => b.priority - a.priority)

    for (const modifier of applicable) {
      if (include && !include(modifier)) continue
      try {
        result = this.resolve(key, this.apply(modifier, result, key), true)
      } catch (error) {
        if (
          error instanceof AttributeModifierInvariantError ||
          error instanceof ExecutionBudgetExceeded ||
          isStrictValueRead()
        )
          throw error
        throw new AttributeModifierInvariantError(`Modifier '${modifier.id}' failed for attribute '${key}'`, {
          cause: error,
        })
      }
    }

    return result
  }

  hasAttribute(key: AttributeKey): boolean {
    return !this.isDestroyed && this.baseAttributes.has(key)
  }

  // 获取属性流
  getAttribute$(key: AttributeKey): ReactiveValue<number | boolean | string> {
    if (isStrictValueRead() && !this.hasAttribute(key)) throw new Error(`Unavailable attribute: ${key}`)
    return this.subscriptions.get(key) || new Signal(0)
  }

  // 获取当前属性值（同步）
  getCurrentValue(key: AttributeKey, include?: (modifier: Rule) => boolean): number | boolean | string {
    if (this.isDestroyed) {
      this.logger.warn(`Attempting to access destroyed AttributeSystem ${this.objectId}`)
      return this.getFallbackValue(key)
    }

    // Check for circular dependency in synchronous access
    if (this.wouldCreateCircularDependency(key)) {
      if (isStrictValueRead()) throw new Error(`Circular attribute dependency: ${String(key)}`)
      this.logger.warn(`Circular dependency detected in getCurrentValue for '${String(key)}', using fallback value`)
      return this.getFallbackValue(key)
    }

    const subject = this.subscriptions.get(key)
    if (subject) {
      try {
        if (include) {
          checkValueRead(subject)
          return this.calculateAttributeValueSafely(key, include)
        }
        return subject.value
      } catch (error) {
        if (
          error instanceof AttributeModifierInvariantError ||
          error instanceof ExecutionBudgetExceeded ||
          isStrictValueRead()
        )
          throw error
        this.logger.warn(`Error getting current value for '${String(key)}':`, error)
        return this.getFallbackValue(key)
      }
    }
    return this.getFallbackValue(key)
  }

  findModifier(key: AttributeKey, id: string): Rule | undefined {
    return this.modifiers.get(key)?.value.find(modifier => modifier.id === id)
  }

  /** Replace only the value; preserve the contribution identity and its source cleanup. */
  replaceModifierValue(key: AttributeKey, modifier: Rule, value: ReactiveValue<number>): void {
    const list = this.modifiers.get(key)
    if (!list || !list.value.includes(modifier)) throw new Error('Modifier is not installed on this attribute')
    const previous = modifier.value
    modifier.value = value
    let publishing = false
    try {
      this.evaluateModifiers(key, this.baseAttributes.get(key)!.value, list.value)
      publishing = true
      list.next([...list.value])
    } catch (error) {
      modifier.value = previous
      if (publishing) {
        try {
          list.next([...list.value])
        } catch {
          // Preserve the publication failure.
        }
      }
      throw error
    }
  }

  protected installModifier(key: AttributeKey, modifier: Rule, restoring = false): () => void {
    this.assertWritable()
    const base = this.baseAttributes.get(key)
    const list = this.modifiers.get(key)
    if (!base || !list) throw new AttributeModifierInvariantError(`Unavailable attribute: ${key}`)
    requireAttributeNumber(key, modifier.priority)
    // Hydrated bindings activate after the attribute and relation graphs have been restored.
    if (!restoring) this.evaluateModifiers(key, base.value, [...list.value, modifier])
    // Check for duplicate modifiers from the same source
    if (modifier.source) {
      const sourceId = modifier.source.id

      // Initialize source tracking if needed
      if (!this.modifiersBySource.has(sourceId)) {
        this.modifiersBySource.set(sourceId, new Map())
      }

      const sourceModifiers = this.modifiersBySource.get(sourceId)!

      // Check if this source already has a modifier for this attribute
      if (sourceModifiers.has(key)) {
        const existingModifiers = sourceModifiers.get(key)!

        // Check if we already have a modifier with the same type and priority
        // Note: We can't easily compare Subject values, so we compare type and priority only
        const isDuplicate = existingModifiers.some(
          existing =>
            existing.type === modifier.type && existing.priority === modifier.priority && existing.id === modifier.id, // Use ID for more precise duplicate detection
        )

        if (isDuplicate) {
          // Return a no-op cleanup function for duplicates
          return noopCleanup
        }
      }

      // Track this modifier by source
      if (!sourceModifiers.has(key)) {
        sourceModifiers.set(key, [])
      }
      sourceModifiers.get(key)!.push(modifier)
    }

    let active = true
    const cleanup = () => {
      if (!active) return
      active = false
      deactivateCleanup(cleanup)
      this.modifierCleanups.delete(modifier)
      untrack?.()
      modifier.destroy()
      if (this.isDestroyed) return
      // Remove from source tracking
      if (modifier.source) {
        const sourceId = modifier.source.id
        const sourceModifiers = this.modifiersBySource.get(sourceId)
        if (sourceModifiers && sourceModifiers.has(key)) {
          const modifierList = sourceModifiers.get(key)!
          const index = modifierList.indexOf(modifier)
          if (index > -1) {
            modifierList.splice(index, 1)
          }

          // Clean up empty entries
          if (modifierList.length === 0) {
            sourceModifiers.delete(key)
          }
          if (sourceModifiers.size === 0) {
            this.modifiersBySource.delete(sourceId)
          }
        }
      }

      list.next(list.value.filter(candidate => candidate !== modifier))
    }

    const untrack = this.track(modifier, cleanup)
    rememberModifierCleanup(this, modifier, cleanup)
    this.modifierCleanups.set(modifier, cleanup)
    // Register cleanup before publishing to synchronous observers.
    try {
      list.next([...list.value, modifier])
    } catch (error) {
      try {
        cleanup()
      } catch {
        // Preserve the publication failure.
      }
      throw error
    }
    return cleanup
  }

  protected update(key: string, value: AttributeValue): void {
    const base = this.validate(key, value)
    this.baseAttributes.get(key)!.next(base)
    // Update fallback value when base value changes
    this.fallbackValues.set(key, base)
  }

  protected validate(key: string, value: AttributeValue): AttributeValue {
    this.assertWritable()
    const base = this.resolve(key, value)
    this.projectBaseValue(key, base)
    return base
  }

  projectBaseValue(key: AttributeKey, base: AttributeValue): AttributeValue {
    return this.evaluateModifiers(key, base, this.modifiers.get(key)!.value)
  }

  getBaseValue(key: AttributeKey): number | boolean | string | undefined {
    return this.baseAttributes.get(key)?.value
  }

  /**
   * Set maximum calculation depth to prevent infinite recursion
   */
  setMaxCalculationDepth(depth: number): void {
    this.maxCalculationDepth = Math.max(1, depth)
  }

  /**
   * Get current maximum calculation depth
   */
  getMaxCalculationDepth(): number {
    return this.maxCalculationDepth
  }

  /**
   * Clear all circular dependency tracking data
   */
  clearCircularDependencyTracking(): void {
    this.calculationStack.clear()
    this.dependencyGraph.clear()
    this.calculationDepthCounter.clear()
  }

  /**
   * Get current dependency graph for debugging
   */
  getDependencyGraph(): Map<keyof T, Set<keyof T>> {
    return new Map(this.dependencyGraph)
  }

  /**
   * Check if there are any circular dependencies in the current graph
   */
  hasCircularDependencies(): boolean {
    return this.hasCycleInDependencyGraph()
  }

  /**
   * Get attributes currently in calculation stack (for debugging)
   */
  getCalculationStack(): Set<keyof T> {
    return new Set(this.calculationStack)
  }

  /**
   * Manually set fallback value for an attribute
   */
  setFallbackValue(key: keyof T, value: number | boolean | string): void {
    this.fallbackValues.set(key, this.resolve(String(key), value))
  }

  /**
   * Get current fallback value for an attribute
   */
  getCurrentFallbackValue(key: keyof T): number | boolean | string | undefined {
    return this.fallbackValues.get(key)
  }

  /**
   * Get this object's ID
   */
  getObjectId(): string {
    return this.objectId
  }

  /**
   * Check if this instance is destroyed
   */
  isInstanceDestroyed(): boolean {
    return this.isDestroyed
  }

  /**
   * Destroy this AttributeSystem instance and clean up all resources
   */
  destroy(): void {
    if (this.isDestroyed) {
      return // Already destroyed
    }

    // Mark as destroyed
    this.isDestroyed = true

    for (const cleanup of [...this.modifierCleanups.values()]) cleanup()
    this.modifierCleanups.clear()
    // Clean up all subscriptions
    for (const [key, cleanup] of this.subscriptionCleanups) {
      try {
        cleanup()
      } catch (error) {
        this.logger.warn(`Error cleaning up attribute ${String(key)} in ${this.objectId}:`, error)
      }
    }
    this.subscriptionCleanups.clear()

    // Clean up all remaining modifiers
    for (const [_, modifierSubject] of this.modifiers) {
      const modifiers = modifierSubject.value
      modifiers.forEach(modifier => {
        try {
          modifier.destroy()
        } catch (error) {
          this.logger.warn(`Error destroying modifier ${modifier.id}:`, error)
        }
      })
      modifierSubject.complete()
    }

    // Clean up all base attributes
    for (const [_, baseSubject] of this.baseAttributes) {
      baseSubject.complete()
    }

    // Clear all maps
    this.baseAttributes.clear()
    this.modifiers.clear()
    this.subscriptions.clear()
    this.modifiersBySource.clear()
    this.calculationStack.clear()
    this.dependencyGraph.clear()
    this.fallbackValues.clear()
    this.calculationDepthCounter.clear()
  }
  /**
   * Get memory usage statistics
   */
  getMemoryStats(): {
    objectId: string
    isDestroyed: boolean
    attributeCount: number
    modifierCount: number
    subscriptionCount: number
  } {
    let totalModifiers = 0
    for (const [_, modifierSubject] of this.modifiers) {
      totalModifiers += modifierSubject.value.length
    }

    return {
      objectId: this.objectId,
      isDestroyed: this.isDestroyed,
      attributeCount: this.baseAttributes.size,
      modifierCount: totalModifiers,
      subscriptionCount: this.subscriptions.size,
    }
  }

  // 移除来自特定源的所有修改器
  removeModifiersFromSource(sourceId: string): void {
    for (const [modifier, cleanup] of [...this.modifierCleanups]) {
      if (modifier.source?.id === sourceId) cleanup()
    }
  }

  // 获取所有属性的当前值
  getAllCurrentValues(include?: (modifier: Rule) => boolean): Partial<T> {
    const result: Partial<T> = {}
    for (const key of this.baseAttributes.keys()) {
      result[key] = this.getCurrentValue(key as string, include) as T[keyof T]
    }
    return result
  }

  // Debug method to get modifier information
  getModifierInfo(): Record<string, { count: number; sources: string[] }> {
    const info: Record<string, { count: number; sources: string[] }> = {}

    for (const [key, modifiersSubject] of this.modifiers.entries()) {
      const modifiers = this.contributions(String(key), modifiersSubject.value)
      const sources = modifiers
        .map(m => m.source?.id || 'unknown')
        .filter((source, index, arr) => arr.indexOf(source) === index) // unique sources

      info[key as string] = {
        count: modifiers.length,
        sources: sources,
      }
    }

    return info
  }
}

export class AttributeSystem<
  T extends Record<keyof T, AttributeValue> = AttributeData,
  Source extends ModifierSource = ModifierSource,
> extends AttributeStore<T & AttributeData, Modifier<AttributeValue, ModifierOperation, Source>> {
  getAttribute$<Key extends keyof T & string>(key: Key): ReactiveValue<T[Key]> {
    if (!this.hasAttribute(key)) throw new AttributeModifierInvariantError(`Unavailable attribute: ${key}`)
    return super.getAttribute$(key) as ReactiveValue<T[Key]>
  }

  getCurrentValue<Key extends keyof T & string>(
    key: Key,
    include?: (modifier: Modifier<AttributeValue, ModifierOperation, Source>) => boolean,
  ): T[Key] {
    if (!this.hasAttribute(key)) throw new AttributeModifierInvariantError(`Unavailable attribute: ${key}`)
    return super.getCurrentValue(key, include) as T[Key]
  }

  registerBaseAttribute<Key extends keyof T & string>(key: Key, value: T[Key]): void {
    if (this.hasAttribute(key)) throw new Error(`Attribute already registered: ${key}`)
    this.register(key, value)
  }
  updateBaseValue<Key extends keyof T & string>(key: Key, value: T[Key]): void {
    this.update(key, value)
  }
  validateBaseValueUpdate<Key extends keyof T & string>(key: Key, value: T[Key]): AttributeValue {
    return this.validate(key, value)
  }
  addModifier<Key extends keyof T & string>(
    key: Key,
    modifier: Modifier<T[Key], Extract<T[Key], number> extends never ? 'override' : ModifierOperation, Source>,
  ): () => void {
    return this.installModifier(key, modifier)
  }
}
