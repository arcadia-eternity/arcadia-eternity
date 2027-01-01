import {
  computeBattlePetPlacement,
  DEFAULT_BATTLE_PX_PER_UNIT,
  fitBattleCanvas,
  projectBattlePlacement,
  type BattleAnimKind,
} from '@seer-pet-anim/battle-layout'

const stageWidth = 1600
const swfCanvasWidth = 2048 // Largest width supported by the desktop SWF frame bridge at 900px tall.
// A 1200 × 660 Flash stage is centered in the 1600 × 900 battle view.
const flashScale = stageWidth / 1200
const swfPetSpacing = 600

// FramePlayer places the whole movie by its registration point (FighterLocation.MAIN).
// The right player mirrors the entire stage. Timeline exports use a different origin.
export const framePlayerTransform = {
  x: 120 * flashScale,
  y: (900 - 660 * flashScale) / 2 + 50 * flashScale,
  scale: flashScale,
}

// Project the origin on the visible stage, independently of the drawing buffer.
export function seerBattlePlacement(kind: BattleAnimKind) {
  const camera = projectBattlePlacement(computeBattlePetPlacement('left', { kind }), fitBattleCanvas(stageWidth, 900))
  if (kind === 'swf') {
    camera.pixelsPerUnitX = camera.pixelsPerUnitY = DEFAULT_BATTLE_PX_PER_UNIT * flashScale
    // The opponent is 600 authored pixels away, including during contact frames.
    const spacing = swfPetSpacing * flashScale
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
