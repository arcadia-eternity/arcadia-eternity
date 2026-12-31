<script setup lang="ts">
import DebugExport from '@/components/DebugExport.vue'
import { useDiagnosticSection } from '@/services/diagnostics'

import '@/assets/battle-theme.css'
import '@/assets/battle-portrait.css'
import BattleCommandDock, { type CommandTab } from '@/components/battle/BattleCommandDock.vue'
import { returnToPreviewSetup } from '@/router/authorPreview'
import BattleLoading from '@/components/battle/BattleLoading.vue'
import BattleLogDetail from '@/components/battle/BattleLogDetail.vue'
import DoublesStatus from '@/components/battle/DoublesStatus.vue'
import BattleStatus from '@/components/battle/BattleStatus.vue'
import TrainingPanel from '@/components/battle/TrainingPanel.vue'
import TeamSelectionPanel from '@/components/battle/TeamSelectionPanel.vue'
import Mark from '@/components/battle/Mark.vue'
import PetButton from '@/components/battle/PetButton.vue'

import PetSprite from '@/components/battle/PetSprite.vue'
import ClimaxEffectAnimation from '@/components/ClimaxEffectAnimation.vue'
import SimpleBattleTimer from '@/components/SimpleBattleTimer.vue'
import BattleReplayDock from '@/components/battle/BattleReplayDock.vue'
import BattleResult from '@/components/battle/BattleResult.vue'
import { useBattleConnection } from '@/composition/battle/useBattleConnection'
import { useBattleViewport } from '@/composition/battle/useBattleViewport'
import { useBattleCommands, PanelState } from '@/composition/battle/useBattleCommands'
import { useBattleStage } from '@/composition/battle/useBattleStage'
import { useBattleTimeline } from '@/composition/battle/useBattleTimeline'
import { useBattleStartup } from '@/composition/battle/useBattleStartup'
import { useBattleFinish } from '@/composition/battle/useBattleFinish'
import { BattlePhase } from '@arcadia-eternity/const'
import { computed, provide, ref, useTemplateRef } from 'vue'
import i18next from 'i18next'
import koImage from '@/assets/images/battle-ko.svg'
import { Z_INDEX_CLASS } from '@/constants/zIndex'
import { useBattleStore } from '@/stores/battle'
import { usePrivateRoomStore } from '@/stores/privateRoom'
import { useBattleViewStore } from '@/stores/battleView'
import { logMessagesKey } from '@/symbol/battlelog'
import { battleTooltipPortalKey, battleTooltipsDisabledKey } from '@/symbol/battleTooltip'
import { Warning } from '@element-plus/icons-vue'
import { useRoute, useRouter } from 'vue-router'

// Props 定义
interface Props {
  hideSkins?: boolean
  bossSegments?: number
  alliedPet?: string
  replayMode?: boolean
  localReportId?: string
  enableDeveloperMode?: boolean
  commandTabs?: readonly CommandTab[]
  skipKnockout?: () => boolean
  sceneBackground?: string
  skipLoadingScreen?: boolean
  spectatorMode?: boolean
  fastPlayback?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  replayMode: false,
  localReportId: undefined,
  enableDeveloperMode: false,
  spectatorMode: false,
})

const route = useRoute()
const router = useRouter()
const previewEndpoint = computed(() =>
  typeof route.query.authorPreview === 'string' ? route.query.authorPreview : undefined,
)
const store = useBattleStore()
const isLocalBattle = computed(() => store.battleSource === 'local')
const battleViewStore = useBattleViewStore()

const battleContainerRef = useTemplateRef<HTMLElement>('battleContainerRef')
const {
  isFullscreen,
  exitFullscreen,
  toggleFullscreen,
  portrait,
  uiScale,
  shellStyle,
  fullscreenSupported,
  initAdaptiveScaling,
} = useBattleViewport(battleContainerRef)

// 回放模式相关
const isReplayMode = computed(() => props.replayMode)

const isSpectatorMode = computed(() => props.spectatorMode || route.query.spectate === 'true')
const stage = useBattleStage(props)
provide(logMessagesKey, store.log)
const { effectiveMotion, animating, emitter, battleRenderer, climaxEffectSide, cancelSpriteWaits, resetBattleEffects } =
  stage
