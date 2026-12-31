import { createBattleFeedbackArtwork } from '@/services/battleFeedbackArtwork'
import { computed, h, render, type Ref, type ComputedRef } from 'vue'
import gsap from 'gsap'
import i18next from 'i18next'
import { Category } from '@arcadia-eternity/const'
import type { AnimationGsapManager } from './animationGsapManager'
import type { TimedSkill } from './skillAnimationWait'
import type { StrikeCue } from './animationMessageBatch'
import DamageDisplay from '@/components/battle/DamageDisplay.vue'
import HealDisplay from '@/components/battle/HealDisplay.vue'

type Side = 'left' | 'right'
type Motion = 'standard' | 'simple' | 'reduced'

// FramePlayer authors positions in 1200 × 660. The shell handles viewport scaling.
const sceneScale = 1600 / 1200
const sceneTop = (900 - 660 * sceneScale) / 2

const splashY = 200

function damagePlacement(side: Side, crit: boolean) {
  const left = side === 'left'
  const x = left ? 200 : 760
  const scale = crit ? 3 : 2
  // Keep the splash's visible center near the struck pet, including at critical scale.
  // DamageDisplay's background spans -14.6..136 in its local coordinates.
  const centerX = (left ? 470 : 730) + (Math.random() - 0.5) * 60
  const dx = centerX - 60.7 * scale - x
  const dy = 65 + (Math.random() - 0.5) * 24 - splashY
  return { x, dx, dy, scale }
}

