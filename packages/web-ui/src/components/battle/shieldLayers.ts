import type { MarkMessage } from '@arcadia-eternity/const'

export interface ShieldLayer {
  amount: number
  color?: string
}

// Preserve consumption order. Inactive and non-capacity marks occupy no space.
export function shieldLayers(marks: readonly MarkMessage[], resolve: (id: string) => string | undefined) {
  const layers: ShieldLayer[] = []
  for (const mark of marks) {
    if (!mark.isActive || !mark.config.isShield || mark.stack <= 0) continue
    const raw = resolve(mark.baseId)
    const color = raw && /^#[0-9a-f]{6}$/i.test(raw) ? raw.toLowerCase() : undefined
    const last = layers.at(-1)
    if (last && last.color === color) last.amount += mark.stack
    else layers.push({ amount: mark.stack, color })
  }
  return layers
}

export function shieldAmount(layers: readonly ShieldLayer[]) {
  return layers.reduce((sum, layer) => sum + layer.amount, 0)
}
