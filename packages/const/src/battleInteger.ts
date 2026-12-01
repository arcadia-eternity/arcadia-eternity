/** Floor the represented value, including values immediately below an integer. */
export function floorBattleInteger(value: number): number {
  if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER)
    throw new RangeError('Battle value is outside the safe integer range')
  return Math.floor(value) || 0
}

export function floorNonnegativeBattleInteger(value: number): number {
  return Math.max(0, floorBattleInteger(value))
}

/** The canonical decimal spelling of a finite JavaScript number, with exact base-ten arithmetic. */
export class BattleDecimal {
  private constructor(
    private readonly coefficient: bigint,
    private readonly exponent: number,
  ) {}

  static fromNumber(value: number): BattleDecimal {
    if (!Number.isFinite(value)) throw new RangeError('Battle decimal requires a finite number')
    if (Number.isSafeInteger(value)) return new BattleDecimal(BigInt(value), 0)
    const [mantissa, power = '0'] = String(value).split('e')
    const [whole, fraction = ''] = mantissa!.split('.')
    return new BattleDecimal(BigInt(whole + fraction), Number(power) - fraction.length)
  }

  static fromInteger(value: bigint): BattleDecimal {
    return new BattleDecimal(value, 0)
  }

  add(other: BattleDecimal): BattleDecimal {
    if (other.coefficient === 0n) return this
    if (this.coefficient === 0n) return other
    const exponent = Math.min(this.exponent, other.exponent)
    return new BattleDecimal(this.coefficientAt(exponent) + other.coefficientAt(exponent), exponent)
  }

  multiply(other: BattleDecimal): BattleDecimal {
    return new BattleDecimal(this.coefficient * other.coefficient, this.exponent + other.exponent)
  }

  compare(other: BattleDecimal): number {
    const exponent = Math.min(this.exponent, other.exponent)
    const difference = this.coefficientAt(exponent) - other.coefficientAt(exponent)
    return difference < 0n ? -1 : difference > 0n ? 1 : 0
  }

  toNumber(): number {
    return this.exponent === 0 ? Number(this.coefficient) : Number(`${this.coefficient}e${this.exponent}`)
  }

  floor(): bigint {
    if (this.exponent >= 0) return this.coefficientAt(0)
    const divisor = 10n ** BigInt(-this.exponent)
    const quotient = this.coefficient / divisor
    return this.coefficient < 0n && this.coefficient % divisor !== 0n ? quotient - 1n : quotient
  }

  isInSafeIntegerRange(): boolean {
    return this.compare(maximumBattleDecimal) <= 0 && this.compare(minimumBattleDecimal) >= 0
  }

  floorToSafeInteger(): number {
    if (!this.isInSafeIntegerRange()) throw new RangeError('Battle value is outside the safe integer range')
    return Number(this.floor())
  }

  private coefficientAt(exponent: number): bigint {
    if (exponent === this.exponent || this.coefficient === 0n) return this.coefficient
    return this.coefficient * 10n ** BigInt(this.exponent - exponent)
  }
}

const maximumBattleDecimal = BattleDecimal.fromNumber(Number.MAX_SAFE_INTEGER)
const minimumBattleDecimal = BattleDecimal.fromNumber(-Number.MAX_SAFE_INTEGER)
