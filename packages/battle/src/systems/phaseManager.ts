import { type Phase, type PhaseResult, PhaseState } from './phase'

/** One manager per host. Nested phases run inline and must finish before the caller resumes. */
export class PhaseManager<Host, P extends Phase<Host, unknown> = Phase<Host, unknown>> {
  private readonly phases = new Map<string, P>()
  private readonly active = new Set<P>()
  private readonly retiredIds = new Set<string>()
  private currentPhase?: P
  protected retainHistory = true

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
      if (this.leave(phase, previous)) phase.cleanup()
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
      if (this.leave(phase, previous)) await phase.cleanupAsync()
    }
  }

  private enter(phase: P): P | undefined {
    if (phase.host !== this.host) throw new Error('Phase belongs to another host')
    this.assertPermitted(phase)
    if (this.phases.has(phase.id) || this.retiredIds.has(phase.id))
      throw new Error(`Phase ${phase.id} already registered`)
    const previous = this.currentPhase
    this.phases.set(phase.id, phase)
    this.active.add(phase)
    this.currentPhase = phase
    try {
      this.onEnter(phase)
      return previous
    } catch (error) {
      this.active.delete(phase)
      this.currentPhase = previous
      throw error
    }
  }

  /** A retired phase needs cleanup here instead of at host shutdown. Keep failures for diagnostics and snapshots. */
  private leave(phase: P, previous: P | undefined): boolean {
    if (!this.active.delete(phase)) return false
    try {
      this.onLeave(phase)
    } finally {
      if (this.currentPhase === phase) this.currentPhase = previous
    }
    if (this.retainHistory || (phase.state !== PhaseState.Completed && !phase.isCancelled())) return false
    this.phases.delete(phase.id)
    this.retiredIds.add(phase.id)
    return true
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
    // An interactive operation can return after its cancelled host has already been disposed.
    // Close its scope here so the eventual finally block won't pop a destroyed host's stack.
    for (const phase of Array.from(this.active).reverse()) {
      this.active.delete(phase)
      this.onLeave(phase)
    }
    for (const phase of this.phases.values()) {
      if (phase.interactive) await phase.cleanupAsync()
      else phase.cleanup()
    }
    this.phases.clear()
    this.retiredIds.clear()
  }

  getCurrentPhase(): P | undefined {
    return this.currentPhase
  }

  hasRegisteredPhases(): boolean {
    return this.phases.size > 0 || this.retiredIds.size > 0
  }

  hasPhaseInState(state: PhaseState): boolean {
    for (const phase of this.phases.values()) if (phase.state === state) return true
    return false
  }

  /** Returns retained phases only. Hosts that retire completed phases may opt into full history for diagnostics. */
  getAllPhases(): P[] {
    return Array.from(this.phases.values())
  }

  getPhasesByState(state: PhaseState): P[] {
    return this.getAllPhases().filter(phase => phase.state === state)
  }
}
