import type { EventModifierFilter } from './eventModifiers'
import {
  matchesEffectParameter,
  type EffectParameterModifierFilter,
  type SkillModifierFilter,
  type SkillParameterModifierFilter,
} from './skillModifiers'
import { describeCleanup } from './snapshotBindings'
import { Signal, type ReactiveValue, untracked } from './reactiveValue'
import {
  ConfigStore,
  ConfigModifier as BaseConfigModifier,
  ConfigModifierType,
  type ConfigValue,
} from '../systems/config'
import { sourceActive } from '../systems/modifier'
import type { Battle } from './battle'
import type { MarkInstance } from './mark'
import type { Pet } from './pet'
import type { Player } from './player'
import type { SkillInstance } from './skill'
import type { BattlePhaseBase } from './phase'
import { createChildLogger } from './logger'

export { ConfigModifierType, type ConfigValue }

export type ScopeObject = MarkInstance | SkillInstance | Pet | Player | Battle | BattlePhaseBase
export type ConfigTagFilter = string | { readonly tag: string; readonly markId?: string }
export enum ConfigDurationType {
  instant = 'instant',
  binding = 'binding', // Bound to source lifecycle
  phase = 'phase', // Bound to phase lifecycle
  phaseType = 'phaseType', // Bound to specific phase type completion
}

/**
 * Phase type specification for phaseType duration type
 */
export interface PhaseTypeSpec {
  phaseType: PhaseType // Type of phase to bind to
  phaseId?: string // Optional: specific phase ID
  scope: PhaseScope // Scope of the binding
}

/**
 * Game-meaningful phase types that users care about
 */
export enum PhaseType {
  Turn = 'turn', // 回合
  Skill = 'skill', // 技能使用
  Damage = 'damage', // 伤害计算
  Heal = 'heal', // 治疗
  Effect = 'effect', // 效果处理
  Switch = 'switch', // 切换精灵
  Mark = 'mark', // 印记处理
  Rage = 'rage', // 怒气处理
  Battle = 'battle', // 整个战斗
}

/**
 * Scope defines when the modifier should be removed
 */
export enum PhaseScope {
  Current = 'current', // 当前这一次 (e.g., 当前这次技能使用)
  Any = 'any', // 任何一次 (e.g., 任何一次技能使用)
  Next = 'next', // 下一次 (e.g., 下一次伤害)
}

export interface ConfigReadDependency {
  readonly config: ConfigSystem
  readonly key: string
}
const configReadDependencies = new WeakMap<ConfigSystem, Map<string, ConfigReadDependency>>()
export function configReadDependency(config: ConfigSystem, key: string): ConfigReadDependency {
  let entries = configReadDependencies.get(config)
  if (!entries) configReadDependencies.set(config, (entries = new Map()))
  let dependency = entries.get(key)
  if (!dependency) entries.set(key, (dependency = { config, key }))
  return dependency
}
export function checkConfigRead(config: ConfigSystem, key: string): void {
  configReadGuard?.(config, key)
}
let configReadGuard: ((config: ConfigSystem, key: string) => void) | undefined
/** Validate synchronous plan reads without changing the normal configuration lookup path. */
export function withConfigReadGuard<T>(guard: (config: ConfigSystem, key: string) => void, read: () => T): T {
  const previous = configReadGuard
  configReadGuard = guard
  try {
    return read()
  } finally {
    configReadGuard = previous
  }
}

type ConfigSource = MarkInstance | SkillInstance | BattlePhaseBase
export class ConfigModifier extends BaseConfigModifier<ConfigSource> {
  declare eventFilter?: EventModifierFilter
  declare skillFilter?: SkillModifierFilter | SkillParameterModifierFilter
  declare parameterFilter?: EffectParameterModifierFilter
  declare followsMarkOwner?: boolean

  constructor(
    public durationType: ConfigDurationType,
    id: string,
    initialValue: ConfigValue | ReactiveValue<ConfigValue>,
    type: ConfigModifierType,
    priority: number,
    source?: ConfigSource,
    public phaseTypeSpec?: PhaseTypeSpec, // For phaseType duration type
  ) {
    super(id, initialValue, type, priority, source)
  }
}

