import { contexts, ops } from '@arcadia-eternity/battle/authoring'

export function changeDamagePercent(percent: Parameters<typeof ops.modifyDamage>[0]['percent']) {
  return contexts.damage.apply(ops.modifyDamage({ percent, delta: 0 }))
}

export function changeDamageAmount(delta: Parameters<typeof ops.modifyDamage>[0]['delta']) {
  return contexts.damage.apply(ops.modifyDamage({ percent: 0, delta }))
}
