import type { BattleMessage } from '@arcadia-eternity/const'
import type { InjectionKey } from 'vue'

type Side = 'left' | 'right'
// A scene may choreograph an attack on the battle clock. Its hit marker
// releases the ordinary strike logic while the rest of the timeline plays out.
export type TimedSkill = (timeline: gsap.core.Timeline, hit: () => void) => void | (() => void)
export type SkillDirector = (cast: {
  skill: string
  side: Side
  actor: HTMLElement
  target: HTMLElement
  missed: boolean
  messages?: readonly BattleMessage[]
}) => TimedSkill | undefined
export const skillDirectorKey: InjectionKey<SkillDirector> = Symbol('skillDirector')

export interface SpriteAnimationEvent {
  side: Side
  petId?: string
  state: string
}
type Event = 'attack-hit' | 'animation-complete' | 'animation-start'
interface SpriteEvents {
  on(event: Event, handler: (event: SpriteAnimationEvent) => void): void
  off(event: Event, handler: (event: SpriteAnimationEvent) => void): void
}

/** Register before starting the sprite, so even synchronous hit events are retained. */
export function waitForSkillAnimation(events: SpriteEvents, side: Side, state: string, petId?: string) {
  let resolveHit!: () => void
  let resolveComplete!: () => void
  const hit = new Promise<void>(resolve => {
    resolveHit = resolve
  })
  const complete = new Promise<void>(resolve => {
    resolveComplete = resolve
  })
  const sameSprite = (event: SpriteAnimationEvent) => event.side === side && event.petId === petId
  const matches = (event: SpriteAnimationEvent) => sameSprite(event) && event.state === state
  const onHit = (event: SpriteAnimationEvent) => {
    if (matches(event)) resolveHit()
  }
  const cancel = () => {
    events.off('attack-hit', onHit)
    events.off('animation-complete', onComplete)
    events.off('animation-start', onStart)
    resolveHit()
    resolveComplete()
  }
  const onComplete = (event: SpriteAnimationEvent) => {
    if (matches(event)) cancel()
  }
  // A reaction such as self-inflicted damage replaces the cast, so the awaited
  // state can never report its own completion.
  const onStart = (event: SpriteAnimationEvent) => {
    if (sameSprite(event) && event.state !== state) cancel()
  }
  events.on('attack-hit', onHit)
  events.on('animation-complete', onComplete)
  events.on('animation-start', onStart)
  return { hit, complete, cancel }
}
