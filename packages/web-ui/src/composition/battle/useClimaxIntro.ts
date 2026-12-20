import { onBeforeUnmount, ref, useTemplateRef, type Ref } from 'vue'
import type ClimaxEffectAnimation from '@/components/ClimaxEffectAnimation.vue'
import { waitForAnimationOperation } from '@/composition/animationTask'

export function useClimaxIntro(
  camera: Readonly<Ref<HTMLElement | null>>,
  scale: Readonly<Ref<number>>,
  motion: Readonly<Ref<string>>,
  tween: (target: gsap.TweenTarget, config: gsap.TweenVars) => gsap.core.Tween,
) {
  const effect = useTemplateRef<InstanceType<typeof ClimaxEffectAnimation>>('climaxEffectRef')
  const side = ref<'left' | 'right' | null>(null)
  let shake: gsap.core.Tween | undefined
  let generation = 0
  function stop() {
    generation++
    if (!side.value) return
    side.value = null
    effect.value?.stop()
    if (shake) {
      shake.kill()
      shake = undefined
      if (camera.value) tween(camera.value, { duration: 0, x: 0, y: 0 })
    }
  }

  async function play(source: 'left' | 'right', signal: AbortSignal) {
    stop()
    signal.throwIfAborted()
    if (!effect.value) return
    const owner = generation
    side.value = source
    try {
      if (camera.value && motion.value === 'standard') {
        const radius = (20 + Math.random() * 30) * scale.value
        const angle = Math.random() * Math.PI * 2
        shake = tween(camera.value, {
          x: Math.cos(angle) * radius,
          y: Math.sin(angle) * radius,
          duration: 0.05,
          repeat: -1,
          yoyo: true,
          ease: 'power1.inOut',
        })
      }
      await waitForAnimationOperation(effect.value.play(), signal, 8000)
    } finally {
      if (owner === generation) stop()
    }
  }
  onBeforeUnmount(stop)
  return { side, effect, play, stop }
}
