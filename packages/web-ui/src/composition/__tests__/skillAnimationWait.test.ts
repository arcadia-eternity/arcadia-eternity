import mitt from 'mitt'
import { afterEach, expect, it, vi } from 'vitest'
import { type SpriteAnimationEvent, waitForSkillAnimation } from '../skillAnimationWait'

type Events = Record<'attack-hit' | 'animation-start' | 'animation-complete', SpriteAnimationEvent>
afterEach(() => vi.useRealTimers())
it('does not trigger impact before a late hit in a five-second attack', async () => {
  vi.useFakeTimers()
  const events = mitt<Events>()
  const wait = waitForSkillAnimation(events, 'left', '物理攻击')
  const impact = vi.fn()
  void wait.hit.then(impact)
  await vi.advanceTimersByTimeAsync(2000)
  expect(impact).not.toHaveBeenCalled()
  events.emit('attack-hit', { side: 'right', state: '物理攻击' })
  await Promise.resolve()
  expect(impact).not.toHaveBeenCalled()
  events.emit('attack-hit', { side: 'left', state: '物理攻击' })
  await Promise.resolve()
  expect(impact).toHaveBeenCalledOnce()
  wait.cancel()
  expect(events.all.get('attack-hit')).toHaveLength(0)
})
it('uses animation completion when the sprite has no hit marker', async () => {
  vi.useFakeTimers()
  const events = mitt<Events>()
  const wait = waitForSkillAnimation(events, 'right', '物理攻击')
  events.emit('animation-complete', { side: 'right', state: '物理攻击' })
  await Promise.all([wait.hit, wait.complete])
  expect(vi.getTimerCount()).toBe(0)
  expect(events.all.get('animation-complete')).toHaveLength(0)
})
it('releases both waits when the playback task is cancelled', async () => {
  vi.useFakeTimers()
  const events = mitt<Events>()
  const wait = waitForSkillAnimation(events, 'left', '物理攻击')
  wait.cancel()
  await Promise.all([wait.hit, wait.complete])
  expect(vi.getTimerCount()).toBe(0)
})

it('releases a cast that a reaction replaces on the same sprite', async () => {
  const events = mitt<Events>()
  const wait = waitForSkillAnimation(events, 'left', '物理攻击')
  const settled = vi.fn()
  void wait.complete.then(settled)
  events.emit('animation-start', { side: 'left', state: '被打' })
  await Promise.all([wait.hit, wait.complete])
  expect(settled).toHaveBeenCalledOnce()
  expect(events.all.get('animation-start')).toHaveLength(0)
  expect(events.all.get('animation-complete')).toHaveLength(0)
})

it('keeps waiting while another sprite starts its own animation', async () => {
  const events = mitt<Events>()
  const wait = waitForSkillAnimation(events, 'left', '物理攻击', 'caster')
  const settled = vi.fn()
  void wait.complete.then(settled)
  events.emit('animation-start', { side: 'right', petId: 'foe', state: '被打' })
  events.emit('animation-start', { side: 'left', petId: 'partner', state: '失败' })
  events.emit('animation-start', { side: 'left', petId: 'caster', state: '物理攻击' })
  await Promise.resolve()
  expect(settled).not.toHaveBeenCalled()
  events.emit('animation-complete', { side: 'left', petId: 'caster', state: '物理攻击' })
  await wait.complete
  expect(settled).toHaveBeenCalledOnce()
})

it('waits for both casts of a 125-frame attack at 24 fps', async () => {
  vi.useFakeTimers()
  const events = mitt<Events>()
  const play = vi.fn()
  const cast = async () => {
    const animation = waitForSkillAnimation(events, 'left', '物理攻击')
    play()
    await animation.complete
  }
  const sequence = cast().then(cast)
  for (let index = 1; index <= 2; index++) {
    await vi.advanceTimersByTimeAsync(2600)
    events.emit('attack-hit', { side: 'left', state: '物理攻击' })
    events.emit('animation-complete', { side: 'left', state: '被打' })
    await vi.advanceTimersByTimeAsync(2608)
    expect(play).toHaveBeenCalledTimes(index)
    events.emit('animation-complete', { side: 'left', state: '物理攻击' })
    await Promise.resolve()
  }
  await sequence
})
