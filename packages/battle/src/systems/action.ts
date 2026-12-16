/** One external input. The host owns the meaning of the result and when its phase ends. */
export interface Action<Context, Result, Option = unknown> {
  readonly id: string
  readonly canExecute: (context: Context, args: unknown) => boolean
  readonly execute: (context: Context, args: unknown) => Result
  readonly options?: (context: Context) => readonly Option[]
}

export type ActionDefinition<Context, Id extends string, Args extends unknown[], Result = Context> = Action<
  Context,
  Result,
  Args extends [infer Only] ? Only : Args
> & {
  (...args: Args): { id: Id; args: Args }
  readonly id: Id
}

/** Constructing a call is inert. Live and replayed calls enter the same argument parser. */
export function defineAction<const Id extends string, Args extends unknown[], Context, Result>(
  id: Id,
  input: { parse(value: unknown): Args },
  execute: (context: Context, ...args: Args) => Result,
  rules?:
    | ActionDefinition<Context, Id, Args, Result>['options']
    | {
        options?: ActionDefinition<Context, Id, Args, Result>['options']
        canExecute?: (context: Context, ...args: Args) => boolean
      },
): ActionDefinition<Context, Id, Args, Result> {
  if (!id.trim()) throw new Error('Invalid action ID')
  const { options, canExecute } = typeof rules === 'function' ? { options: rules } : (rules ?? {})
  return Object.freeze(
    Object.assign((...args: Args) => ({ id, args }), {
      id,
      canExecute(context: Context, raw: unknown) {
        let args: Args
        try {
          args = input.parse(raw)
        } catch {
          return false
        }
        return canExecute?.(context, ...args) ?? true
      },
      execute(context: Context, raw: unknown) {
        const args = input.parse(raw)
        if (canExecute && !canExecute(context, ...args)) throw new Error('Illegal action')
        return execute(context, ...args)
      },
      options,
    }),
  )
}
