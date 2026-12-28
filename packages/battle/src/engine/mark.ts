import type { DeferredDamage } from './phase/skill'
import { initializeOwnerRelations } from './values/relations'
import { readMarkCounters } from './content/mark-counters'
import { markSwitchConfig } from './eventModifiers'
import { assertMarkScope, markOwnerBattle, type MarkOwner, type MarkScope } from './markOwner'
import { normalizeMarkInstanceParams, type MarkInstanceParams } from './content/mark-parameters'
import {
  EffectTrigger,
  type MarkMessage,
  type MarkApplier,
  StackStrategy,
  StatTypeWithoutHp,
  type MarkConfig,
  type baseMarkId,
  type markId,
  type Events,
} from '@arcadia-eternity/const'
import { nanoid } from 'nanoid'

import type { Battle } from './battle'
import { Effect, effectiveEffects, type EffectContainer, type TemporaryEffect } from './effect'
import { type Instance, type OwnedEntity, type Prototype } from './entity'
import { Pet } from './pet'
import type { Emitter } from 'mitt'
import { AttributeSystem, type MarkAttributes, type LevelAttributes } from './attributeSystem'
import {
  computedStageLevel,
  requireBattleInteger,
  validateMarkConfigCounts,
  type ComputedStageLevel,
  type StageLevelWrite,
  type StoredStageLevel,
} from './numericDomain'
import { Signal, projectValue, type ReactiveValue } from './reactiveValue'
import { bindMarkClock, rearmMarkClock, type ActionClockBinding } from './markClock'

export interface IBaseMark extends Prototype {
  createInstance(...arg: any[]): MarkInstance
}

export class BaseMark implements Prototype, IBaseMark {
  constructor(
    public readonly id: baseMarkId,
    public readonly effects: Effect<EffectTrigger>[],
    public readonly config: Readonly<MarkConfig> = {
      duration: 3,
      persistent: true,
      maxStacks: 1,
      stackable: false,
      stackStrategy: StackStrategy.extend,
      destroyable: true,
      isShield: false,
      keepOnSwitchOut: false,
      transferOnSwitch: false,
      inheritOnFaint: false,
      mutexGroup: undefined,
    },
    public readonly tags: string[] = [],
    public readonly scope?: MarkScope,
  ) {
    validateMarkConfigCounts(config, 'Base mark')
  }

  createInstance(overrides?: {
    id?: markId
    instanceParams?: MarkInstanceParams
    duration?: number
    stack?: number
    config?: Partial<BaseMark['config']>
    name?: string
    tags?: string[]
    effects?: Effect<EffectTrigger>[]
  }) {
    return new MarkInstanceImpl(this, overrides)
  }
}

export interface MarkInstance extends EffectContainer, OwnedEntity<MarkOwner | null>, Instance {
  owner: MarkOwner | null

  readonly id: markId
  readonly effects: Effect<EffectTrigger>[]
  config: Partial<MarkConfig>
  readonly tags: string[]
  isSuppressed: boolean

  deferredDamage?: DeferredDamage
  appliedBy?: MarkApplier
  readonly actionClock?: ActionClockBinding
  firstEligibleRound?: number
  readonly instanceParams: MarkInstanceParams | undefined
  readonly base: BaseMark
  readonly attributeSystem: AttributeSystem<MarkAttributes>

  duration: number
  readonly baseDuration: number
  isActive: boolean

  get stack(): number
  set stack(value: number)
  getStack$(): ReactiveValue<number>
  get baseId(): baseMarkId
  registerBattle(battle: Battle): void
  temporaryEffects: TemporaryEffect[]
  attributeModifierCleanups: (() => void)[]
  getEffects(trigger: EffectTrigger): Effect<EffectTrigger>[]
  toMessage(): MarkMessage
}

export class MarkInstanceImpl implements MarkInstance {
  temporaryEffects: TemporaryEffect[] = []

  getEffects(trigger: EffectTrigger): Effect<EffectTrigger>[] {
    return effectiveEffects(this).filter(effect => effect.triggers.includes(trigger))
  }

  public deferredDamage?: DeferredDamage
  declare public appliedBy?: MarkApplier
  // Missing metadata is the legacy global-round clock, including in older snapshots.
  declare public actionClock?: ActionClockBinding
  declare public firstEligibleRound?: number
  public readonly instanceParams: MarkInstanceParams | undefined
  private suppression = new Signal(false)
  get isSuppressed(): boolean {
    return this.suppression.value || (this.owner instanceof Pet && !!this.owner.frozenBy)
  }
  set isSuppressed(value: boolean) {
    this.suppression.next(value)
  }
  public owner: MarkOwner | null = null

  public readonly id: markId
  public readonly effects: Effect<EffectTrigger>[]
  public config: Partial<MarkConfig> = { destroyable: true }
  public readonly tags: string[] = []

  public emitter?: Emitter<Events>

