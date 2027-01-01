<script setup lang="ts">
import DebugExport from '@/components/DebugExport.vue'
import { useDiagnosticSection } from '@/services/diagnostics'

import '@/assets/battle/theme.css'
import '@/assets/battle/portrait.css'
import feedbackSymbols from '@/assets/battle/effects/feedback.svg?raw'
import PortraitCommandDock from '@/components/battle/PortraitCommandDock.vue'
import type { CommandTab } from '@/components/battle/commandDock'
import BattleCommandDock from '@/components/battle/BattleCommandDock.vue'
import { returnToPreviewSetup } from '@/router/authorPreview'
import BattleLoading from '@/components/battle/BattleLoading.vue'
import BattleLogDetail from '@/components/battle/BattleLogDetail.vue'
import DoublesStatus from '@/components/battle/DoublesStatus.vue'
import BattleStatus from '@/components/battle/BattleStatus.vue'
import PortraitSheet from '@/components/battle/PortraitSheet.vue'
import BattlePetStats from '@/components/battle/BattlePetStats.vue'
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
import { BattlePhase, type PetMessage, type PlayerMessage } from '@arcadia-eternity/const'
import { computed, provide, ref, useTemplateRef, watch } from 'vue'
import i18next from 'i18next'
import koImage from '@/assets/battle/effects/battle-ko.svg'
import { Z_INDEX } from '@/constants/zIndex'
import { useBattleStore } from '@/stores/battle'
import { usePrivateRoomStore } from '@/stores/privateRoom'
import { useBattleViewStore } from '@/stores/battleView'
import { logMessagesKey } from '@/symbol/battlelog'
import { battleTooltipPortalKey, battleTooltipsDisabledKey } from '@/symbol/battleTooltip'
import SurrenderDialog from '@/components/battle/SurrenderDialog.vue'
import { useTeamSelection } from '@/composition/battle/useTeamSelection'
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
  size: viewportSize,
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
const { background, doubles, field, leftPlayerPets, rightPlayerPets, spriteTransition } = stage.media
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
  pendingSurrender,
  getSkillModifierInfo,
  getTypeEffectiveness,
  requestSurrender,
  resolveSurrender,
  handlePetSelect,
  handleSkillClick,
  isPetSelectable,
  isSkillAvailable,
  panelState,
  plan,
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
const { teamSelection, teamDraft, snapshotSelection, onTeamSelectionConfirm } = useTeamSelection({
  isReplayMode,
  isSpectatorMode,
  selfDisconnected,
})

// Temporary pages sit over the turn's action panel and survive a change of layout.
const alternate = ref<string>()
function selectPanel(id?: string) {
  if (id === 'skills' || id === 'pets') {
    panelState.value = id === 'skills' ? PanelState.SKILLS : PanelState.PETS
    alternate.value = undefined
  } else alternate.value = id
}
watch([panelState, isWaitingForOpponent, replacing, isSpectatorMode], () => {
  alternate.value = undefined
})
watch(
  () => props.commandTabs,
  tabs => {
    if (alternate.value !== 'opponents' && !tabs?.some(tab => tab.id === alternate.value)) alternate.value = undefined
  },
)

const hudSegments = computed(() => (portrait.value ? undefined : props.bossSegments))
provide(battleTooltipPortalKey, { container: battleContainerRef, scale: uiScale, size: viewportSize })

const isTrainingMode = computed(
  () => props.enableDeveloperMode && !props.replayMode && !props.localReportId && !!store.trainingSystem,
)

// 训练面板状态
const isTrainingPanelOpen = ref(false)

// 战斗数据计算属性
const currentPlayer = computed(() => store.currentPlayer)
const opponentPlayer = computed(() => store.opponent)
const globalMarks = computed(() => store.battleState?.marks ?? [])
// Moving an iframe reloads its document. Front/rear changes must only move its layer.
const sprites = computed(() => {
  const transition = spriteTransition.value
  const ordered = doubles.value ? [...field.value].sort((a, b) => a.key.localeCompare(b.key)) : field.value
  return ordered.map(fighter => ({
    ...fighter,
    event: { side: fighter.side, petId: doubles.value ? fighter.id : undefined },
    attacking: !!fighter.id && transition?.caster === fighter.id,
    nextPresentation: (doubles.value ? transition?.caster === fighter.id : transition?.side === fighter.side)
      ? transition?.nextPresentation
      : undefined,
  }))
})

