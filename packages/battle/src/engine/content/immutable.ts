/** Freeze copied content data, including symbol-keyed fields. */
export function freezeContent<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const key of Reflect.ownKeys(value)) freezeContent(Reflect.get(value, key))
    Object.freeze(value)
  }
  return value
}
