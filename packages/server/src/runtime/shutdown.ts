export class ServerShutdown {
  private readonly failures: unknown[] = []

  async step(name: string, close: () => void | Promise<void>) {
    const warning = setTimeout(() => console.warn(`Server shutdown waiting for ${name} after 2s`), 2_000)
    try {
      await close()
    } catch (error) {
      this.failures.push(error)
    } finally {
      clearTimeout(warning)
    }
  }

  throwIfFailed() {
    if (this.failures.length === 1) throw this.failures[0]
    if (this.failures.length) throw new AggregateError(this.failures, 'Multiple server shutdown steps failed')
  }
}