export function useBattleAnimations(
  battleViewRef: Ref<HTMLElement | null>,
  backgroundContainerRef?: Ref<HTMLElement | null>,
  getManager?: () => AnimationGsapManager | undefined,
  motion?: ComputedRef<Motion>,
  feedbackRef?: Readonly<Ref<HTMLElement | null>>,
) {
  const mode = computed(() => motion?.value ?? 'standard')
  const feedbackArtwork = createBattleFeedbackArtwork()
  const hosts = new Map<HTMLElement, { side: Side; kind: string }>()
  const tweens = new Set<gsap.core.Tween | gsap.core.Timeline>()
  const hostTweens = new Map<HTMLElement, gsap.core.Timeline>()
  const recoils = new Map<HTMLElement, { tween: gsap.core.Timeline; finished: Promise<void> }>()
  let vibration: gsap.core.Timeline | undefined
  let backgroundAspectRatio = 1200 / 660
  const backgroundPosition = { offset: 0 }
  let backgroundTween: gsap.core.Timeline | undefined
  let id = 0
  function remove(host: HTMLElement) {
    if (!hosts.has(host)) return
    hosts.delete(host)
    const tween = hostTweens.get(host)
    hostTweens.delete(host)
    tween?.kill()
    render(null, host)
    host.remove()
    getManager?.()?.removeTempHost(host)
  }
  function timeline(host?: HTMLElement, onDone?: () => void) {
    const done = () => {
      if (host) remove(host)
      tweens.delete(tl)
      onDone?.()
    }
    const config = { onComplete: done, onInterrupt: done }
    const tl = getManager?.()?.createTimeline({ ...config, id: `battle-effect-${++id}` }) ?? gsap.timeline(config)
    tweens.add(tl)
    if (host) hostTweens.set(host, tl)
    return tl
  }
  function hostFor(side: Side, kind: string) {
    const onTop = kind === 'skill' || kind === 'damage' || kind === 'miss' || kind === 'absorb'
    const root = onTop ? (feedbackRef?.value ?? battleViewRef.value) : battleViewRef.value
    if (!root) return null
    // Each damage splash owns its full lifetime, including rapid combo hits.
    if (kind !== 'damage') {
      const matching = [...hosts].filter(([, value]) => value.side === side && value.kind === kind)
      if (matching.length >= 3) remove(matching[0][0])
    }
    const host = document.createElement('div')
    host.dataset.battleEffect = kind
    root.appendChild(host)
    hosts.set(host, { side, kind })
    getManager?.()?.registerTempHost(host)
    return host
  }
  function anchor(side: Side) {
    const root = battleViewRef.value
    return { x: (root?.offsetWidth || 1600) * (side === 'left' ? 0.27 : 0.73), y: (root?.offsetHeight || 900) * 0.4 }
  }
  function float(side: Side, kind: string, content: ReturnType<typeof h>) {
    const host = hostFor(side, kind)
    if (!host) return
    const point = anchor(side)
    const occupied = [...hosts].filter(([, value]) => value.side === side && value.kind === kind)
    const lane = [0, 1, 2].find(index => !occupied.some(([item]) => item.dataset.lane === String(index))) ?? 0
    host.dataset.lane = String(lane)
    render(
      h(
        'div',
        {
          style: {
            position: 'absolute',
            left: `${point.x + lane * 48}px`,
            top: `${point.y - lane * 30}px`,
            pointerEvents: 'none',
            width: 'max-content',
            zIndex: '1002',
          },
        },
        [content],
      ),
      host,
    )
    const el = host.firstElementChild as HTMLElement
    gsap.set(el, { xPercent: -50, scale: mode.value === 'reduced' ? 1 : 0.8 })
    const tl = timeline(host)
    tl.to(el, {
      opacity: 1,
      scale: 1,
      y: mode.value === 'reduced' ? 0 : -30,
      duration: 0.16,
      ease: 'back.out(1.3)',
    })
      .to(el, { y: mode.value === 'reduced' ? 0 : -72, duration: 0.6, ease: 'power1.out' })
      .to(el, { opacity: 0, duration: 0.2 })
  }
  function flashCritical(side: Side) {
    if (mode.value !== 'standard') return
    const host = hostFor(side, 'impact')
    if (!host) return
    const { x, y } = anchor(side)
    render(
      h(
        'svg',
        {
          viewBox: '0 0 240 240',
          width: 240,
          height: 240,
          'aria-hidden': 'true',
          style: {
            position: 'absolute',
            left: `${x - 120}px`,
            top: `${y}px`,
            pointerEvents: 'none',
            color: 'var(--battle-gold)',
            zIndex: '20',
          },
        },
        [
          h('circle', { cx: 120, cy: 120, r: 70, fill: 'none', stroke: 'currentColor', 'stroke-width': 2 }),
          h('path', {
            d: 'M120 5v35M120 200v35M5 120h35M200 120h35M39 39l25 25M176 176l25 25M39 201l25-25M176 64l25-25',
            stroke: 'currentColor',
            'stroke-width': 3,
          }),
        ],
      ),
      host,
    )
    timeline(host).fromTo(
      host.firstElementChild,
      { scale: 0.45, opacity: 0.7 },
      { scale: 1.4, opacity: 0, duration: 0.3, ease: 'power2.out' },
    )
  }
  function waitForStrike(delayMs: number) {
    return new Promise<void>(resolve => {
      timeline(undefined, resolve).to({}, { duration: delayMs / 1000 })
    })
  }
  function playStrikeRecoil(target: HTMLElement, side: Side, cue: StrikeCue) {
    if (mode.value !== 'standard') return
    recoils.get(target)?.tween.kill()
    const distance = (side === 'left' ? -1 : 1) * ((cue.finisher ? 26 : 7) + (cue.holdMs ? 9 : 0))
    let finish!: () => void
    const finished = new Promise<void>(resolve => {
      finish = resolve
    })
    const tween = timeline(undefined, () => {
      recoils.delete(target)
      gsap.set(target, { x: 0 })
      finish()
    })
    recoils.set(target, { tween, finished })
    tween.to(target, { x: distance, duration: 0.025, ease: 'power2.out' })
    if (cue.holdMs) tween.to({}, { duration: cue.holdMs / 1000 })
    tween.to(target, { x: 0, duration: cue.finisher ? 0.16 : 0.065, ease: 'power2.out' })
  }
  function waitForRecoil() {
    return Promise.all([...recoils.values()].map(recoil => recoil.finished))
  }
  function playImpact(side: Side, damage: number, attackerMaxHp: number, critical: boolean, physical: boolean) {
    const background = backgroundContainerRef?.value
    if (mode.value !== 'standard' || !background) return
    if (critical) {
      flashCritical(side)
      if (physical) moveBackgroundFocus(side)
    }
    if (damage / attackerMaxHp <= 0.33 || vibration) return

    // VerticalVibration: hold each diagonal offset for one 24 fps frame.
    const shake = timeline(undefined, () => {
      gsap.set(background, { x: 0, y: 0 })
      vibration = undefined
    })
    vibration = shake
    const offsets = [-5, 5, -4, 4, -3, 3, -2, 2, -1, 1, 0]
    offsets.forEach((offset, index) => {
      const shift = offset * sceneScale
      shake.set(background, { x: shift, y: shift }, (index + 1) / 24)
    })
  }
  function updateBackgroundAspectRatio(width: number, height: number) {
    if (width > 0 && height > 0) backgroundAspectRatio = width / height
  }
  function moveBackgroundFocus(side: Side, intensity = 1) {
    const background = backgroundContainerRef?.value
    if (mode.value !== 'standard' || !background) return
    // offset sizes are logical canvas pixels, independent of viewport scale.
    const width = background.offsetWidth
    const height = background.offsetHeight
    const stageWidth = background.parentElement?.clientWidth || width
    const imageWidth = Math.max(width, height * backgroundAspectRatio) // background-size: cover
    const maxDistance = Math.max(0, (imageWidth - stageWidth) / 2)
    if (maxDistance <= 0) return
    const delta = Math.min(stageWidth * 0.3, maxDistance * 0.4) * intensity
    backgroundTween?.kill()
    if (backgroundTween) tweens.delete(backgroundTween)
    const start = backgroundPosition.offset
    const target = Math.max(-maxDistance, Math.min(maxDistance, start + (side === 'left' ? delta : -delta)))
    // Animate a number, not a CSS percentage/calc pair: CSSPlugin can convert the
    // initial centered position to pixels and visibly jump on the first hit.
    const paint = () => {
      background.style.backgroundPosition = `calc(50% + ${backgroundPosition.offset}px) center`
    }
    backgroundTween = timeline()
    if (Math.abs(target - start) < 0.01 && delta > 0) {
      // A capped cumulative pan must still react to another hit. Recoil inward
      // briefly, then settle at the same edge without exposing empty scenery.
      const recoil = start - Math.sign(start) * Math.min(delta, maxDistance)
      backgroundTween
        .to(backgroundPosition, { offset: recoil, duration: 0.1, ease: 'power2.out', onUpdate: paint })
        .to(backgroundPosition, { offset: target, duration: 0.2, ease: 'power2.out', onUpdate: paint })
    } else {
      backgroundTween.to(backgroundPosition, { offset: target, duration: 0.3, ease: 'power2.out', onUpdate: paint })
    }
  }
  function playSplash(host: HTMLElement, x: number, dx: number, dy: number, scale: number, duration: number) {
    const el = host.firstElementChild as HTMLElement
    const reduced = mode.value === 'reduced'
    el.style.left = `${x * sceneScale}px`
    el.style.top = `${sceneTop + splashY * sceneScale}px`
    gsap.set(el, { scale: sceneScale, transformOrigin: '0 0' })
    timeline(host)
      .to(el, {
        x: reduced ? 0 : dx * sceneScale,
        y: reduced ? 0 : dy * sceneScale,
        scale: sceneScale * (reduced ? 1 : scale),
        duration,
        ease: 'expo.out',
      })
      .to(el, { opacity: 0, duration: 1, ease: 'expo.out' })
  }
  function showDamageMessage(
    side: Side,
    value: number,
    effectiveness: 'up' | 'normal' | 'down' = 'normal',
    crit = false,
  ) {
    const host = hostFor(side, 'damage')
    if (!host) return
    render(
      h(DamageDisplay, {
        value,
        type: effectiveness === 'up' ? 'red' : effectiveness === 'down' ? 'blue' : 'normal',
        crit,
        artwork: feedbackArtwork.images,
      }),
      host,
    )
    const { x, dx, dy, scale } = damagePlacement(side, crit)
    playSplash(host, x, dx, dy, scale, 0.5)
  }
  function showHealMessage(side: Side, value: number) {
    float(side, 'heal', h(HealDisplay, { value }))
  }
  function showBattleNotice(side: Side, kind: 'miss' | 'absorb', label: string) {
    const host = hostFor(side, kind)
    if (!host) return
    const src = feedbackArtwork.images.get(kind)?.src
    const width = kind === 'miss' ? 127.25 : 115.45
    const height = kind === 'miss' ? 42.8 : 59.4
    const art = src
      ? h('img', { src, alt: label, width, height, style: { transform: 'translate(-1.5px, -1.5px)' } })
      : h('svg', { width, height, style: { overflow: 'visible' } }, [h('use', { href: '#fp-' + kind })])
    render(
      h(
        'div',
        {
          'aria-label': label,
          style: {
            position: 'absolute',
            pointerEvents: 'none',
            zIndex: '1002',
          },
        },
        [art],
      ),
      host,
    )
    playSplash(host, side === 'left' ? 250 : 710, 0, -150, 1, 1)
  }
  function showMissMessage(side: Side) {
    showBattleNotice(side, 'miss', '未命中')
  }
  function showAbsorbMessage(side: Side) {
    showBattleNotice(side, 'absorb', '吸收')
  }
  function showUseSkillMessage(side: Side, skillId: string) {
    const host = hostFor(side, 'skill')
    if (!host) return
    render(
      h(
        'div',
        {
          class: `battle-skill-callout battle-skill-callout--${side}`,
          'data-testid': 'battle-skill-callout',
          'data-side': side,
        },
        i18next.t(`${skillId}.name`, { ns: 'skill' }) || skillId,
      ),
      host,
    )
    const el = host.firstElementChild
    const offset = mode.value === 'reduced' ? 0 : side === 'left' ? -24 : 24
    timeline(host)
      .fromTo(el, { opacity: 0, x: offset }, { opacity: 1, x: 0, duration: 0.16 })
      .to({}, { duration: 1.5 })
      .to(el, { opacity: 0, x: offset, duration: 0.16 })
  }
  function playTimedSkill(fast: boolean, animate: TimedSkill, host?: HTMLElement) {
    let resolveHit!: () => void
    let resolveComplete!: () => void
    const hit = new Promise<void>(resolve => {
      resolveHit = resolve
    })
    const complete = new Promise<void>(resolve => {
      resolveComplete = resolve
    })
    const finish = () => {
      dispose?.()
      resolveHit()
      resolveComplete()
    }
    const tl = timeline(host, finish)
    if (fast) tl.timeScale(2)
    const dispose = animate(tl, resolveHit)
    return {
      hit,
      complete,
      cancel: () => {
        tl.kill()
      },
    }
  }

  function playImageSkill(side: Side, category: Category, fast = false) {
    const status = category === Category.Status
    const host = hostFor(side, status ? 'skill-glow' : 'skill-wave')
    if (!host) return { hit: Promise.resolve(), complete: Promise.resolve(), cancel: () => {} }
    const start = anchor(side)
    const end = anchor(side === 'left' ? 'right' : 'left')
    const reduced = mode.value === 'reduced'
    render(
      h(
        'svg',
        {
          viewBox: '0 0 180 180',
          width: 180,
          height: 180,
          'aria-hidden': 'true',
          style: {
            position: 'absolute',
            left: `${(reduced && !status ? end.x : start.x) - 90}px`,
            top: `${start.y - 35}px`,
            pointerEvents: 'none',
            zIndex: '20',
            color: status ? 'var(--battle-cyan)' : 'var(--battle-gold)',
            filter: 'drop-shadow(0 0 16px currentColor)',
          },
        },
        status
          ? [
              h('circle', { cx: 90, cy: 90, r: 66, fill: 'currentColor', opacity: 0.15 }),
              h('circle', { cx: 90, cy: 90, r: 60, fill: 'none', stroke: 'currentColor', 'stroke-width': 5 }),
              h('path', { d: 'M90 8v26M90 146v26M8 90h26M146 90h26', stroke: 'currentColor', 'stroke-width': 7 }),
            ]
          : [
              h('ellipse', { cx: 90, cy: 90, rx: 66, ry: 28, fill: 'currentColor', opacity: 0.35 }),
              h('ellipse', { cx: 90, cy: 90, rx: 45, ry: 18, fill: 'currentColor' }),
              h('ellipse', { cx: 90, cy: 90, rx: 25, ry: 8, fill: 'white' }),
            ],
      ),
      host,
    )
    const graphic = host.firstElementChild
    return playTimedSkill(
      fast,
      (tl, resolveHit) => {
        tl.fromTo(graphic, { opacity: 0, scale: reduced ? 1 : 0.5 }, { opacity: 1, scale: 1, duration: 0.18 })
          .to(graphic, {
            x: status || reduced ? 0 : end.x - start.x,
            scale: status && !reduced ? 1.3 : 1,
            duration: status ? 0.45 : 0.4,
            ease: 'power2.inOut',
            onComplete: resolveHit,
          })
          .to(graphic, { opacity: 0, duration: 0.25 })
      },
      host,
    )
  }
  function reset() {
    for (const tween of [...tweens]) tween.kill()
    tweens.clear()
    for (const host of [...hosts.keys()]) remove(host)
    backgroundPosition.offset = 0
    backgroundTween = undefined
    if (backgroundContainerRef?.value) gsap.set(backgroundContainerRef.value, { backgroundPosition: '50% center' })
  }
  return {
    showMissMessage,
    showAbsorbMessage,
    showDamageMessage,
    showHealMessage,
    showUseSkillMessage,
    playImageSkill,
    playTimedSkill,
    waitForStrike,
    playStrikeRecoil,
    waitForRecoil,
    playImpact,
    moveBackgroundFocus,
    updateBackgroundAspectRatio,
    reset,
    prepareFeedbackArtwork: feedbackArtwork.prepare,
    cleanup() {
      reset()
      feedbackArtwork.release()
    },
  }
}
