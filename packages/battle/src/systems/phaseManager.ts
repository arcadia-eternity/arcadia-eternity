import { type Phase, type PhaseResult, type PhaseState } from './phase'

/** One manager per host. Nested phases run inline and must finish before the caller resumes. */
export class PhaseManager<Host, P extends Phase<Host, unknown> = Phase<Host, unknown>> {
  private readonly phases = new Map<string, P>()
  private currentPhase?: P

  constructor(protected readonly host: Host) {}

  protected assertPermitted(_phase: P): void {}
  protected onEnter(_phase: P): void {}
  protected onLeave(_phase: P): void {}
  protected onError(): void {}

  run(phase: P): PhaseResult {
    if (phase.interactive) throw new Error('Interactive phases require runAsync()')
    const previous = this.enter(phase)
    try {
      if (phase.context === undefined) phase.initialize()
      return phase.isCancelled() ? phase.result! : phase.execute()
    } catch (error) {
      this.onError()
      throw error
    } finally {
      this.leave(phase, previous)
    }
  }

  async runAsync(phase: P): Promise<PhaseResult> {
    if (!phase.interactive) return this.run(phase)
    const previous = this.enter(phase)
    try {
      if (phase.context === undefined) await phase.initializeAsync()
      return phase.isCancelled() ? phase.result! : await phase.executeAsync()
    } catch (error) {
      this.onError()
      throw error
    } finally {
      this.leave(phase, previous)
    }
  }

  private enter(phase: P): P | undefined {
    if (phase.host !== this.host) throw new Error('Phase belongs to another host')
    this.assertPermitted(phase)
    if (this.phases.has(phase.id)) throw new Error(`Phase ${phase.id} already registered`)
    const previous = this.currentPhase
    this.phases.set(phase.id, phase)
    this.currentPhase = phase
    try {
      this.onEnter(phase)
      return previous
    } catch (error) {
      this.currentPhase = previous
      throw error
    }
  }

  private leave(phase: P, previous: P | undefined): void {
    try {
      this.onLeave(phase)
    } finally {
      if (this.currentPhase === phase) this.currentPhase = previous
    }
  }

  async cancelAll(): Promise<void> {
    for (const phase of Array.from(this.phases.values()).reverse()) {
      if (phase.isFinished()) continue
      if (phase.interactive) await phase.cancelAsync()
      else phase.cancel()
    }
    this.currentPhase = undefined
  }

  async cleanup(): Promise<void> {
    await this.cancelAll()
    for (const phase of this.phases.values()) {
      if (phase.interactive) await phase.cleanupAsync()
      else phase.cleanup()
    }
    this.phases.clear()
  }

  getCurrentPhase(): P | undefined {
    return this.currentPhase
  }

  getAllPhases(): P[] {
    return Array.from(this.phases.values())
  }

  getPhasesByState(state: PhaseState): P[] {
    return this.getAllPhases().filter(phase => phase.state === state)
  }
}
