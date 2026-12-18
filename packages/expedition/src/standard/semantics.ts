import type { EffectOperation } from '@arcadia-eternity/battle/authoring'
import generated from './operations.generated'

// Keep the DTO path free of author module execution. The release build exports
// only the SDK's own operation descriptors, indexed by stable effect identity.
interface KnownSkill {
  readonly id?: string
  readonly baseId?: string
  readonly effect?: readonly string[]
  readonly effects?: readonly { readonly id: string }[]
  readonly behaviors?: readonly { readonly useId: string }[]
}
type Group = [string[][], string[]]
const index = new Map<string, { ops: EffectOperation[] }>()
for (const [ops, ids] of generated as Group[]) {
  for (const effectId of ids) {
    index.set(effectId, {
      ops: ops.map(
        ([operation, target, stat, direction]) => ({ effectId, operation, target, stat, direction }) as EffectOperation,
      ),
    })
  }
}
export function operationsFor(skill: KnownSkill): readonly EffectOperation[] {
  const ids = skill.effects?.map(e => e.id) ?? [
    ...(skill.effect ?? []),
    ...(skill.behaviors?.map(b => 'ae:behavior:' + JSON.stringify(['skill', skill.baseId ?? skill.id, b.useId])) ?? []),
  ]
  return ids.flatMap(id => index.get(id)?.ops ?? [])
}