export class ConfigSystem extends ConfigStore<ScopeObject, ConfigModifier> {
  private static battleConfigs = new Map<string, ConfigSystem>()
  static bindBattle(battle: Battle): void {
    this.battleConfigs.set(battle.id, battle.configSystem)
  }
  static getBattleConfig(battleId: string): ConfigSystem | undefined {
    return this.battleConfigs.get(battleId)
  }
  private static instance: ConfigSystem | null = null
  private static battleRegistry: Map<string, Set<ConfigSystem>> = new Map()
  // Phase type tracking
  private phaseStack: BattlePhaseBase[] = [] // Current phase execution stack
  private phaseBindings = new Map<
    object,
    { spec: PhaseTypeSpec; boundId?: string; excluded: Set<string>; cleanup: () => void }
  >()
  private phaseTypeInstances: Map<PhaseType, BattlePhaseBase[]> = new Map() // Track instances by type
  private configMarkIds = new Map<string, string>()
  private battleId?: string
  private readonly phaseRevision = new Signal(0)
  constructor(battleId?: string) {
    super()
    this.battleId = battleId

    // Register this instance with the battle if battleId is provided
    if (battleId) {
      this.registerWithBattle(battleId)
    }
  }

  /**
   * Get the global singleton instance (for backward compatibility)
   * @deprecated Use createInstance() for new battle instances
   */
  static getInstance() {
    if (!ConfigSystem.instance) {
      ConfigSystem.instance = new ConfigSystem()
    }
    return ConfigSystem.instance
  }
  /**
   * Create a new ConfigSystem instance for a battle
   * This ensures battle instances don't interfere with each other
   * The new instance will inherit global instance keys, values, and tags
   */
  static createInstance(battleId?: string): ConfigSystem {
    const newInstance = new ConfigSystem(battleId)

    // Copy global instance keys and values
    if (ConfigSystem.instance) {
      for (const [key, subject] of ConfigSystem.instance.baseConfigs.entries()) {
        if (!newInstance.baseConfigs.has(key)) {
          if (ConfigSystem.instance.configKeyToTags.has(key)) {
            const tags = Array.from(ConfigSystem.instance.configKeyToTags.get(key)!)
            newInstance.registerTaggedConfig(
              key,
              subject.value,
              tags,
              ConfigSystem.instance.configMarkIds.get(key),
              ConfigSystem.instance.parameterOperations.get(key),
            )
          } else {
            newInstance.registerConfig(key, subject.value)
          }
        }
      }
    }

    return newInstance
  }

  public exportSnapshotState() {
    if (
      this.isDestroyed ||
      this.phaseBindings.size ||
      [...this.modifierCleanups.keys()].some(
        m => m.durationType === ConfigDurationType.phase || m.durationType === ConfigDurationType.phaseType,
      )
    )
      throw new Error('Snapshot does not yet support active phase-bound config modifiers')
    return {
      base: new Map([...this.baseConfigs].map(([key, value]) => [key, value.value])),
      global: new Map([...this.modifiers].map(([key, value]) => [key, value.value])),
      scopedBase: new Map(
        [...this.scopedBaseConfigs].map(([scope, entries]) => [
          scope,
          new Map([...entries].map(([key, value]) => [key, value.value])),
        ]),
      ),
      scopedModifiers: this.scopedModifiers,
      tags: this.configKeyToTags,
      markIds: this.configMarkIds,
      parameterOperations: this.parameterOperations,
    }
  }
  public restoreSnapshotState(state: ReturnType<ConfigSystem['exportSnapshotState']>): void {
    const lists = [
      ...state.global.values(),
      ...[...state.scopedModifiers.values()].flatMap(entries => [...entries.values()]),
    ]
    for (const modifiers of lists)
      for (const modifier of modifiers)
        if (
          modifier.durationType === ConfigDurationType.phase ||
          modifier.durationType === ConfigDurationType.phaseType
        )
          throw new Error('Snapshot does not yet support active phase-bound config modifiers')
    this.cleanup()
    for (const [key, value] of state.base) this.registerConfig(key, value)
    for (const [key, tags] of state.tags) this.addConfigTags(key, [...tags])
    this.configMarkIds = new Map(state.markIds)
    this.parameterOperations = new Map(state.parameterOperations)
    for (const [scope, entries] of state.scopedBase) for (const [key, value] of entries) this.set(key, value, scope)
    for (const [key, modifiers] of state.global)
      for (const modifier of modifiers) this.addScopedConfigModifier(key, modifier)
    for (const [scope, entries] of state.scopedModifiers)
      for (const [key, modifiers] of entries)
        for (const modifier of modifiers) this.addScopedConfigModifier(key, modifier, scope)
  }

