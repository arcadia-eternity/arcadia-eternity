import type { EffectTrigger } from '@arcadia-eternity/const'
import { Phase } from '../../systems/phase'
import type { Effect } from '../effect'
import type { SkillInstance } from '../skill'
import type { MarkInstance } from '../mark'
import type { Context } from '../context'
import type { Battle } from '../battle'
import { ConfigModifier, ConfigDurationType, ConfigModifierType, type ConfigValue } from '../config'

export { PhaseState, type PhaseResult } from '../../systems/phase'

export interface PhaseContext<TContext extends Context = Context> {
  context: TContext
  phase: BattlePhaseBase<TContext>
}

export abstract class BattlePhaseBase<TContext extends Context = Context> extends Phase<Battle, TContext> {
  readonly interactive: boolean = false
  public phaseType?: import('../config').PhaseType
  private temporaryEffectTargets?: Set<SkillInstance | MarkInstance>
  protected configModifierCleanups: (() => void)[] = []

  get battle(): Battle {
    return this.host
  }

  protected override runSyncOperation(): void {
    this.battle.executionBudget.run(this.battle.currentTurn, () => super.runSyncOperation())
  }

  override cleanup(): void {
    this.releaseEffects()
    super.cleanup()
  }

  override async cleanupAsync(): Promise<void> {
    this.releaseEffects()
    await super.cleanupAsync()
  }

  /**
   * Add a config modifier that will be automatically cleaned up when the phase ends
   */
  public addConfigModifier(
    configKey: string,
    modifierType: ConfigModifierType,
    value: ConfigValue,
    priority: number = 0,
  ): void {
    const configSystem = this.battle.configSystem

    // Create a unique modifier ID
    const timestamp = Date.now()
    const random = Math.random().toString(36).substring(2, 11)
    const modifierId = `${this.id}_config_${configKey}_${modifierType}_${timestamp}_${random}`

    // Create the config modifier
    const modifier = new ConfigModifier(ConfigDurationType.phase, modifierId, value, modifierType, priority, this)

    // Add the modifier to the config system
    const cleanup = configSystem.addConfigModifier(configKey, modifier)
    this.configModifierCleanups.push(cleanup)
  }

  /**
   * Add a dynamic config modifier with Observable value
   */
  public addDynamicConfigModifier(
    configKey: string,
    modifierType: ConfigModifierType,
    observableValue: any, // Observable<ConfigValue>
    priority: number = 0,
  ): void {
    const configSystem = this.battle.configSystem

    // Create a unique modifier ID
    const timestamp = Date.now()
    const random = Math.random().toString(36).substring(2, 11)
    const modifierId = `${this.id}_config_${configKey}_${modifierType}_dynamic_${timestamp}_${random}`

    // Create the config modifier with Observable value
    const modifier = new ConfigModifier(
      ConfigDurationType.phase,
      modifierId,
      observableValue,
      modifierType,
      priority,
      this,
    )

    // Add the modifier to the config system
    const cleanup = configSystem.addConfigModifier(configKey, modifier)
    this.configModifierCleanups.push(cleanup)
  }

  public addTemporaryEffect(target: SkillInstance | MarkInstance, effect: Effect<EffectTrigger>): void {
    target.temporaryEffects.push({ effect, phaseId: this.id })
    this.temporaryEffectTargets ??= new Set()
    this.temporaryEffectTargets.add(target)
    if ('category' in target) target.attributeSystem.bindSkill(target)
    else this.battle.configSystem.publishScopes()
  }

  public releaseEffects(): void {
    if (this.temporaryEffectTargets) {
      for (const target of this.temporaryEffectTargets) {
        target.temporaryEffects = target.temporaryEffects.filter(entry => entry.phaseId !== this.id)
        if ('category' in target) target.attributeSystem.bindSkill(target)
        else this.battle.configSystem.publishScopes()
      }
      this.temporaryEffectTargets = undefined
    }
    this.configModifierCleanups.forEach(cleanup => cleanup())
    this.configModifierCleanups.length = 0
  }
}

export abstract class SynchronousPhase<TContext extends Context = Context> extends BattlePhaseBase<TContext> {
  protected abstract executeOperation(): void
}

/** A synchronous phase operating on the event supplied by its caller. */
export abstract class ContextPhase<T extends Context & { readonly battle: Battle }> extends SynchronousPhase<T> {
  constructor(
    protected readonly event: T,
    id?: string,
  ) {
    super(event.battle, id)
  }

  protected createContext(): T {
    return this.event
  }
}

export abstract class InteractivePhase<TContext extends Context = Context> extends BattlePhaseBase<TContext> {
  override readonly interactive = true
  protected abstract executeOperation(): Promise<void>
}
