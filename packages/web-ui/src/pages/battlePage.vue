<script setup lang="ts">
import { getNumericAttributeModifier } from '@/utils/modifierStyles'
import { type SpriteAnimationEvent, waitForSkillAnimation } from '@/composition/skillAnimationWait'
import '@/assets/battle-theme.css'
import BattleCommandDock from '@/components/battle/BattleCommandDock.vue'
import { returnToPreviewSetup } from '@/router/authorPreview'
import BattleLoading from '@/components/battle/BattleLoading.vue'
import BattleFrame from '@/components/battle/BattleFrame.vue'
import { useBattlePreparation, withDeadline } from '@/composition/useBattlePreparation'
import { usePreferredReducedMotion } from '@vueuse/core'
import BattleLogPanel from '@/components/battle/BattleLogPanel.vue'
import BattleLogDetail from '@/components/battle/BattleLogDetail.vue'
import BattleStatus from '@/components/battle/BattleStatus.vue'
import TrainingPanel from '@/components/battle/TrainingPanel.vue'
import TeamSelectionPanel from '@/components/battle/TeamSelectionPanel.vue'
import Mark from '@/components/battle/Mark.vue'
import PetButton from '@/components/battle/PetButton.vue'
import { selectedSkin, showSkins } from '@/services/skins'
import PetSprite from '@/components/battle/PetSprite.vue'
import ClimaxEffectAnimation from '@/components/ClimaxEffectAnimation.vue'
import SimpleBattleTimer from '@/components/SimpleBattleTimer.vue'
import koImage from '@/assets/images/battle-ko.svg'
import { useMusic } from '@/composition/music'
import { useSound } from '@/composition/sound'
import { useBattleAnimations } from '@/composition/useBattleAnimations'
import { waitForAnimationOperation } from '@/composition/animationTask'
import {
  collectSkillMessages,
  planAnimationMessages,
  planSkillReactions,
  planSkillStrikes,
  type StrikeCue,
} from '@/composition/animationMessageBatch'
import { AnimationController, type AnimationTask } from '@/composition/animationController'
import { activeMediaCatalog, mediaEnvironment, peekMediaBytes, warmMedia } from '@/services/mediaLoader'
import { battleScene, createMediaPreloader, resetBattleScene } from '@/services/environmentMedia'
import { useMediaImage } from '@/composition/useMediaImage'
import { useMobile } from '@/composition/useMobile'
import { useScreenOrientation, useFullscreen } from '@vueuse/core'
import { Z_INDEX, Z_INDEX_CLASS } from '@/constants/zIndex'
import { useBattleStore } from '@/stores/battle'
import { useBattleClientStore } from '@/stores/battleClient'
import { usePrivateRoomStore } from '@/stores/privateRoom'
import { previewSwitchIn } from '@/utils/battleStateDelta'
import { buildLocalBattleRecord } from '@/utils/buildLocalBattleRecord'
import { LocalBattleReportManager } from '@/utils/localBattleReport'
import { useBattleReportStore } from '@/stores/battleReport'
import { useBattleViewStore } from '@/stores/battleView'
import { useGameDataStore } from '@/stores/gameData'
import { useGameSettingStore } from '@/stores/gameSetting'
import { useResourceStore } from '@/stores/resource'
import { mergeAppearance, resolveSkillVfxUrl, resolveSpeciesSpriteAsset } from '@/utils/resourceResolver'
import { officialAssetUrl } from '@/utils/officialAssetUrl'
import { logMessagesKey } from '@/symbol/battlelog'
import { battleTooltipPortalKey, battleTooltipsDisabledKey } from '@/symbol/battleTooltip'
import {
  BattleMessageType,
  BattleStatus as BattleStatusEnum,
  Category,
  DamageType,
  type BattleMessage,
  type BattleState,
  type BattleTeamSelection,
  type TeamSelectionAction,
  BattlePhase,
  resolveTeamSelectionConfig,
  staySkillAction,
  type petId,
  type playerId,
  type PetMessage,
  type PetSwitchMessage,
  type skillId,
  type baseSkillId,
  type SkillMessage,
} from '@arcadia-eternity/const'
import { DArrowLeft, DArrowRight, Film, VideoPause, VideoPlay, Warning } from '@element-plus/icons-vue'
import gsap from 'gsap'
import i18next from 'i18next'
import mitt from 'mitt'
import { catchError, concatMap, defer, finalize, from, mergeMap, of, startWith, switchMap } from 'rxjs'
import { ActionState } from 'seer2-pet-animator/core'
import type { Delta } from 'jsondiffpatch'
import {
  computed,
  h,
  nextTick,
  onMounted,
  onUnmounted,
  watchEffect,
  provide,
  ref,
  render,
  unref,
  useTemplateRef,
  watch,
  type Ref,
} from 'vue'
import { useRoute, useRouter } from 'vue-router'

// Props 定义
interface Props {
  expedition?: { background: string; music: string; step: number; lead: string; phases?: string[][] }
  upcoming?: { species: string; skills: string[]; background: string; music: string }
  replayMode?: boolean
  localReportId?: string
  enableDeveloperMode?: boolean
  spectatorMode?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  replayMode: false,
  localReportId: undefined,
  enableDeveloperMode: false,
  spectatorMode: false,
})
const emit = defineEmits<{ pause: [] }>()

enum PanelState {
  SKILLS = 'skills',
  PETS = 'pets',
}
const panelState = ref<PanelState>(PanelState.SKILLS)

// 定义一个更精确的类型，用于 handleCombatEventMessage，确保消息有 target
type CombatEventMessageWithTarget = Extract<
  BattleMessage,
  | { type: BattleMessageType.SkillMiss; data: { target: petId; [key: string]: unknown } }
  | { type: BattleMessageType.Damage; data: { target: petId; [key: string]: unknown } }
  | { type: BattleMessageType.DamageFail; data: { target: petId; [key: string]: unknown } }
  | { type: BattleMessageType.Heal; data: { target: petId; [key: string]: unknown } }
>

type AnimationEvents = {
  'attack-hit': SpriteAnimationEvent
  'animation-complete': SpriteAnimationEvent
  'climax-effect-complete': void
}

const emitter = mitt<AnimationEvents>()

const route = useRoute()
const router = useRouter()
const previewEndpoint = computed(() =>
  typeof route.query.authorPreview === 'string' ? route.query.authorPreview : undefined,
)
const desktopPreview = !!window.arcadiaAuthorPreview
const store = useBattleStore()
const isLocalBattle = computed(() => store.battleSource === 'local')
const battleReportStore = useBattleReportStore()
const gameDataStore = useGameDataStore()
const resourceStore = useResourceStore()
const gameSettingStore = useGameSettingStore()
const battleViewStore = useBattleViewStore()
const battleClientStore = useBattleClientStore()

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

// 自适应缩放相关
const battleContainerRef = useTemplateRef('battleContainerRef')
let resizeObserver: ResizeObserver | null = null

// 屏幕方向控制
const { lockOrientation, unlockOrientation } = useScreenOrientation()

const { isMobile, isPortrait } = useMobile()
const orientationHintDismissed = ref(false)

// 自定义确认对话框（用于全屏模式）
const showCustomConfirm = ref(false)
const customConfirmTitle = ref('')
const customConfirmMessage = ref('')
const customConfirmResolve = ref<((value: boolean) => void) | null>(null)

// 掉线重连状态
const opponentDisconnected = ref(false)
const disconnectGraceTime = ref(0)
const disconnectTimer = ref<number | null>(null)

// 自己掉线状态
const selfDisconnected = ref(false)
const reconnecting = ref(false)
const exitingBecauseServerClosed = ref(false)
const skipSurrenderOnUnmount = ref(false)

// 自定义确认对话框方法
const showCustomConfirmDialog = (title: string, message: string): Promise<boolean> => {
  return new Promise(resolve => {
    customConfirmTitle.value = title
    customConfirmMessage.value = message
    customConfirmResolve.value = resolve
    showCustomConfirm.value = true
  })
}

// 处理自定义确认对话框的确认
const handleCustomConfirm = (confirmed: boolean) => {
  showCustomConfirm.value = false
  if (customConfirmResolve.value) {
    customConfirmResolve.value(confirmed)
    customConfirmResolve.value = null
  }
}

// 包装VueUse的全屏函数，添加屏幕方向控制
const {
  isFullscreen: vueUseIsFullscreen,
  isSupported: fullscreenSupported,
  enter: vueUseEnterFullscreen,
  exit: vueUseExitFullscreen,
} = useFullscreen(
  computed(() =>
    props.expedition ? battleContainerRef.value?.closest<HTMLElement>('.exp-root') : battleContainerRef.value,
  ),
)

// 自定义进入全屏函数，包含屏幕方向锁定
const enterFullscreenWithOrientation = async () => {
  try {
    await vueUseEnterFullscreen()
    // 在全屏模式下尝试锁定屏幕方向为横屏
    try {
      await lockOrientation('landscape-primary')
    } catch (error) {
      console.warn('无法锁定屏幕方向:', error)
    }
  } catch (error) {
    console.error('进入全屏失败:', error)
  }
}

// 自定义退出全屏函数，包含屏幕方向解锁
const exitFullscreenWithOrientation = async () => {
  try {
    await vueUseExitFullscreen()
    // 退出全屏时解锁屏幕方向
    try {
      unlockOrientation()
    } catch (error) {
      console.warn('无法解锁屏幕方向:', error)
    }
  } catch (error) {
    console.error('退出全屏失败:', error)
  }
}

// 自定义切换全屏函数
const toggleFullscreenWithOrientation = () => {
  if (vueUseIsFullscreen.value) {
    exitFullscreenWithOrientation()
  } else {
    enterFullscreenWithOrientation()
  }
}