  /**
   * Register this instance with a battle for lifecycle management
   */
  public registerRestoredBattle(battleId: string): void {
    this.battleId = battleId
    this.registerWithBattle(battleId)
  }
  static unbindRestoredBattle(battle: Battle): void {
    if (this.battleConfigs.get(battle.id) === battle.configSystem) this.battleConfigs.delete(battle.id)
  }
  private registerWithBattle(battleId: string): void {
    if (!ConfigSystem.battleRegistry.has(battleId)) {
      ConfigSystem.battleRegistry.set(battleId, new Set())
    }
    ConfigSystem.battleRegistry.get(battleId)!.add(this)
  }

  /**
   * Get all ConfigSystem instances associated with a battle
   */
  static getBattleInstances(battleId: string): Set<ConfigSystem> | undefined {
    return ConfigSystem.battleRegistry.get(battleId)
  }

  /**
   * Clean up all ConfigSystem instances associated with a specific battle
   */
  static cleanupBattle(battleId: string): number {
    ConfigSystem.battleConfigs.delete(battleId)
    const battleInstances = ConfigSystem.battleRegistry.get(battleId)
    if (!battleInstances) {
      return 0
    }

    let cleanedCount = 0
    for (const instance of battleInstances) {
      if (!instance.getIsDestroyed()) {
        instance.destroy()
        cleanedCount++
      }
    }

    // Remove the battle from registry
    ConfigSystem.battleRegistry.delete(battleId)
    return cleanedCount
  }

  /**
   * Get battle registry for debugging
   */
  static getBattleRegistry(): Map<string, Set<ConfigSystem>> {
    return ConfigSystem.battleRegistry
  }
  registerTaggedConfig(
    key: string,
    initialValue: ConfigValue,
    tags: string[],
    markId?: string,
    operations?: readonly ConfigModifierType[],
  ): void {
    this.registerTagged(key, initialValue, tags, operations)
    if (markId !== undefined) this.configMarkIds.set(key, markId)
  }

  getConfigKeysByTag(filter: ConfigTagFilter, operation?: ConfigModifierType): string[] {
    const { tag, markId } = typeof filter === 'string' ? { tag: filter } : filter
    const keys = super.getConfigKeysByTag(tag, operation)
    return markId === undefined ? keys : keys.filter(key => this.configMarkIds.get(key) === markId)
  }

  protected checkRead(key: string) {
    checkConfigRead(this, key)
  }
  protected removeRule(rule: ConfigModifier) {
    this.phaseBindings.delete(rule)
  }
  protected prepareRule(key: string, modifier: ConfigModifier, scope?: ScopeObject) {
    if (modifier.eventFilter || modifier.skillFilter || modifier.parameterFilter) {
      const validKey = modifier.parameterFilter
        ? key === 'effectParameter'
        : modifier.skillFilter
          ? 'role' in modifier.skillFilter
            ? key === 'skillParameter'
            : key.startsWith('skillAttribute:')
          : key.startsWith('event:') || key.startsWith('markSwitch:')
      if (!scope || !validKey || this.baseConfigs.has(key)) throw new Error('Invalid scoped rule')
      if (!this.modifiers.has(key)) this.modifiers.set(key, new Signal<ConfigModifier[]>([]))
    }
  }

