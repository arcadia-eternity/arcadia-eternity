import type { Action } from './action'
import { z } from 'zod'

/** One interaction. The host validates and applies each input synchronously and owns its state and log. */
export class ActionWindow<Input> {
  private readonly end = Promise.withResolvers<void>()
  private accepting = false
  private closed = false

  constructor(
    private readonly accept: (input: Input) => boolean,
    private readonly complete: () => boolean,
  ) {
    if (complete()) this.close()
  }

  get done() {
    return this.end.promise
  }

  get isOpen() {
    return !this.closed
  }

  submit(input: Input): boolean {
    if (this.closed) return false
    if (this.accepting) throw new Error('Nested action submission')
    this.accepting = true
    try {
      if (!this.accept(input)) return false
      if (!this.closed && this.complete()) this.close()
      return true
    } finally {
      this.accepting = false
    }
  }

  close(): void {
    this.closed = true
    this.end.resolve()
  }
}

/** The host chooses a reproducible window ID (including the rules revision), never a runtime Phase.id. */
export interface ActionCheckpoint<State> {
  readonly window: string
  readonly sequence: number
  readonly state: State
}

const recordSchema = z.strictObject({
  window: z.string().min(1),
  sequence: z.int().nonnegative(),
  id: z.string().min(1),
  args: z.array(z.json()),
})
export type ActionRecord = z.infer<typeof recordSchema>

type WindowAction<State> = Action<State, State> & ((...args: never[]) => { id: string; args: unknown[] })

function indexActions<T extends { readonly id: string }>(definitions: readonly T[]) {
  const handlers = new Map<string, T>()
  for (const definition of definitions) {
    if (!definition.id.trim() || handlers.has(definition.id)) throw new Error('Invalid or duplicate action ID')
    handlers.set(definition.id, definition)
  }
  return handlers
}

/** A window accepts a sequence of actions without materializing a list of legal argument combinations.
 * State transitions must be pure. The checkpoint and log contain data only, never executable definitions.
 */
export function openActionWindow<State, const Defs extends readonly WindowAction<NoInfer<State>>[]>(
  checkpoint: ActionCheckpoint<State>,
  definitions: Defs,
  complete: (state: State) => boolean,
) {
  if (!checkpoint.window.trim() || !Number.isSafeInteger(checkpoint.sequence) || checkpoint.sequence < 0)
    throw new Error('Invalid action checkpoint')
  const handlers = indexActions(definitions)
  const log: ActionRecord[] = []
  let current = checkpoint
  let finished = complete(current.state)
  const window = new ActionWindow<unknown>(
    input => {
      const record = recordSchema.parse(input)
      if (record.window !== current.window || record.sequence !== current.sequence)
        throw new Error('Unexpected action window or sequence')
      const handler = handlers.get(record.id)
      if (!handler) throw new Error('Unavailable action')
      const state = handler.execute(current.state, structuredClone(record.args))
      // Check completion before publishing a checkpoint so a failed predicate leaves no partial record.
      finished = complete(state)
      current = { window: current.window, sequence: current.sequence + 1, state }
      log.push(record)
      return true
    },
    () => finished,
  )

  function accept(input: unknown) {
    if (!window.submit(input)) throw new Error('Action window is closed')
  }

  function recordFor({ id, args }: ReturnType<Defs[number]>) {
    return { window: current.window, sequence: current.sequence, id, args }
  }

  return {
    /** Checks whether this definition is exposed. Use canExecute for a specific call. */
    offers(definition: WindowAction<State>) {
      return window.isOpen && handlers.get(definition.id) === definition
    },
    canExecute(action: ReturnType<Defs[number]>) {
      if (!window.isOpen) return false
      const record = recordSchema.safeParse(recordFor(action))
      return record.success && (handlers.get(record.data.id)?.canExecute(current.state, record.data.args) ?? false)
    },
    execute(action: ReturnType<Defs[number]>) {
      accept(recordFor(action))
    },
    replay: accept,
    get checkpoint() {
      return current
    },
    get records(): ActionRecord[] {
      return structuredClone(log)
    },
    done: window.done,
    close: () => window.close(),
  }
}

/** One session per host. The host owns the checkpoints and decides when to transition to another window. */
export function createActionSession<
  const Common extends readonly { execute: (state: never, args: unknown) => unknown }[],
>(common: Common & readonly WindowAction<ReturnType<Common[number]['execute']>>[]) {
  type State = ReturnType<Common[number]['execute']>
  type Shared = WindowAction<State> & Common[number]
  const shared = indexActions<Shared>(common)
  let active: { close(): void } | undefined

  function open<const Extra extends readonly WindowAction<State>[] = [], const Disabled extends readonly Shared[] = []>(
    checkpoint: ActionCheckpoint<State>,
    options: {
      actions?: Extra
      disable?: Disabled
      complete?: (state: State) => boolean
    } = {},
  ) {
    const disabled = new Set<Shared>(options.disable)
    for (const definition of disabled) {
      if (shared.get(definition.id) !== definition) throw new Error('Unknown shared action')
    }
    const extras: readonly Extra[number][] = options.actions ?? []
    if (extras.some(extra => shared.has(extra.id))) throw new Error('Cannot override a shared action')
    const enabled = [...shared.values()].filter(
      (definition): definition is Exclude<Shared, Disabled[number]> => !disabled.has(definition),
    )
    const input = openActionWindow(checkpoint, [...enabled, ...extras] as const, options.complete ?? (() => false))
    active?.close()
    active = input
    return input
  }

  return { open }
}
