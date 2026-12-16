import { applyNumericModifier } from '../engine/modifierMath'
import { rememberModifierCleanup, deactivateCleanup } from '../engine/snapshotBindings'
import { Signal, ReactiveValue, isReactiveValue, getValueRecipe, untracked } from '../engine/reactiveValue'
import { createChildLogger } from '../engine/logger'
import { sourceActive, type ModifierSource } from './modifier'

export type ConfigValue = string | number | boolean | null
export enum ConfigModifierType {
  override = 'override',
  delta = 'delta', // For numeric values only
  percent = 'percent',
  append = 'append', // For string values only
  prepend = 'prepend', // For string values only
}

export class ConfigModifier<Source extends ModifierSource = ModifierSource> {
  public value: ReactiveValue<ConfigValue>
  constructor(
    public id: string,
    initialValue: ConfigValue | ReactiveValue<ConfigValue>,
    public type: ConfigModifierType,
    public priority = 0,
    public source?: Source,
  ) {
    this.value = isReactiveValue(initialValue) ? (initialValue as ReactiveValue<ConfigValue>) : new Signal(initialValue)
  }

  /**
   * Apply this modifier to a base value
   */
  apply(base: ConfigValue): ConfigValue {
    if (getValueRecipe(this.value)?.type === 'bound' && !this.value.isAvailable) return base
    const modifierValue = this.value.value

    switch (this.type) {
      case ConfigModifierType.override:
        return modifierValue

      case ConfigModifierType.delta:
      case ConfigModifierType.percent:
        if (typeof base === 'number' && typeof modifierValue === 'number') {
          return applyNumericModifier(base, this.type, modifierValue)
        }
        throw new Error('Numeric modifier requires numeric values')

      case ConfigModifierType.append:
        if (typeof base === 'string' && typeof modifierValue === 'string') {
          return base + modifierValue
        }
        throw new Error(`Append modifier can only be applied to string values`)

      case ConfigModifierType.prepend:
        if (typeof base === 'string' && typeof modifierValue === 'string') {
          return modifierValue + base
        }
        throw new Error(`Prepend modifier can only be applied to string values`)

      default:
        return base
    }
  }

  /**
   * Cleanup resources
   */
  cleanup(): void {
    if (getValueRecipe(this.value)?.type === 'bound') this.value.complete()
  }
}

export abstract class ConfigStore<Scope extends object, Rule extends ConfigModifier> {
  protected readonly logger = createChildLogger('ConfigSystem')
  protected baseConfigs: Map<string, Signal<ConfigValue>> = new Map()
  protected modifiers: Map<string, Signal<Rule[]>> = new Map()

  // Scoped map membership is observable even before a particular scope has a value/modifier.
  protected scopeRevision = new Signal(0)
  publishScopes(): void {
    this.scopeRevision.next(untracked(() => this.scopeRevision.value) + 1)
  }

  protected scopedBaseConfigs: Map<Scope, Map<string, Signal<ConfigValue>>> = new Map()
  protected scopedModifiers: Map<Scope, Map<string, Rule[]>> = new Map()

  protected modifierCleanups = new Map<Rule, () => void>()
  // Tagged configuration system
  protected tagToConfigKeys: Map<string, Set<string>> = new Map()
  protected configKeyToTags: Map<string, Set<string>> = new Map()
  protected parameterOperations = new Map<string, readonly ConfigModifierType[]>()

  // Lifecycle management
  protected isDestroyed: boolean = false
  get isDisposed(): boolean {
    return this.isDestroyed
  }

  hasRegisteredConfig(key: string): boolean {
    return this.baseConfigs.has(key)
  }

  registerConfig(key: string, initialValue: ConfigValue): void {
    if (this.isDestroyed) {
      this.logger.warn(`Attempted to register config '${key}' on destroyed ConfigSystem`)
      return
    }

    this.baseConfigs.set(key, new Signal(initialValue))
    this.modifiers.set(key, new Signal<Rule[]>([]))
  }

