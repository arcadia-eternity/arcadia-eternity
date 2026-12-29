import { externalBattleMusic } from './battleMusicOwner'
import { inject, computed, ref, nextTick, onMounted, onUnmounted, watch, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import type { BattleStage } from './useBattleStage'
import type { useBattleTimeline } from './useBattleTimeline'
import type { useBattleCommands } from './useBattleCommands'
import { BattleStatus as BattleStatusEnum, type BattleState } from '@arcadia-eternity/const'
import { traceError } from '@/services/diagnostics'
import { useBattlePreparation, withDeadline } from '@/composition/useBattlePreparation'
import { useMusic } from '@/composition/music'
import { useBattleStore } from '@/stores/battle'
import { useBattleReportStore } from '@/stores/battleReport'
import { useGameDataStore } from '@/stores/gameData'
import { useResourceStore } from '@/stores/resource'
export function useBattleStartup({
  props,
  stage,
  timeline,
  battleEntered,
  initAdaptiveScaling,
  setupDisconnectHandlers,
  snapshotSelection,
}: {
  props: {
    readonly replayMode: boolean
    readonly localReportId?: string
    readonly skipLoadingScreen?: boolean
    readonly spectatorMode?: boolean
  }
  stage: BattleStage
  timeline: ReturnType<typeof useBattleTimeline>
  battleEntered: Ref<boolean>
  initAdaptiveScaling: () => void
  setupDisconnectHandlers: () => void
  snapshotSelection: ReturnType<typeof useBattleCommands>['snapshotSelection']
}) {
  const route = useRoute()
  const { setupMessageSubscription } = timeline
  const {
    leftPetRef,
    rightPetRef,
    initialPetEntryAnimation,
    climaxEffectRef,
    koBannerRef,
    updateBackgroundAspectRatio,
    prepareFeedbackArtwork,
    prepareVictorySound,
  } = stage
  const { background, backgroundReady, battleMedia } = stage.media
  const store = useBattleStore()
  const battleReportStore = useBattleReportStore()
  const gameDataStore = useGameDataStore()
  const resourceStore = useResourceStore()
  const music = inject(externalBattleMusic, false) ? undefined : useMusic(false)
  const currentPlayer = computed(() => store.currentPlayer)
  const opponentPlayer = computed(() => store.opponent)
  const petsShown = ref(props.replayMode)
  const startupError = ref<string | null>(null)
  let battleDisposed = false
  let releaseBattleStartWait: (() => void) | undefined
  let releaseBattleStateWait: (() => void) | undefined
  let playerReadySent = false
  const preparation = useBattlePreparation()
  const {
    tasks: loadingTasks,
    error: loadingError,
    ready: isFullyLoaded,
    progress: overallProgress,
    degraded: degradedResources,
  } = preparation
  // The resource handshake can finish before the loading screen's exit animation.
  const loadingFinished = ref(false)
  const battlePresentationReady = computed(
    () => isFullyLoaded.value && (props.skipLoadingScreen || loadingFinished.value),
  )
  const isReplayFullyLoaded = computed(
    () => props.replayMode && isFullyLoaded.value && store.replaySnapshots.length > 0,
  )
  const resourceAttempt = ref(0)
  async function loadReplayData() {
    if (!props.localReportId) throw new Error('缺少本地战报 ID')
    const record = battleReportStore.loadLocalBattleReport(props.localReportId)?.battleRecord
    if (!record) throw new Error('本地战报加载失败，请返回本地战报列表')
    if (battleDisposed) return
    store.initReplayMode(record.battle_messages, record.final_state as BattleState, record.player_a_id)
  }

  const starterGraceMs = 900
  const revealGraceMs = 300
  const preparedStarters = new WeakSet<Promise<void>>()
  async function checkPetSpritesReady(revealedOnly = false): Promise<void> {
    await nextTick()
    const sides = [
      { player: currentPlayer.value, sprite: leftPetRef.value },
      { player: opponentPlayer.value, sprite: rightPetRef.value },
    ]
    for (const { player, sprite } of sides) {
      const activePet = player?.team?.find(pet => pet.id === player.activePet)
      // Hidden opponents are revealed after the player-ready handshake.
      if (activePet && !activePet.isUnknown && !sprite) throw new Error('首发精灵资源尚未初始化')
    }
    const sprites = currentPlayer.value?.activePets ? [...stage.fighters.values()] : sides.map(({ sprite }) => sprite)
    const starters = sprites.flatMap(sprite => {
      if (!sprite || (revealedOnly && preparedStarters.has(sprite.ready))) return []
      preparedStarters.add(sprite.ready)
      return [sprite.ready, sprite.movieReady]
    })
    await waitForMediaGroup(starters)
  }

  // An optional asset can fail while other assets in the group are still loading.
  async function waitForMediaGroup(loads: Promise<unknown>[]) {
    const results = await Promise.allSettled(loads)
    const failure = results.find(result => result.status === 'rejected')
    if (failure) throw failure.reason
  }

  async function waitForTeamMedia() {
    await nextTick()
    const batch = battleMedia.ready
    const failed = await batch
    if (batch === battleMedia.ready && failed) throw new Error('部分队伍资源不可用')
  }

  const initializeBattleResources = async () => {
    loadingFinished.value = false
    // A direct battle-page load shares these downloads with application startup.
    const startupTimeoutMs = 60_000
    resourceAttempt.value++
    await preparation.prepare([
      {
        id: 'resources',
        label: '界面资源',
        required: true,
        timeoutMs: startupTimeoutMs,
        run: () => resourceStore.whenReady(),
      },
      {
        id: 'data',
        label: '游戏数据',
        required: true,
        timeoutMs: startupTimeoutMs,
        run: () => gameDataStore.whenReady(),
      },
      {
        id: 'battle',
        label: '对局数据',
        required: true,
        run: async () => {
          if (props.replayMode) {
            await loadReplayData()
          } else {
            if (!store.battleState && route.query.privateRoom === 'true') {
              await new Promise<void>((resolve, reject) => {
                let settled = false
                const timeout = setTimeout(() => finish(new Error('恢复对局超时，请返回大厅重试')), 10_000)
                const stop = watch(
                  () => store.battleState,
                  state => {
                    if (state) finish()
                  },
                )
                function finish(error?: Error) {
                  if (settled) return
                  settled = true
                  clearTimeout(timeout)
                  stop()
                  releaseBattleStateWait = undefined
                  if (error) reject(error)
                  else resolve()
                }
                releaseBattleStateWait = () => finish()
                if (store.battleState) finish()
              })
            }
            if (!store.battleState) throw new Error('没有可用的对局数据，请返回大厅')
          }
        },
      },
      {
        id: 'media',
        label: '对战媒体',
        required: false,
        timeoutMs: starterGraceMs,
        run: async () => {
          await nextTick()
          void prepareVictorySound().catch(() => {})
          await waitForMediaGroup([
            prepareFeedbackArtwork(),
            koBannerRef.value?.decode() ?? Promise.resolve(),
            climaxEffectRef.value?.whenReady() ?? Promise.resolve(),
            waitForTeamMedia(),
          ])
        },
      },
      {
        id: 'background',
        label: '战斗场景',
        required: false,
        timeoutMs: starterGraceMs,
        run: async () => {
          const attempt = resourceAttempt.value
          await backgroundReady.value
          const source = background.value
          if (!source) throw new Error('没有可用的战斗场景')
          await new Promise<void>((resolve, reject) => {
            const image = new Image()
            image.onload = () => {
              if (!battleDisposed && attempt === resourceAttempt.value && background.value === source)
                updateBackgroundAspectRatio(image.naturalWidth, image.naturalHeight)
              resolve()
            }
            image.onerror = () => reject(new Error('场景图片不可用'))
            image.src = source
          })
        },
      },
      {
        id: 'pets',
        label: '首发精灵',
        required: false,
        timeoutMs: starterGraceMs,
        run: checkPetSpritesReady,
      },
    ])
  }

  // Start the handshake after preparation and, if shown, the loading screen exit.
  async function showStarters() {
    stage.entering = true
    petsShown.value = true
    try {
      await initialPetEntryAnimation()
    } finally {
      stage.entering = false
    }
  }
  let startupRunning = false
  async function enterBattle() {
    if (startupRunning || battleEntered.value) return
    startupRunning = true
    startupError.value = null
    try {
      if (!timeline.attached) {
        setupMessageSubscription()
        setupDisconnectHandlers()
      }
      // The other client may still be preparing its starting sprites.
      const handshakeTimeoutMs = 15 * 60_000
      const isPlayer = store.battleState?.players.some(player => player.id === store.playerId)
      // A local AI match starts attacking as soon as ready() is sent. Both
      // starters are known up front so finish their entrances before that call.
      const autoSpectator = props.spectatorMode && store.battleSource === 'local'
      if (autoSpectator && !playerReadySent) {
        await withDeadline(checkPetSpritesReady(), 8000).catch(() => {})
        if (battleDisposed) return
        await showStarters()
        if (battleDisposed) return
      }
      if (isPlayer && !playerReadySent) {
        await withDeadline(store.ready(), handshakeTimeoutMs, '对战连接超时')
        if (battleDisposed) return
        playerReadySent = true
      }
      // The handshake can reveal the opposing starter or open team selection.
      const started = () =>
        store.battleState?.status !== BattleStatusEnum.Unstarted ||
        store.teamSelectionActive ||
        !!snapshotSelection.value?.enabled
      if (!started()) {
        const startWait = new Promise<void>(resolve => {
          const stop = watch(started, value => {
            if (value) finish()
          })
          const finish = () => {
            stop()
            resolve()
          }
          releaseBattleStartWait?.()
          releaseBattleStartWait = finish
        })
        await withDeadline(startWait, handshakeTimeoutMs, '对战连接超时')
      }
      if (battleDisposed) return
      // A revealed starter may still be loading; enter with whatever has arrived.
      await withDeadline(checkPetSpritesReady(true), revealGraceMs).catch(() => {})
      if (battleDisposed) return
      if (!autoSpectator) await showStarters()
      battleEntered.value = true
    } catch (cause) {
      if (!battleDisposed) {
        traceError('battle-start', cause)
        startupError.value = cause instanceof Error ? cause.message : '对战连接失败'
      }
    } finally {
      startupRunning = false
    }
  }

  const retryReplayLoading = async () => {
    await initializeBattleResources()
  }

  onMounted(async () => {
    // 初始化自适应缩放
    await nextTick() // 确保DOM已渲染
    if (battleDisposed) return
    initAdaptiveScaling()
    stage.mount()

    // 开始加载所有资源
    await initializeBattleResources()
  })

  // Preparation can succeed on a retry. Start the controller exactly once.
  watch(
    isFullyLoaded,
    ready => {
      if (!ready || battleDisposed || !stage.controller) return
      stage.controller.start()
      if (props.replayMode) setupMessageSubscription()
    },
    { once: true },
  )

  watch(battlePresentationReady, presented => {
    if (!presented || battleDisposed) return
    music?.startMusic()
    if (!props.replayMode) void enterBattle()
  })
  onUnmounted(() => {
    battleDisposed = true
    releaseBattleStateWait?.()
    preparation.cancel()
    releaseBattleStartWait?.()
    music?.stopMusic()
  })
  return {
    isFullyLoaded,
    loadingTasks,
    loadingError,
    overallProgress,
    degradedResources,
    loadingFinished,
    battlePresentationReady,
    isReplayFullyLoaded,
    resourceAttempt,
    petsShown,
    startupError,
    enterBattle,
    retryReplayLoading,
  }
}
