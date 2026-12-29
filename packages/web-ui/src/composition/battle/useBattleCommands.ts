import { computed, ref, watch, onUnmounted, type Ref } from 'vue'
import { useBattleStore } from '@/stores/battle'
import { useGameDataStore } from '@/stores/gameData'
import { getNumericAttributeModifier } from '@/utils/modifierStyles'
import i18next from 'i18next'
import {
  matchupMultiplier,
  BattlePhase,
  BattleStatus as BattleStatusEnum,
  Category,
  resolveTeamSelectionConfig,
  staySkillAction,
  type RegisteredActionSelection,
  type BattleTeamSelection,
  type TeamSelectionAction,
  type PetMessage,
  type SkillMessage,
  type baseSkillId,
  type skillId,
  type petId,
  type playerId,
} from '@arcadia-eternity/const'
export enum PanelState {
  SKILLS = 'skills',
  PETS = 'pets',
}
type Flag = Readonly<Ref<boolean>>
export function useBattleCommands({
  animating,
  battleEntered,
  isReplayMode,
  isSpectatorMode,
  selfDisconnected,
}: {
  animating: Flag
  battleEntered: Flag
  isReplayMode: Flag
  isSpectatorMode: Flag
  selfDisconnected: Flag
}) {
  const store = useBattleStore()
  const gameDataStore = useGameDataStore()
  const currentPlayer = computed(() => store.currentPlayer)
  const opponentPlayer = computed(() => store.opponent)
  const isWaitingForOpponent = computed(() => store.waitingForResponse)

  const panelState = ref<PanelState>(PanelState.SKILLS)
  // 自定义确认对话框（用于全屏模式）
  const showCustomConfirm = ref(false)
  const customConfirmTitle = ref('')
  const customConfirmMessage = ref('')
  const customConfirmResolve = ref<((value: boolean) => void) | null>(null)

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
  // Choices can arrive before buffered events are applied, and a skill can keep playing after its last delta.
  const turnActions = computed(() =>
    battleEntered.value &&
    !store.isBattleEnd &&
    !store.battleEndReceived &&
    !store.hasPendingBattleMessages &&
    !selfDisconnected.value &&
    !animating.value &&
    !isWaitingForOpponent.value &&
    !isReplayMode.value &&
    !isSpectatorMode.value
      ? store.availableActions
      : [],
  )
  const actingPet = computed(() => {
    const offer = turnActions.value.find(action => 'actor' in action && action.actor)
    return offer && 'actor' in offer && offer.actor ? store.getPetById(offer.actor) : undefined
  })
  const replacing = computed(() => !!actingPet.value && store.battleState?.currentPhase === BattlePhase.SwitchPhase)
  // The bench can already be open when the first prompt arrives. Animation and
  // submission temporarily hide the actor, so compare the last two actual prompts.
  let lastActor: petId | undefined
  watch(
    [() => actingPet.value?.id, replacing],
    ([actor, forced]) => {
      if (!actor) return
      if (forced) panelState.value = PanelState.PETS
      else if (lastActor && actor !== lastActor) panelState.value = PanelState.SKILLS
      lastActor = actor
    },
    { immediate: true },
  )
  const battleActionsReady = computed(() => turnActions.value.length > 0)
  const registeredActions = computed(() => turnActions.value.filter(a => a.type === 'action'))
  function submitRegistered(action: RegisteredActionSelection) {
    // Preserve the exact offer, including its non-serializable prompt association.
    if (!registeredActions.value.includes(action)) return
    void store.sendplayerSelection(action)
  }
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
      !isReplayMode.value &&
      !selfDisconnected.value &&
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

    const petId = draftPet.value ?? actingPet.value?.id ?? currentPlayer.value.activePet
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
    return opponentActivePet.isUnknown
      ? 1
      : matchupMultiplier(gameDataStore.elementMultipliers, skill.element, opponentActivePet)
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
    if (!actingPet.value && waitAction.value && petId === currentPlayer.value?.activePet) {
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
    if (selfDisconnected.value) return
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
    if (!actingPet.value && waitAction.value && petId === currentPlayer.value?.activePet) {
      return true
    }

    return false
  }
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

  onUnmounted(() => handleCustomConfirm(false))
  return {
    availableSkills,
    actingPet,
    replacing,
    registeredActions,
    submitRegistered,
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
  }
}