const {
  background,
  field,
  leftPlayerPets,
  rightPlayerPets,
  leftPetSpriteAsset,
  rightPetSpriteAsset,
  leftSkin,
  rightSkin,
  spriteTransition,
} = stage.media
const { showBattleEndUI, showKoBanner } = useBattleFinish(stage, isReplayMode, () => props.skipKnockout?.() ?? false)
defineExpose({ showBattleEndUI })
const {
  opponentDisconnected,
  selfDisconnected,
  reconnecting,
  disconnectGraceTime,
  setupDisconnectHandlers,
  synchronizationFailed,
  retrySynchronization,
} = useBattleConnection({
  spectator: isSpectatorMode,
  replay: isReplayMode,
  controller: () => stage.controller,
  disconnect: stage.disconnect,
  restore: stage.restorePetContainers,
})

// 等待对手响应状态 - 使用store中的waitingForResponse
const isWaitingForOpponent = computed(() => store.waitingForResponse)
const battleEntered = ref(props.replayMode)
const {
  availableSkills,
  actingPet,
  replacing,
  battleActionsReady,
  canSurrender,
  currentPlayerTeam,
  currentTeamSelection,
  customConfirmMessage,
  customConfirmTitle,
  getSkillModifierInfo,
  getTypeEffectiveness,
  handleCustomConfirm,
  handleEscape,
  handlePetSelect,
  handleSkillClick,
  isPetSelectable,
  isSkillAvailable,
  onTeamSelectionChange,
  onTeamSelectionConfirm,
  onTeamSelectionTimeout,
  opponentSelectionProgress,
  opponentTeamSelection,
  panelState,
  plan,
  showCustomConfirm,
  showTeamSelectionPanel,
  snapshotSelection,
  teamSelectionConfig,
  waitAction,
  registeredActions,
  submitRegistered,
} = useBattleCommands({
  animating,
  battleEntered,
  isReplayMode,
  isSpectatorMode,
  selfDisconnected,
})
const hudSegments = computed(() => (portrait.value ? undefined : props.bossSegments))
provide(battleTooltipPortalKey, { container: battleContainerRef, scale: uiScale })

const isTrainingMode = computed(
  () => props.enableDeveloperMode && !props.replayMode && !props.localReportId && !!store.trainingSystem,
)

// 训练面板状态
const isTrainingPanelOpen = ref(false)

// 战斗数据计算属性
const currentPlayer = computed(() => store.currentPlayer)
const opponentPlayer = computed(() => store.opponent)
const globalMarks = computed(() => store.battleState?.marks ?? [])
const alliedIds = computed(
  () =>
    currentPlayer.value?.activePets?.map(entry => entry.id) ??
    (currentPlayer.value ? [currentPlayer.value.activePet] : []),
)
const opposingIds = computed(
  () =>
    opponentPlayer.value?.activePets?.map(entry => entry.id) ??
    (opponentPlayer.value ? [opponentPlayer.value.activePet] : []),
)
const currentTurn = computed(() => store.battleState?.currentTurn ?? 0)
const hudTurn = computed(() => {
  // The engine increments currentTurn at execution, after both players have chosen.
  if (!isReplayMode.value && store.battleState?.currentPhase === BattlePhase.SelectionPhase)
    return currentTurn.value + 1
  return Math.max(1, currentTurn.value)
})

const timeline = useBattleTimeline(stage, props, panelState)
const {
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
} = useBattleStartup({
  props,
  stage,
  timeline,
  battleEntered,
  initAdaptiveScaling,
  setupDisconnectHandlers,
  snapshotSelection,
})
useDiagnosticSection('battle', () => ({
  source: store.battleSource,
  spectator: isSpectatorMode.value,
  turn: currentTurn.value,
  phase: store.battleState?.currentPhase,
  status: store.battleState?.status,
  sequence: store.lastProcessedSequenceId,
  waiting: isWaitingForOpponent.value,
  actions: store.availableActions.length,
  animating: animating.value,
  reconnecting: reconnecting.value,
  renderer: battleRenderer.value,
  leftMovie: stage.leftPetRef.value?.movieStatus,
  rightMovie: stage.rightPetRef.value?.movieStatus,
  motion: effectiveMotion.value,
  loading: overallProgress.value,
  degraded: degradedResources.value.length,
  tasks: loadingTasks.value
    .filter(task => task.state !== 'ready')
    .map(task => task.id + '=' + task.state)
    .join(' '),
  error: !!(loadingError.value || startupError.value || store.errorMessage),
}))
provide(
  battleTooltipsDisabledKey,
  computed(
    () =>
      !battlePresentationReady.value ||
      showBattleEndUI.value ||
      (showTeamSelectionPanel.value && !isSpectatorMode.value) ||
      showCustomConfirm.value ||
      battleViewStore.showLogDetail,
  ),
)

