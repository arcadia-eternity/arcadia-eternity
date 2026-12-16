import type { Action } from './action'
import { z } from 'zod'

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
  const end = Promise.withResolvers<void>()
  let current = checkpoint
  let closed = false
  let accepting = false

  function close() {
    closed = true
    end.resolve()
  }
  if (complete(current.state)) close()

  function accept(input: unknown) {
    if (closed) throw new Error('Action window is closed')
    if (accepting) throw new Error('Nested action submission')
    accepting = true
    try {
      const record = recordSchema.parse(input)
      if (record.window !== current.window || record.sequence !== current.sequence)
        throw new Error('Unexpected action window or sequence')
      const handler = handlers.get(record.id)
      if (!handler) throw new Error('Unavailable action')
      const state = handler.execute(current.state, structuredClone(record.args))
      const finished = complete(state)
      current = { window: current.window, sequence: current.sequence + 1, state }
      log.push(record)
      if (finished) close()
    } finally {
      accepting = false
    }
  }

  return {
    /** Checks whether this definition is exposed. Argument legality is checked on submission. */
    offers(definition: WindowAction<State>) {
      return !closed && handlers.get(definition.id) === definition
    },
    execute(action: ReturnType<Defs[number]>) {
      accept({ window: current.window, sequence: current.sequence, id: action.id, args: action.args })
    },
    replay: accept,
    get checkpoint() {
      return current
    },
    get records(): ActionRecord[] {
      return structuredClone(log)
    },
    done: end.promise,
    close,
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
