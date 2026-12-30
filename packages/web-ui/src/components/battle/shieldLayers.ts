import type { MarkMessage } from '@arcadia-eternity/const'

export interface ShieldLayer {
  amount: number
  color?: string
}

function activeShield(mark: MarkMessage) {
  return mark.isActive && mark.config.isShield && mark.stack > 0
}

export function shieldAmount(marks: readonly MarkMessage[]) {
  return marks.reduce((sum, mark) => (activeShield(mark) ? sum + mark.stack : sum), 0)
}

// Preserve consumption order. Inactive and non-capacity marks occupy no space.
export function shieldLayers(marks: readonly MarkMessage[], resolve: (id: string) => string | undefined) {
  const layers: ShieldLayer[] = []
  for (const mark of marks) {
    if (!activeShield(mark)) continue
    const raw = resolve(mark.baseId)
    const color = raw && /^#[0-9a-f]{6}$/i.test(raw) ? raw.toLowerCase() : undefined
    const last = layers.at(-1)
    if (last && last.color === color) last.amount += mark.stack
    else layers.push({ amount: mark.stack, color })
  }
  return layers
}