// 为了保持向后兼容性，创建别名
const isFullscreen = vueUseIsFullscreen
const exitFullscreen = exitFullscreenWithOrientation
const toggleFullscreen = toggleFullscreenWithOrientation
const showOrientationHint = computed(
  () =>
    !props.expedition && isMobile.value && isPortrait.value && !isFullscreen.value && !orientationHintDismissed.value,
)
const portraitCommands = computed(() => props.expedition && isPortrait.value && !isFullscreen.value)

// VueUse的useFullscreen会自动处理全屏状态变化，无需手动监听

// 初始化音乐但不自动播放
const { startMusic, stopMusic } = useMusic(false, () => props.expedition?.music)

provide(logMessagesKey, store.log)
const preferredMotion = usePreferredReducedMotion()
const effectiveMotion = computed(() => (preferredMotion.value === 'reduce' ? 'reduced' : gameSettingStore.battleMotion))
const battleViewRef = useTemplateRef('battleViewRef')
const battleCameraRef = useTemplateRef('battleCameraRef')
const backgroundContainerRef = useTemplateRef('backgroundContainerRef')
const leftPetRef = useTemplateRef('leftPetRef')
const rightPetRef = useTemplateRef('rightPetRef')
// 移除了 useElementBounding 相关代码，现在使用固定坐标系统
const showBattleEndUI = ref(!props.replayMode && store.isBattleEnd)
const showKoBanner = ref(false) // 新增：控制KO横幅显示
const koBannerRef = useTemplateRef('koBannerRef') // 新增：KO横幅的模板引用

// 等待对手响应状态 - 使用store中的waitingForResponse
const isWaitingForOpponent = computed(() => store.waitingForResponse)
const battleEntered = ref(props.replayMode)
const petsShown = ref(props.replayMode)
const startupError = ref<string | null>(null)
const animating = ref(false)
// Choices can arrive before buffered events are applied, and a skill can keep playing after its last delta.
const turnActions = computed(() =>
  battleEntered.value &&
  !store.isBattleEnd &&
  !store.battleEndReceived &&
  !store.hasPendingBattleMessages &&
  !animating.value &&
  !isWaitingForOpponent.value &&
  !isReplayMode.value &&
  !isSpectatorMode.value
    ? store.availableActions
    : [],
)
const battleActionsReady = computed(() => turnActions.value.length > 0)
const switchSkills = computed(() => turnActions.value.filter(action => action.type === 'switch-skill'))
const draftPet = ref<petId>()
const plan = computed(() => switchSkills.value.find(action => action.pet === draftPet.value))
const waitAction = computed(() =>
  turnActions.value.find(
    action =>
      action.type === 'do-nothing' ||
      (action.type === 'switch-skill' && action.pet === draftPet.value && action.skill === null),
  ),
)
const skillAction = (id: string) =>
  turnActions.value.find(
    action =>
      (action.type === 'use-skill' || (action.type === 'switch-skill' && action.pet === draftPet.value)) &&
      action.skill === id,
  )

// 团队选择相关计算属性
const currentPlayerTeam = computed(() => {
  const player = store.currentPlayer
  return player?.team || []
})

// Climax特效相关
const showClimaxEffect = ref(false) // 控制climax特效显示
const climaxEffectSide = ref<'left' | 'right' | null>(null) // 特效显示在哪一侧
const climaxEffectRef = useTemplateRef('climaxEffectRef') // climax特效组件引用

// 使用battleView store中的缩放
const battleViewScale = computed(() => battleViewStore.scale)
provide(battleTooltipPortalKey, { container: battleContainerRef, scale: battleViewScale })

const isTrainingMode = computed(
  () => props.enableDeveloperMode && !props.replayMode && !props.localReportId && !!store.trainingSystem,
)

// 训练面板状态
const isTrainingPanelOpen = ref(false)

// 团队选择相关状态
const selectionSubmitted = ref(false)
const snapshotSelection = computed(() =>
  store.battleState?.currentPhase === BattlePhase.TeamSelectionPhase
    ? gameDataStore.rules?.mechanics?.teamSelection
    : undefined,
)
const teamSelectionConfig = computed(
  () =>
    store.teamSelectionConfig ??
    (snapshotSelection.value?.enabled ? resolveTeamSelectionConfig(snapshotSelection.value) : null),
)
const showTeamSelectionPanel = computed(
  () =>
    !props.replayMode &&
    !selectionSubmitted.value &&
    !!teamSelectionConfig.value &&
    (store.teamSelectionActive || store.availableActions.some(action => action.type === 'team-selection')),
)
const currentTeamSelection = ref<BattleTeamSelection | null>(null)

// 对手团队选择状态（目前为占位符，实际应从战斗状态中获取）
const opponentSelectionProgress = computed(() => {
  // TODO: 从战斗状态中获取对手的选择进度
  return 'not_started' as 'not_started' | 'in_progress' | 'completed'
})

const opponentTeamSelection = computed(() => {
  // TODO: 从战斗状态中获取对手的团队选择
  return null as BattleTeamSelection | null
})

// 空过按钮粒子效果相关
// 战斗数据计算属性
const currentPlayer = computed(() => store.currentPlayer)
const opponentPlayer = computed(() => store.opponent)
const globalMarks = computed(() => store.battleState?.marks ?? [])
const currentTurn = computed(() => store.battleState?.currentTurn ?? 0)

const spriteTransition = ref<{ side: 'left' | 'right'; nextPresentation?: SpriteAsset } | null>(null)

const backgroundChoice = Math.random()
const backgroundSource = computed(() => {
  const selected = battleScene(
    mediaEnvironment(),
    'background',
    props.expedition?.background ?? gameSettingStore.background,
  )
  if (selected) return selected
  if (gameSettingStore.background === 'random') {
    return Object.values(resourceStore.background.byId)[
      Math.floor(backgroundChoice * resourceStore.background.allIds.length)
    ]
  }
  return (
    resourceStore.getBackGround(gameSettingStore.background) ??
    officialAssetUrl('https://seer2-resource.yuuinih.com/png/battleBackground/grass.png')
  )
})

const { url: background, ready: backgroundReady } = useMediaImage(() => backgroundSource.value ?? '')
const {
  showMissMessage,
  showAbsorbMessage,
  showDamageMessage,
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
  store,
  currentPlayer,
  opponentPlayer,
  battleViewScale,
  backgroundContainerRef as Ref<HTMLElement | null>,
  () => animationController?.gsapManager,
  effectiveMotion,
  battleCameraRef as Ref<HTMLElement | null>,
)

const leftActiveSpecies = computed(() => {
  const activePet = currentPlayer.value?.team?.find(p => p.id === currentPlayer.value?.activePet)
  return gameDataStore.getSpecies(activePet?.speciesID ?? '')
})
const rightActiveSpecies = computed(() => {
  const activePet = opponentPlayer.value?.team?.find(p => p.id === opponentPlayer.value?.activePet)
  return gameDataStore.getSpecies(activePet?.speciesID ?? '')
})

function activeAppearance(side: 'left' | 'right') {
  const player = side === 'left' ? currentPlayer.value : opponentPlayer.value
  const pet = player?.team?.find(member => member.id === player.activePet)
  return selectedSkin(pet?.speciesID, pet?.skinId, pet?.originalSpeciesID)
}
const leftSkin = computed<ReturnType<typeof activeAppearance>>(previous =>
  spriteTransition.value?.side === 'left' ? previous : activeAppearance('left'),
)
const rightSkin = computed<ReturnType<typeof activeAppearance>>(previous =>
  spriteTransition.value?.side === 'right' ? previous : activeAppearance('right'),
)
// A hit can change the caster's species. Keep its movie mounted until the attack finishes.
type SpriteAsset = ReturnType<typeof resolveSpeciesSpriteAsset>
const leftPetSpriteAsset = computed<SpriteAsset>(previous =>
  spriteTransition.value?.side === 'left' && previous ? previous : resolveSpeciesSpriteAsset(leftActiveSpecies.value),
)
const rightPetSpriteAsset = computed<SpriteAsset>(previous =>
  spriteTransition.value?.side === 'right' && previous ? previous : resolveSpeciesSpriteAsset(rightActiveSpecies.value),
)
const incomingSprite = computed(() =>
  props.upcoming ? resolveSpeciesSpriteAsset(gameDataStore.getSpecies(props.upcoming.species)) : undefined,
)
const bossPhases = computed(() =>
  props.expedition && props.expedition.lead === opponentPlayer.value?.activePet ? props.expedition.phases : undefined,
)
const bossCue = computed(() => {
  const boss = props.expedition
  const patterns = bossPhases.value
  if (!boss || !patterns) return ''
  let phase = 0
  let actions = 0
  for (const message of store.log) {
    if (message.type === BattleMessageType.Damage && message.data.target === boss.lead) {
      const { maxHp, currentHp } = message.data
      while (
        phase < patterns.length - 1 &&
        currentHp <= Math.ceil((maxHp * (patterns.length - 1 - phase)) / patterns.length)
      ) {
        phase++
        actions = 0
      }
    }
    if (message.type === BattleMessageType.SkillUse && message.data.user === boss.lead) actions++
  }
  const pattern = patterns[phase]
  const id = pattern[actions % pattern.length]
  const title =
    boss.step === 49
      ? ['审判', '审判', '王魄共鸣', '王魄共鸣', '精灵王之怒'][phase]
      : `阶段 ${phase + 1}/${patterns.length}`
  const skill = gameDataStore.getSkill(id)
  const intent = i18next.t(`${id}.name`, { ns: 'skill', nsSeparator: false })
  return `${title} · ${skill.rage > (opponentPlayer.value?.rage ?? 0) ? '蓄怒' : '预备'} ${intent}`
})
const nextMedia = createMediaPreloader('远征下一战')
watchEffect(() => {
  const next = props.upcoming
  if (!next) return nextMedia.stop()
  nextMedia.update(activeMediaCatalog(), [next], {
    battleRenderer: gameSettingStore.battleRenderer,
    background: next.background,
    battleMusic: next.music,
  })
})
onUnmounted(() => nextMedia.stop())

