import { describe, expect, it } from 'vitest'
import { readDepartureCosts } from '../src/standard/departureCosts'

describe('standard departure costs', () => {
  it('keeps namespaced starters distinct', () => {
    const costs = readDepartureCosts('pet_a: 2\nother:pet_a: 8')
    expect(costs.take('pet_a')).toBe(2)
    expect(costs.take('other:pet_a')).toBe(8)
    costs.assertComplete()
  })

  it('rejects duplicate keys before YAML can overwrite a price', () => {
    expect(() => readDepartureCosts('pet_a: 2\npet_a: 4')).toThrow(/unique/)
  })

  it('identifies missing starters and unused entries', () => {
    const costs = readDepartureCosts('pet_b: 4')
    expect(() => costs.take('pet_a')).toThrow(/pet_a/)
    expect(() => costs.assertComplete()).toThrow(/pet_b/)
  })

  it.each(['1', '2.5', '"3"'])('rejects invalid starting cost %s', value => {
    expect(() => readDepartureCosts('pet_a: ' + value)).toThrow(/pet_a/)
  })
})
