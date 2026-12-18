import { effectAuthoring as sdk, MarkInstanceImpl, type BaseMark, type Effect } from '@arcadia-eternity/battle/engine'
import type { EffectTrigger } from '@arcadia-eternity/const'

// Installed by the trusted local catalog only. Gameplay runs in the normal Effect scheduler.
export function gemEffect<T extends sdk.Trigger>(
  id: string,
  create: (binding: GemBinding) => Omit<sdk.EffectDefinition<T, Record<never, never>>, 'id'>,
): GemEffects {
  const key = 'expedition/gem/' + id
  return { [key]: binding => sdk.compileEffect<T>({ id: key, ...create(binding) }) }
}
export type GemFrame = sdk.EffectFrame
export type GemBinding = {
  matches: (ctx: GemFrame, skillId: string) => boolean
  skills: (ctx: GemFrame) => readonly string[]
  stacks: (ctx: GemFrame) => number
  mark: (id: string) => BaseMark
}
export type GemEffects = Readonly<Record<string, (binding: GemBinding) => Effect<EffectTrigger>>>
export function authoredGems(
  skills: readonly { id: string; effects?: GemEffects }[],
  partners: readonly { id: string; effects?: GemEffects }[],
  decode: (source: MarkInstanceImpl) => {
    moves: { skill: string; keys: string[] }[]
    partners: Record<string, number>
  },
) {
  const entries = [...skills, ...partners].flatMap(g =>
    Object.entries(g.effects ?? {}).map(([key, build]) => ({ gem: g.id, key, build })),
  )
  const ids = entries.map(e => e.key)
  if (new Set(ids).size !== ids.length) throw Error('Duplicate gem effect')
  return {
    ids,
    install(marks: ReadonlyMap<string, BaseMark>, effects: Map<string, Effect<EffectTrigger>>) {
      const cache = new WeakMap<MarkInstanceImpl, ReturnType<typeof decode>>()
      function load(ctx: GemFrame) {
        const source = ctx.read(sdk.targets.sourceMark.first())
        if (!(source instanceof MarkInstanceImpl)) throw Error('Missing gem mark')
        let payload = cache.get(source)
        if (!payload) {
          payload = decode(source)
          cache.set(source, payload)
        }
        return payload
      }
      for (const { gem, key, build } of entries) {
        const effect = build({
          matches: (ctx, skillId) => load(ctx).moves.some(m => m.skill === skillId && m.keys.includes(gem)),
          skills: ctx =>
            load(ctx)
              .moves.filter(m => m.keys.includes(gem))
              .map(m => m.skill),
          stacks: ctx => load(ctx).partners[gem] ?? 0,
          mark: id => {
            const m = marks.get(id)
            if (!m) throw Error('Missing gem mark reference: ' + id)
            return m
          },
        })
        if (effect.id !== key || effects.has(key)) throw Error('Invalid gem effect: ' + key)
        effects.set(key, effect)
      }
    },
  }
}
