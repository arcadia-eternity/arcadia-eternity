import {
  DamageContext,
  EffectContext,
  EffectTrigger as At,
  Pet,
  UseSkillContext,
  sha256Hex,
  effectAuthoring as sdk,
} from '@arcadia-eternity/battle/engine'
import type { GemOfferContext } from '../gems'

/** Native mark definitions are the only source of resource eligibility. */
export interface Resource {
  id: string
  key: string
  name: string
  self: boolean
  stackable: boolean
}

type ResourceMark = {
  readonly id: string
  readonly tags?: readonly string[]
  readonly scope?: string
  readonly config?: { readonly stackable?: boolean; readonly maxStacks?: number; readonly isShield?: boolean }
}

export function resourceFor(mark: ResourceMark, nameOf: (id: string) => string = id => id): Resource | undefined {
  if (mark.config?.isShield || (mark.scope && mark.scope !== 'pet')) return
  const self = mark.tags?.includes('resource:self')
  const opposing = mark.tags?.includes('resource:opponent')
  if (!!self === !!opposing) return
  return {
    id: gemMarkKey(mark.id),
    key: mark.id,
    name: nameOf(mark.id),
    self: !!self,
    stackable: !!mark.config?.stackable && (mark.config.maxStacks ?? 1) > 1,
  }
}

function markDefinitions(marks: readonly unknown[]): ResourceMark[] {
  return marks.filter(
    (mark): mark is ResourceMark => !!mark && typeof mark === 'object' && 'id' in mark && typeof mark.id === 'string',
  )
}

export function resourcesIn(marks: readonly unknown[], nameOf?: (id: string) => string) {
  return markDefinitions(marks).flatMap(mark => {
    const found = resourceFor(mark, nameOf)
    return found ? [found] : []
  })
}

export function stackingMarks(marks: readonly unknown[], nameOf: (id: string) => string = id => id) {
  return markDefinitions(marks).flatMap(mark => {
    if (
      !mark.config?.stackable ||
      (mark.config.maxStacks ?? 1) < 2 ||
      mark.config.isShield ||
      (mark.scope && mark.scope !== 'pet') ||
      mark.tags?.some(tag => tag === 'ability' || tag === 'emblem' || tag === 'status' || tag === 'exceptional')
    )
      return []
    const resource = resourceFor(mark, nameOf)
    return [
      resource ?? { id: gemMarkKey(mark.id), key: mark.id, name: nameOf(mark.id), self: undefined, stackable: true },
    ]
  })
}

export function relates(
  ctx: GemOfferContext,
  move: string,
  res: Pick<Resource, 'key' | 'self'>,
  type: 'adds' | 'spends' | 'checks',
) {
  return ctx
    .relations(move)
    .some(
      r =>
        r.markId === res.key &&
        (res.self
          ? r.target === 'self'
          : r.target === 'skillTarget' || r.target === 'opponent' || r.target === 'hitTarget') &&
        (type === 'spends' ? r.relationType === 'consumes' : r.relationType === type),
    )
}

type Spent = { cast: UseSkillContext; amount: number; key: string; target: Pet; applier?: string }
type Debit = sdk.EffectFrame<At.OnConsumeStack>
// Only a native debit from the cast counts. Cleanses and expiry never pay.
export function spentResource(ctx: Debit): Spent | undefined {
  const mark = ctx.parent.mark
  const res = resourceFor(mark.base)
  if (!res || !(mark.owner instanceof Pet)) return
  const target = mark.owner
  const cast = sdk.contexts.nearestSkillUse(ctx)
  if (
    !(cast instanceof UseSkillContext) ||
    (res.self ? target !== cast.pet : !target.owner || target.owner === cast.pet.owner)
  )
    return
  const from = ctx.parent.parent
  if (from instanceof EffectContext) {
    if (from.source !== cast.skill) return
  } else if (!(from instanceof DamageContext) || from.source !== cast.skill) return
  const amount = ctx.parent.actualAmount
  if (amount <= 0) return
  return { cast, amount, key: res.key, target, applier: mark.appliedBy?.petId }
}

export function gemMarkKey(id: string) {
  return /^mark_[a-z0-9]+$/.test(id) ? id.slice(5) : sha256Hex(id).slice(0, 21)
}