  protected collectRules(
    scope: ScopeObject,
    key: string,
    scopeModifiers: Map<string, ConfigModifier[]>,
    modifiers: ConfigModifier[],
  ) {
    const source = 'base' in scope && 'temporaryEffects' in scope ? scope : undefined
    if (source && (scopeModifiers.has('skillParameter') || scopeModifiers.has('effectParameter'))) {
      if ('category' in source) void source.attributeSystem.boundSkill
      for (const rule of scopeModifiers.get('skillParameter') ?? [])
        if (matchesEffectParameter(source, key, rule)) modifiers.push(rule)
      for (const rule of scopeModifiers.get('effectParameter') ?? [])
        if (matchesEffectParameter(source, key, rule)) modifiers.push(rule)
    }
  }

  scopedRules(key: string, scope?: ScopeObject): readonly ConfigModifier[] {
    void this.scopeRevision.value
    if (!scope || !this.modifiers.has(key)) return []
    checkConfigRead(this, key)
    const rules: ConfigModifier[] = []
    for (const current of this.hierarchy(scope)) rules.push(...(this.scopedModifiers.get(current)?.get(key) ?? []))
    return rules.filter(rule => (rule.eventFilter || rule.skillFilter) && sourceActive(rule.source))
  }

  protected getParentScope(scope: ScopeObject): ScopeObject | undefined {
    if ('owner' in scope && scope.owner) {
      return scope.owner as ScopeObject
    } else if ('battle' in scope && scope.battle && scope.battle !== scope) {
      return scope.battle as ScopeObject
    }
    return undefined
  }

  protected applicable(modifier: ConfigModifier, scope?: ScopeObject): boolean {
    if (!sourceActive(modifier.source)) return false
    if (modifier.skillFilter || modifier.parameterFilter) return true
    if (modifier.durationType === ConfigDurationType.phaseType && !this.isPhaseModifierApplicable(modifier))
      return false
    if (!modifier.source) return true
    if (!scope) return false
    const owner = this.getParentScope(modifier.source)
    if (!owner) return true
    for (const current of this.hierarchy(scope)) if (current === owner) return true
    return false
  }

