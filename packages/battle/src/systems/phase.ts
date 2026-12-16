export enum PhaseState {
  Pending = 'pending',
  Initializing = 'initializing',
  Executing = 'executing',
  Completed = 'completed',
  Failed = 'failed',
  Cancelled = 'cancelled',
}

export interface PhaseResult {
  success: boolean
  state: PhaseState
  error?: Error
  data?: unknown
}

/** A single execution on one host. Contexts belong to the domain and may be plain records. */
export abstract class Phase<Host, C = Host> {
  abstract readonly interactive: boolean
  state = PhaseState.Pending
  result?: PhaseResult
  protected _context?: C

  constructor(
    readonly host: Host,
    readonly id: string = `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
  ) {}

  get context(): C | undefined {
    return this._context
  }

  protected abstract createContext(): C
  protected abstract executeOperation(): void | Promise<void>

  private beginInitialization(): void {
    if (this.state !== PhaseState.Pending) throw new Error(`Cannot initialize phase in state: ${this.state}`)
    this.state = PhaseState.Initializing
  }

  initialize(): void {
    this.beginInitialization()
    try {
      this._context = this.createContext()
      this.onInitialize()
      if (!this.isCancelled()) this.state = PhaseState.Pending
    } catch (error) {
      throw this.fail(error)
    }
  }

  async initializeAsync(): Promise<void> {
    this.beginInitialization()
    try {
      this._context = this.createContext()
      await this.onInitializeAsync()
      if (!this.isCancelled()) this.state = PhaseState.Pending
    } catch (error) {
      throw this.fail(error)
    }
  }

  private beginExecution(): void {
    if (!this.canExecute()) throw new Error(`Cannot execute phase in state: ${this.state}`)
    this.state = PhaseState.Executing
  }

  private finish(state: PhaseState, error?: Error): PhaseResult {
    this.state = state
    this.result = { success: state === PhaseState.Completed, state, ...(error && { error }) }
    return this.result
  }

  private fail(cause: unknown): Error {
    const error =
      cause instanceof Error ? cause : new Error(typeof cause === 'string' ? cause : 'Phase failed', { cause })
    if (!this.isCancelled()) this.finish(PhaseState.Failed, error)
    return error
  }

  protected runSyncOperation(): void {
    if (this.executeOperation() !== undefined) throw new Error('Synchronous phase returned a value or promise')
  }

  execute(): PhaseResult {
    if (this.interactive) throw new Error('Interactive phases require runAsync()')
    this.beginExecution()
    try {
      this.runSyncOperation()
      if (this.isCancelled()) return this.result!
      const result = this.finish(PhaseState.Completed)
      this.onComplete()
      return result
    } catch (cause) {
      const error = this.fail(cause)
      this.onError(error)
      throw error
    }
  }

  async executeAsync(): Promise<PhaseResult> {
    if (!this.interactive) return this.execute()
    this.beginExecution()
    try {
      await this.executeOperationAsync()
      if (this.isCancelled()) return this.result!
      const result = this.finish(PhaseState.Completed)
      await this.onCompleteAsync()
      return result
    } catch (cause) {
      const error = this.fail(cause)
      await this.onErrorAsync(error)
      throw error
    }
  }

  cancel(): void {
    if (this.isFinished()) return
    this.finish(PhaseState.Cancelled)
    this.onCancel()
  }

  async cancelAsync(): Promise<void> {
    if (this.isFinished()) return
    this.finish(PhaseState.Cancelled)
    await this.onCancelAsync()
  }

  cleanup(): void {
    this.onCleanup()
    this._context = undefined
  }

  async cleanupAsync(): Promise<void> {
    await this.onCleanupAsync()
    this._context = undefined
  }

  protected onInitialize(): void {}
  protected onComplete(): void {}
  protected onError(_error: Error): void {}
  protected onCancel(): void {}
  protected onCleanup(): void {}
  protected executeOperationAsync(): Promise<void> {
    return Promise.resolve(this.executeOperation())
  }
  protected async onInitializeAsync(): Promise<void> {
    this.onInitialize()
  }
  protected async onCompleteAsync(): Promise<void> {
    this.onComplete()
  }
  protected async onErrorAsync(error: Error): Promise<void> {
    this.onError(error)
  }
  protected async onCancelAsync(): Promise<void> {
    this.onCancel()
  }
  protected async onCleanupAsync(): Promise<void> {
    this.onCleanup()
  }

  canExecute(): boolean {
    return this.state === PhaseState.Pending && this._context !== undefined
  }

  isCancelled(): boolean {
    return this.state === PhaseState.Cancelled
  }

  isFinished(): boolean {
    return this.state === PhaseState.Completed || this.state === PhaseState.Failed || this.isCancelled()
  }

  toString(): string {
    return `${this.constructor.name}[${this.id}](${this.state})`
  }
}

export abstract class SynchronousPhase<Host, C = Host> extends Phase<Host, C> {
  readonly interactive = false
  protected abstract executeOperation(): void
}

export abstract class InteractivePhase<Host, C = Host> extends Phase<Host, C> {
  readonly interactive = true
  protected abstract executeOperation(): Promise<void>
}
