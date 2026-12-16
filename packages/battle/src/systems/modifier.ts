import { applyNumericModifier, settlePercentage, type NumericModifierOperation } from '../engine/modifierMath'
import { Signal, ReactiveValue, isReactiveValue } from '../engine/reactiveValue'

export interface ModifierSource {
  readonly id: string
  readonly isActive?: boolean
  readonly isSuppressed?: boolean
}
export function sourceActive(source?: ModifierSource): boolean {
  return source?.isActive !== false && !source?.isSuppressed
}

export type AttributeValue = number | boolean | string
export type ModifierOperation = NumericModifierOperation | 'clamp'

export class AttributeModifierInvariantError extends Error {}

export function requireAttributeNumber(
  key: string,
  value: unknown,
  contract: 'continuous' | 'discrete-result' | 'integer' = 'continuous',
): asserts value is number {
  if (typeof value !== 'number' || !Number.isFinite(value))
    throw new AttributeModifierInvariantError(`Attribute '${key}' requires a finite number`)
  if (
    (contract === 'discrete-result' && Math.abs(value) > Number.MAX_SAFE_INTEGER) ||
    (contract === 'integer' && !Number.isSafeInteger(value))
  )
    throw new AttributeModifierInvariantError(`Attribute '${key}' requires a safe integer operand or result`)
}

export class Modifier<
  const T extends AttributeValue = AttributeValue,
  const Operation extends ModifierOperation = ModifierOperation,
  Source extends ModifierSource = ModifierSource,
> {
  public value: ReactiveValue<T>
  private minBound = new Signal<number | undefined>(undefined)
  private maxBound = new Signal<number | undefined>(undefined)
  private extraCleanups: (() => void)[] = []
  get minValue(): number | undefined {
    return this.minBound.value
  }
  set minValue(value: number | undefined) {
    this.minBound.next(value)
  }
  get maxValue(): number | undefined {
    return this.maxBound.value
  }
  set maxValue(value: number | undefined) {
    this.maxBound.next(value)
  }
  addCleanup(cleanup: () => void): void {
    this.extraCleanups.push(cleanup)
  }

  constructor(
    public id: string,
    initialValue: T | ReactiveValue<T>,
    public type: Operation,
    public priority = 0,
    public source?: Source,
    minValue?: number,
    maxValue?: number,
  ) {
    this.minValue = minValue
    this.maxValue = maxValue
    this.value = isReactiveValue(initialValue) ? (initialValue as ReactiveValue<T>) : new Signal(initialValue as T)
  }

  // 获取当前值
  getCurrentValue(): T {
    return this.value.value
  }

  // 清理订阅
  destroy(): void {
    for (const cleanup of this.extraCleanups.splice(0)) cleanup()
  }

  apply(current: AttributeValue, attribute = ''): AttributeValue {
    return this.applyValue(current, attribute, false, false)
  }

  protected applyValue(
    current: AttributeValue,
    attribute: string,
    integer: boolean,
    permanent: boolean,
  ): AttributeValue {
    const value = this.getCurrentValue()
    if (typeof current !== 'number') {
      if (this.type !== 'override' || typeof current !== typeof value)
        throw new AttributeModifierInvariantError(`Invalid '${this.type}' modifier for attribute '${attribute}'`)
      return value
    }
    const contract = integer ? 'integer' : 'continuous'
    if (this.type === 'clamp') {
      if (this.minValue !== undefined) requireAttributeNumber(attribute, this.minValue, contract)
      if (this.maxValue !== undefined) requireAttributeNumber(attribute, this.maxValue, contract)
      if (permanent) return current
      // Attribute bounds preserve the lower bound when a reactive range crosses.
      return Math.max(this.minValue ?? -Infinity, Math.min(this.maxValue ?? Infinity, current))
    }
    switch (this.type) {
      case 'percent':
        // Percentage points are a continuous operand, including for an integer target.
        requireAttributeNumber(attribute, value)
        if (permanent) return current
        if (integer) {
          try {
            return settlePercentage(current, value)
          } catch (error) {
            throw new AttributeModifierInvariantError(`Attribute '${attribute}' requires a safe integer result`, {
              cause: error,
            })
          }
        }
        break
      case 'delta':
      case 'override':
      case 'clampMin':
      case 'clampMax':
        requireAttributeNumber(attribute, value, contract)
        break
      default:
        throw new AttributeModifierInvariantError(`Unsupported modifier operation for attribute '${attribute}'`)
    }
    if (permanent && this.type !== 'override') return current
    return applyNumericModifier(current, this.type, value)
  }
}
