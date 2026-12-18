import type { EffectOperation } from '@arcadia-eternity/battle/authoring'
import { officialEffectSemantics } from '@arcadia-eternity/data-pack-base/metadata'

const { operations, traits } = officialEffectSemantics

// Keep the DTO path free of author module execution. The release build exports
// only the SDK's own operation descriptors, indexed by stable effect identity.
interface KnownSkill {
  readonly id?: string
  readonly baseId?: string
  readonly effect?: readonly string[]
  readonly effects?: readonly { readonly id: string }[]
  readonly behaviors?: readonly { readonly useId: string }[]
}
const index = new Map(
  Object.entries(operations).map(([effectId, ops]) => [
    effectId,
    ops.map(
      ([operation, target, stat, direction]) => ({ effectId, operation, target, stat, direction }) as EffectOperation,
    ),
  ]),
)
export function operationsFor(skill: KnownSkill): readonly EffectOperation[] {
  const ids = skill.effects?.map(e => e.id) ?? [
    ...(skill.effect ?? []),
    ...(skill.behaviors?.map(b => 'ae:behavior:' + JSON.stringify(['skill', skill.baseId ?? skill.id, b.useId])) ?? []),
  ]
  return ids.flatMap(id => index.get(id) ?? [])
}

export function hasEffectTrait(ids: readonly string[] | undefined, trait: string) {
  return ids?.some(id => Object.hasOwn(traits, id) && traits[id].includes(trait)) ?? false
}
