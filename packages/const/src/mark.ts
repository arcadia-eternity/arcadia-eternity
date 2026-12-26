export enum StackStrategy {
  stack = 'stack', // 叠加层数并刷新持续时间
  refresh = 'refresh', // 保持层数但刷新持续时间
  extend = 'extend', // 叠加层数并延长持续时间
  max = 'max', // 取最大层数并刷新持续时间
  replace = 'replace', // 替换原有层数和叠层信息
  none = 'none', // 啥都不做
  remove = 'remove', // 直接移除
}

/**
 * Determines when a timed mark spends one unit of duration. Omission uses the global round clock.
 * Action clocks count eligible scheduled normal action windows, including waits, failures and cancellations.
 * petAction with owner follows the initial target pet. Both source clocks and playerAction with owner follow a side across switches.
 * Forced switches and nested casts do not add windows. A benched holder pauses petAction, while playerAction can still tick.
 */
export type MarkDurationClock =
  { kind: 'globalRound'; start?: 'nextRound' } | { kind: 'petAction' | 'playerAction'; bind: 'owner' | 'source' }

/** A missing result denotes a permanent mark, including legacy negative durations with no clock or persistence flag. */
export function getMarkDurationRemaining(duration: number, persistent?: boolean, clock?: MarkDurationClock) {
  if (persistent || (persistent === undefined && clock === undefined && duration < 0)) return undefined
  return Math.max(0, duration)
}

export type MarkConfig = {
  duration: number
  durationClock?: MarkDurationClock
  persistent: boolean
  /** Stack count used when applying the mark without an explicit stack. */
  defaultStacks?: number
  maxStacks: number
  stackable: boolean
  stackStrategy: StackStrategy
  destroyable: boolean
  isShield: boolean
  keepOnSwitchOut: boolean
  transferOnSwitch: boolean
  inheritOnFaint: boolean
  mutexGroup?: string
  [id: string]: unknown
}

/** Public mark values in their own units, independent of consumable stacks. */
export interface MarkCounters {
  storedDamage?: number
  pendingDamage?: number
  pendingSpeedDrop?: number
}

export function formatMarkCounters(counters?: MarkCounters): string {
  if (!counters) return ''
  const parts: string[] = []
  if (counters.storedDamage !== undefined) parts.push(`已储存伤害 ${counters.storedDamage} 点`)
  if (counters.pendingDamage !== undefined) parts.push(`下次入场承受 ${counters.pendingDamage} 点伤害`)
  if (counters.pendingSpeedDrop !== undefined) parts.push(`下次入场速度弱化 ${counters.pendingSpeedDrop} 级`)
  return parts.join('，')
}
