type Side = 'left' | 'right'
export interface SpriteAnimationEvent {
  side: Side
  state: string
}
type Event = 'attack-hit' | 'animation-complete'
interface SpriteEvents {
  on(event: Event, handler: (event: SpriteAnimationEvent) => void): void
  off(event: Event, handler: (event: SpriteAnimationEvent) => void): void
}

/** Register before starting the sprite, so even synchronous hit events are retained. */
export function waitForSkillAnimation(events: SpriteEvents, side: Side, state: string) {
  let resolveHit!: () => void
  let resolveComplete!: () => void
  const hit = new Promise<void>(resolve => {
    resolveHit = resolve
  })
  const complete = new Promise<void>(resolve => {
    resolveComplete = resolve
  })
  const matches = (event: SpriteAnimationEvent) => event.side === side && event.state === state
  const onHit = (event: SpriteAnimationEvent) => {
    if (matches(event)) resolveHit()
  }
  const cancel = () => {
    events.off('attack-hit', onHit)
    events.off('animation-complete', onComplete)
    resolveHit()
    resolveComplete()
  }
  const onComplete = (event: SpriteAnimationEvent) => {
    if (matches(event)) cancel()
  }
  events.on('attack-hit', onHit)
  events.on('animation-complete', onComplete)
  return { hit, complete, cancel }
}