  /**
   * Add tags to an existing config key
   */
  addConfigTags(key: string, tags: string[]): void {
    if (this.isDestroyed) {
      this.logger.warn(`Attempted to add tags to config '${key}' on destroyed ConfigSystem`)
      return
    }

    // Initialize config tags if not exists
    if (!this.configKeyToTags.has(key)) {
      this.configKeyToTags.set(key, new Set())
    }

    const configTags = this.configKeyToTags.get(key)!

    // Add each tag
    for (const tag of tags) {
      configTags.add(tag)

      // Update reverse mapping
      if (!this.tagToConfigKeys.has(tag)) {
        this.tagToConfigKeys.set(tag, new Set())
      }
      this.tagToConfigKeys.get(tag)!.add(key)
    }
  }

  /**
   * Remove tags from a config key
   */
  removeConfigTags(key: string, tags: string[]): void {
    if (this.isDestroyed) {
      this.logger.warn(`Attempted to remove tags from config '${key}' on destroyed ConfigSystem`)
      return
    }

    const configTags = this.configKeyToTags.get(key)
    if (!configTags) return

    for (const tag of tags) {
      configTags.delete(tag)

      // Update reverse mapping
      const tagConfigs = this.tagToConfigKeys.get(tag)
      if (tagConfigs) {
        tagConfigs.delete(key)
        if (tagConfigs.size === 0) {
          this.tagToConfigKeys.delete(tag)
        }
      }
    }

    // Clean up empty config tags
    if (configTags.size === 0) {
      this.configKeyToTags.delete(key)
    }
  }

  /**
   * Get all tags for a specific config key
   */
  getConfigTags(key: string): string[] {
    const tags = this.configKeyToTags.get(key)
    return tags ? Array.from(tags) : []
  }

  /**
   * Check if a config key has a specific tag
   */
  hasConfigTag(key: string, tag: string): boolean {
    const tags = this.configKeyToTags.get(key)
    return tags ? tags.has(tag) : false
  }

  protected abstract getParentScope(scope: Scope): Scope | undefined
  protected checkRead(_key: string): void {}
  protected prepareRule(_key: string, _rule: Rule, _scope?: Scope): void {}
  protected removeRule(_rule: Rule): void {}
  protected applicable(rule: Rule, _scope?: Scope): boolean {
    return sourceActive(rule.source)
  }
  protected collectRules(_scope: Scope, _key: string, _rules: Map<string, Rule[]>, _out: Rule[]): void {}

  protected registerTagged(
    key: string,
    value: ConfigValue,
    tags: string[],
    operations?: readonly ConfigModifierType[],
  ): void {
    this.registerConfig(key, value)
    this.addConfigTags(key, tags)
    if (operations && tags.length) this.parameterOperations.set(key, operations)
  }

  getConfigKeysByTag(tag: string, operation?: ConfigModifierType): string[] {
    const keys = Array.from(this.tagToConfigKeys.get(tag) ?? [])
    return operation === undefined
      ? keys
      : keys.filter(key => this.parameterOperations.get(key)?.includes(operation) !== false)
  }

  protected *hierarchy(scope?: Scope): Generator<Scope> {
    const visited = new Set<Scope>()
    while (scope) {
      if (visited.has(scope)) {
        this.logger.warn('Circular scope hierarchy detected')
        return
      }
      visited.add(scope)
      yield scope
      scope = this.getParentScope(scope)
    }
  }

  get(key: string, scope?: Scope): ConfigValue | undefined {
    this.checkRead(key)
    void this.scopeRevision.value
    if (this.isDestroyed) return undefined
    const globalBase = this.baseConfigs.get(key)
    if (!globalBase) return undefined
    let base: Signal<ConfigValue> | undefined
    const modifiers = [...(this.modifiers.get(key)?.value ?? [])]
    for (const current of this.hierarchy(scope)) {
      base ??= this.scopedBaseConfigs.get(current)?.get(key)
      const rules = this.scopedModifiers.get(current)
      if (scope && rules) {
        modifiers.push(...(rules.get(key) ?? []))
        this.collectRules(scope, key, rules, modifiers)
      }
    }
    const applicable = modifiers.filter(rule => this.applicable(rule, scope))
    applicable.sort((left, right) => right.priority - left.priority)
    return applicable.reduce<ConfigValue>((value, rule) => rule.apply(value), (base ?? globalBase).value)
  }

