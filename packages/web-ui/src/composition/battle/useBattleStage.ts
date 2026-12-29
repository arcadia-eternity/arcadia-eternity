import { type SpriteAnimationEvent, waitForSkillAnimation } from '@/composition/skillAnimationWait'
import { usePreferredReducedMotion } from '@vueuse/core'
import { selectedSkin } from '@/services/skins'
import PetSprite from '@/components/battle/PetSprite.vue'
import { useClimaxIntro } from './useClimaxIntro'
import { useSound } from '@/composition/sound'
import { useBattleAnimations } from '@/composition/useBattleAnimations'
import { waitForAnimationOperation } from '@/composition/animationTask'
import { planSkillReactions, planSkillStrikes, type StrikeCue } from '@/composition/animationMessageBatch'
import { AnimationController, type AnimationTask } from '@/composition/animationController'
import { useBattleStore } from '@/stores/battle'
import { previewSwitchIn } from '@/utils/battleStateDelta'
import { useBattleViewStore } from '@/stores/battleView'
import { useGameDataStore } from '@/stores/gameData'
import { useGameSettingStore } from '@/stores/gameSetting'
import { mergeAppearance, resolveSkillVfxUrl, resolveSpeciesSpriteAsset } from '@/utils/resourceResolver'
import capsuleFrames from '@/assets/battle/capsule.json'
import capsuleUrl from '@/assets/battle/capsule.webp'
import gsap from 'gsap'
import mitt from 'mitt'
import { ActionState } from 'seer2-pet-animator/core'
import type { Delta } from 'jsondiffpatch'
import { peekMediaBytes, warmMedia } from '@/services/mediaLoader'
import { withDeadline } from '@/composition/useBattlePreparation'
import { useBattleMedia } from './useBattleMedia'
import { Z_INDEX } from '@/constants/zIndex'
import { computed, nextTick, onUnmounted, ref, shallowReactive, unref, useTemplateRef, watch, type Ref } from 'vue'
import {
  BattleMessageType,
  Category,
  DamageType,
  type BattleMessage,
  type petId,
  type PetSwitchMessage,
} from '@arcadia-eternity/const'
export type CombatEventMessageWithTarget = Extract<
  BattleMessage,
  | { type: BattleMessageType.SkillMiss; data: { target: petId; [key: string]: unknown } }
  | { type: BattleMessageType.Damage; data: { target: petId; [key: string]: unknown } }
  | { type: BattleMessageType.DamageFail; data: { target: petId; [key: string]: unknown } }
  | { type: BattleMessageType.Heal; data: { target: petId; [key: string]: unknown } }
>