// 侧栏精灵列表
const leftPlayerPets = computed(() => currentPlayer.value?.team || [])
const rightPlayerPets = computed(() => opponentPlayer.value?.team || [])

const battleMedia = createMediaPreloader('当前对战')
watchEffect(() => {
  const visibleTeams = [
    ...(currentPlayer.value?.team ?? []),
    ...(opponentPlayer.value?.team ?? []),
    ...(store.teamSelectionOpponent?.pets ?? []),
  ]
  const pets = visibleTeams
    .filter(pet => !pet.isUnknown)
    .map(pet => {
      const skills = pet.skills?.filter(skill => !skill.isUnknown) ?? []
      return {
        species: pet.speciesID,
        deferSprite: pet.id !== currentPlayer.value?.activePet && pet.id !== opponentPlayer.value?.activePet,
        originalSpecies: pet.originalSpeciesID,
        skinId: pet.skinId,
        elements: [pet.element, ...skills.map(skill => skill.element)],
        skills: skills.map(skill => skill.baseId),
        marks: pet.marks?.map(mark => mark.baseId),
      }
    })
  battleMedia.update(
    activeMediaCatalog(),
    pets,
    props.expedition
      ? {
          battleRenderer: gameSettingStore.battleRenderer,
          background: props.expedition.background,
          battleMusic: props.expedition.music,
        }
      : gameSettingStore,
    globalMarks.value.map(mark => mark.baseId),
  )
})
onUnmounted(() => {
  battleMedia.stop()
  resetBattleScene()
  battleViewStore.closeLogDetail()
})
const { playSkillSound, playPetSound, playVictorySound, prepareVictorySound } = useSound()

// 缓存技能的原始顺序，避免在技能变身时位置发生变化
const skillOrderCache = ref<
  Map<string, Map<string, { id: string; baseId: baseSkillId; originalCategory: Category; index: number }>>
>(new Map())

// 全局技能原始状态缓存，用于记录技能的初始状态
const globalSkillOriginalState = ref<Map<string, { baseId: baseSkillId; originalCategory: Category }>>(new Map())

// 监听战斗状态变化，在战斗开始时建立技能原始状态快照
watch(
  () => store.battleState,
  newBattleState => {
    if (newBattleState && newBattleState.players) {
      // 遍历所有玩家的所有宠物的所有技能，建立原始状态快照
      newBattleState.players.forEach(player => {
        if (player.team) {
          player.team.forEach(pet => {
            if (pet && pet.skills) {
              pet.skills.forEach(skill => {
                if (!skill.isUnknown && !globalSkillOriginalState.value.has(skill.id)) {
                  // 只有在首次遇到技能时才记录其原始状态
                  const skillData = gameDataStore.getSkill(skill.baseId)
                  globalSkillOriginalState.value.set(skill.id, {
                    baseId: skill.baseId,
                    originalCategory: skillData?.category || skill.category,
                  })
                }
              })
            }
          })
        }
      })
    }
  },
  { deep: true, immediate: true },
)

// 监听当前玩家的活跃宠物变化，清理不相关的缓存
watch(
  () => currentPlayer.value?.activePet,
  (newActivePet, oldActivePet) => {
    if (newActivePet !== oldActivePet) {
      // 当活跃宠物变化时，清理旧的缓存（保留当前宠物的缓存）
      const keysToDelete: string[] = []
      for (const [key] of skillOrderCache.value) {
        if (key !== newActivePet) {
          keysToDelete.push(key)
        }
      }
      keysToDelete.forEach(key => skillOrderCache.value.delete(key))
    }
  },
)

const availableSkills = computed<SkillMessage[]>(() => {
  if (!currentPlayer.value?.activePet || (switchSkills.value.length && !plan.value)) return []

  const petId = draftPet.value ?? currentPlayer.value.activePet
  const skills = store.getPetById(petId)?.skills?.filter(skill => !skill.isUnknown) ?? []

  // 初始化或更新技能顺序缓存
  const cacheKey = petId
  const existingOrderMap = skillOrderCache.value.get(cacheKey)

  // 检查是否需要重新初始化缓存
  const needsReinit =
    !existingOrderMap ||
    existingOrderMap.size !== skills.length ||
    skills.some(skill => !existingOrderMap.has(skill.id))

  if (needsReinit) {
    const orderMap = new Map<string, { id: string; baseId: baseSkillId; originalCategory: Category; index: number }>()

    skills.forEach((skill, index) => {
      // 泛用化逻辑：获取技能的原始属性
      let originalBaseId = skill.baseId
      let originalCategory = skill.category

      // 检查是否已经缓存了这个技能的原始信息
      const existingCache = existingOrderMap?.get(skill.id)
      if (existingCache) {
        // 如果已经缓存，使用缓存的原始信息（这是最可靠的）
        originalBaseId = existingCache.baseId
        originalCategory = existingCache.originalCategory
      } else {
        // 首次在当前宠物中遇到这个技能，尝试从全局原始状态缓存获取
        const globalOriginalState = globalSkillOriginalState.value.get(skill.id)
        if (globalOriginalState) {
          // 使用全局缓存的原始状态
          originalBaseId = globalOriginalState.baseId
          originalCategory = globalOriginalState.originalCategory
        } else {
          // 如果全局缓存中也没有，说明这是一个新技能
          // 记录当前状态作为原始状态
          const currentSkillData = gameDataStore.getSkill(skill.baseId)
          if (currentSkillData) {
            originalBaseId = skill.baseId
            originalCategory = currentSkillData.category
            // 同时更新全局缓存
            globalSkillOriginalState.value.set(skill.id, {
              baseId: skill.baseId,
              originalCategory: currentSkillData.category,
            })
          } else {
            // 最后的回退方案
            originalBaseId = skill.baseId
            originalCategory = skill.category
            globalSkillOriginalState.value.set(skill.id, {
              baseId: skill.baseId,
              originalCategory: skill.category,
            })
          }
        }
      }

      orderMap.set(skill.id, {
        id: skill.id,
        baseId: originalBaseId,
        originalCategory: originalCategory,
        index: index,
      })
    })

    skillOrderCache.value.set(cacheKey, orderMap)
  }

  const orderMap = skillOrderCache.value.get(cacheKey)!

  // 创建稳定的技能数组，按照缓存的顺序排列
  const stableSkills = skills
    .map(skill => {
      const cachedInfo = orderMap.get(skill.id)
      if (!cachedInfo) return null

      // 创建一个新的技能对象，避免直接引用store中可能变化的对象
      return {
        // 复制所有技能属性，但使用稳定的标识符
        id: skill.id,
        baseId: skill.baseId,
        category: skill.category,
        element: skill.element,
        target: skill.target,
        multihit: skill.multihit,
        sureHit: skill.sureHit,
        tag: skill.tag || [],
        power: skill.power,
        accuracy: skill.accuracy,
        rage: skill.rage,
        priority: skill.priority,
        isUnknown: skill.isUnknown,
        modifierState: skill.modifierState,

        // 添加稳定的UI标识符
        _originalBaseId: cachedInfo.baseId,
        _originalCategory: cachedInfo.originalCategory,
        _stableIndex: cachedInfo.index,
        _stableId: `${petId}-skill-${cachedInfo.index}`,
      }
    })
    .filter(skill => skill !== null)
    .sort((a, b) => a!._stableIndex - b!._stableIndex) // 按照原始顺序排序

  return stableSkills as SkillMessage[]
})

// 获取技能的 modifier 信息
const getSkillModifierInfo = (skill: SkillMessage, attributeName: string) => {
  // 技能的 modifier 信息直接从技能的 modifierState 中获取
  if (!skill.modifierState) return undefined

  // 在技能的 modifierState 中查找对应的属性
  return getNumericAttributeModifier(skill.modifierState, attributeName)
}

// 计算技能对敌方精灵的属性克制倍率
const getTypeEffectiveness = (skill: SkillMessage) => {
  // 获取敌方当前出战精灵
  const opponentActivePet = opponentPlayer.value?.team?.find(pet => pet.id === opponentPlayer.value?.activePet)
  if (!opponentActivePet || !skill.element) return 1

  // 从ELEMENT_CHART获取克制倍率
  const effectiveness = gameDataStore.elementMultipliers[skill.element]?.[opponentActivePet.element]
  return effectiveness !== undefined ? effectiveness : 1
}

const handleSkillClick = (skillId: string) => {
  const action = skillAction(skillId)
  if (action?.type === 'switch-skill' && currentPlayer.value) {
    const activePet = store.getPetById(currentPlayer.value.activePet)
    store.sendplayerSelection(staySkillAction(action, activePet) ?? action)
  } else if (action) store.sendplayerSelection(action)
  panelState.value = PanelState.SKILLS
}

const handlePetSelect = (petId: string) => {
  const choice = switchSkills.value.find(action => action.pet === petId)
  if (choice) {
    draftPet.value = choice.pet
    panelState.value = PanelState.SKILLS
    return
  }
  // 优先尝试正常的精灵切换
  const switchAction = turnActions.value.find(a => a.type === 'switch-pet' && a.pet === petId)
  if (switchAction) {
    store.sendplayerSelection(switchAction)
    panelState.value = PanelState.SKILLS
    return
  }

  // 击破奖励回合时，如果点击的是当前在场精灵，则执行空过操作
  if (waitAction.value && petId === currentPlayer.value?.activePet) {
    store.sendplayerSelection(waitAction.value)
    panelState.value = PanelState.SKILLS
  }
}

