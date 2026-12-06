import { expect, it } from 'vitest'
import { flashBattleTransform, layoutSwfBattleLayer, seerBattlePlacement } from '../seerLayout'

it('projects SWF hit spacing and artwork at the same scale and keeps the native Spine layout', () => {
  const swf = seerBattlePlacement('swf')
  const spine = seerBattlePlacement('spine')
  expect(spine.position.x).toBeCloseTo(466.67)
  expect(swf.position.x + 600 * flashBattleTransform.scale).toBeCloseTo(1600 - swf.position.x)
  expect(swf.position.y).toBe(450)
  expect(spine.pixelsPerUnitX).toBeCloseTo(104.167)
  expect(swf.pixelsPerUnitX).toBeCloseTo(1.17 * spine.pixelsPerUnitX)
  expect(swf.pixelsPerUnitY).toBe(swf.pixelsPerUnitX)
  expect(flashBattleTransform).toEqual({ ...swf.position, scale: swf.pixelsPerUnitX / 100 })
})

it('extends the drawing surface toward the opponent while mirroring around the fixed stage center', () => {
  const layer = document.createElement('div')
  layoutSwfBattleLayer(layer)
  const width = parseFloat(layer.style.width)
  expect(width).toBe(2048)
  expect(layer.style.left).toBe('0px')
  layoutSwfBattleLayer(layer, true)
  expect(parseFloat(layer.style.left) + width).toBe(1600)
  layoutSwfBattleLayer(layer, false)
  expect(layer.style.left).toBe('0px')
})
