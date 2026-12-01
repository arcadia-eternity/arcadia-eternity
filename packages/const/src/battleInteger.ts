/** Floor the represented value, including values immediately below an integer. */
export function floorBattleInteger(value: number): number {
  if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)
    throw new RangeError('Battle value is outside the safe integer range')
  return Math.floor(value) || 0
}

export function floorNonnegativeBattleInteger(value: number): number {
  return Math.max(0, floorBattleInteger(value))
}