const submittingSurrender = ref(false)
const canSurrender = computed(() => {
  const state = store.battleState
  return (
    !!store.battleInterface &&
    !isReplayMode.value &&
    !isSpectatorMode.value &&
    !selfDisconnected.value &&
    !submittingSurrender.value &&
    !store.battleEndReceived &&
    !store.isBattleEnd &&
    !!state?.players.some(player => player.id === store.playerId) &&
    (state.status === BattleStatusEnum.OnBattle || state.currentPhase === BattlePhase.TeamSelectionPhase)
  )
})

const handleEscape = async () => {
  if (!canSurrender.value || showCustomConfirm.value) return
  const system = store.battleInterface
  const player = store.playerId as playerId
  const confirmed = await showCustomConfirmDialog(
    i18next.t('surrender-confirm-title', {
      ns: 'battle',
      defaultValue: '确认投降',
    }),
    i18next.t('surrender-confirm-message', {
      ns: 'battle',
      defaultValue: '确定要投降吗？投降后将直接结束战斗。',
    }),
  )

  if (!confirmed || !canSurrender.value || system !== store.battleInterface || player !== store.playerId) return
  submittingSurrender.value = true
  try {
    await store.sendplayerSelection({ type: 'surrender', player })
  } finally {
    submittingSurrender.value = false
  }
}

// 团队选择事件处理
const onTeamSelectionChange = (selection: BattleTeamSelection) => {
  currentTeamSelection.value = selection
}

const onTeamSelectionConfirm = async (selection: BattleTeamSelection) => {
  try {
    const teamSelectionAction: TeamSelectionAction = {
      type: 'team-selection' as const,
      player: store.playerId as playerId,
      selectedPets: selection.selectedPets,
      starterPetId: selection.starterPetId,
    }

    store.errorMessage = null
    await store.sendplayerSelection(teamSelectionAction)
    selectionSubmitted.value = !store.errorMessage
  } catch (error) {
    console.error('团队选择提交失败:', error)
  }
}

const onTeamSelectionTimeout = () => {
  // 超时时使用默认选择
  if (currentPlayerTeam.value.length > 0) {
    const defaultSelection: BattleTeamSelection = {
      selectedPets: currentPlayerTeam.value
        .slice(0, teamSelectionConfig.value?.maxTeamSize || 6)
        .map((pet: PetMessage) => pet.id),
      starterPetId: currentPlayerTeam.value[0]?.id || ('' as petId),
    }
    onTeamSelectionConfirm(defaultSelection)
  }
}

// 断线事件处理器引用，用于防止重复注册和清理
let opponentDisconnectedHandler: ((data: { disconnectedPlayerId: string; graceTimeRemaining: number }) => void) | null =
  null
let opponentReconnectedHandler: ((data: { reconnectedPlayerId: string }) => void) | null = null

// 设置掉线重连事件处理
const setupDisconnectHandlers = () => {
  if (store.battleSource !== 'online') return

  // 防止重复注册
  if (opponentDisconnectedHandler || opponentReconnectedHandler) {
    return
  }

  // 监听对手掉线事件
  opponentDisconnectedHandler = (data: { disconnectedPlayerId: string; graceTimeRemaining: number }) => {
    opponentDisconnected.value = true
    disconnectGraceTime.value = Math.ceil(data.graceTimeRemaining / 1000) // 转换为秒

    // 启动倒计时
    if (disconnectTimer.value) {
      clearInterval(disconnectTimer.value)
    }

    disconnectTimer.value = window.setInterval(() => {
      disconnectGraceTime.value--
      if (disconnectGraceTime.value <= 0) {
        clearInterval(disconnectTimer.value!)
        disconnectTimer.value = null
        // 倒计时结束，等待服务器通知战斗结果
      }
    }, 1000)
  }

  // 监听对手重连事件
  opponentReconnectedHandler = () => {
    opponentDisconnected.value = false

    if (disconnectTimer.value) {
      clearInterval(disconnectTimer.value)
      disconnectTimer.value = null
    }
  }

  battleClientStore.on('opponentDisconnected', opponentDisconnectedHandler)
  battleClientStore.on('opponentReconnected', opponentReconnectedHandler)
}

// 清理断线事件处理器
const cleanupDisconnectHandlers = () => {
  if (opponentDisconnectedHandler) {
    battleClientStore.off('opponentDisconnected', opponentDisconnectedHandler)
    opponentDisconnectedHandler = null
  }
  if (opponentReconnectedHandler) {
    battleClientStore.off('opponentReconnected', opponentReconnectedHandler)
    opponentReconnectedHandler = null
  }
}

const exitBattleBecauseServerClosed = async (reason: string) => {
  if (props.replayMode || exitingBecauseServerClosed.value) return
  if (router.currentRoute.value.name !== 'Battle') return

  exitingBecauseServerClosed.value = true
  skipSurrenderOnUnmount.value = true
  store.isBattleEnd = true
  store.availableActions = []
  store.waitingForResponse = false

  console.warn('Battle ended on server, leaving battle page', { reason })
  await router.replace({ path: '/' })
}

const battleResult = computed(() => {
  if (!store.isBattleEnd) return ''
  if (isSpectatorMode.value && store.victor) {
    const winner = store.battleState?.players.find(player => player.id === store.victor)
    return winner ? `${winner.name} 获胜` : '对战结束'
  }
  return store.victor === store.playerId ? '胜利！' : store.victor ? '失败...' : '平局'
})

const isSkillAvailable = (skillId: skillId) => {
  return !!skillAction(skillId)
}

const isPetSwitchable = (petId: petId) => {
  return turnActions.value.some(a => (a.type === 'switch-pet' || a.type === 'switch-skill') && a.pet === petId)
}

// 检查精灵是否可以被选择（包括击破奖励回合的当前在场精灵）
const isPetSelectable = (petId: petId) => {
  // 正常情况下，检查是否可以切换
  if (isPetSwitchable(petId)) {
    return true
  }

  // 击破奖励回合时，当前在场精灵也可以被选择（用于空过）
  if (waitAction.value && petId === currentPlayer.value?.activePet) {
    return true
  }

  return false
}

// 回放模式相关
const isReplayMode = computed(() => props.replayMode)

// 观战模式相关
const isSpectatorMode = computed(() => {
  // 检查props中的观战模式设置
  if (props.spectatorMode) return true

  // 检查URL查询参数中的观战标记
  const spectateParam = route.query.spectate
  if (spectateParam === 'true') return true

  return false
})
watch(canSurrender, allowed => {
  if (!allowed && showCustomConfirm.value) handleCustomConfirm(false)
})
watch(switchSkills, choices => {
  if (!choices.length) {
    draftPet.value = undefined
    return
  }
  if (choices.some(action => action.pet === draftPet.value)) return
  draftPet.value = choices.find(action => action.pet === store.currentPlayer?.activePet)?.pet
  panelState.value = draftPet.value ? PanelState.SKILLS : PanelState.PETS
})

const finishedReport = computed(() => {
  if (!showBattleEndUI.value || isReplayMode.value || !store.battleSource || store.battleSource === 'replay')
    return null
  const source = isSpectatorMode.value ? 'spectator' : store.battleSource
  return buildLocalBattleRecord(store.log, store.battleState, source, store.playerId)
})
const savedBattleId = ref<string>()
const reportSaved = computed(() => !!finishedReport.value && savedBattleId.value === finishedReport.value.id)

function saveFinishedReport() {
  const report = finishedReport.value
  if (report && !reportSaved.value && LocalBattleReportManager.saveReport(report)) savedBattleId.value = report.id
}

const currentReplayTurn = computed(() => store.currentReplayTurn)
const totalReplayTurns = computed(() => store.totalReplayTurns)
// 用于显示的回合数（从1开始）
const currentReplayTurnNumber = computed(() => store.currentReplayTurnNumber)
const totalReplayTurnNumber = computed(() => store.totalReplayTurnNumber)

// 自动播放相关
const isPlaying = ref(false)
let playbackTimer: ReturnType<typeof setTimeout> | null = null
const isPlayingAnimations = ref(false) // 是否正在播放动画
const pendingPause = ref(false) // 是否有待执行的暂停

// 综合加载状态管理
let battleDisposed = false
let releasePreparationWait: (() => void) | undefined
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
const battlePresentationReady = computed(() => isFullyLoaded.value && loadingFinished.value)
const isReplayFullyLoaded = ref(false)
const resourceAttempt = ref(0)