type AnimationEvents = {
  'attack-hit': SpriteAnimationEvent
  'animation-start': SpriteAnimationEvent
  'animation-complete': SpriteAnimationEvent
}
export function useBattleStage(props: { readonly replayMode: boolean; readonly sceneBackground?: string }) {
  const media = useBattleMedia(() => props.sceneBackground)
  const {
    leftSkin,
    rightSkin,
    leftPetSpriteAsset,
    rightPetSpriteAsset,
    leftActiveSpecies,
    rightActiveSpecies,
    activeAppearance,
    spriteTransition,
  } = media
  const emitter = mitt<AnimationEvents>()
  const store = useBattleStore()
  const gameDataStore = useGameDataStore()
  const gameSettingStore = useGameSettingStore()
  const battleViewStore = useBattleViewStore()
  // AnimationController - lazily instantiated in onMounted to avoid Vue reactive() issues
  let animationController: AnimationController | null = null

  // GSAP routing helpers - route through controller.gsapManager when available
  let gsapIdCounter = 0
  function gsapTo(target: gsap.TweenTarget, config: gsap.TweenVars): gsap.core.Tween {
    if (animationController?.gsapManager) {
      return animationController.gsapManager.createTween(target, { ...config, id: `tw-${++gsapIdCounter}` })
    }
    return gsap.to(target, config)
  }
  function gsapSet(target: gsap.TweenTarget, config: gsap.TweenVars): void {
    if (animationController?.gsapManager) {
      animationController.gsapManager.createTween(target, { ...config, duration: 0, id: `st-${++gsapIdCounter}` })
      return
    }
    gsap.set(target, config)
  }
  function gsapTimeline(config?: gsap.TimelineVars): gsap.core.Timeline {
    if (animationController?.gsapManager) {
      return animationController.gsapManager.createTimeline({
        ...config,
        id: `tl-${++gsapIdCounter}`,
      } as gsap.TimelineVars & { id: string })
    }
    return gsap.timeline(config)
  }
  const preferredMotion = usePreferredReducedMotion()
  const effectiveMotion = computed(() =>
    preferredMotion.value === 'reduce' ? 'reduced' : gameSettingStore.battleMotion,
  )
  const battleViewRef = useTemplateRef<HTMLElement>('battleViewRef')
  const feedbackRef = useTemplateRef<HTMLElement>('feedbackRef')
  const battleCameraRef = useTemplateRef<HTMLElement>('battleCameraRef')
  const backgroundContainerRef = useTemplateRef<HTMLElement>('backgroundContainerRef')
  type Sprite = InstanceType<typeof PetSprite>
  const singleLeft = useTemplateRef<Sprite>('leftPetRef')
  const singleRight = useTemplateRef<Sprite>('rightPetRef')
  const fighters = shallowReactive(new Map<petId, Sprite>())
  function bindFighter(id: petId, sprite: unknown) {
    if (sprite) fighters.set(id, sprite as Sprite)
    else fighters.delete(id)
  }
  const animating = ref(false)
  const battleViewScale = computed(() => battleViewStore.scale)
  const climax = useClimaxIntro(battleCameraRef, battleViewScale, effectiveMotion, gsapTo)
  const currentPlayer = computed(() => store.currentPlayer)
  const opponentPlayer = computed(() => store.opponent)
  const leftPetRef = computed(() =>
    currentPlayer.value?.activePets ? (fighters.get(currentPlayer.value.activePet) ?? null) : singleLeft.value,
  )
  const rightPetRef = computed(() =>
    opponentPlayer.value?.activePets ? (fighters.get(opponentPlayer.value.activePet) ?? null) : singleRight.value,
  )
  const {
    showMissMessage,
    showAbsorbMessage,
    showDamageMessage,
    playImpact,
    showHealMessage,
    showUseSkillMessage,
    playImageSkill,
    waitForStrike,
    playStrikeRecoil,
    waitForRecoil,
    updateBackgroundAspectRatio,
    reset: resetBattleEffects,
    cleanup: cleanupBattleAnimations,
    prepareFeedbackArtwork,
  } = useBattleAnimations(
    battleViewRef as Ref<HTMLElement | null>,
    backgroundContainerRef as Ref<HTMLElement | null>,
    () => animationController?.gsapManager,
    effectiveMotion,
    feedbackRef,
  )
  const { playSkillSound, playPetSound, playVictorySound, prepareVictorySound } = useSound()
  let battleDisposed = false
  const battleRenderer = ref(gameSettingStore.battleRenderer)
  // A preference change and recovered SWF become visible between queue tasks.
  watch(
    [() => gameSettingStore.battleRenderer, animating],
    ([renderer, playing]) => {
      if (!playing) battleRenderer.value = renderer
    },
    { flush: 'sync' },
  )

  // Queue tasks that settle while the starters enter must not reveal them early.
  let initialEntranceRunning = false
  function restorePetContainers() {
    if (initialEntranceRunning) return
    for (const sprite of [singleLeft.value, singleRight.value, ...fighters.values()]) {
      if (sprite?.$el) gsapSet(sprite.$el, { x: 0, opacity: 1, zIndex: '' })
    }
  }
  let runningExecution: AnimationTask | null = null
  function assertExecution(execution: AnimationTask | null): asserts execution is AnimationTask {
    if (battleDisposed || !animationController?.isTaskCurrent(execution))
      throw new DOMException('动画任务已取消', 'AbortError')
  }
  async function applyAnimationDelta(message: BattleMessage, execution: AnimationTask | null) {
    assertExecution(execution)
    await store.applyStateDelta(message, () => !battleDisposed && !!animationController?.isTaskCurrent(execution))
    assertExecution(execution)
  }
  async function animatePetTransition(
    petSprite: InstanceType<typeof PetSprite> | null,
    targetX: number,
    targetOpacity: number,
    duration: number,
    ease: string,
  ) {
    const element = petSprite?.$el
    if (!element || (targetOpacity === 0 && element.offsetParent === null)) return
    if (!animationController) {
      gsap.set(element, { x: targetX, opacity: targetOpacity })
      return
    }
    await animationController.gsapManager.createTweenPlayback(element, {
      id: `move-${++gsapIdCounter}`,
      x: targetX,
      opacity: targetOpacity,
      duration,
      ease,
    }).finished
  }

  // UI_FightPresent is a 24 fps foreground clip. The model and its cry enter on
  // frame 45; frame 78 removes the clip and releases the battle queue.
  const capsule = new Image()
  capsule.src = capsuleUrl
  const capsuleDuration = (capsuleFrames.length - 1) / 24
  async function playLeftPresent(
    slot: Sprite | null,
    prepare: () => Promise<Sprite>,
    cry: () => void,
    signal?: AbortSignal,
  ) {
    const reveal = (sprite: Sprite) => {
      gsapSet(sprite.$el, { x: 0, opacity: 1 })
      cry()
    }
    if (effectiveMotion.value === 'reduced') {
      const sprite = await prepare()
      if (!battleDisposed && !signal?.aborted) reveal(sprite)
      return
    }

    await capsule.decode()
    if (battleDisposed || signal?.aborted || !animationController) return
    const parent = slot?.$el.parentElement
    const canvas = document.createElement('canvas')
    canvas.width = 542
    canvas.height = 462
    canvas.className = 'battle-capsule'
    // A replacement unmounts its old double-sprite; keep the outgoing slot's transform.
    if (parent?.classList.contains('double-sprite')) canvas.style.transform = getComputedStyle(parent).transform
    const ctx = canvas.getContext('2d')!
    let frame = -1
    let sprite: Sprite | undefined
    const present = () => {
      if (frame < 44 || !sprite || signal?.aborted || battleDisposed) return
      reveal(sprite)
      sprite = undefined
    }
    const cursor = { index: 0 }
    const draw = () => {
      const index = Math.floor(cursor.index)
      if (frame === index) return
      frame = index
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      // The reference shows the contracted burst (atlas frame 57) at reveal.
      // Keep the shell's flight and the two queue events on their original clock.
      let artworkFrame = index
      if (index >= 44) artworkFrame = 56 + Math.round(((index - 44) * (77 - 56)) / (77 - 44))
      else if (index >= 27) artworkFrame = 27 + Math.round(((index - 27) * (56 - 27)) / (44 - 27))
      const [x, y, width, height, left, top] = capsuleFrames[artworkFrame]
      if (width) ctx.drawImage(capsule, x, y, width, height, left, top, width, height)
      if (sprite) present()
    }
    battleViewRef.value!.append(canvas)
    draw()
    const { tween, finished } = animationController.gsapManager.createTweenPlayback(cursor, {
      id: `capsule-${++gsapIdCounter}`,
      index: capsuleFrames.length - 1,
      duration: capsuleDuration,
      ease: 'none',
      onUpdate: draw,
    })
    const cancel = () => tween.kill()
    signal?.addEventListener('abort', cancel, { once: true })
    try {
      await Promise.all([
        finished,
        prepare().then(value => {
          sprite = value
          present()
        }),
      ])
    } finally {
      signal?.removeEventListener('abort', cancel)
      tween.kill()
      canvas.remove()
    }
  }

  const switchMovieWaitMs = 350
  const presentTimeoutMs = 5000
  // Covers the message hop to the player and its next 24 fps frame.
  const presentRevealDelayMs = 150
  // Opponents keep their own entrance movie or slide in.
  async function playPetEntrance(
    sprite: InstanceType<typeof PetSprite>,
    side: 'left' | 'right',
    offScreenX: number,
    signal?: AbortSignal,
  ) {
    if (!sprite.availableState.includes(ActionState.PRESENT)) {
      gsapSet(sprite.$el, { x: offScreenX, opacity: 0 })
      await animatePetTransition(sprite, 0, 1, 1, 'power2.out')
      return
    }
    // The movie loops its idle pose until the play command reaches the player, so stay hidden until then.
    gsapSet(sprite.$el, { x: 0, opacity: 0 })
    let stop = () => {}
    const completed = new Promise<void>(resolve => {
      const handler = (event: SpriteAnimationEvent) => {
        if (event.side === side && event.state === ActionState.PRESENT) resolve()
      }
      emitter.on('animation-complete', handler)
      stop = () => emitter.off('animation-complete', handler)
    })
    // Include the player command itself in the deadline: a stalled renderer
    // may never acknowledge setState, even before the completion event.
    let active = true
    const operation = async () => {
      await sprite.setState(ActionState.PRESENT)
      if (!active) return
      await new Promise<void>(resolve => setTimeout(resolve, presentRevealDelayMs))
      if (!active || battleDisposed || signal?.aborted) return
      gsapSet(sprite.$el, { opacity: 1 })
      await completed
    }
    try {
      await (signal
        ? waitForAnimationOperation(operation(), signal, presentTimeoutMs)
        : withDeadline(operation(), presentTimeoutMs))
    } catch {
      signal?.throwIfAborted()
    } finally {
      active = false
      stop()
      if (!battleDisposed && !signal?.aborted) gsapSet(sprite.$el, { opacity: 1 })
    }
  }

  function switchPresentation(message: PetSwitchMessage) {
    const pet = store.battleState && previewSwitchIn(store.battleState, message)
    if (!pet) return
    const species = gameDataStore.getSpecies(pet.speciesID)
    const skin = selectedSkin(pet.speciesID, pet.skinId, pet.originalSpeciesID)
    return mergeAppearance(resolveSpeciesSpriteAsset(species), skin)
  }

  async function switchPetAnimate(toPetId: petId, side: 'left' | 'right', petSwitchMessage: PetSwitchMessage) {
    const execution = runningExecution
    assertExecution(execution)
    const doubles = !!currentPlayer.value?.activePets
    const oldPetSprite = petSwitchMessage.data.filling
      ? null
      : doubles
        ? (fighters.get(petSwitchMessage.data.fromPet) ?? null)
        : petSprites.value[side]
    const battleViewWidth = 1600 // 固定的战斗视图宽度
    const isLeft = side === 'left'
    const offScreenX = isLeft ? -battleViewWidth / 2 - 100 : battleViewWidth / 2 + 100
    const animationDuration = isLeft ? 0.5 : 1

    // 开始动画追踪（仅在非回放模式下）
    let animationId: string | null = null
    const trackingInterface = props.replayMode ? null : store.battleInterface
    try {
      if (trackingInterface) {
        try {
          const ownerId = currentPlayer.value?.id
          if (!ownerId) {
            console.warn('No current player ID available for animation tracking')
          }
          if (ownerId)
            animationId = await waitForAnimationOperation(
              trackingInterface.startAnimation(toPetId, isLeft ? Math.ceil(capsuleDuration * 1000) : 2000, ownerId),
              execution.signal,
              3000,
            ) // 切换动画预期时长
        } catch (error) {
          console.warn('Failed to start switch animation tracking:', error)
        }
      }

      assertExecution(execution)
      if (!doubles && battleRenderer.value !== 'image')
        spriteTransition.value = { side, nextPresentation: switchPresentation(petSwitchMessage) }
      const prepare = async () => {
        await animatePetTransition(oldPetSprite, offScreenX, 0, animationDuration, 'power2.in')

        await applyAnimationDelta(petSwitchMessage, execution)
        spriteTransition.value = null
        await nextTick()
        assertExecution(execution)

        const newPetSprite = doubles ? fighters.get(toPetId) : petSprites.value[side]
        if (!newPetSprite || !newPetSprite.$el) {
          throw new Error(`Missing ${side} PetSprite after switching to ${toPetId}`)
        }

        gsapSet(newPetSprite.$el, { x: offScreenX, opacity: 0 })
        await waitForAnimationOperation(
          Promise.all([newPetSprite.ready, newPetSprite.movieReady]),
          execution.signal,
          switchMovieWaitMs,
        ).catch(() => {})
        assertExecution(execution)
        newPetSprite.activateLoadedSwf()
        await nextTick()
        assertExecution(execution)
        return newPetSprite
      }
      const cry = () => {
        const pet = store.getPetById(toPetId)
        if (pet) playPetSound(pet.speciesID, selectedSkin(pet.speciesID, pet.skinId, pet.originalSpeciesID)?.cry)
      }
      if (isLeft) {
        await playLeftPresent(oldPetSprite, prepare, cry, execution.signal)
      } else {
        const sprite = await prepare()
        cry()
        await playPetEntrance(sprite, side, offScreenX, execution.signal)
      }
      assertExecution(execution)
    } finally {
      // 结束动画追踪（仅在非回放模式下）
      if (trackingInterface && animationId) {
        try {
          await withDeadline(trackingInterface.endAnimation(animationId), 3000).catch(() => {})
        } catch (error) {
          console.warn('Failed to end switch animation tracking:', error)
        }
      }
    }
  }

  const petSprites = computed(() => {
    return {
      left: leftPetRef.value!,
      right: rightPetRef.value!,
    }
  })

  const spriteWaits = new Set<() => void>()
  function cancelSpriteWaits() {
    climax.stop()
    for (const finish of [...spriteWaits]) finish()
  }
  async function useSkillAnimate(messages: BattleMessage[], missedEntirely: boolean): Promise<void> {
    const execution = runningExecution
    assertExecution(execution)
    const useSkill = messages.find(m => m.type === BattleMessageType.SkillUse)
    if (!useSkill) return

    const side = getTargetSide(useSkill.data.user)
    // In doubles the SkillUse delta also promotes the caster. Read its appearance before freezing it.
    if (currentPlayer.value?.activePets) {
      await applyAnimationDelta(useSkill, execution)
      await nextTick()
      assertExecution(execution)
      // FightTurnResultParser waits for both fighters to reach MAIN before playing the attack.
      if (effectiveMotion.value !== 'reduced') {
        const moves = Array.from(fighters.values()).flatMap(sprite => {
          const layer: HTMLElement | null = sprite.$el.parentElement
          return layer?.getAnimations?.().map(animation => animation.finished) ?? []
        })
        if (moves.length) {
          await waitForAnimationOperation(Promise.allSettled(moves), execution.signal, 850).catch(() => {})
          assertExecution(execution)
        }
      }
    }
    spriteTransition.value = { side, caster: useSkill.data.user }

    // Initialize the caster's next player while its current attack is still on screen.
    for (const message of messages) {
      if (message.type !== BattleMessageType.Transform || message.data.targetType !== 'pet') continue
      const species = gameDataStore.getSpecies(message.data.toBase)
      if (!species) continue
      const pet = store.getPetById(message.data.target)
      const nextSkin = selectedSkin(species.id, pet?.skinId, pet?.originalSpeciesID ?? pet?.speciesID)
      const asset = mergeAppearance(resolveSpeciesSpriteAsset(species), nextSkin)
      const portrait =
        asset.battle?.renderer === 'image' ? asset.battle.source : (asset.battle?.fallback ?? asset.portrait)
      if (portrait) void warmMedia(portrait, { kind: 'image', signal: execution.signal }).catch(() => {})
      if (message.data.target === useSkill.data.user) spriteTransition.value.nextPresentation = asset
    }

    if (!currentPlayer.value?.activePets) await applyAnimationDelta(useSkill, execution)

    const baseSkillId = useSkill.data.baseSkill
    const baseSkillData = gameDataStore.getSkill(baseSkillId)
    const baseAppearance = side === 'left' ? leftPetSpriteAsset.value : rightPetSpriteAsset.value
    const skin = side === 'left' ? leftSkin.value : rightSkin.value
    const appearance = { ...baseAppearance.skills?.[baseSkillId], ...skin?.skills?.[baseSkillId] }
    const category = baseSkillData?.category || Category.Physical
    let source = petSprites.value[side]

    if (!source) {
      for (const message of messages) {
        if (message !== useSkill) await applyAnimationDelta(message, execution)
      }
      return
    }

    // 根据技能类别设置预期动画时长：climax技能20秒，其他技能5秒
    const expectedDuration = category === Category.Climax ? 20000 : 5000

    // A loading renderer stays on the image path for this entire skill.
    // Do not repeatedly stall the queue while a degraded SWF is still loading.
    await nextTick()
    assertExecution(execution)
    source = petSprites.value[side]
    const availableState = source ? unref(source.availableState) : []
    const stateMap = new Map<Category, ActionState>([
      [Category.Physical, ActionState.ATK_PHY],
      [Category.Special, ActionState.ATK_SPE],
      [Category.Status, ActionState.ATK_BUF],
      [
        Category.Climax,
        availableState.includes(ActionState.INTERCOURSE) && baseSkillData?.tags?.includes('combination')
          ? ActionState.INTERCOURSE
          : availableState.includes(ActionState.ATK_POW)
            ? ActionState.ATK_POW
            : ActionState.ATK_PHY,
      ],
    ])
    const state = stateMap.get(category) || ActionState.ATK_PHY

    const useImageEffect = !source || !source.canPlaySkill(state, baseSkillId)

    // 开始动画追踪（仅在非回放模式下）
    let animationId: string | null = null
    const trackingInterface = props.replayMode ? null : store.battleInterface
    if (trackingInterface) {
      try {
        const ownerId = currentPlayer.value?.id
        if (!ownerId) {
          console.warn('No current player ID available for animation tracking')
        }
        if (ownerId)
          animationId = await waitForAnimationOperation(
            trackingInterface.startAnimation(baseSkillId, expectedDuration, ownerId),
            execution.signal,
            3000,
          )
      } catch (error) {
        console.warn('Failed to start animation tracking:', error)
      }
    }

    animationController?.onAnimationPlaying(execution)
    assertExecution(execution)
    showUseSkillMessage(side, baseSkillId)
    if (source) source.$el.style.zIndex = Z_INDEX.DYNAMIC_ANIMATION.toString()

    try {
      // 如果是climax技能，触发特效并等待播放完成
      const playClimaxIntro = category === Category.Climax && !useImageEffect
      if (playClimaxIntro) {
        await climax.play(side, execution.signal)
        assertExecution(execution)
        if (!missedEntirely) playSkillSound(baseSkillId, appearance?.sfx)
      }
      assertExecution(execution)
      // Register before playback. Missing hit markers fall back to completion, never an early timer.
      if (spriteTransition.value) spriteTransition.value.playingSkill = { id: baseSkillId, movie: !useImageEffect }
      const animationWait = useImageEffect
        ? playImageSkill(side, category)
        : waitForSkillAnimation(emitter, side, state, currentPlayer.value?.activePets ? useSkill.data.user : undefined)
      void animationWait.complete.then(() => spriteWaits.delete(animationWait.cancel))
      spriteWaits.add(animationWait.cancel)
      execution?.signal.addEventListener('abort', animationWait.cancel, { once: true })
      void animationWait.complete.then(() => execution?.signal.removeEventListener('abort', animationWait.cancel))
      const hitPromise = animationWait.hit
      const animateCompletePromise = animationWait.complete
      if (!useImageEffect && source) {
        // VFX is cosmetic: play it only when the bytes are already in memory, and fetch them for a later cast.
        const vfxUrl = missedEntirely ? '' : (appearance?.vfx ?? resolveSkillVfxUrl(baseSkillData))
        const prepared = vfxUrl ? peekMediaBytes(vfxUrl, 'swf') : undefined
        const vfx =
          prepared ?? (vfxUrl && appearance?.vfx ? peekMediaBytes(resolveSkillVfxUrl(baseSkillData), 'swf') : undefined)
        if (vfxUrl && !prepared) void warmMedia(vfxUrl, { kind: 'swf' }).catch(() => {})
        // The movie can outlast its tracking estimate. The queue watchdog handles a stalled player.
        const stopWatching = watch(
          () => petSprites.value[side] === source && source.canPlaySkill(state, baseSkillId),
          available => {
            if (!available) animationWait.cancel()
          },
          { flush: 'sync', immediate: true },
        )
        void animationWait.complete.then(stopWatching)
        await source.setState(state, vfx?.buffer as ArrayBuffer | undefined, baseSkillId).catch(animationWait.cancel)
      }

      await hitPromise
      assertExecution(execution)
      if (!playClimaxIntro && !missedEntirely) playSkillSound(baseSkillId, appearance?.sfx)

      if (spriteTransition.value) spriteTransition.value.playingSkill = undefined
      const reactions = planSkillReactions(messages, missedEntirely)
      const strikes = planSkillStrikes(messages, useSkill.data.skill)
      // Only direct hits from this cast contribute; poison, recoil and counters have their own events.
      let firstHit: BattleMessage | undefined
      let totalDamage = 0
      for (const msg of messages) {
        if (
          msg.type === BattleMessageType.Damage &&
          msg.data.source === useSkill.data.skill &&
          msg.data.damageType !== DamageType.Effect &&
          msg.data.damage > 0
        ) {
          firstHit ??= msg
          totalDamage += msg.data.result?.life ? msg.data.result.hpLoss : msg.data.damage
        }
      }
      const startedAt = performance.now()
      for (const msg of messages) {
        const combatEventTypes: BattleMessageType[] = [
          BattleMessageType.SkillMiss,
          BattleMessageType.Damage,
          BattleMessageType.DamageFail,
          BattleMessageType.Heal,
        ]
        if (combatEventTypes.includes(msg.type as BattleMessageType)) {
          const cue = strikes.get(msg)
          if (cue && effectiveMotion.value !== 'reduced') {
            const delay = startedAt + cue.offsetMs - performance.now()
            if (delay > 0) {
              await waitForStrike(delay)
              assertExecution(execution)
            }
          }
          if (msg === firstHit && msg.type === BattleMessageType.Damage && !store.isApplied(msg)) {
            const attacker = store.getPetById(useSkill.data.user)!
            playImpact(
              getTargetSide(msg.data.target),
              totalDamage,
              attacker.maxHp,
              msg.data.isCrit,
              category === Category.Physical,
            )
          }
          await handleCombatEventMessage(msg as CombatEventMessageWithTarget, reactions, cue)
        } else {
          await applyAnimationDelta(msg, execution)
          // Check if the delta contains a transform for the active pet
          if (animationController && msg.data) {
            const activePetId = side === 'left' ? currentPlayer.value?.activePet : opponentPlayer.value?.activePet
            if (activePetId) {
              animationController.checkDeltaForTransform(msg.data as Delta, activePetId)
            }
          }
        }
      }

      await Promise.all([animateCompletePromise, waitForRecoil()])
      assertExecution(execution)
      const nextMovie = source?.nextMovieReady()
      if (nextMovie) {
        await waitForAnimationOperation(nextMovie, execution.signal, switchMovieWaitMs).catch(() => {})
        assertExecution(execution)
      }
    } finally {
      if (runningExecution === execution && source) source.$el.style.zIndex = ''

      // 结束动画追踪（仅在非回放模式下）
      if (trackingInterface && animationId) {
        try {
          await withDeadline(trackingInterface.endAnimation(animationId), 3000).catch(() => {})
        } catch (error) {
          console.warn('Failed to end animation tracking:', error)
        }
      }

      if (runningExecution === execution) spriteTransition.value = null
    }
  }

  async function handleCombatEventMessage(
    message: CombatEventMessageWithTarget,
    skillReactions?: ReadonlySet<BattleMessage>,
    cue?: StrikeCue,
  ) {
    const execution = runningExecution
    assertExecution(execution)
    if (store.isApplied(message)) return
    const targetPetId = message.data.target
    const targetSide = getTargetSide(targetPetId)
    const targetPetSprite = currentPlayer.value?.activePets ? fighters.get(targetPetId) : petSprites.value[targetSide]

    if (!targetPetSprite) {
      await applyAnimationDelta(message, execution)
      return
    }

    const react = skillReactions?.has(message) ?? true
    switch (message.type) {
      case BattleMessageType.SkillMiss:
        if (react) targetPetSprite.setState(ActionState.MISS)
        showMissMessage(targetSide)
        break
      case BattleMessageType.Damage: {
        const damageData = message.data
        if (damageData.damage === 0) {
          if (damageData.currentHp <= 0) break
          if (react) targetPetSprite.setState(ActionState.MISS)
          showAbsorbMessage(targetSide)
        } else {
          const { currentHp, maxHp } = damageData
          const { availableState } = targetPetSprite
          if (damageData.source !== targetPetId && (!skillReactions || damageData.damageType !== DamageType.Effect)) {
            // In doubles the field confirms defeat after survival effects resolve.
            const pendingDefeat = currentHp <= 0 && currentPlayer.value?.activePets
            if (!pendingDefeat && currentHp <= 0 && availableState.includes(ActionState.DEAD)) {
              targetPetSprite.setState(ActionState.DEAD)
            } else if (
              !pendingDefeat &&
              currentHp < maxHp * 0.25 &&
              (react || currentHp + damageData.damage >= maxHp * 0.25) &&
              availableState.includes(ActionState.ABOUT_TO_DIE)
            ) {
              targetPetSprite.setState(ActionState.ABOUT_TO_DIE)
            } else if (react) {
              targetPetSprite.setState(damageData.isCrit ? ActionState.UNDER_ULTRA : ActionState.UNDER_ATK)
            }
          }
          if (cue) playStrikeRecoil(targetPetSprite.$el, targetSide, cue)
          showDamageMessage(
            targetSide,
            damageData.result?.life ? damageData.result.hpLoss : damageData.damage,
            damageData.effectiveness > 1 ? 'up' : damageData.effectiveness < 1 ? 'down' : 'normal',
            damageData.isCrit,
          )
        }
        break
      }
      case BattleMessageType.DamageFail:
        if (message.data.reason === 'target-defeated') break
        if (react) targetPetSprite.setState(ActionState.MISS)
        showAbsorbMessage(targetSide)
        break
      case BattleMessageType.Heal:
        showHealMessage(targetSide, message.data.amount)
        break
      default:
        console.warn(
          'Unhandled message type in handleCombatEventMessage (should not happen with CombatEventMessageWithTarget):',
          message,
        )
    }
    await applyAnimationDelta(message, execution)
  }

  watch(effectiveMotion, () => {
    resetBattleEffects()
    climax.stop()
  })

  const getTargetSide = (targetPetId: string): 'left' | 'right' => {
    const isCurrentPlayerPet = currentPlayer.value?.team?.some(p => p.id === targetPetId)
    return isCurrentPlayerPet ? 'left' : 'right'
  }

  async function initialPetEntryAnimation() {
    const starters = currentPlayer.value?.activePets
      ? media.field.value.map(({ id, side, skin }) => ({
          sprite: fighters.get(id),
          side,
          species: store.getPetById(id)?.speciesID,
          cry: skin?.cry,
        }))
      : (['left', 'right'] as const).map(side => ({
          sprite: petSprites.value[side],
          side,
          species: side === 'left' ? leftActiveSpecies.value?.id : rightActiveSpecies.value?.id,
          cry: activeAppearance(side)?.cry,
        }))
    for (const { sprite } of starters) {
      if (!sprite?.$el) continue
      gsapSet(sprite.$el, { opacity: 0 })
      sprite.activateLoadedSwf()
    }
    await nextTick()
    if (battleDisposed) return
    await Promise.all(
      starters.map(({ sprite, side, species, cry }) => {
        if (!sprite?.$el) return
        const sound = () => playPetSound(species, cry)
        if (side === 'left') return playLeftPresent(sprite, async () => sprite, sound)
        sound()
        return playPetEntrance(sprite, side, 900)
      }),
    )
  }
  const koBannerRef = useTemplateRef<HTMLImageElement>('koBannerRef')
  function mount() {
    if (!battleDisposed) animationController = new AnimationController(store)
  }
  function disconnect() {
    cancelSpriteWaits()
    resetBattleEffects()
    animationController?.onDisconnect()
  }
  onUnmounted(() => {
    battleDisposed = true
    cancelSpriteWaits()
    animationController?.destroy()
    animationController = null
    cleanupBattleAnimations()
    emitter.all.clear()
  })
  return {
    media,
    effectiveMotion,
    animating,
    emitter,
    battleRenderer,
    climaxEffectRef: climax.effect,
    koBannerRef,
    climaxEffectSide: climax.side,
    cancelSpriteWaits,
    resetBattleEffects,
    restorePetContainers,
    playVictorySound,
    prepareVictorySound,
    gsapSet,
    gsapTimeline,
    initialPetEntryAnimation,
    prepareFeedbackArtwork,
    updateBackgroundAspectRatio,
    petSprites,
    bindFighter,
    fighters,
    leftPetRef,
    rightPetRef,
    handleCombatEventMessage,
    switchPetAnimate,
    useSkillAnimate,
    getTargetSide,
    assertExecution,
    applyAnimationDelta,
    mount,
    disconnect,
    get disposed() {
      return battleDisposed
    },
    get controller() {
      return animationController
    },
    get execution() {
      return runningExecution
    },
    set execution(value: AnimationTask | null) {
      runningExecution = value
    },
    set entering(value: boolean) {
      initialEntranceRunning = value
    },
  }
}
export type BattleStage = ReturnType<typeof useBattleStage>
