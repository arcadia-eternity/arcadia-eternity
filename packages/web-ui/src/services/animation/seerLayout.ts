import {
  computeBattlePetPlacement,
  DEFAULT_BATTLE_PX_PER_UNIT,
  fitBattleCanvas,
  projectBattlePlacement,
  type BattleAnimKind,
} from '@seer-pet-anim/battle-layout'

const stageWidth = 1600
const swfCanvasWidth = 2048 // Largest width supported by the desktop SWF frame bridge at 900px tall.
const swfZoom = 1.17
// Approximate distance between the two pets in SWF artwork, measured from 5000's two attacks.
const swfPetSpacing = 600

// Project the origin on the visible stage, independently of the drawing buffer.
export function seerBattlePlacement(kind: BattleAnimKind) {
  const camera = projectBattlePlacement(computeBattlePetPlacement('left', { kind }), fitBattleCanvas(stageWidth, 900))
  if (kind === 'swf') {
    camera.pixelsPerUnitX *= swfZoom
    camera.pixelsPerUnitY *= swfZoom
    // Cross-stage effects are baked into the timeline, so scale the spacing with the artwork.
    const spacing = swfPetSpacing * (camera.pixelsPerUnitX / DEFAULT_BATTLE_PX_PER_UNIT)
    camera.position.x = (stageWidth - spacing) / 2
  }
  return camera
}

export function layoutSwfBattleLayer(layer: HTMLElement, reverse = false) {
  // Both players flip the entire buffer. Pin its near edge to the corresponding edge of the stage.
  layer.style.width = swfCanvasWidth + 'px'
  layer.style.left = (reverse ? stageWidth - swfCanvasWidth : 0) + 'px'
}

// Flash exports are authored in pixels, with positive Y pointing down.
const swf = seerBattlePlacement('swf')
export const flashBattleTransform = {
  ...swf.position,
  scale: swf.pixelsPerUnitX / DEFAULT_BATTLE_PX_PER_UNIT,
}