  // Attribute system for managing mark parameters
  public readonly attributeSystem: AttributeSystem<MarkAttributes>

  // Store cleanup functions for attribute modifiers
  attributeModifierCleanups: (() => void)[] = []

  constructor(
    public readonly base: BaseMark,
    overrides?: {
      id?: markId
      instanceParams?: MarkInstanceParams
      duration?: number
      stack?: number
      config?: Partial<BaseMark['config']>
      tags?: string[]
      effects?: Effect<EffectTrigger>[]
    },
  ) {
    validateMarkConfigCounts(base.config, 'Base mark')
    validateMarkConfigCounts(overrides?.config, 'Mark override')
    const duration = overrides?.duration ?? overrides?.config?.duration ?? base.config.duration ?? 3
    requireBattleInteger(duration, 'Mark duration', -1)
    const stack = requireBattleInteger(
      overrides?.stack ?? overrides?.config?.defaultStacks ?? base.config.defaultStacks ?? base.config.maxStacks ?? 1,
      'Mark stack',
      0,
    )
    this.instanceParams = normalizeMarkInstanceParams(base, overrides?.instanceParams)
    initializeOwnerRelations(this)
    this.id = overrides?.id ?? (nanoid() as markId)
    const mergedConfig = {
      ...base.config,
      ...overrides?.config,
      // 确保枚举类型有默认值
      stackStrategy: overrides?.config?.stackStrategy ?? base.config.stackStrategy ?? StackStrategy.stack,
    }

    // Initialize attribute system with mark ID (battleId will be set later in setOwner)
    this.attributeSystem = new AttributeSystem<MarkAttributes>(undefined, 'mark')

    // Initialize attribute system with mark parameters
    const finalDuration = mergedConfig.persistent ? -1 : duration

    this.attributeSystem.registerBaseAttribute('duration', finalDuration)
    this.attributeSystem.registerBaseAttribute('stack', stack)
    this.attributeSystem.registerBaseAttribute('isActive', true)

    this.config = mergedConfig
    this.tags = [...base.tags, ...(overrides?.tags || [])]
    this.effects = [...base.effects, ...(overrides?.effects || [])]

    this.config.isShield = mergedConfig.isShield ?? false
  }

  get stack(): number {
    return this.attributeSystem.getCurrentValue('stack') as number
  }

  set stack(value: number) {
    this.attributeSystem.updateBaseValue('stack', Math.max(0, requireBattleInteger(value, 'Mark stack')))
  }

  getStack$(): ReactiveValue<number> {
    return this.attributeSystem.getAttribute$('stack') as ReactiveValue<number>
  }

  get duration(): number {
    return this.attributeSystem.getCurrentValue('duration') as number
  }

  set duration(value: number) {
    this.attributeSystem.updateBaseValue('duration', requireBattleInteger(value, 'Mark duration', -1))
  }

  get baseDuration(): number {
    return this.attributeSystem.getBaseValue('duration') as number
  }

  get isActive(): boolean {
    return this.attributeSystem.getCurrentValue('isActive') as boolean
  }

  set isActive(value: boolean) {
    this.attributeSystem.updateBaseValue('isActive', value)
  }

  get baseId(): baseMarkId {
    return this.base.id
  }

  setOwner(owner: MarkOwner, emitter: Emitter<Events>): void {
    assertMarkScope(this.base, owner, this.config.isShield)
    // An innate ability/emblem is installed by its own pet. Ordinary applications carry their effect actor.
    const battle = markOwnerBattle(owner)
    const clock =
      battle && !this.actionClock
        ? bindMarkClock(this.config.durationClock, battle, owner, owner instanceof Pet ? owner : undefined)
        : undefined
    this.owner = owner
    this.emitter = emitter
    if (battle) this.registerBattle(battle)
    if (clock && battle) {
      this.actionClock = clock
      rearmMarkClock(battle, this)
    }
    if (battle && this.firstEligibleRound === undefined && this.config.durationClock?.kind === 'globalRound')
      rearmMarkClock(battle, this)
  }

  /** Track lifetime without assigning an owner to an incoming stacking operand. */
  registerBattle(battle: Battle): void {
    this.attributeSystem.setBattleId(battle.id)
  }

  toMessage(): MarkMessage {
    const appliedBy = this.appliedBy
    const battle = markOwnerBattle(this.owner)
    const counters = battle && readMarkCounters(battle.configSystem, this)
    return {
      id: this.id,
      ...(counters && { counters }),
      ...(appliedBy && {
        appliedBy:
          appliedBy.skillSequenceId === undefined
            ? { playerId: appliedBy.playerId, ...(appliedBy.petId && { petId: appliedBy.petId }) }
            : appliedBy,
      }),
      baseId: this.base.id,
      stack: this.stack,
      duration: this.duration,
      isActive: this.isActive && !this.isSuppressed,
      config: battle ? { ...this.config, ...markSwitchConfig(battle, this) } : this.config,
      ...(this.config.durationClock ? { durationClock: this.config.durationClock } : {}),
    }
  }
}

