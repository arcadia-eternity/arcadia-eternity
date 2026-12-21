import { it, expect } from 'vitest'
import { resolveLife, lifeRules } from '../../src/engine/life'
it.each([
  [100, 100],
  [200, 200],
  [300, 250],
  [500, 350],
  [1000, 500],
  [2000, 675],
  [2200, 700],
  [3000, 800],
  [6200, 1000],
])('settles %i across five divisions', (damage, loss) => {
  const result = resolveLife({ rules: { divisions: 5 }, broken: [] }, 1000, 1000, damage)
  expect(result.loss).toBe(loss)
  expect(result.breaks.map(b => b.hp)).toEqual([800, 600, 400, 200].filter(h => h >= 1000 - loss))
})
it('tracks identities across rescaling and separates excess from limits', () => {
  const state = { rules: lifeRules.parse({ divisions: 10, points: [2, 7], limit: 80 }), broken: [7] }
  expect(resolveLife(state, 103, 103, 200)).toMatchObject({ loss: 80, limited: 120, breaks: [] })
  expect(resolveLife(state, 101, 60, 200)).toMatchObject({ loss: 60, overkill: 60, breaks: [{ hp: 20 }] })
  expect(resolveLife({ rules: { divisions: 1, minimum: 1 }, broken: [] }, 100, 100, 1000).loss).toBe(99)
})