provide(
  battleTooltipsDisabledKey,
  computed(
    () =>
      !battlePresentationReady.value ||
      showOrientationHint.value ||
      (showTeamSelectionPanel.value && !isSpectatorMode.value) ||
      showCustomConfirm.value ||
      battleViewStore.showLogDetail,
  ),
)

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
  const starters = sides.flatMap(({ sprite }) => {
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
  if (isFullyLoaded.value) isReplayFullyLoaded.value = props.replayMode && store.replaySnapshots.length > 0
}

// The battle stays frozen behind the loading screen: the ready handshake, music and
// the entry animation start only after the loader has finished its exit.
let startupRunning = false
async function enterBattle(continuing = false) {
  if (startupRunning || battleEntered.value) return
  startupRunning = true
  startupError.value = null
  try {
    if (!messageSubscription) {
      await setupMessageSubscription()
      if (!continuing) setupDisconnectHandlers()
    }
    // The other client may still be preparing its starting sprites.
    const handshakeTimeoutMs = 15 * 60_000
    const isPlayer = store.battleState?.players.some(player => player.id === store.playerId)
    if (isPlayer && !playerReadySent) {
      await withDeadline(store.ready(), handshakeTimeoutMs, '对战连接超时')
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
    initialEntranceRunning = true
    petsShown.value = true
    try {
      if (continuing) {
        restorePetContainers()
        const right = rightPetRef.value
        if (right?.$el) {
          right.activateLoadedSwf()
          await right.setState(ActionState.IDLE)
          playPetSound(rightActiveSpecies.value?.id, rightSkin.value?.cry)
          gsapSet(right.$el, { x: 250, opacity: 0 })
          await animatePetTransition(right, 0, 1, 0.32, 'power2.out')
        }
      } else await initialPetEntryAnimation()
    } finally {
      initialEntranceRunning = false
    }
    battleEntered.value = true
  } catch (cause) {
    if (!battleDisposed) startupError.value = cause instanceof Error ? cause.message : '对战连接失败'
  } finally {
    startupRunning = false
  }
}

const checkReplayLoadingStatus = async () => {
  isReplayFullyLoaded.value = isFullyLoaded.value && store.replaySnapshots.length > 0
}
const retryReplayLoading = async () => {
  await initializeBattleResources()
}

const goBackFromReplay = async () => {
  stopPlayback()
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
  if (route.query.matchmaking === 'true') await usePrivateRoomStore().leaveRoom()
  if (previewEndpoint.value) {
    await returnToPreviewSetup(router, previewEndpoint.value)
    return
  }
  router.push(isLocalBattle.value ? '/local-battle' : { name: 'Lobby' })
}

const navigateToHome = async () => {
  if (props.expedition) return emit('pause')
  if (isFullscreen.value) {
    await exitFullscreen()
  }
  if (route.query.matchmaking === 'true') {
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

const nextTurn = () => {
  cancelSpriteWaits()
  resetBattleEffects()
  store.nextReplayTurn()
}

const previousTurn = () => {
  cancelSpriteWaits()
  resetBattleEffects()
  store.previousReplayTurn()
}

function seekReplay(event: Event) {
  cancelSpriteWaits()
  resetBattleEffects()
  store.setReplayTurn((event.currentTarget as HTMLInputElement).valueAsNumber)
}

// 播放控制
const togglePlayback = async () => {
  // 如果还未完全加载，不允许播放
  if (!isReplayFullyLoaded.value) {
    return
  }

  if (isPlaying.value) {
    // 如果正在播放动画，设置待暂停标志，否则立即暂停
    if (isPlayingAnimations.value) {
      pendingPause.value = true
    } else {
      stopPlayback()
    }
  } else {
    await startPlayback()
  }
}

const startPlayback = async () => {
  if (currentReplayTurn.value >= totalReplayTurns.value) {
    // 如果已经在最后一回合，从头开始
    store.setReplayTurn(0)
    // 等待一个tick确保状态更新完成
    await nextTick()
  }

  isPlaying.value = true
  scheduleNextTurn()
}

const stopPlayback = () => {
  isPlaying.value = false
  pendingPause.value = false // 清除待暂停标志
  if (playbackTimer) {
    clearTimeout(playbackTimer)
    playbackTimer = null
  }
}

const scheduleNextTurn = async () => {
  if (!isPlaying.value) return

  // 播放当前回合的动画（自动播放模式，不自动推进）
  await playCurrentTurnAnimations(false)

  // 检查是否在动画播放期间被停止
  if (!isPlaying.value) return

  playbackTimer = setTimeout(() => {
    if (currentReplayTurn.value < totalReplayTurns.value) {
      store.nextReplayTurn()

      // 检查是否有待暂停标志，如果有则在推进状态后暂停
      if (pendingPause.value) {
        stopPlayback() // 执行待暂停操作
        return
      }

      scheduleNextTurn() // 继续下一回合
    } else {
      // 播放完毕，停止播放
      stopPlayback()
    }
  }, 1000)
}

// 播放当前回合的动画（通过消息订阅系统）
const playCurrentTurnAnimations = async (autoAdvance = false) => {
  if (!isReplayMode.value || isPlayingAnimations.value) return

  isPlayingAnimations.value = true

  try {
    // 开始播放当前回合的动画
    await store.playReplayTurnAnimations(currentReplayTurn.value)

    // 只有在手动播放（非自动播放）时才自动推进到下一个快照
    if (autoAdvance && currentReplayTurn.value < totalReplayTurns.value) {
      store.nextReplayTurn()
    }
  } catch (error) {
    console.error('Error playing turn animations:', error)
  } finally {
    isPlayingAnimations.value = false
  }
}

async function animatePetTransition(
  petSprite: InstanceType<typeof PetSprite> | null,
  targetX: number,
  targetOpacity: number,
  duration: number,
  ease: string,
  onCompleteCallback?: () => void,
) {
  if (petSprite && petSprite.$el && (targetOpacity === 0 ? petSprite.$el.offsetParent !== null : true)) {
    const config = {
      x: targetX,
      opacity: targetOpacity,
      duration,
      ease,
      onComplete: onCompleteCallback,
    }
    if (animationController) {
      return animationController.gsapManager.createTweenPlayback(petSprite.$el, {
        ...config,
        id: `move-${++gsapIdCounter}`,
      }).finished
    }
    return new Promise<void>(resolve => {
      gsap.to(petSprite.$el, {
        ...config,
        onComplete: () => {
          onCompleteCallback?.()
          resolve()
        },
        onInterrupt: resolve,
      })
    })
  }
  return Promise.resolve()
}

const switchMovieWaitMs = 350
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
  const operation = (async () => {
    await sprite.setState(ActionState.PRESENT).catch(() => {})
    await new Promise<void>(resolve => setTimeout(resolve, presentRevealDelayMs))
    gsapSet(sprite.$el, { opacity: 1 })
    await Promise.race([completed, new Promise<void>(resolve => setTimeout(resolve, presentTimeoutMs))])
  })()
  try {
    await (signal ? waitForAnimationOperation(operation, signal) : operation)
  } finally {
    stop()
    gsapSet(sprite.$el, { opacity: 1 })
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
  const oldPetSprite = petSprites.value[side]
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
        console.warn('Failed to start switch animation tracking:', error)
      }
    }

    assertExecution(execution)
    if (battleRenderer.value !== 'image')
      spriteTransition.value = { side, nextPresentation: switchPresentation(petSwitchMessage) }
    await animatePetTransition(oldPetSprite, offScreenX, 0, animationDuration, 'power2.in')

    await applyAnimationDelta(petSwitchMessage, execution)
    spriteTransition.value = null
    await nextTick()
    assertExecution(execution)

    const newPetSprite = petSprites.value[side]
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

const spriteWaits = new Set<() => void>()
function cancelSpriteWaits() {
  for (const finish of [...spriteWaits]) finish()
}
async function useSkillAnimate(messages: BattleMessage[], missedEntirely: boolean): Promise<void> {
  const execution = runningExecution
  assertExecution(execution)
  const useSkill = messages.find(m => m.type === BattleMessageType.SkillUse)
  if (!useSkill) return

  const side = getTargetSide(useSkill.data.user)
  spriteTransition.value = { side }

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

  await applyAnimationDelta(useSkill, execution)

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
      // 显示climax特效
      climaxEffectSide.value = side
      showClimaxEffect.value = true

      // 创建黑屏遮罩和启动全屏震动效果
      createClimaxBlackScreen()
      startClimaxScreenShake()

      // 播放特效动画并等待完成
      if (climaxEffectRef.value) {
        await new Promise<void>(resolve => {
          const timer = setTimeout(() => handleClimaxComplete(), 8000)
          // 创建一个临时的完成处理器
          const handleClimaxComplete = () => {
            // 移除事件监听器
            clearTimeout(timer)
            spriteWaits.delete(handleClimaxComplete)
            emitter.off('climax-effect-complete', handleClimaxComplete)
            resolve()
          }

          // 监听特效完成事件
          spriteWaits.add(handleClimaxComplete)
          emitter.on('climax-effect-complete', handleClimaxComplete)

          // 播放特效
          climaxEffectRef.value!.play()
        })
      }
      assertExecution(execution)
      if (!missedEntirely) playSkillSound(baseSkillId, appearance?.sfx)
    }
    assertExecution(execution)
    // Register before playback. Missing hit markers fall back to completion, never an early timer.
    const animationWait = useImageEffect ? playImageSkill(side, category) : waitForSkillAnimation(emitter, side, state)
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
  const targetPetSprite = petSprites.value[targetSide]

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
          if (currentHp <= 0 && availableState.includes(ActionState.DEAD)) {
            targetPetSprite.setState(ActionState.DEAD)
          } else if (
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
          damageData.damage,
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

// Climax全屏黑屏遮罩
let climaxBlackScreenElement: HTMLElement | null = null

const createClimaxBlackScreen = () => {
  if (!battleViewRef.value || climaxBlackScreenElement) return

  // 使用渲染函数创建黑屏遮罩
  const blackScreenVNode = h('div', {
    style: {
      position: 'absolute',
      top: '0',
      left: '0',
      width: '100%',
      height: '100%',
      backgroundColor: 'black',
      pointerEvents: 'none',
      zIndex: Z_INDEX.CLIMAX_BLACK_SCREEN.toString(),
    },
  })

  const tempHost = document.createElement('div')
  battleViewRef.value.appendChild(tempHost)
  render(blackScreenVNode, tempHost)

  climaxBlackScreenElement = tempHost.firstChild as HTMLElement
  if (!climaxBlackScreenElement) {
    battleViewRef.value?.removeChild(tempHost)
  }
}

const removeClimaxBlackScreen = () => {
  if (!battleViewRef.value || !climaxBlackScreenElement) return

  const tempHost = climaxBlackScreenElement.parentElement
  if (tempHost) {
    render(null, tempHost)
    if (battleViewRef.value.contains(tempHost)) {
      battleViewRef.value.removeChild(tempHost)
    }
  }
  climaxBlackScreenElement = null
}

// Climax全屏震动效果
const startClimaxScreenShake = () => {
  if (!battleCameraRef.value || effectiveMotion.value !== 'standard') return

  const shakeIntensity = (20 + Math.random() * 30) * battleViewScale.value
  const shakeAngle = Math.random() * Math.PI * 2
  const shakeX = Math.cos(shakeAngle) * shakeIntensity
  const shakeY = Math.sin(shakeAngle) * shakeIntensity

  const shakeAnimation = gsapTo(battleCameraRef.value, {
    x: shakeX,
    y: shakeY,
    duration: 0.05,
    repeat: -1,
    yoyo: true,
    ease: 'power1.inOut',
  })

  ;(battleCameraRef.value as unknown as HTMLElement & Record<string, unknown>)._climaxShakeAnimation = shakeAnimation
}

const stopClimaxScreenShake = () => {
  if (!battleCameraRef.value) return

  const el = battleCameraRef.value as unknown as HTMLElement & Record<string, unknown>
  const shakeAnimation = el._climaxShakeAnimation as gsap.core.Tween | undefined
  if (shakeAnimation) {
    shakeAnimation.kill()
    delete el._climaxShakeAnimation
  }

  // 恢复到正确的状态
  gsapSet(battleCameraRef.value, {
    x: 0,
    y: 0,
  })

  // 移除黑屏遮罩
  removeClimaxBlackScreen()
}

watch(effectiveMotion, () => {
  resetBattleEffects()
  stopClimaxScreenShake()
})

// 处理climax特效完成
const handleClimaxEffectComplete = () => {
  showClimaxEffect.value = false
  climaxEffectSide.value = null

  // 停止震动效果和移除黑屏遮罩
  stopClimaxScreenShake()

  // 发出特效完成事件
  emitter.emit('climax-effect-complete')
}

// 计算特效位置
const getClimaxEffectStyle = () => {
  if (!climaxEffectSide.value) return {}

  // 根据精灵位置计算特效位置
  const isLeft = climaxEffectSide.value === 'left'

  return {
    // 设置特效容器大小 - 大一倍
    width: '1600px',
    height: '1600px',
    // 定位到1/3位置
    left: isLeft ? '33.33%' : '66.67%',
    top: '50%',
    // 居中对齐
    transform: 'translate(-50%, -50%)',
  }
}

const getTargetSide = (targetPetId: string): 'left' | 'right' => {
  const isCurrentPlayerPet = currentPlayer.value?.team?.some(p => p.id === targetPetId)
  return isCurrentPlayerPet ? 'left' : 'right'
}

let detachBattlePage: (() => void) | undefined
let messageSubscription: { unsubscribe: () => void } | null = null
type MessageAnimationTask = (() => Promise<void>) & { messages?: BattleMessage[]; isCurrent?: () => boolean }
const animationQueue = store.animateQueue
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
  for (const sprite of [leftPetRef.value, rightPetRef.value]) {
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

// Subscribe to animation queue - tracks animation state via controller when available
const animatesubscribe = animationQueue
  .pipe(
    concatMap(task =>
      defer(() => {
        if (battleDisposed || !animationController) return of(null)
        const controller = animationController
        const execute = (): ReturnType<typeof of> | ReturnType<typeof from> =>
          from(controller.waitUntilReady()).pipe(
            concatMap(ready => {
              if (!ready || battleDisposed || (task as MessageAnimationTask).isCurrent?.() === false) return of(null)
              const firstMessage = (task as MessageAnimationTask).messages?.[0]
              const skill = firstMessage?.type === BattleMessageType.SkillUse ? firstMessage : undefined
              const switchMessage = firstMessage?.type === BattleMessageType.PetSwitch ? firstMessage : undefined
              const petId = skill?.data.user ?? switchMessage?.data.toPet
              const category = skill ? gameDataStore.getSkill(skill.data.baseSkill)?.category : undefined
              const execution = controller.beginAnimation({
                messageType: firstMessage?.type ?? BattleMessageType.TurnAction,
                side: petId ? getTargetSide(petId) : 'left',
                petId,
                skillId: skill?.data.skill,
                sequenceId: firstMessage?.sequenceId ?? store.lastProcessedSequenceId,
                expectedDuration: skill ? (category === Category.Climax ? 20000 : 5000) : 10000,
              })
              if (!execution) return execute()
              runningExecution = execution
              animating.value = true
              execution.signal.addEventListener(
                'abort',
                () => {
                  if (runningExecution !== execution) return
                  cancelSpriteWaits()
                  resetBattleEffects()
                  stopClimaxScreenShake()
                  restorePetContainers()
                  spriteTransition.value = null
                },
                { once: true },
              )
              controller.onAnimationPlaying(execution)
              return from(waitForAnimationOperation(Promise.resolve().then(task), execution.signal, 60000)).pipe(
                catchError(async err => {
                  if (!(err instanceof DOMException && err.name === 'AbortError')) {
                    console.error('动画执行失败:', err)
                    if (controller.isTaskCurrent(execution)) controller.healthMonitor.forceRecovery()
                  }
                  // Connection recovery owns its snapshot. For local animation failures,
                  // finish remaining message deltas without replaying effects before advancing the queue.
                  if (battleDisposed || !controller.stateMachine.canAcceptNewTask) return null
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
                  if (runningExecution === execution) {
                    restorePetContainers()
                    spriteTransition.value = null
                    runningExecution = null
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

// 初始化自适应缩放
const initAdaptiveScaling = () => {
  if (!battleContainerRef.value) return

  // 设置ResizeObserver监听父容器大小变化
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(entries => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect
        // 更新battleViewStore中的容器尺寸
        battleViewStore.setContainerSize(width, height)
      }
    })

    // 开始观察父容器
    resizeObserver.observe(battleContainerRef.value)

    // 启用自适应缩放模式
    battleViewStore.setAdaptiveScaling(true)

    // 初始设置容器尺寸
    const rect = battleContainerRef.value.getBoundingClientRect()
    battleViewStore.setContainerSize(rect.width, rect.height)
  }
}

// 清理自适应缩放
const cleanupAdaptiveScaling = () => {
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }

  // 禁用自适应缩放模式
  battleViewStore.setAdaptiveScaling(false)
}

onMounted(async () => {
  // 初始化自适应缩放
  await nextTick() // 确保DOM已渲染
  initAdaptiveScaling()

  // Lazily create AnimationController after DOM is ready
  animationController = new AnimationController(store as never)
  if (props.expedition) {
    animationController.start()
    isFullyLoaded.value = true
    loadingFinished.value = true
    void prepareFeedbackArtwork().catch(() => {})
    return
  }

  // VueUse的useFullscreen会自动处理全屏状态监听，无需手动添加事件监听器

  // 开始加载所有资源
  await initializeBattleResources()
  if (battleDisposed) return

  // 等待加载完成后再进行后续初始化
  await new Promise<void>(resolve => {
    let unwatch: (() => void) | null = null
    releasePreparationWait = resolve
    unwatch = watch(
      isFullyLoaded,
      loaded => {
        if (loaded) {
          unwatch?.()
          resolve()
        }
      },
      { immediate: true },
    )
  })

  if (battleDisposed) return
  // Resource preparation can legitimately have no available actions yet.
  animationController.start()
  // 检查是否是回放模式
  if (props.replayMode) {
    // 回放模式也需要消息订阅来处理动画
    try {
      await setupMessageSubscription()
    } catch (error) {
      console.error('Failed to setup message subscription for replay mode:', error)
    }

    // 等待一小段时间确保订阅完全设置好
    await new Promise(resolve => setTimeout(resolve, 100))

    // 检查加载状态
    try {
      await checkReplayLoadingStatus()
    } catch (error) {
      console.error('Failed to check replay loading status:', error)
    }

    // 在回放模式下，不自动播放第0回合动画，保持初始状态
    // 用户可以手动点击播放按钮来开始回放
    return
  }
})

watch(battlePresentationReady, presented => {
  if (!presented || battleDisposed) return
  startMusic()
  if (!props.replayMode) void enterBattle()
})

watch(
  () => props.expedition?.step,
  async (step, previous) => {
    if (step === undefined || previous === undefined || battleDisposed) return
    battleEntered.value = false
    playerReadySent = false
    draftPet.value = undefined
    panelState.value = PanelState.SKILLS
    globalSkillOriginalState.value.clear()
    messageSubscription?.unsubscribe()
    messageSubscription = null
    detachBattlePage?.()
    await nextTick()
    if (!battleDisposed) await enterBattle(true)
  },
)

// 设置消息订阅
const setupMessageSubscription = async () => {
  const createTasks = () =>
    store._messageSubject.pipe(
      concatMap(msg => {
        if (msg.type === BattleMessageType.SkillUse) {
          return collectSkillMessages(store._messageSubject, msg).pipe(
            mergeMap(({ messages, missedEntirely }) => {
              const task = async () => {
                const execution = runningExecution
                assertExecution(execution)
                const batch = planAnimationMessages(messages, store.lastProcessedSequenceId)
                if (!batch.pending.length) return
                // A snapshot inside a skill group covers only its prefix.
                if (!batch.animate || animationController?.stateMachine.shouldSkipAnimation) {
                  for (const m of batch.pending) {
                    await applyAnimationDelta(m, execution)
                  }
                } else {
                  await useSkillAnimate(messages, missedEntirely)
                }
                assertExecution(execution)
              }
              return of(Object.assign(task, { messages }))
            }),
          )
        }
        const task = async () => {
          const execution = runningExecution
          assertExecution(execution)
          if (store.isApplied(msg)) return
          try {
            // Skip animation if state machine is catching up or recovering
            const shouldSkip = animationController?.stateMachine.shouldSkipAnimation ?? false

            if (msg.type === BattleMessageType.PetSwitch) {
              if (shouldSkip) {
                // Apply state delta directly without animation
                await applyAnimationDelta(msg, execution)
              } else {
                // 对于 PetSwitch，状态更新由 switchPetAnimate 内部精确控制时机
                await switchPetAnimate(msg.data.toPet, getTargetSide(msg.data.toPet), msg as PetSwitchMessage)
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
                    if (!props.replayMode) panelState.value = PanelState.SKILLS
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
            console.error('Error executing message task for:', msg.type, error)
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
        return createTasks()
      }),
    )
    .subscribe(task => {
      const owner = generation
      animationQueue.next(Object.assign(task, { isCurrent: () => generation === owner }))
    })
  detachBattlePage = store.attachBattlePage()
}

onUnmounted(async () => {
  const departingBattle = store.battleInterface
  const wasOnlineBattle = store.battleSource === 'online'
  battleDisposed = true
  releaseBattleStateWait?.()
  cancelSpriteWaits()
  releasePreparationWait?.()
  preparation.cancel()
  releaseBattleStartWait?.()
  // Destroy AnimationController
  if (animationController) {
    animationController.destroy()
    animationController = null
  }

  // 清理播放定时器
  emitter.all.clear()

  stopPlayback()

  // 清理订阅和动画
  detachBattlePage?.()
  messageSubscription?.unsubscribe()
  animatesubscribe.unsubscribe()
  cleanupBattleAnimations()
  emitter.all.clear()

  // 清理 Climax 震动动画
  stopClimaxScreenShake()

  // 清理自适应缩放
  cleanupAdaptiveScaling()

  // VueUse的useFullscreen会自动清理事件监听器，无需手动清理

  // 停止音乐
  stopMusic()

  // 清理掉线计时器
  if (disconnectTimer.value) {
    clearInterval(disconnectTimer.value)
    disconnectTimer.value = null
  }

  // 清理断线事件处理器
  cleanupDisconnectHandlers()

  // 如果是观战模式，主动通知后端离开观战
  if (wasOnlineBattle && isSpectatorMode.value) {
    try {
      await battleClientStore.leaveSpectateBattle()
    } catch (err) {
      console.warn('⚠️ Failed to leave spectate battle:', err)
    }
  }

  // 清理战斗状态 - 观战者不发送surrender
  if (!props.expedition && store.battleInterface === departingBattle) {
    if (isSpectatorMode.value || skipSurrenderOnUnmount.value) {
      await store.resetBattleWithoutSurrender()
    } else {
      await store.resetBattle()
    }
    if (wasOnlineBattle && !store.battleInterface) battleClientStore.resetState()
  }
})

// 监听加载状态变化
watch(
  [() => store.replaySnapshots.length],
  async () => {
    if (isReplayMode.value) {
      await checkReplayLoadingStatus()
    }
  },
  { immediate: true },
)

// 监听petSprite的变化
watch(
  () => [petSprites.value.left, petSprites.value.right],
  async () => {
    if (isReplayMode.value) {
      // 延迟一点时间等待petSprite完全初始化
      await new Promise(resolve => setTimeout(resolve, 200))
      await checkReplayLoadingStatus()
    }
  },
  { deep: true },
)

// 监听自己的连接状态变化
watch(
  () => battleClientStore.currentState.status,
  async (newStatus, oldStatus) => {
    if (store.battleSource !== 'online' || isSpectatorMode.value) return

    if (newStatus === 'disconnected' && oldStatus === 'connected') {
      // 从连接状态变为断线状态
      selfDisconnected.value = true
      reconnecting.value = false
      // Notify animation controller of disconnect
      cancelSpriteWaits()
      resetBattleEffects()
      stopClimaxScreenShake()
      animationController?.onDisconnect()
    } else if (newStatus === 'connecting' && oldStatus === 'disconnected') {
      // 开始重连
      reconnecting.value = true
    } else if (newStatus === 'connected' && (oldStatus === 'disconnected' || oldStatus === 'connecting')) {
      // 重连成功
      selfDisconnected.value = false
      reconnecting.value = false
      // Notify animation controller of reconnect
      if (animationController) {
        const restored = await animationController.onReconnect(store as never)
        if (
          !restored ||
          battleDisposed ||
          battleClientStore.currentState.status !== 'connected' ||
          !animationController?.stateMachine.canAcceptNewTask
        )
          return
        store.errorMessage = null
        restorePetContainers()
        const client = battleClientStore._instance
        if (client?.refreshTimerSnapshotsFromServer) {
          await withDeadline(client.refreshTimerSnapshotsFromServer(), 3000).catch(() => {})
        }
      }
    }
  },
  { immediate: true },
)

watch(
  () => battleClientStore.currentState.battle,
  async newBattleState => {
    if (store.battleSource !== 'online' || isSpectatorMode.value) return

    if (newBattleState === 'ended') {
      await exitBattleBecauseServerClosed('state-ended')
    }
  },
)

watch(
  () => store.isBattleEnd,
  async (newVal, oldVal) => {
    if (newVal && !oldVal) {
      const victor = store.victor
      const leftPet = petSprites.value.left
      const rightPet = petSprites.value.right
      const isVictor = store.victor === currentPlayer.value?.id
      if (props.expedition && isVictor) {
        void rightPet?.setState(ActionState.DEAD)
        void leftPet?.setState(ActionState.IDLE)
        return
      }

      if (victor === null) {
        if (leftPet && leftPet.availableState.includes(ActionState.DEAD)) leftPet.setState(ActionState.DEAD)
        if (rightPet && rightPet.availableState.includes(ActionState.DEAD)) rightPet.setState(ActionState.DEAD)
      } else if (isVictor) {
        if (leftPet && leftPet.availableState.includes(ActionState.WIN)) leftPet.setState(ActionState.WIN)
        if (rightPet && rightPet.availableState.includes(ActionState.DEAD)) rightPet.setState(ActionState.DEAD)
      } else {
        if (leftPet && leftPet.availableState.includes(ActionState.DEAD)) leftPet.setState(ActionState.DEAD)
        if (rightPet && rightPet.availableState.includes(ActionState.WIN)) rightPet.setState(ActionState.WIN)
      }

      showKoBanner.value = true
      playVictorySound()
      if (props.expedition) return
      await nextTick()

      if (koBannerRef.value) {
        const tl = gsapTimeline({
          onComplete: () => {
            showKoBanner.value = false
            // 回放模式下不显示战斗结束UI
            if (!isReplayMode.value) {
              setTimeout(() => {
                showBattleEndUI.value = true
              }, 500)
            }
          },
        })
        gsapSet(koBannerRef.value, { opacity: 0, scale: 0.8, xPercent: -50, yPercent: -50 })
        tl.to(koBannerRef.value, {
          opacity: 1,
          scale: 1,
          xPercent: -50,
          yPercent: -50,
          duration: 0.3,
          ease: 'power2.out',
        })
          .to(koBannerRef.value, { duration: 1.5 })
          .to(koBannerRef.value, {
            opacity: 0,
            scale: 0.8,
            xPercent: -50,
            yPercent: -50,
            duration: 0.3,
            ease: 'power2.in',
          })
      } else {
        // 回放模式下不显示战斗结束UI
        if (!isReplayMode.value) {
          setTimeout(() => {
            showBattleEndUI.value = true
          }, 2000)
        }
      }
    }
  },
)
</script>

<template>
  <div
    ref="battleContainerRef"
    class="battle-viewport"
    :class="{ 'exp-portrait': portraitCommands, 'exp-rest': props.expedition && store.isBattleEnd }"
  >
    <div v-if="bossCue && !store.isBattleEnd" class="exp-cue" role="status">{{ bossCue }}</div>
    <section v-if="portraitCommands && battlePresentationReady" class="exp-commands" aria-label="远征指令">
      <div class="exp-vitals">
        <template v-for="side in [currentPlayer, opponentPlayer]" :key="side?.id">
          <div v-if="side">
            <strong>{{ store.getPetById(side.activePet)?.name }}</strong> · 怒 {{ side.rage }}<br />
            体力 {{ store.getPetById(side.activePet)?.currentHp }} / {{ store.getPetById(side.activePet)?.maxHp }}
          </div>
        </template>
      </div>
      <div class="exp-line">
        <span>第 {{ currentTurn || 1 }} 回合</span>
        <span v-if="!battleActionsReady">结算中…</span>
        <span v-else-if="plan">{{ store.getPetById(plan.pet)?.name }} · 换入后怒气 {{ plan.rage }}</span>
        <span v-else-if="!availableSkills.some(skill => isSkillAvailable(skill.id))">选择队员或空过</span>
      </div>
      <div class="exp-moves">
        <button
          v-for="skill in availableSkills"
          :key="skill.id"
          :disabled="!isSkillAvailable(skill.id)"
          @click="handleSkillClick(skill.id)"
        >
          {{ i18next.t(`${skill.baseId}.name`, { ns: 'skill', nsSeparator: false }) }}
          <small
            >威力 {{ skill.power }} · 怒 {{ skill.rage }}
            <b v-if="skill.power">×{{ getTypeEffectiveness(skill) }}</b></small
          >
        </button>
        <button :disabled="!waitAction" @click="waitAction && store.sendplayerSelection(waitAction)">空过</button>
      </div>
      <div class="exp-switch">
        <button
          v-for="pet in currentPlayerTeam"
          :key="pet.id"
          :aria-pressed="pet.id === (draftPet ?? currentPlayer?.activePet)"
          :disabled="!isPetSwitchable(pet.id)"
          @click="handlePetSelect(pet.id)"
        >
          {{ pet.name }}<small>{{ pet.currentHp }} / {{ pet.maxHp }}</small>
        </button>
      </div>
    </section>
    <div data-testid="battle-actions-ready" :data-ready="battleActionsReady ? 'true' : 'false'" class="sr-only">
      {{ battleActionsReady ? 'ready' : 'pending' }}
    </div>
    <div
      v-if="showOrientationHint"
      class="battle-theme absolute inset-0 flex items-center justify-center bg-black/60"
      :class="Z_INDEX_CLASS.MOBILE_ORIENTATION_HINT"
      @click.self="orientationHintDismissed = true"
      @keydown.esc="orientationHintDismissed = true"
    >
      <section
        role="dialog"
        aria-labelledby="battle-orientation-title"
        class="rounded-xl bg-slate-900 p-5 text-center text-white"
      >
        <h2 id="battle-orientation-title" class="mb-4 text-lg">建议横屏游戏</h2>
        <div class="flex justify-center gap-3">
          <button v-if="fullscreenSupported" class="battle-control" @click="enterFullscreenWithOrientation">
            进入全屏
          </button>
          <button class="battle-control" @click="orientationHintDismissed = true">继续游戏</button>
        </div>
      </section>
    </div>
    <div ref="battleCameraRef" class="battle-camera" :inert="showOrientationHint">
      <div
        class="battle-shell"
        :data-motion="effectiveMotion"
        :style="{ transform: `translate(-50%, -50%) scale(${battleViewScale})` }"
      >
        <BattleLoading
          v-if="!props.expedition && !battlePresentationReady"
          :left="currentPlayer"
          :right="opponentPlayer"
          :tasks="loadingTasks"
          :progress="overallProgress"
          :error="loadingError"
          :replay="isReplayMode"
          :motion="props.expedition ? 'reduced' : effectiveMotion"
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

        <div class="battle-stage" data-testid="battle-stage" :inert="!battlePresentationReady">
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
            class="battle-hud"
            :class="{ 'battle-hud--spt': bossPhases }"
            :style="{ opacity: isFullyLoaded ? 1 : 0 }"
          >
            <BattleStatus
              v-if="currentPlayer"
              :player="currentPlayer"
              :segments="bossPhases ? 1 : undefined"
              side="left"
            />
            <div class="battle-hud__center">
              <BattleFrame />
              <div class="relative">
                <div class="battle-hud__round">{{ i18next.t('turn', { ns: 'battle' }) }} {{ currentTurn || 1 }}</div>
                <div v-if="!isReplayMode && !isSpectatorMode" class="battle-hud__timers">
                  <SimpleBattleTimer type="turn" :player-id="currentPlayer?.id" /><SimpleBattleTimer
                    type="total"
                    :player-id="currentPlayer?.id"
                  />
                </div>
                <div v-if="globalMarks.length" class="battle-hud__marks">
                  <Mark v-for="mark in globalMarks" :key="mark.id" :mark="mark" :replay="isReplayMode" />
                </div>
              </div>
            </div>
            <BattleStatus v-if="opponentPlayer" :player="opponentPlayer" :segments="bossPhases?.length" side="right" />
          </div>
          <div v-if="selfDisconnected" class="battle-notice battle-notice--error" role="status">
            {{ reconnecting ? '连接中断，正在重连…' : '连接已断开，请检查网络连接' }}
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
                :is-active="pet.id === currentPlayer?.activePet"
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
                :is-active="pet.id === opponentPlayer?.activePet"
                position="right"
              />
            </div>
          </div>
          <div v-if="isFullyLoaded && degradedResources.length" class="battle-degraded" role="status">
            {{ degradedResources.join('、') }} · 简化显示
          </div>
          <div v-if="startupError" class="battle-degraded battle-degraded--error" role="alert">
            {{ startupError }}
            <button type="button" class="battle-control" @click="enterBattle()">重试</button>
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
            <!-- Team Selection Panel -->
            <Transition name="fade">
              <div
                v-if="showTeamSelectionPanel && !isSpectatorMode"
                class="absolute inset-0 bg-black/80 flex items-center justify-center"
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
                <!-- 左侧精灵 - 绝对定位在画面左侧 -->
                <PetSprite
                  :key="`left-${resourceAttempt}`"
                  ref="leftPetRef"
                  :image-only="battleRenderer === 'image'"
                  :allow-recovery="!animating"
                  :skin="leftSkin"
                  :presentation="leftPetSpriteAsset"
                  :next-presentation="spriteTransition?.side === 'left' ? spriteTransition.nextPresentation : undefined"
                  class="absolute left-0 top-1/2 -translate-y-1/2 pointer-events-none"
                  :class="Z_INDEX_CLASS.PET_SPRITE"
                  @hit="emitter.emit('attack-hit', { side: 'left', state: $event.state })"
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
                    spriteTransition?.side === 'right' ? spriteTransition.nextPresentation : incomingSprite
                  "
                  :reverse="true"
                  class="absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none"
                  :class="Z_INDEX_CLASS.PET_SPRITE"
                  @hit="emitter.emit('attack-hit', { side: 'right', state: $event.state })"
                  @animate-complete="emitter.emit('animation-complete', { side: 'right', state: $event.state })"
                />

                <!-- Climax特效 - 绝对定位在对应精灵位置 -->
                <div
                  v-show="showClimaxEffect"
                  class="absolute pointer-events-none"
                  :class="Z_INDEX_CLASS.CLIMAX_EFFECT"
                  :style="getClimaxEffectStyle()"
                >
                  <div class="relative w-full h-full">
                    <ClimaxEffectAnimation
                      ref="climaxEffectRef"
                      :auto-play="false"
                      :loop="false"
                      :frame-duration="30"
                      :flip-horizontal="climaxEffectSide === 'right'"
                      :on-complete="handleClimaxEffectComplete"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <section v-if="battlePresentationReady && isReplayMode" class="battle-dock" aria-label="录像回放">
          <div class="battle-dock__log"><BattleLogPanel /></div>
          <div class="battle-dock__toolbar">
            <label><input type="checkbox" v-model="showSkins" /> 自定义皮肤</label>
            <span>回合 {{ currentReplayTurnNumber }} / {{ totalReplayTurnNumber }}</span>
            <label class="battle-motion">
              <span class="sr-only">精灵表现</span>
              <select v-model="gameSettingStore.battleRenderer">
                <option value="swf">动态模型</option>
                <option value="image">纯图片战斗</option>
              </select>
            </label>
          </div>
          <div class="battle-dock__commands flex items-center gap-3">
            <button
              class="battle-control battle-control--icon"
              title="上一回合"
              :disabled="currentReplayTurn <= 0 || isPlaying || !isReplayFullyLoaded"
              @click="previousTurn"
            >
              <el-icon><DArrowLeft /></el-icon>
            </button>
            <button class="battle-control" :disabled="!isReplayFullyLoaded" @click="togglePlayback">
              <el-icon><VideoPause v-if="isPlaying" /><VideoPlay v-else /></el-icon>
              {{ isPlaying ? (pendingPause ? '暂停中…' : '暂停') : '播放' }}
            </button>
            <button
              class="battle-control battle-control--icon"
              :disabled="isPlaying || isPlayingAnimations || !isReplayFullyLoaded"
              title="播放当前回合动画并推进到下一个快照"
              @click="playCurrentTurnAnimations(true)"
            >
              <el-icon><Film /></el-icon>
            </button>
            <button
              class="battle-control battle-control--icon"
              title="下一回合"
              :disabled="currentReplayTurn >= totalReplayTurns || isPlaying || !isReplayFullyLoaded"
              @click="nextTurn"
            >
              <el-icon><DArrowRight /></el-icon>
            </button>
            <input
              type="range"
              class="min-w-0 flex-1 h-11 accent-[var(--battle-cyan)]"
              aria-label="回放进度"
              :aria-valuetext="`回合 ${currentReplayTurnNumber} / ${totalReplayTurnNumber}`"
              min="0"
              :max="totalReplayTurns"
              :value="currentReplayTurn"
              :disabled="!totalReplayTurns || isPlaying || isPlayingAnimations || !isReplayFullyLoaded"
              @input="seekReplay"
            />
          </div>
          <div class="battle-dock__actions">
            <button class="battle-control" @click="goBackFromReplay">返回本地战报</button>
          </div>
        </section>

        <BattleCommandDock
          v-if="battlePresentationReady && !isReplayMode && (!showTeamSelectionPanel || isSpectatorMode)"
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
          @fullscreen="toggleFullscreen"
          @exit="navigateToHome"
        />

        <Transition name="fade">
          <div
            v-if="showBattleEndUI && !props.expedition"
            class="fixed inset-0 bg-black/80 flex items-center justify-center"
            :class="Z_INDEX_CLASS.BATTLE_END_UI"
          >
            <div class="battle-result">
              <BattleFrame accent="gold" />
              <div class="battle-loading__eyebrow">对战结束</div>
              <h2>{{ battleResult }}</h2>
              <div class="battle-result__actions flex-wrap">
                <button
                  v-if="!isReplayMode"
                  class="battle-control"
                  :disabled="!finishedReport || reportSaved"
                  @click="saveFinishedReport"
                >
                  {{ reportSaved ? '已保存' : finishedReport ? '保存战报' : '保存战报（记录不完整）' }}
                </button>
                <button class="battle-control" @click="navigateToMatchmaking">
                  {{ previewEndpoint ? '返回备战' : isLocalBattle ? '再来一局' : '重新匹配' }}
                </button>
                <button v-if="!previewEndpoint || desktopPreview" class="battle-control" @click="navigateToHome">
                  {{ previewEndpoint ? '返回编辑器' : isLocalBattle ? '返回人机对战' : '返回大厅' }}
                </button>
              </div>
            </div>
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