  /** Release data owned by an ended scope without removing shared content definitions. */
  releaseScope(scope: Scope): void {
    const modifiers = [...(this.scopedModifiers.get(scope)?.values() ?? [])].flat()
    for (const modifier of modifiers) this.modifierCleanups.get(modifier)?.()
    this.scopedModifiers.delete(scope)
    for (const value of this.scopedBaseConfigs.get(scope)?.values() ?? []) value.complete()
    this.scopedBaseConfigs.delete(scope)
    this.publishScopes()
  }

  /** Exact stored base value, without parent inheritance or modifiers. */
  getOwnConfig(key: string, scope?: Scope): ConfigValue | undefined {
    this.checkRead(key)
    void this.scopeRevision.value
    if (this.isDestroyed) return undefined
    return scope ? this.scopedBaseConfigs.get(scope)?.get(key)?.value : this.baseConfigs.get(key)?.value
  }

  hasScopedConfig(key: string, scope: Scope): boolean {
    return this.scopedBaseConfigs.get(scope)?.has(key) ?? false
  }

  /**
   * Set config value (updates base value for modifier-enabled configs)
   */
  set(key: string, value: ConfigValue, scope?: Scope): void {
    if (this.isDestroyed) {
      this.logger.warn(`Attempted to set config '${key}' on destroyed ConfigSystem`)
      return
    }

    // A config must be registered globally before a scoped or global value can be set.
    if (!this.baseConfigs.has(key)) {
      this.logger.warn(`Config key '${key}' is not registered. Please call registerConfig() first.`)
      return
    }

    if (scope) {
      // Setting a scope-specific base value.
      if (!this.scopedBaseConfigs.has(scope)) {
        this.scopedBaseConfigs.set(scope, new Map())
      }
      const scopeConfigs = this.scopedBaseConfigs.get(scope)!

      if (scopeConfigs.has(key)) {
        // Update the existing Signal for this scope.
        scopeConfigs.get(key)!.next(value)
      } else {
        // Create a new Signal for this key within this scope.
        scopeConfigs.set(key, new Signal(value))
        this.publishScopes()
      }
    } else {
      // Setting the global base value.
      this.baseConfigs.get(key)!.next(value)
    }
  }
  /**
   * Add a config modifier (legacy method - global scope)
   */
  addConfigModifier(key: string, modifier: Rule): () => void {
    return this.addScopedConfigModifier(key, modifier, undefined)
  }
  /**
   * Add a config modifier with specific scope
   */
  addScopedConfigModifier(key: string, modifier: Rule, scope?: Scope): () => void {
    if (modifier.source)
      for (const [existing, cleanup] of this.modifierCleanups) {
        if (existing.id === modifier.id && existing.source?.id === modifier.source.id) cleanup()
      }
    const rawCleanup = this.addScopedConfigModifierRaw(key, modifier, scope)
    let active = true
    const cleanup = () => {
      if (!active) return
      active = false
      deactivateCleanup(cleanup)
      this.modifierCleanups.delete(modifier)
      this.removeRule(modifier)
      rawCleanup()
    }
    rememberModifierCleanup(this, modifier, cleanup)
    this.modifierCleanups.set(modifier, cleanup)
    return cleanup
  }