export class BaseStatLevelMark extends BaseMark {
  private initialStageLevel: StoredStageLevel

  constructor(statType: StatTypeWithoutHp, initialLevel: StageLevelWrite, id: baseMarkId)
  constructor(
    statType: StatTypeWithoutHp,
    initialLevel: ComputedStageLevel,
    id: baseMarkId,
    internal: typeof computedStageLevel,
  )
  constructor(
    public readonly statType: StatTypeWithoutHp,
    initialLevel: StoredStageLevel,
    id: baseMarkId,
    _internal?: typeof computedStageLevel,
  ) {
    super(
      id,
      [],
      {
        duration: -1,
        persistent: true,
        maxStacks: 6,
        stackStrategy: StackStrategy.stack,
        destroyable: true,
        stackable: true,
        isShield: false,
        keepOnSwitchOut: true,
        transferOnSwitch: false,
        inheritOnFaint: false,
      },
      ['statStage'],
    )
    requireBattleInteger(initialLevel, 'Initial stat stage level')
    this.initialStageLevel = initialLevel
  }

  get initialLevel(): StoredStageLevel {
    return this.initialStageLevel
  }

  set initialLevel(level: StageLevelWrite) {
    requireBattleInteger(level, 'Initial stat stage level')
    this.initialStageLevel = level
  }

  static [computedStageLevel](statType: StatTypeWithoutHp, level: ComputedStageLevel): BaseStatLevelMark {
    return new BaseStatLevelMark(statType, level, statStageMarkId(statType, level), computedStageLevel)
  }

  createInstance(overrides?: { id?: markId }): StatLevelMarkInstanceImpl {
    return new StatLevelMarkInstanceImpl(this, overrides?.id)
  }
}

const stageStacks = new WeakMap<StatLevelMarkInstanceImpl, ReactiveValue<number>>()

export class StatLevelMarkInstanceImpl extends MarkInstanceImpl implements MarkInstance {
  //一般是Pet，我知道你们可能会尝试加到奇怪的地方。
  declare public owner: Pet | null
  modifierCleanupFn?: () => void

  // 使用组合的方式管理attributeSystem，专门用于StatLevel相关的属性
  private readonly statLevelAttributeSystem = new AttributeSystem<LevelAttributes>(undefined, 'stage')

  // 使用computed创建自动计算的stage multiplier，基于attributeSystem的level
  readonly stageMultiplier$: ReactiveValue<number>

  constructor(
    public readonly base: BaseStatLevelMark,
    id?: markId,
  ) {
    super(base, { id })

    requireBattleInteger(base.initialLevel, 'Initial stat stage level')
    this.statLevelAttributeSystem.registerBaseAttribute('level', base.initialLevel)
    // 创建基于attributeSystem level的computed Observable
    this.stageMultiplier$ = projectValue(this.statLevelAttributeSystem.getAttribute$('level'), 'stage')
  }

  override registerBattle(battle: Battle): void {
    super.registerBattle(battle)
    this.statLevelAttributeSystem.setBattleId(battle.id)
  }

  // level的getter和setter，操作attributeSystem
  get level(): number {
    return this.statLevelAttributeSystem.getCurrentValue('level') as number
  }

  set level(value: StageLevelWrite) {
    requireBattleInteger(value, 'Stat stage level')
    this.statLevelAttributeSystem.updateBaseValue('level', value)
  }

  [computedStageLevel](value: ComputedStageLevel): void {
    requireBattleInteger(value, 'Stat stage level')
    this.statLevelAttributeSystem.updateBaseValue('level', value)
  }

  get statType() {
    return this.base.statType
  }

  get stack() {
    return Math.abs(this.level)
  }

  override getStack$(): ReactiveValue<number> {
    let stack = stageStacks.get(this)
    if (!stack) {
      stack = projectValue(this.statLevelAttributeSystem.getAttribute$('level'), 'absolute')
      stageStacks.set(this, stack)
    }
    return stack
  }

  public isOppositeMark(other: StatLevelMarkInstanceImpl): boolean {
    return this.base.statType === other.base.statType && Math.sign(this.level) !== Math.sign(other.level)
  }
}

function statStageMarkId(statType: StatTypeWithoutHp, level: number): baseMarkId {
  return `stat_stage_${statType}_${level > 0 ? 'up' : 'down'}` as baseMarkId
}

export function CreateStatStageMark(statType: StatTypeWithoutHp, level: StageLevelWrite): BaseStatLevelMark {
  return new BaseStatLevelMark(statType, level, statStageMarkId(statType, level))
}

// MarkSystem has been replaced by Mark-related Phase classes
// All mark management logic is now handled by the Phase system:
// - AddMarkPhase, RemoveMarkPhase, MarkStackPhase, MarkUpdatePhase, etc.
