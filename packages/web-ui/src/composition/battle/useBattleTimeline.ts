import { onBeforeUnmount, computed, type Ref } from 'vue'
import { PanelState } from './useBattleCommands'
import type { BattleStage, CombatEventMessageWithTarget } from './useBattleStage'
import { BattleMessageType, Category, type BattleMessage, type PetSwitchMessage } from '@arcadia-eternity/const'
import { collectSkillMessages, planAnimationMessages } from '@/composition/animationMessageBatch'
import { waitForAnimationOperation } from '@/composition/animationTask'
import { useBattleStore } from '@/stores/battle'
import { useGameDataStore } from '@/stores/gameData'
import { catchError, concatMap, defer, finalize, from, mergeMap, of, startWith, switchMap } from 'rxjs'
export function useBattleTimeline(
  stage: BattleStage,
  props: { readonly replayMode: boolean },
  panelState: Ref<PanelState>,
) {
  const store = useBattleStore()
  const gameDataStore = useGameDataStore()
  const currentPlayer = computed(() => store.currentPlayer)
  const {
    animating,
    getTargetSide,
    cancelSpriteWaits,
    resetBattleEffects,
    restorePetContainers,
    applyAnimationDelta,
    handleCombatEventMessage,
    switchPetAnimate,
    withTransformations,
    useSkillAnimate,
  } = stage
  const assertExecution: BattleStage['assertExecution'] = stage.assertExecution
  const { spriteTransition } = stage.media
  let detachBattlePage: (() => void) | undefined
  let messageSubscription: { unsubscribe: () => void } | null = null
  type MessageAnimationTask = (() => Promise<void>) & { messages?: BattleMessage[]; isCurrent?: () => boolean }
  const animationQueue = store.animateQueue
  // Subscribe to animation queue - tracks animation state via controller when available
  const animatesubscribe = animationQueue
    .pipe(
      concatMap(task =>
        defer(() => {
          if (stage.disposed || !stage.controller) return of(null)
          const controller = stage.controller
          const execute = (): ReturnType<typeof of> | ReturnType<typeof from> =>
            from(controller.waitUntilReady()).pipe(
              concatMap(ready => {
                if (!ready || stage.disposed || (task as MessageAnimationTask).isCurrent?.() === false) return of(null)
                const firstMessage = (task as MessageAnimationTask).messages?.[0]
                const skill = firstMessage?.type === BattleMessageType.SkillUse ? firstMessage : undefined
                const switchMessage = firstMessage?.type === BattleMessageType.PetSwitch ? firstMessage : undefined
                const transform =
                  firstMessage?.type === BattleMessageType.Transform ||
                  firstMessage?.type === BattleMessageType.TransformEnd
                    ? firstMessage
                    : undefined
                const petId =
                  skill?.data.user ??
                  switchMessage?.data.toPet ??
                  (transform?.data.targetType === 'pet' ? transform.data.target : undefined)
                const category = skill ? gameDataStore.getSkill(skill.data.baseSkill)?.category : undefined
                const execution = controller.beginAnimation({
                  messageType: firstMessage?.type ?? BattleMessageType.TurnAction,
                  side: switchMessage
                    ? getTargetSide(switchMessage.data.fromPet)
                    : petId
                      ? getTargetSide(petId)
                      : 'left',
                  petId,
                  skillId: skill?.data.skill,
                  sequenceId: firstMessage?.sequenceId ?? store.lastProcessedSequenceId,
                  expectedDuration: skill ? (category === Category.Climax ? 20000 : 5000) : 10000,
                })
                if (!execution) return execute()
                stage.execution = execution
                animating.value = true
                execution.signal.addEventListener(
                  'abort',
                  () => {
                    if (stage.execution !== execution) return
                    cancelSpriteWaits()
                    resetBattleEffects()
                    restorePetContainers()
                    spriteTransition.value = null
                  },
                  { once: true },
                )
                controller.onAnimationPlaying(execution)
                return from(waitForAnimationOperation(Promise.resolve().then(task), execution.signal, 60000)).pipe(
                  catchError(async err => {
                    // A seek may move backwards. Never reapply the old task over the new snapshot.
                    if ((task as MessageAnimationTask).isCurrent?.() === false) return null
                    if (!(err instanceof DOMException && err.name === 'AbortError')) {
                      console.error('动画执行失败:', err)
                      if (controller.isTaskCurrent(execution)) controller.healthMonitor.forceRecovery()
                    }
                    // Connection recovery owns its snapshot. For local animation failures,
                    // finish remaining message deltas without replaying effects before advancing the queue.
                    if (stage.disposed || !controller.stateMachine.canAcceptNewTask) return null
                    const recovery = controller.beginAnimation({
                      messageType: BattleMessageType.TurnAction,
                      side: 'left',
                      sequenceId: store.lastProcessedSequenceId,
                      expectedDuration: 10000,
                    })
                    if (!recovery) return null
                    try {
                      const messages = (task as MessageAnimationTask).messages ?? []
                      await waitForAnimationOperation(
                        (async () => {
                          for (const message of messages) await applyAnimationDelta(message, recovery)
                        })(),
                        recovery.signal,
                        15000,
                      )
                    } catch (error) {
                      if (controller.isTaskCurrent(recovery))
                        controller.stateMachine.markStuck('animation-delta-recovery-failed')
                      console.warn('动画状态同步失败:', error)
                    } finally {
                      controller.onAnimationComplete(recovery)
                      controller.onAnimationCleanupDone(recovery)
                    }
                    return null
                  }),
                  finalize(() => {
                    if (stage.execution === execution) {
                      restorePetContainers()
                      spriteTransition.value = null
                      stage.execution = null
                      animating.value = false
                    }
                    controller.onAnimationComplete(execution)
                    controller.onAnimationCleanupDone(execution)
                  }),
                )
              }),
            )
          return execute()
        }),
      ),
    )
    .subscribe()
  // 设置消息订阅
  const setupMessageSubscription = () => {
    if (messageSubscription || stage.disposed) return
    const createTasks = () =>
      store._messageSubject.pipe(
        concatMap(msg => {
          if (msg.type === BattleMessageType.SkillUse) {
            return collectSkillMessages(store._messageSubject, msg).pipe(
              mergeMap(({ messages, missedEntirely }) => {
                const task = async () => {
                  const execution = stage.execution
                  assertExecution(execution)
                  const batch = planAnimationMessages(messages, store.lastProcessedSequenceId)
                  if (!batch.pending.length) return
                  // A snapshot inside a skill group covers only its prefix.
                  if (!batch.animate || stage.controller?.stateMachine.shouldSkipAnimation) {
                    for (const m of batch.pending) {
                      await applyAnimationDelta(m, execution)
                    }
                  } else {
                    await withTransformations(messages, () => useSkillAnimate(messages, missedEntirely))
                  }
                  assertExecution(execution)
                }
                return of(Object.assign(task, { messages }))
              }),
            )
          }
          const task = async () => {
            const execution = stage.execution
            assertExecution(execution)
            if (store.isApplied(msg)) return
            try {
              // Skip animation if state machine is catching up or recovering
              const shouldSkip = stage.controller?.stateMachine.shouldSkipAnimation ?? false

              if (
                !shouldSkip &&
                (msg.type === BattleMessageType.Transform || msg.type === BattleMessageType.TransformEnd)
              ) {
                await withTransformations([msg], () => applyAnimationDelta(msg, execution))
              } else if (msg.type === BattleMessageType.PetSwitch) {
                if (shouldSkip) {
                  // Apply state delta directly without animation
                  await applyAnimationDelta(msg, execution)
                } else {
                  // 对于 PetSwitch，状态更新由 switchPetAnimate 内部精确控制时机
                  await switchPetAnimate(msg.data.toPet, getTargetSide(msg.data.fromPet), msg as PetSwitchMessage)
                }
              } else {
                const combatEventTypes: BattleMessageType[] = [
                  BattleMessageType.SkillMiss,
                  BattleMessageType.Damage,
                  BattleMessageType.DamageFail,
                  BattleMessageType.Heal,
                ]

                if (combatEventTypes.includes(msg.type as BattleMessageType)) {
                  if (!shouldSkip) {
                    await handleCombatEventMessage(msg as CombatEventMessageWithTarget)
                  } else {
                    await applyAnimationDelta(msg, execution)
                  }
                } else {
                  // 处理其他非战斗事件相关的消息 (PetSwitch 已在上面单独处理)
                  switch (msg.type) {
                    case BattleMessageType.TurnAction:
                      // A doubles turn contains multiple prompts. The command dock follows the acting pet.
                      if (!props.replayMode && !currentPlayer.value?.activePets) panelState.value = PanelState.SKILLS
                      break
                    case BattleMessageType.ForcedSwitch:
                      // 确保 msg.data 和 msg.data.player 存在
                      if (
                        msg.data &&
                        'player' in msg.data &&
                        Array.isArray(msg.data.player) &&
                        !msg.data.player.some(p => p === currentPlayer.value?.id)
                      )
                        break
                      if (!props.replayMode) panelState.value = PanelState.PETS
                      break
                    case BattleMessageType.FaintSwitch:
                      // 确保 msg.data 和 msg.data.player 存在
                      if (msg.data && 'player' in msg.data && !(msg.data.player === currentPlayer.value?.id)) break
                      if (!props.replayMode) panelState.value = PanelState.PETS
                      break
                    // PetSwitch 类型的消息已在外部 if 条件中处理
                    default:
                      // 其他消息类型，如果它们不直接触发战斗动画或UI，则仅应用状态
                      break
                  }
                  await applyAnimationDelta(msg, execution)
                }
              }
            } catch (error) {
              if (!execution.signal.aborted) console.error('Error executing message task for:', msg.type, error)
              throw error
            }
          }
          return of(Object.assign(task, { messages: [msg] }))
        }),
      )
    // A new baseline can cover an unfinished skill. Reconnect the grouping subscription
    // before the session delivers the buffered suffix from that baseline.
    let generation = 0
    messageSubscription = store._snapshotApplied
      .pipe(
        startWith(undefined),
        switchMap(() => {
          generation++
          if (generation > 1) stage.controller?.onSnapshotApplied()
          return createTasks()
        }),
      )
      .subscribe(task => {
        const owner = generation
        animationQueue.next(Object.assign(task, { isCurrent: () => generation === owner }))
      })
    detachBattlePage = store.attachBattlePage()
  }
  onBeforeUnmount(() => {
    detachBattlePage?.()
    messageSubscription?.unsubscribe()
    animatesubscribe.unsubscribe()
  })
  return {
    setupMessageSubscription,
    get attached() {
      return !!messageSubscription
    },
  }
}
