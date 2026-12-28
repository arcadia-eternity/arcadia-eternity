import { expect, it } from 'vitest'
import { resolveHabitats } from '../src/standard/habitats'

function leaders(...numbers: number[]) {
  const regions = resolveHabitats(new Map(numbers.map(n => [n, String(n)])))
  return ['bug', 'psychic', 'shadow'].map(id => regions.find(h => h.id === id)?.leaders)
}

it('selects each southern SPT independently without changing other installations', () => {
  expect(leaders(401, 895, 997)).toEqual([[[401, '后花园']], [[895, '超能广场']], [[997, '影子密室']]])
  expect(leaders(895)).toEqual([[[414, '后花园']], [[895, '超能广场']], [[433, '影子密室']]])
  expect(leaders()).toEqual([[[414, '后花园']], [[430, '超能广场']], [[433, '影子密室']]])
})

it('keeps the shadow trial separate from the regional leader with or without Salaier', () => {
  for (const numbers of [[2561], [2561, 997]]) {
    const regions = resolveHabitats(new Map(numbers.map(n => [n, String(n)])))
    const shadow = regions.find(region => region.id === 'shadow')!
    expect(shadow.trial).toEqual([2561, '能源之潮'])
    expect(shadow.leaders).toEqual([[numbers.includes(997) ? 997 : 433, '影子密室']])
  }
})
