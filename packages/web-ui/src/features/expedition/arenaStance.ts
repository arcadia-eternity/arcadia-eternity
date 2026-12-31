// The little movie sits further into the field than its large static portrait.
// Positions below are relative to the feet, in 1600 × 900 scene coordinates.
export function arenaStance(sprite: HTMLElement) {
  return sprite.querySelector('.battle-pet-fallback')
    ? { x: 415, floor: 570, halfWidth: 110, height: 310 }
    : { x: 475, floor: 556, halfWidth: 48, height: 130 }
}
