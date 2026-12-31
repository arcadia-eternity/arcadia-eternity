import { traceEvent } from '@/services/diagnostics'
import { skillDirectorKey, type SpriteAnimationEvent, waitForSkillAnimation } from '@/composition/skillAnimationWait'
import { usePreferredReducedMotion } from '@vueuse/core'
import { selectedSkin } from '@/services/skins'
import PetSprite from '@/components/battle/PetSprite.vue'
import { useClimaxIntro } from './useClimaxIntro'
import { useSound } from '@/composition/sound'
import { useBattleAnimations } from '@/composition/useBattleAnimations'
import { waitForAnimationOperation } from '@/composition/animationTask'
import { playTransformation } from './playTransformation'
import {
  planPetTransformations,
  planSkillReactions,
  planSkillStrikes,
  type StrikeCue,
} from '@/composition/animationMessageBatch'
import { AnimationController, type AnimationTask } from '@/composition/animationController'
import { useBattleStore } from '@/stores/battle'
import { previewSwitchIn } from '@/utils/battleStateDelta'
import { useBattleViewStore } from '@/stores/battleView'
import { useGameDataStore } from '@/stores/gameData'
import { useGameSettingStore } from '@/stores/gameSetting'
import { mergeAppearance, resolveSkillVfxUrl, resolveSpeciesSpriteAsset } from '@/utils/resourceResolver'
import gsap from 'gsap'
import mitt from 'mitt'
import { ActionState } from 'seer2-pet-animator/core'
import { peekMediaBytes, warmMedia } from '@/services/mediaLoader'
import { withDeadline } from '@/composition/useBattlePreparation'
import { useBattleMedia } from './useBattleMedia'
import { Z_INDEX } from '@/constants/zIndex'
import {
  computed,
  inject,
  nextTick,
  onUnmounted,
  ref,
  shallowReactive,
  unref,
  useTemplateRef,
  watch,
  type Ref,
} from 'vue'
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
export function useBattleStage(props: {
  readonly replayMode: boolean
  readonly sceneBackground?: string
  readonly fastPlayback?: boolean
}) {
  const directSkill = inject(skillDirectorKey, undefined)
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
    showHealMessage,
    showUseSkillMessage,
    playImageSkill,
    playTimedSkill,
    waitForStrike,
    playStrikeRecoil,
    waitForRecoil,
    updateBackgroundAspectRatio,
    reset: resetBattleEffects,
    cleanup: cleanupBattleAnimations,
    prepareFeedbackArtwork,
  } = useBattleAnimations(
    battleViewRef as Ref<HTMLElement | null>,
    store,
    currentPlayer,
    opponentPlayer,
    battleViewScale,
    backgroundContainerRef as Ref<HTMLElement | null>,
    () => animationController?.gsapManager,
    effectiveMotion,
    battleCameraRef as Ref<HTMLElement | null>,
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

  const switchMovieWaitMs = 350
  const transformMovieWaitMs = 1200
  const presentTimeoutMs = 5000
  // Covers the message hop to the player and its next 24 fps frame.
  const presentRevealDelayMs = 150
  // A pet with its own entrance (个性出场) plays it in place; otherwise it slides in from offscreen.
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
    const animationDuration = 1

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
              trackingInterface.startAnimation(toPetId, animationDuration * 1000 * 2, ownerId),
              execution.signal,
              3000,
            ) // 切换动画预期时长
        } catch (error) {
          if (!execution.signal.aborted) console.warn('Failed to start switch animation tracking:', error)
        }
      }

      assertExecution(execution)
      if (!doubles && battleRenderer.value !== 'image')
        spriteTransition.value = { side, nextPresentation: switchPresentation(petSwitchMessage) }
      await animatePetTransition(oldPetSprite, offScreenX, 0, animationDuration, 'power2.in')

      await applyAnimationDelta(petSwitchMessage, execution)
      spriteTransition.value = null
      await nextTick()
      assertExecution(execution)

      const newPetSprite = doubles ? fighters.get(toPetId) : petSprites.value[side]
      if (!newPetSprite || !newPetSprite.$el) {
        console.warn(`New PetSprite on side ${side} not found after state update for pet ${toPetId}`)
        return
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
      const newPetInfo = store.getPetById(toPetId)
      if (newPetInfo) {
        playPetSound(
          newPetInfo.speciesID,
          selectedSkin(newPetInfo.speciesID, newPetInfo.skinId, newPetInfo.originalSpeciesID)?.cry,
        )
      }
      await playPetEntrance(newPetSprite, side, offScreenX, execution.signal)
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

  function visibleSprite(id: petId) {
    const side = getTargetSide(id)
    const player = side === 'left' ? currentPlayer.value : opponentPlayer.value
    if (player?.activePets) return player.activePets.some(entry => entry.id === id) ? fighters.get(id) : undefined
    return player?.activePet === id ? petSprites.value[side] : undefined
  }

  async function revealForm(sprite: Sprite, release: () => void, execution: AnimationTask) {
    assertExecution(execution)
    // Reduced motion has no light to cover a loading portrait. Spend the
    // loading budget on the still-moving outgoing form, before changing props.
    const next = sprite.nextMovieReady()
    if (next) await waitForAnimationOperation(next, execution.signal, transformMovieWaitMs).catch(() => {})
    assertExecution(execution)
    release()
    await nextTick()
    assertExecution(execution)
    // A failed standby can still be retried by the normal player.
    await waitForAnimationOperation(
      Promise.all([sprite.movieReady, sprite.ready]),
      execution.signal,
      switchMovieWaitMs,
    ).catch(() => {})
    assertExecution(execution)
    sprite.activateLoadedSwf()
    await nextTick()
    assertExecution(execution)
  }

  // Look through the whole cast first. An AfterTransform effect (such as a
  // heal) can already carry the species change before TRANSFORM is emitted.
  async function withTransformations(messages: BattleMessage[], perform: () => Promise<void>) {
    const forms = planPetTransformations(messages)
    if (!forms.size) return perform()
    const execution = runningExecution
    assertExecution(execution)
    const pending: Array<{ id: petId; sprite: Sprite; release: () => void }> = []
    const releaseAll = () => {
      for (const { id, sprite, release } of pending.splice(0)) {
        // A skip should reveal the result immediately. Keep the moving sprite
        // behind the result until its replacement is ready, without blocking it.
        const finishing =
          execution.signal.aborted && store.isBattleEnd && store.getPetById(id)?.speciesID === forms.get(id)
        const next = finishing && sprite.nextMovieReady()
        if (next) void withDeadline(next, transformMovieWaitMs).then(release, release)
        else release()
      }
    }
    execution.signal.addEventListener('abort', releaseAll, { once: true })
    try {
      for (const [id, to] of forms) {
        const pet = store.getPetById(id)
        const sprite = visibleSprite(id)
        const species = gameDataStore.getSpecies(to)
        if (!sprite || !pet || pet.isUnknown || !species || pet.speciesID === to) continue
        const skin = selectedSkin(to, pet.skinId, pet.originalSpeciesID ?? pet.speciesID)
        const asset = mergeAppearance(resolveSpeciesSpriteAsset(species), skin)
        const portrait =
          asset.battle?.renderer === 'image' ? asset.battle.source : (asset.battle?.fallback ?? asset.portrait)
        if (portrait) void warmMedia(portrait, { kind: 'image', signal: execution.signal }).catch(() => {})
        pending.push({ id, sprite, release: sprite.prepareTransformation(asset) })
      }
      await perform()
      await nextTick()
      assertExecution(execution)
      await Promise.all(
        pending.map(({ id, sprite, release }) => {
          if (visibleSprite(id) !== sprite || store.getPetById(id)?.speciesID !== forms.get(id)) return
          animationController?.stateMachine.markTransform(id)
          return playTransformation(
            sprite.$el,
            getTargetSide(id),
            effectiveMotion.value,
            !!props.fastPlayback,
            playTimedSkill,
            () => revealForm(sprite, release, execution),
          )
        }),
      )
    } finally {
      execution.signal.removeEventListener('abort', releaseAll)
      releaseAll()
    }
  }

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

    // The movie owns its hit frame. Fast playback uses a shorter, timed cue
    // for the whole skill rather than cutting off a movie already in progress.
    const fast = !!props.fastPlayback
    const target = petSprites.value[side === 'left' ? 'right' : 'left']
    const action =
      source && target && effectiveMotion.value !== 'reduced'
        ? directSkill?.({
            skill: baseSkillId,
            side,
            actor: source.$el,
            target: target.$el,
            missed: missedEntirely,
            messages,
          })
        : undefined
    const useImageEffect = !!action || fast || !source || !source.canPlaySkill(state, baseSkillId)

    if (useImageEffect && !action && !fast && battleRenderer.value !== 'image') {
      traceEvent('skill-fallback', {
        side,
        reason: source?.movieStatus === 'ready' ? 'missing-action' : (source?.movieStatus ?? 'no-sprite'),
      })
    }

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
        if (!execution.signal.aborted) console.warn('Failed to start animation tracking:', error)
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
      if (!action && spriteTransition.value)
        spriteTransition.value.playingSkill = { id: baseSkillId, movie: !useImageEffect }
      const animationWait = action
        ? playTimedSkill(fast, action)
        : useImageEffect
          ? playImageSkill(side, category, fast)
          : waitForSkillAnimation(
              emitter,
              side,
              state,
              currentPlayer.value?.activePets ? useSkill.data.user : undefined,
            )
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
          await handleCombatEventMessage(msg as CombatEventMessageWithTarget, reactions, cue)
        } else {
          await applyAnimationDelta(msg, execution)
        }
      }

      await Promise.all([animateCompletePromise, waitForRecoil()])
      assertExecution(execution)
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
            cue ? (cue.finisher ? 'finisher' : 'strike') : react ? 'normal' : 'none',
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
    const battleViewWidth = 1600 // 固定的战斗视图宽度
    const sides = [
      ['left', -battleViewWidth / 2 - 100, leftActiveSpecies.value?.id],
      ['right', battleViewWidth / 2 + 100, rightActiveSpecies.value?.id],
    ] as const
    const sprites = sides.map(([side]) => petSprites.value[side]).filter(sprite => sprite?.$el)
    for (const sprite of sprites) gsapSet(sprite.$el, { opacity: 0 })
    if (battleDisposed) return
    for (const sprite of sprites) sprite.activateLoadedSwf()
    await nextTick()
    if (battleDisposed) return
    await Promise.all(
      sides.map(([side, offScreenX, species]) => {
        const sprite = petSprites.value[side]
        if (!sprite?.$el) return
        playPetSound(species, activeAppearance(side)?.cry)
        return playPetEntrance(sprite, side, offScreenX)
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
    withTransformations,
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