function resetReplayAnimation() {
  cancelSpriteWaits()
  resetBattleEffects()
}

const goBackFromReplay = async () => {
  store.exitReplayMode()

  // 先退出全屏再跳转路由
  if (isFullscreen.value) {
    await exitFullscreen()
  }

  router.push('/local-battle-reports')
}

// 战斗结束后的导航函数 - 先退出全屏再跳转
const navigateToMatchmaking = async () => {
  if (isFullscreen.value) {
    await exitFullscreen()
  }
  if (import.meta.env.VITE_STATIC_MODE !== '1' && route.query.matchmaking === 'true')
    await usePrivateRoomStore().leaveRoom()
  if (previewEndpoint.value) {
    await returnToPreviewSetup(router, previewEndpoint.value)
    return
  }
  if (isLocalBattle.value && currentPlayer.value?.activePets) {
    await router.push({ path: '/local-battle', query: { autoStart: '1' } })
    return
  }
  router.push(isLocalBattle.value ? '/local-battle' : { name: 'Lobby' })
}

const navigateToHome = async () => {
  if (isFullscreen.value) {
    await exitFullscreen()
  }
  if (import.meta.env.VITE_STATIC_MODE !== '1' && route.query.matchmaking === 'true') {
    await usePrivateRoomStore()
      .leaveRoom()
      .catch(() => undefined)
  }
  if (previewEndpoint.value) {
    if (window.arcadiaAuthorPreview) window.arcadiaAuthorPreview.returnToEditor()
    else await returnToPreviewSetup(router, previewEndpoint.value)
    return
  }
  router.push(isLocalBattle.value ? '/local-battle' : '/')
}
</script>

