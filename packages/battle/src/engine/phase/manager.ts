import { PhaseManager as HostPhaseManager } from '../../systems/phaseManager'
import type { Battle } from '../battle'
import type { Context } from '../context'
import type { BattlePhaseBase } from './base'
import { getDamageEvaluation } from './damage'
import { EffectExecutionPhase } from './effectExecution'

export class PhaseManager extends HostPhaseManager<Battle, BattlePhaseBase> {
  readonly messageAnchors = new WeakMap<Context, number>()
  protected override retainHistory = false

  /** Debugging only. Keep subsequent finished phases and their contexts until battle cleanup. */
  enablePhaseHistory(): void {
    this.retainHistory = true
  }

  protected override assertPermitted(phase: BattlePhaseBase): void {
    this.host.assertRunning()
    if (getDamageEvaluation() && !(phase instanceof EffectExecutionPhase))
      throw new Error('Cannot start a state-changing phase during damage evaluation')
  }

  protected override onEnter(phase: BattlePhaseBase): void {
    this.host.configSystem.pushPhase(phase)
  }

  protected override onLeave(phase: BattlePhaseBase): void {
    this.host.configSystem.popPhase(phase)
    if (phase.isFinished()) phase.releaseEffects()
  }

  protected override onError(): void {
    this.host.executionBudget.assertActive()
  }
}
