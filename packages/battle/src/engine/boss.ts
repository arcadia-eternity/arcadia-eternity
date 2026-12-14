export interface BossTactics {
  phases: string[][]
  phase: number
  actions: number
}

export function crossBossSegments(boss: BossTactics, hp: number, maxHp: number, damage: number) {
  const count = boss.phases.length
  let remaining = damage
  let loss = 0
  while (boss.phase < count - 1) {
    const threshold = Math.ceil((maxHp * (count - 1 - boss.phase)) / count)
    const distance = Math.max(0, hp - loss - threshold)
    if (remaining < distance) break
    loss += distance
    remaining = Math.floor((remaining - distance) * 0.35)
    boss.phase++
    boss.actions = 0
    if (!remaining) break
  }
  return loss + remaining
}