<template>
  <div ref="battleContainerRef" class="battle-viewport">
    <div data-testid="battle-actions-ready" :data-ready="battleActionsReady ? 'true' : 'false'" class="sr-only">
      {{ battleActionsReady ? 'ready' : 'pending' }}
    </div>
    <div ref="battleCameraRef" class="battle-camera">
      <div
        class="battle-shell"
        :data-motion="effectiveMotion"
        :style="shellStyle"
        :class="{ 'battle-portrait': portrait }"
      >
        <BattleLoading
          v-if="!battlePresentationReady && (!skipLoadingScreen || loadingError)"
          :left="currentPlayer"
          :right="opponentPlayer"
          :tasks="loadingTasks"
          :progress="overallProgress"
          :error="loadingError"
          :replay="isReplayMode"
          :motion="effectiveMotion"
          @retry="retryReplayLoading"
          @exit="isReplayMode ? goBackFromReplay() : navigateToHome()"
          @finished="loadingFinished = true"
        />

        <!-- 自定义确认对话框（覆盖整个战斗容器） -->
        <Transition name="fade">
          <div
            v-if="showCustomConfirm"
            class="absolute inset-0 bg-black/80 flex items-center justify-center"
            :class="Z_INDEX_CLASS.CUSTOM_CONFIRM_DIALOG"
          >
            <div
              class="bg-gradient-to-br from-[#2a2a4a] to-[#1a1a2e] p-8 rounded-2xl shadow-[0_0_30px_rgba(255,165,0,0.4)] text-center max-w-md mx-4"
            >
              <!-- 警告图标 -->
              <div class="mb-6">
                <el-icon class="text-orange-400 text-6xl" :size="64">
                  <Warning />
                </el-icon>
              </div>

              <!-- 对话框标题 -->
              <h2 class="text-3xl mb-4 text-white [text-shadow:_0_0_20px_#fff] font-bold">
                {{ customConfirmTitle }}
              </h2>

              <!-- 对话框内容 -->
              <p class="text-gray-300 text-lg leading-relaxed mb-8">
                {{ customConfirmMessage }}
              </p>

              <!-- 对话框按钮 -->
              <div class="flex gap-4 justify-center">
                <button
                  @click="handleCustomConfirm(false)"
                  class="px-6 py-3 bg-gray-700 hover:bg-gray-600 rounded-lg text-sky-400 font-bold transition-colors"
                >
                  {{ i18next.t('cancel', { ns: 'battle', defaultValue: '取消' }) }}
                </button>
                <button
                  @click="handleCustomConfirm(true)"
                  class="px-6 py-3 bg-orange-600 hover:bg-orange-500 rounded-lg text-white font-bold transition-colors shadow-[0_0_15px_rgba(255,165,0,0.3)]"
                >
                  {{ i18next.t('surrender-confirm-button', { ns: 'battle', defaultValue: '投降' }) }}
                </button>
              </div>
            </div>
          </div>
        </Transition>

        <div class="battle-stage" data-testid="battle-stage" :inert="!battlePresentationReady || showBattleEndUI">
          <div
            class="battle-hud"
            :class="{ 'battle-hud--boss': hudSegments }"
            :style="{ opacity: isFullyLoaded ? 1 : 0 }"
          >
            <DoublesStatus
              v-if="currentPlayer?.activePets"
              :player="currentPlayer"
              side="left"
              :portrait="portrait"
              :actor="actingPet?.id"
              :allied-pet="alliedPet"
            >
              <template v-if="$slots['player-badge']" #portrait-badge="{ pet }">
                <slot name="player-badge" :pet="pet" />
              </template>
            </DoublesStatus>
            <BattleStatus
              v-else-if="currentPlayer"
              :player="currentPlayer"
              side="left"
              :portrait="portrait"
              :boss-segments="hudSegments"
            >
              <template v-if="$slots['player-badge']" #portrait-badge="{ pet }">
                <slot name="player-badge" :pet="pet" />
              </template>
            </BattleStatus>
            <div class="battle-hud__center">
              <div class="battle-hud__plate">
                <div class="battle-hud__round">
                  <span>{{ i18next.t('turn', { ns: 'battle' }) }}</span>
                  <strong>{{ hudTurn }}</strong>
                </div>
                <slot name="progress" />
                <div v-if="!isReplayMode && !isSpectatorMode" class="battle-hud__timers">
                  <SimpleBattleTimer type="turn" :player-id="currentPlayer?.id" /><SimpleBattleTimer
                    type="total"
                    :player-id="currentPlayer?.id"
                  />
                </div>
              </div>
              <div v-if="globalMarks.length" class="battle-hud__marks">
                <Mark
                  v-for="mark in globalMarks"
                  :field-label="portrait"
                  :key="mark.id"
                  :mark="mark"
                  :replay="isReplayMode"
                />
              </div>
            </div>
            <DoublesStatus v-if="opponentPlayer?.activePets" :player="opponentPlayer" side="right" :portrait="portrait">
              <template v-if="$slots['opponent-badge']" #portrait-badge="{ pet }">
                <slot name="opponent-badge" :pet="pet" />
              </template>
            </DoublesStatus>
            <BattleStatus
              v-else-if="opponentPlayer"
              :player="opponentPlayer"
              side="right"
              :portrait="portrait"
              :boss-segments="hudSegments"
            >
              <template #portrait-badge="{ pet }">
                <slot name="opponent-badge" :pet="pet" />
              </template>
            </BattleStatus>
          </div>
          <div v-if="selfDisconnected" class="battle-notice battle-notice--error" role="status">
            <template v-if="synchronizationFailed">
              对战同步失败
              <button type="button" class="battle-control" @click="retrySynchronization">重试同步</button>
            </template>
            <template v-else>{{ reconnecting ? '正在恢复对战…' : '连接已断开，请检查网络连接' }}</template>
          </div>
          <div v-else-if="opponentDisconnected" class="battle-notice battle-notice--warning" role="status">
            对手已掉线，等待重连 {{ disconnectGraceTime > 0 ? `· ${disconnectGraceTime} 秒` : '' }}
          </div>
          <div
            v-else-if="isWaitingForOpponent && !isReplayMode && !isSpectatorMode"
            class="battle-notice"
            role="status"
          >
            已提交行动 · 等待对手
          </div>
          <div class="battle-roster battle-roster--left">
            <div class="battle-roster__list">
              <PetButton
                v-for="pet in leftPlayerPets"
                :key="pet.id"
                :pet="pet"
                :disabled="!isPetSelectable(pet.id) || isWaitingForOpponent || isSpectatorMode || isReplayMode"
                :is-active="alliedIds.includes(pet.id)"
                position="left"
                @click="handlePetSelect"
              />
            </div>
          </div>
          <div class="battle-roster battle-roster--right">
            <div class="battle-roster__list">
              <PetButton
                v-for="pet in rightPlayerPets"
                :key="pet.id"
                :pet="pet"
                :disabled="true"
                :is-active="opposingIds.includes(pet.id)"
                position="right"
              />
            </div>
          </div>
          <div v-if="isFullyLoaded && degradedResources.length" class="battle-degraded" role="status">
            {{ degradedResources.join('、') }} · 简化显示
          </div>
          <div v-if="startupError" class="battle-degraded battle-degraded--error" role="alert">
            {{ startupError }}
            <button type="button" class="battle-control" @click="enterBattle">重试</button>
            <DebugExport />
          </div>
          <div
            ref="battleViewRef"
            class="battle-scene"
            :style="{
              transformOrigin: 'center center',
              opacity: isFullyLoaded ? 1 : 0,
              transition: 'opacity 0.5s ease-in-out',
            }"
          >
            <div
              ref="backgroundContainerRef"
              class="battle-stage__backdrop"
              :style="{
                backgroundImage: degradedResources.includes('战斗场景')
                  ? 'none'
                  : background
                    ? `url(${background})`
                    : 'none',
              }"
            ></div>
            <div
              v-show="climaxEffectSide"
              class="absolute inset-0 bg-black pointer-events-none"
              :class="Z_INDEX_CLASS.CLIMAX_BLACK_SCREEN"
            />
            <img
              v-show="showKoBanner"
              ref="koBannerRef"
              :src="koImage"
              alt="KO Banner"
              class="absolute left-1/2 top-1/2 max-w-[80%] max-h-[80%] object-contain"
              :class="Z_INDEX_CLASS.KO_BANNER"
            />
            <div class="battle-scenery">
              <!-- 精灵容器 - 绝对定位相对于整个battleView，不受其他元素挤压 -->
              <div
                class="absolute inset-0 pointer-events-none"
                :style="{ visibility: petsShown ? undefined : 'hidden' }"
              >
                <template v-if="currentPlayer?.activePets">
                  <div
                    v-for="fighter in field"
                    :key="`${resourceAttempt}:${fighter.id}`"
                    class="double-sprite absolute inset-0"
                    :class="[
                      fighter.side,
                      {
                        rear: fighter.rear,
                        defeated: fighter.defeated,
                        acting: !fighter.defeated && actingPet?.id === fighter.id,
                      },
                    ]"
                    :data-pet="fighter.name"
                  >
                    <PetSprite
                      :ref="sprite => stage.bindFighter(fighter.id, sprite)"
                      :defeated="fighter.defeated"
                      :image-only="battleRenderer === 'image'"
                      :allow-recovery="!animating"
                      :reverse="fighter.side === 'right'"
                      :skin="fighter.skin"
                      :presentation="fighter.presentation"
                      :next-presentation="
                        spriteTransition?.caster === fighter.id ? spriteTransition.nextPresentation : undefined
                      "
                      @hit="emitter.emit('attack-hit', { side: fighter.side, petId: fighter.id, state: $event.state })"
                      @animate-start="
                        emitter.emit('animation-start', { side: fighter.side, petId: fighter.id, state: $event.state })
                      "
                      @animate-complete="
                        emitter.emit('animation-complete', {
                          side: fighter.side,
                          petId: fighter.id,
                          state: $event.state,
                        })
                      "
                    />
                  </div>
                </template>
                <template v-else>
                  <!-- 左侧精灵 - 绝对定位在画面左侧 -->
                  <PetSprite
                    :key="`left-${resourceAttempt}`"
                    ref="leftPetRef"
                    :image-only="battleRenderer === 'image'"
                    :allow-recovery="!animating"
                    :skin="leftSkin"
                    :presentation="leftPetSpriteAsset"
                    :next-presentation="
                      spriteTransition?.side === 'left' ? spriteTransition.nextPresentation : undefined
                    "
                    class="absolute left-0 top-1/2 -translate-y-1/2 pointer-events-none"
                    :class="Z_INDEX_CLASS.PET_SPRITE"
                    @hit="emitter.emit('attack-hit', { side: 'left', state: $event.state })"
                    @animate-start="emitter.emit('animation-start', { side: 'left', state: $event.state })"
                    @animate-complete="emitter.emit('animation-complete', { side: 'left', state: $event.state })"
                  />
                  <!-- 右侧精灵 - 绝对定位在画面右侧 -->
                  <PetSprite
                    :key="`right-${resourceAttempt}`"
                    ref="rightPetRef"
                    :image-only="battleRenderer === 'image'"
                    :allow-recovery="!animating"
                    :skin="rightSkin"
                    :presentation="rightPetSpriteAsset"
                    :next-presentation="
                      spriteTransition?.side === 'right' ? spriteTransition.nextPresentation : undefined
                    "
                    :reverse="true"
                    class="absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none"
                    :class="Z_INDEX_CLASS.PET_SPRITE"
                    @hit="emitter.emit('attack-hit', { side: 'right', state: $event.state })"
                    @animate-start="emitter.emit('animation-start', { side: 'right', state: $event.state })"
                    @animate-complete="emitter.emit('animation-complete', { side: 'right', state: $event.state })"
                  />
                </template>
                <slot
                  v-if="spriteTransition?.playingSkill"
                  name="skill-overlay"
                  :caster="spriteTransition.caster"
                  :skill="spriteTransition.playingSkill.id"
                  :movie="spriteTransition.playingSkill.movie"
                />
                <!-- Climax特效 - 绝对定位在对应精灵位置 -->
                <div
                  v-show="climaxEffectSide"
                  class="absolute pointer-events-none w-[1600px] h-[1600px] top-1/2 -translate-x-1/2 -translate-y-1/2"
                  :class="Z_INDEX_CLASS.CLIMAX_EFFECT"
                  :style="{ left: climaxEffectSide === 'left' ? '33.33%' : '66.67%' }"
                >
                  <div class="relative w-full h-full">
                    <ClimaxEffectAnimation
                      ref="climaxEffectRef"
                      :auto-play="false"
                      :loop="false"
                      :frame-duration="30"
                      :flip-horizontal="climaxEffectSide === 'right'"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div ref="feedbackRef" class="battle-feedback" />
        </div>

        <!-- Team Selection Panel -->
        <Transition name="fade">
          <div
            v-if="showTeamSelectionPanel && !isSpectatorMode"
            class="battle-selection absolute inset-0 bg-black/80 flex items-center justify-center"
            :class="Z_INDEX_CLASS.TEAM_SELECTION_PANEL"
          >
            <TeamSelectionPanel
              v-if="teamSelectionConfig"
              :can-surrender="canSurrender"
              :fullTeam="currentPlayerTeam"
              :opponentTeam="store.teamSelectionOpponent?.pets"
              :config="teamSelectionConfig"
              :timeLimit="teamSelectionConfig.timeLimit"
              :initialSelection="currentTeamSelection || undefined"
              :opponentProgress="opponentSelectionProgress"
              :opponentSelection="opponentTeamSelection || undefined"
              @selectionChange="onTeamSelectionChange"
              @confirm="onTeamSelectionConfirm"
              @surrender="handleEscape"
              @timeout="onTeamSelectionTimeout"
            />
          </div>
        </Transition>

        <BattleReplayDock
          v-if="battlePresentationReady && isReplayMode"
          :portrait="portrait"
          :ready="isReplayFullyLoaded"
          @seek="resetReplayAnimation"
          @exit="goBackFromReplay"
        />

        <BattleCommandDock
          v-if="
            battlePresentationReady &&
            !isReplayMode &&
            (!showTeamSelectionPanel || isSpectatorMode) &&
            !(showBattleEndUI && $slots.result)
          "
          :portrait="portrait"
          :hide-skins="hideSkins"
          :opponents="rightPlayerPets"
          :ally-alive="currentPlayer?.teamAlives"
          :enemy-alive="opponentPlayer?.teamAlives"
          :ally-active="alliedIds"
          :enemy-active="opposingIds"
          :acting-pet="actingPet"
          :replacing="replacing"
          :tabs="props.commandTabs"
          :panel="panelState"
          :skills="availableSkills"
          :switch-preview="plan && { name: store.getPetById(plan.pet)?.name ?? '', rage: plan.rage }"
          :pets="currentPlayer?.team || []"
          :waiting="isWaitingForOpponent"
          :spectator="isSpectatorMode"
          :training="isTrainingMode"
          :can-wait="!!waitAction"
          :can-surrender="canSurrender"
          :skill-available="isSkillAvailable"
          :pet-selectable="isPetSelectable"
          :modifier="getSkillModifierInfo"
          :effectiveness="getTypeEffectiveness"
          @panel="panelState = $event === 'skills' ? PanelState.SKILLS : PanelState.PETS"
          @skill="handleSkillClick"
          @pet="handlePetSelect"
          @wait="waitAction && store.sendplayerSelection(waitAction)"
          @surrender="handleEscape"
          @training="isTrainingPanelOpen = !isTrainingPanelOpen"
          :fullscreen="isFullscreen"
          :fullscreen-supported="fullscreenSupported"
          @fullscreen="toggleFullscreen"
          @exit="navigateToHome"
        >
          <template v-if="$slots.spectator" #spectator>
            <slot name="spectator" />
          </template>
          <template #extra="{ tab, close }">
            <slot name="commands" :tab="tab" :close="close" :actions="registeredActions" :submit="submitRegistered" />
          </template>
        </BattleCommandDock>

        <Transition name="fade">
          <div
            v-if="showBattleEndUI"
            class="fixed inset-0 flex items-center justify-center"
            :class="[Z_INDEX_CLASS.BATTLE_END_UI, { 'bg-black/80': !$slots.result }]"
          >
            <slot name="result"
              ><BattleResult
                :spectator="isSpectatorMode"
                :preview-endpoint="previewEndpoint"
                @home="navigateToHome"
                @again="navigateToMatchmaking"
            /></slot>
          </div>
        </Transition>

        <BattleLogDetail
          v-if="battleViewStore.showLogDetail"
          :class="Z_INDEX_CLASS.LOG_DETAIL"
          @close="battleViewStore.closeLogDetail()"
        />

        <!-- 训练面板 -->
        <TrainingPanel v-if="isTrainingMode && isTrainingPanelOpen" @close="isTrainingPanelOpen = false" />
      </div>
    </div>
  </div>