  private addScopedConfigModifierRaw(key: string, modifier: Rule, scope?: Scope): () => void {
    this.prepareRule(key, modifier, scope)
    if (!this.modifiers.has(key)) {
      throw new Error(`Config key '${key}' is not registered for modifier support. Call registerConfig() first.`)
    }

    if (scope) {
      // Add to scope-specific storage
      if (!this.scopedModifiers.has(scope)) {
        this.scopedModifiers.set(scope, new Map())
      }

      const scopeModifiers = this.scopedModifiers.get(scope)!
      if (!scopeModifiers.has(key)) {
        scopeModifiers.set(key, [])
      }

      scopeModifiers.get(key)!.push(modifier)
      this.publishScopes()

      // Return cleanup function for scoped modifier
      return () => {
        const scopeModifiers = this.scopedModifiers.get(scope)
        if (scopeModifiers && scopeModifiers.has(key)) {
          const modifierList = scopeModifiers.get(key)!
          const index = modifierList.indexOf(modifier)
          if (index > -1) {
            modifierList.splice(index, 1)
            if (modifierList.length === 0) {
              scopeModifiers.delete(key)
            }
            this.publishScopes()
          }
        }
        modifier.cleanup()
      }
    } else {
      const list = this.modifiers.get(key)!
      list.next([...list.value, modifier])
      return () => {
        list.next(list.value.filter(candidate => candidate !== modifier))
        modifier.cleanup()
      }
    }
  }

  removeModifiersFromSource(sourceId: string): void {
    for (const [modifier, cleanup] of [...this.modifierCleanups]) {
      if (modifier.source?.id === sourceId) cleanup()
    }
  }
  /**
   * Get all registered config keys
   */
  getRegisteredKeys(): string[] {
    return Array.from(this.baseConfigs.keys())
  }

  /**
   * Check if a config key is registered for modifier support
   */
  isRegistered(key: string): boolean {
    return this.baseConfigs.has(key)
  }

  cleanup(): void {
    if (this.isDestroyed) return
    for (const cleanup of [...this.modifierCleanups.values()]) cleanup()
    for (const signal of this.modifiers.values()) signal.complete()
    for (const signal of this.baseConfigs.values()) signal.complete()
    for (const entries of this.scopedBaseConfigs.values()) for (const value of entries.values()) value.complete()
    this.scopedBaseConfigs.clear()
    this.scopedModifiers.clear()
    this.parameterOperations.clear()
    this.tagToConfigKeys.clear()
    this.configKeyToTags.clear()
    this.baseConfigs.clear()
    this.modifiers.clear()

    this.publishScopes()
  }

  destroy(): void {
    if (this.isDestroyed) return
    this.cleanup()
    this.isDestroyed = true
    this.scopeRevision.complete()
  }
}

export class ConfigSystem<
  Scope extends object = object,
  Source extends ModifierSource = ModifierSource,
> extends ConfigStore<Scope, ConfigModifier<Source>> {
  private nextModifierId = 0
  constructor(private readonly parent: (scope: Scope) => Scope | null | undefined = () => undefined) {
    super()
  }
  protected getParentScope(scope: Scope) {
    return this.parent(scope) ?? undefined
  }

  registerTaggedConfig(
    key: string,
    value: ConfigValue,
    tags: string[],
    operations?: readonly ConfigModifierType[],
  ): void {
    this.registerTagged(key, value, tags, operations)
  }

  addTaggedConfigModifier(
    tag: string,
    type: ConfigModifierType,
    value: ConfigValue | ReactiveValue<ConfigValue>,
    priority = 0,
    source?: Source,
    scope?: Scope,
  ): (() => void)[] {
    return this.getConfigKeysByTag(tag, type).map(key =>
      this.addScopedConfigModifier(
        key,
        new ConfigModifier<Source>(`tagged_${++this.nextModifierId}`, value, type, priority, source),
        scope,
      ),
    )
  }

  addTaggedConfigModifierSingle(
    ...args: Parameters<ConfigSystem<Scope, Source>['addTaggedConfigModifier']>
  ): () => void {
    const cleanups = this.addTaggedConfigModifier(...args)
    return () => {
      for (const cleanup of cleanups) cleanup()
    }
  }
}
