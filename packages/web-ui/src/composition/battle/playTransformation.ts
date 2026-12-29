import { h, render } from 'vue'
import TransformationLight from '@/components/battle/TransformationLight.vue'
import type { useBattleAnimations } from '../useBattleAnimations'

type Playback = ReturnType<typeof useBattleAnimations>['playTimedSkill']

// Keep the light in the fighter's own coordinate space, including the rear row in doubles.
export async function playTransformation(
  actor: HTMLElement,
  side: 'left' | 'right',
  motion: 'standard' | 'simple' | 'reduced',
  fast: boolean,
  play: Playback,
  swap: () => Promise<void>,
) {
  const pose = actor.firstElementChild as HTMLElement | null
  if (!pose || motion === 'reduced') return swap()

  const host = document.createElement('div')
  host.dataset.battleEffect = 'transform'
  const image = !!pose.querySelector('.battle-pet-fallback')
  const x = image ? 415 : 475
  host.style.cssText = `position:absolute;left:${side === 'left' ? x : 1600 - x}px;top:${image ? 418 : 456}px;pointer-events:none;z-index:12`
  actor.append(host)
  render(h(TransformationLight), host)
  const aura = host.querySelector('.aura')
  const rings = host.querySelectorAll('.orbit')
  const stars = host.querySelectorAll('.star')
  const rays = host.querySelectorAll('.ray')
  const { opacity, filter } = pose.style
  const full = motion === 'standard'
  const white = 'brightness(0) invert(1) drop-shadow(0 0 12px #95ffff)'
  const clear = 'brightness(1) invert(0) drop-shadow(0 0 0px #95ffff)'
  try {
    await play(fast, tl => {
      // Draw the rings up from the feet, turning the moving sprite into a silhouette.
      tl.fromTo(aura, { scale: 0.35 }, { scale: 1.16, opacity: 1, duration: 0.54, ease: 'power2.in' }, 0)
        .fromTo(pose, { filter: clear }, { filter: white, duration: 0.26 }, 0.13)
        .to(pose, { opacity: 0, duration: 0.13 }, 0.41)
      if (!full) return
      rings.forEach((ring, i) => {
        const at = i * 0.095
        tl.fromTo(ring, { scale: 0.4, y: 106, rotation: -12 }, { scale: 1.04, opacity: 1, duration: 0.12 }, at).to(
          ring,
          { rotation: 12, scale: 0.54, y: -90, opacity: 0, duration: 0.23, ease: 'power1.in' },
          at + 0.12,
        )
      })
      stars.forEach((star, i) => {
        const angle = (i * Math.PI) / 7
        tl.fromTo(
          star,
          { x: 180 * Math.cos(angle), y: 120 * Math.sin(angle), scale: 0 },
          { opacity: 1, scale: i % 2 ? 0.42 : 0.72, duration: 0.12 },
          0.04 + (i % 4) * 0.035,
        ).to(star, { x: 0, y: 0, scale: 0, duration: 0.23, ease: 'power2.in' }, 0.3)
      })
    }).complete

    await swap()

    await play(fast, tl => {
      tl.to(pose, { opacity: 1, duration: 0.1 }, 0)
        .to(pose, { filter: clear, duration: 0.27 }, 0.1)
        .to(aura, { scale: 1.45, opacity: 0, duration: 0.43 }, 0)
      if (!full) return
      tl.fromTo(
        rings[0],
        { y: 95, scale: 0.3, opacity: 1, rotation: 0 },
        { scale: 1.55, opacity: 0, duration: 0.36, ease: 'power2.out' },
        0,
      )
      rays.forEach((ray, i) => {
        tl.fromTo(
          ray,
          { rotation: i * 30 - 15, scaleX: 0.12, opacity: 1 },
          { scaleX: i % 2 ? 1.17 : 0.8, opacity: 0, duration: 0.27, ease: 'power2.out' },
          0,
        )
      })
      stars.forEach((star, i) => {
        const angle = (i * Math.PI) / 7 + 0.2
        const r = i % 2 ? 206 : 146
        tl.fromTo(
          star,
          { x: 0, y: 0, scale: 0, opacity: 1 },
          {
            x: r * Math.cos(angle),
            y: r * Math.sin(angle) * 0.76 - 46,
            scale: i % 2 ? 0.74 : 1.1,
            duration: 0.29,
            ease: 'power3.out',
          },
          0,
        ).to(star, { y: '-=32', scale: 0, opacity: 0, duration: 0.24 }, 0.27 + (i % 4) * 0.038)
      })
    }).complete
  } finally {
    pose.style.opacity = opacity
    pose.style.filter = filter
    render(null, host)
    host.remove()
  }
}