</template>

<style>
/* 过渡动画 */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.5s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.bg-battle-gradient {
  background: linear-gradient(145deg, #2a2a4a 0%, #1a1a2e 100%);
}

/* 战斗结果浮动动画 */
@keyframes float {
  0%,
  100% {
    transform: translateY(-50%) translateY(0);
  }
  50% {
    transform: translateY(-50%) translateY(-20px);
  }
}

.float-animation {
  animation: float 2s ease-in-out infinite;
}

/* 加载动画 */
@keyframes spin-reverse {
  from {
    transform: rotate(360deg);
  }
  to {
    transform: rotate(0deg);
  }
}

.animate-spin-reverse {
  animation: spin-reverse 1s linear infinite;
}

/* 空过按钮呼吸光效动画 */
@keyframes do-nothing-breathing {
  0%,
  100% {
    box-shadow: 0 0 8px 2px rgba(245, 158, 11, 0.4);
    border-color: rgba(245, 158, 11, 0.5);
  }
  50% {
    box-shadow: 0 0 16px 4px rgba(245, 158, 11, 0.8);
    border-color: rgba(245, 158, 11, 0.9);
  }
}

/* 可用状态的空过按钮 - 持续呼吸光效 */
.do-nothing-glow-available {
  animation: do-nothing-breathing 2.5s ease-in-out infinite;
  border-color: rgba(245, 158, 11, 0.8) !important;
}

/* hover状态的呼吸动画 - 更快更亮 */
@keyframes do-nothing-breathing-hover {
  0%,
  100% {
    box-shadow: 0 0 12px 3px rgba(245, 158, 11, 0.7);
    border-color: rgba(245, 158, 11, 0.9);
  }
  50% {
    box-shadow: 0 0 20px 5px rgba(245, 158, 11, 1);
    border-color: rgba(245, 158, 11, 1);
  }
}

/* hover状态 - 保持呼吸并增强高亮 */
.group:hover .background.do-nothing-glow-available {
  animation: do-nothing-breathing-hover 1.8s ease-in-out infinite !important;
}
</style>