  /**
   * Add a config modifier to all configs with a specific tag
   */
  addTaggedConfigModifier(
    filter: ConfigTagFilter,
    modifierType: ConfigModifierType,
    value: ConfigValue | ReactiveValue<ConfigValue>,
    priority: number = 0,
    durationType: ConfigDurationType = ConfigDurationType.instant,
    source?: MarkInstance | SkillInstance | BattlePhaseBase,
    scope?: ScopeObject,
  ): (() => void)[] {
    const configKeys = this.getConfigKeysByTag(filter, modifierType)
    const tag = typeof filter === 'string' ? filter : filter.tag
    const cleanupFunctions: (() => void)[] = []

    for (const configKey of configKeys) {
      // Create a unique modifier ID for each config key
      const modifierId = `tagged_${tag}_${configKey}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

      const modifier = new ConfigModifier(durationType, modifierId, value, modifierType, priority, source)

      const cleanup = this.addScopedConfigModifier(configKey, modifier, scope)
      cleanupFunctions.push(cleanup)
    }

    // Return a combined cleanup function
    return cleanupFunctions
  }

  /**
   * Add a config modifier to all configs with a specific tag (convenience method that returns single cleanup)
   */
  addTaggedConfigModifierSingle(
    filter: ConfigTagFilter,
    modifierType: ConfigModifierType,
    value: ConfigValue | ReactiveValue<ConfigValue>,
    priority: number = 0,
    durationType: ConfigDurationType = ConfigDurationType.instant,
    source?: MarkInstance | SkillInstance | BattlePhaseBase,
    scope?: ScopeObject,
  ): () => void {
    const cleanupFunctions = this.addTaggedConfigModifier(
      filter,
      modifierType,
      value,
      priority,
      durationType,
      source,
      scope,
    )

    // Return a single cleanup function that calls all individual cleanups
    const cleanup = () => {
      cleanupFunctions.forEach(cleanup => cleanup())
    }
    describeCleanup(cleanup, { type: 'group', cleanups: cleanupFunctions })
    return cleanup
  }

  /**
   * Infer phase type from phase instance
   */
  private inferPhaseType(phase: BattlePhaseBase): PhaseType {
    if (phase.phaseType) return phase.phaseType
    const className = phase.constructor.name

    // Map class names to phase types
    switch (className) {
      case 'BattleStartPhase':
      case 'BattleLoopPhase':
        return PhaseType.Battle
      case 'TurnPhase':
        return PhaseType.Turn
      case 'SkillPhase':
        return PhaseType.Skill
      case 'DamagePhase':
        return PhaseType.Damage
      case 'HealPhase':
        return PhaseType.Heal
      case 'SwitchPetPhase':
      case 'BattleSwitchPhase':
        return PhaseType.Switch
      case 'MarkPhase':
        return PhaseType.Mark
      case 'RagePhase':
        return PhaseType.Rage
      default:
        if (/^(?:Mark|AddMark|RemoveMark)/.test(className)) return PhaseType.Mark
        // Unknown custom phases use Effect unless their phaseType is explicit.
        return PhaseType.Effect
    }
  }

  /**
   * Push a phase onto the execution stack
   */
  pushPhase(phase: BattlePhaseBase): void {
    this.phaseStack.push(phase)

    // Track by phase type
    const phaseType = this.inferPhaseType(phase)
    if (!this.phaseTypeInstances.has(phaseType)) {
      this.phaseTypeInstances.set(phaseType, [])
    }
    this.phaseTypeInstances.get(phaseType)!.push(phase)

    for (const binding of this.phaseBindings.values()) {
      if (
        binding.spec.phaseType === phaseType &&
        binding.spec.scope !== PhaseScope.Any &&
        !binding.boundId &&
        !binding.excluded.has(phase.id)
      )
        binding.boundId = phase.id
    }
    // Notify synchronously: phase-sensitive attributes must change before execution.
    this.notifyPhaseChange()
  }

  /**
   * Pop a phase from the execution stack and cleanup type-bound modifiers
   */
  popPhase(phase: BattlePhaseBase): void {
    const index = this.phaseStack.lastIndexOf(phase)
    if (index === -1) {
      this.logger.warn(`Phase ${phase.id} not found in phase stack`)
      return
    }

    // Remove the phase from stack
    this.phaseStack.splice(index, 1)

    // Remove from phase type tracking
    const phaseType = this.inferPhaseType(phase)
    const typeInstances = this.phaseTypeInstances.get(phaseType)
    if (typeInstances) {
      const typeIndex = typeInstances.lastIndexOf(phase)
      if (typeIndex > -1) {
        typeInstances.splice(typeIndex, 1)
      }
      if (typeInstances.length === 0) {
        this.phaseTypeInstances.delete(phaseType)
      }
    }

    // Cleanup modifiers that should be removed for this phase type
    this.cleanupPhaseTypeModifiers(phaseType, phase)

    // Notify AttributeSystem of phase change
    this.notifyPhaseChange()
  }

  /**
   * Get current phase stack depth
   */
  getCurrentPhaseDepth(): number {
    return this.phaseStack.length
  }

  /**
   * Get current phase of specific type
   */
  getCurrentPhaseOfType(phaseType: PhaseType): BattlePhaseBase | undefined {
    const instances = this.phaseTypeInstances.get(phaseType)
    return instances && instances.length > 0 ? instances[instances.length - 1] : undefined
  }

  /**
   * Check if there's an active phase of specific type
   */
  hasActivePhaseOfType(phaseType: PhaseType): boolean {
    const instances = this.phaseTypeInstances.get(phaseType)
    return !!(instances && instances.length > 0)
  }

  trackPhaseModifier(modifier: object, spec: PhaseTypeSpec, cleanup: () => void): () => void {
    const active = this.phaseTypeInstances.get(spec.phaseType) ?? []
    const boundId = spec.phaseId ?? (spec.scope === PhaseScope.Current ? active.at(-1)?.id : undefined)
    this.phaseBindings.set(modifier, {
      spec: { ...spec },
      boundId,
      excluded: new Set(spec.scope === PhaseScope.Next ? active.map(p => p.id) : []),
      cleanup,
    })
    this.publishScopes()
    return () => {
      this.phaseBindings.delete(modifier)
      this.publishScopes()
    }
  }

  isPhaseModifierApplicable(modifier: object): boolean {
    void this.phaseRevision.value
    const binding = this.phaseBindings.get(modifier)
    if (!binding) return false
    const active = this.phaseTypeInstances.get(binding.spec.phaseType) ?? []
    return active.some(p =>
      binding.spec.scope === PhaseScope.Any
        ? !binding.spec.phaseId || binding.spec.phaseId === p.id
        : binding.boundId === p.id,
    )
  }

  addPhaseTypeConfigModifier(key: string, modifier: ConfigModifier, spec: PhaseTypeSpec): () => void {
    return this.addScopedPhaseTypeConfigModifier(key, modifier, spec)
  }

  addScopedPhaseTypeConfigModifier(
    key: string,
    modifier: ConfigModifier,
    spec: PhaseTypeSpec,
    scope?: ScopeObject,
  ): () => void {
    if (modifier.durationType !== ConfigDurationType.phaseType)
      throw new Error('Modifier must have phaseType duration type')
    modifier.phaseTypeSpec = { ...spec }
    const cleanup = this.addScopedConfigModifier(key, modifier, scope)
    const untrack = this.trackPhaseModifier(modifier, spec, cleanup)
    return () => {
      untrack()
      cleanup()
    }
  }

  private cleanupPhaseTypeModifiers(phaseType: PhaseType, completedPhase: BattlePhaseBase): void {
    for (const [modifier, binding] of [...this.phaseBindings]) {
      if (binding.spec.phaseType !== phaseType) continue
      const matches =
        binding.spec.scope === PhaseScope.Any
          ? !binding.spec.phaseId || binding.spec.phaseId === completedPhase.id
          : binding.boundId === completedPhase.id
      if (matches) {
        this.phaseBindings.delete(modifier)
        binding.cleanup()
      }
    }
  }

  notifyPhaseChange(): void {
    this.phaseRevision.next(untracked(() => this.phaseRevision.value) + 1)
  }

  cleanup(): void {
    if (this.isDestroyed) return
    super.cleanup()
    for (const binding of [...this.phaseBindings.values()]) binding.cleanup()
    this.phaseBindings.clear()
    this.phaseStack.length = 0
    this.phaseTypeInstances.clear()
    this.configMarkIds.clear()
  }

  destroy(): void {
    if (this.isDestroyed) return
    super.destroy()
    this.phaseRevision.complete()
    // Remove from battle registry if registered
    if (this.battleId) {
      const battleInstances = ConfigSystem.battleRegistry.get(this.battleId)
      if (battleInstances) {
        battleInstances.delete(this)
        if (battleInstances.size === 0) {
          ConfigSystem.battleRegistry.delete(this.battleId)
        }
      }
    }

    this.logger.log(`ConfigSystem destroyed for battle ${this.battleId || 'unknown'}`)
  }

  /**
   * Check if this instance is destroyed
   */
  public getIsDestroyed(): boolean {
    return this.isDestroyed
  }

  /**
   * Get the battle ID associated with this instance
   */
  public getBattleId(): string | undefined {
    return this.battleId
  }

  /**
   * Get global memory statistics for debugging
   */
  static getGlobalMemoryStats(): {
    totalBattles: number
    totalInstances: number
    activeInstances: number
  } {
    let totalInstances = 0
    let activeInstances = 0

    for (const [_battleId, instances] of ConfigSystem.battleRegistry) {
      totalInstances += instances.size
      for (const instance of instances) {
        if (!instance.getIsDestroyed()) {
          activeInstances++
        }
      }
    }

    return {
      totalBattles: ConfigSystem.battleRegistry.size,
      totalInstances,
      activeInstances,
    }
  }

  /**
   * Clean up all battles and their associated instances
   */
  static cleanupAllBattles(): number {
    let totalCleaned = 0

    for (const [_battleId, instances] of ConfigSystem.battleRegistry) {
      for (const instance of instances) {
        if (!instance.getIsDestroyed()) {
          instance.destroy()
          totalCleaned++
        }
      }
    }

    ConfigSystem.battleRegistry.clear()
    ConfigSystem.battleConfigs.clear()
    const logger = createChildLogger('ConfigSystem')
    logger.log(`Cleaned up ${totalCleaned} ConfigSystem instances from all battles`)
    return totalCleaned
  }
}