function activePetIds(player?: PlayerMessage) {
  if (!player) return []
  return player.activePets?.map(entry => entry.id) ?? [player.activePet]
}
const alliedIds = computed(() => activePetIds(currentPlayer.value))
const opposingIds = computed(() => activePetIds(opponentPlayer.value))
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
  leftMovie: stage.petSprites.value.left?.movieStatus,
  rightMovie: stage.petSprites.value.right?.movieStatus,
  motion: effectiveMotion.value,
  loading: overallProgress.value,
  degraded: degradedResources.value.length,
  tasks: loadingTasks.value
    .filter(task => task.state !== 'ready')
    .map(task => task.id + '=' + task.state)
    .join(' '),
  error: !!(loadingError.value || startupError.value || store.errorMessage),
}))
const blockDetails = computed(
  () =>
    !battlePresentationReady.value ||
    showBattleEndUI.value ||
    !!teamSelection.value ||
    !!pendingSurrender.value ||
    battleViewStore.showLogDetail,
)
const statsId = ref<PetMessage['id']>()
const statsPet = computed(() => statsId.value && store.getPetById(statsId.value))
const statsSide = computed(() => (currentPlayer.value?.team?.some(pet => pet.id === statsId.value) ? 'left' : 'right'))
watch([portrait, blockDetails, statsPet], ([vertical, blocked, pet]) => {
  if (!vertical || blocked || !pet) statsId.value = undefined
})
provide(
  battleTooltipsDisabledKey,
  computed(() => blockDetails.value || !!statsId.value),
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
        :class="{ 'battle-portrait': portrait, 'battle-doubles': doubles }"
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

        <Transition name="drawer">
          <PortraitSheet v-if="statsPet" title="精灵属性" fixed @close="statsId = undefined">
            <BattlePetStats :pet="statsPet" :side="statsSide" />
          </PortraitSheet>
        </Transition>
        <SurrenderDialog :open="!!pendingSurrender" @resolve="resolveSurrender" />

        <div class="battle-stage" data-testid="battle-stage" :inert="!battlePresentationReady || showBattleEndUI">
          <div
            class="battle-hud"
            :class="{ 'battle-hud--boss': hudSegments }"
            :style="{ opacity: isFullyLoaded ? 1 : 0 }"
          >
            <DoublesStatus
              @stats="statsId = $event"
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
              @stats="statsId = $event"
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
                <Mark v-for="mark in globalMarks" :key="mark.id" :mark="mark" :replay="isReplayMode" />
              </div>
            </div>
            <DoublesStatus
              @stats="statsId = $event"
              v-if="opponentPlayer?.activePets"
              :player="opponentPlayer"
              side="right"
              :portrait="portrait"
            >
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
              @stats="statsId = $event"
            >
              <template #portrait-badge="{ pet }">
                <slot name="opponent-badge" :pet="pet" />
              </template>
            </BattleStatus>
          </div>
          <div v-if="selfDisconnected" class="battle-notice battle-notice--error" role="status">
            <template v-if="synchronizationFailed">
              对战同步失败
              <button type="button" class="battle-control seer-glass-surface" @click="retrySynchronization">
                重试同步
              </button>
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
            <div class="battle-roster__list seer-scroll-compact">
              <PetButton
                v-for="pet in leftPlayerPets"
                :key="pet.id"
                :pet="pet"
                :disabled="!isPetSelectable(pet.id)"
                :is-active="alliedIds.includes(pet.id)"
                position="left"
                @click="handlePetSelect"
              />
            </div>
          </div>
          <div class="battle-roster battle-roster--right">
            <div class="battle-roster__list seer-scroll-compact">
              <PetButton
                v-for="pet in rightPlayerPets"
                :key="pet.id"
                :pet="pet"
                opponent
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
            <button type="button" class="battle-control seer-glass-surface" @click="enterBattle">重试</button>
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
              :style="{ zIndex: Z_INDEX.CLIMAX_BLACK_SCREEN }"
            />
            <img
              v-show="showKoBanner"
              ref="koBannerRef"
              :src="koImage"
              alt="KO"
              class="pointer-events-none absolute left-1/2 top-1/2 w-[88%] -translate-x-1/2 -translate-y-1/2 aspect-[1056/288] object-cover object-top"
              :style="{ zIndex: Z_INDEX.KO_BANNER }"
            />
            <div class="battle-scenery">
              <!-- 精灵容器 - 绝对定位相对于整个battleView，不受其他元素挤压 -->
              <div
                class="absolute inset-0 pointer-events-none"
                :style="{ visibility: petsShown ? undefined : 'hidden' }"
              >
                <div
                  v-for="fighter in sprites"
                  :key="resourceAttempt + ':' + fighter.key"
                  class="absolute inset-0"
                  :class="
                    doubles && [
                      'double-sprite',
                      fighter.side,
                      {
                        rear: fighter.rear,
                        defeated: fighter.defeated,
                        acting: !fighter.defeated && actingPet?.id === fighter.id,
                      },
                    ]
                  "
                  :style="{
                    zIndex: fighter.attacking ? Z_INDEX.DYNAMIC_ANIMATION : doubles ? undefined : Z_INDEX.PET_SPRITE,
                  }"
                  :data-pet="doubles ? fighter.name : undefined"
                >
                  <PetSprite
                    :ref="sprite => stage.bindFighter(fighter.key, sprite)"
                    :class="
                      !doubles && [
                        'absolute top-1/2 -translate-y-1/2 pointer-events-none',
                        fighter.side === 'left' ? 'left-0' : 'right-0',
                      ]
                    "
                    :defeated="fighter.defeated"
                    :image-only="battleRenderer === 'image'"
                    :allow-recovery="!animating"
                    :reverse="fighter.side === 'right'"
                    :skin="fighter.skin"
                    :presentation="fighter.presentation"
                    :next-presentation="fighter.nextPresentation"
                    @hit="emitter.emit('attack-hit', { ...fighter.event, state: $event.state })"
                    @animate-start="emitter.emit('animation-start', { ...fighter.event, state: $event.state })"
                    @animate-complete="emitter.emit('animation-complete', { ...fighter.event, state: $event.state })"
                  />
                </div>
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
                  :style="{ zIndex: Z_INDEX.CLIMAX_EFFECT, left: climaxEffectSide === 'left' ? '33.33%' : '66.67%' }"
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
          <div ref="feedbackRef" class="battle-feedback">
            <!-- Static FramePlayer symbols, parsed once during entry rather than at first contact. -->
            <div aria-hidden="true" style="position: absolute; width: 0; height: 0" v-html="feedbackSymbols" />
          </div>
        </div>

        <!-- Team Selection Panel -->
        <Transition name="fade">
          <div
            v-if="teamSelection"
            class="battle-selection absolute inset-0 bg-black/80 flex items-center justify-center"
            :style="{ zIndex: Z_INDEX.TEAM_SELECTION_PANEL }"
          >
            <TeamSelectionPanel
              v-bind="teamSelection"
              :can-surrender="canSurrender"
              :initial-selection="teamDraft"
              @selection-change="teamDraft = $event"
              @confirm="onTeamSelectionConfirm"
              @surrender="requestSurrender"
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

        <component
          :is="portrait && !isSpectatorMode ? PortraitCommandDock : BattleCommandDock"
          v-if="battlePresentationReady && !isReplayMode && !teamSelection && !(showBattleEndUI && $slots.result)"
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
          :panel="alternate ?? panelState"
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
          @panel="selectPanel"
          @skill="handleSkillClick"
          @pet="handlePetSelect"
          @wait="waitAction && store.sendplayerSelection(waitAction)"
          @surrender="requestSurrender"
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
            <slot
              name="commands"
              :portrait="portrait"
              :tab="tab"
              :close="close"
              :actions="registeredActions"
              :submit="submitRegistered"
            />
          </template>
        </component>

        <Transition name="fade">
          <div
            v-if="showBattleEndUI"
            class="fixed inset-0 flex items-center justify-center"
            :class="{ 'bg-black/80': !$slots.result }"
            :style="{ zIndex: Z_INDEX.BATTLE_END_UI }"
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
          :style="{ zIndex: Z_INDEX.LOG_DETAIL }"
          @close="battleViewStore.closeLogDetail()"
        />

        <!-- 训练面板 -->
        <TrainingPanel v-if="isTrainingMode && isTrainingPanelOpen" @close="isTrainingPanelOpen = false" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.5s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
