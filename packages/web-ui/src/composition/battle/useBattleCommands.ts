import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import { useBattleStore } from '@/stores/battle'
import { useGameDataStore } from '@/stores/gameData'
import { getSkillTypeEffectiveness } from '@/utils/typeEffectiveness'
import { getNumericAttributeModifier } from '@/utils/modifierStyles'
import {
  BattlePhase,
  BattleStatus as BattleStatusEnum,
  Category,
  staySkillAction,
  type RegisteredActionSelection,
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

  const getSkillModifierInfo = (skill: SkillMessage, attribute: string) =>
    getNumericAttributeModifier(skill.modifierState, attribute)

  const getTypeEffectiveness = (skill: SkillMessage) => {
    const opponent = opponentPlayer.value
    const target = opponent?.team?.find(pet => pet.id === opponent.activePet)
    return target ? getSkillTypeEffectiveness(skill, target, gameDataStore.elementMultipliers).multiplier : 1
  }

  const handleSkillClick = (skillId: string) => {
    const action = skillAction(skillId)
    if (action?.type === 'switch-skill' && currentPlayer.value) {
      const activePet = store.getPetById(currentPlayer.value.activePet)
      store.sendplayerSelection(staySkillAction(action, activePet) ?? action)
    } else if (action) store.sendplayerSelection(action)
    panelState.value = PanelState.SKILLS
  }

  function petAction(id: string) {
    const choice = switchSkills.value.find(action => action.pet === id)
    if (choice) return choice
    const swap = turnActions.value.find(action => action.type === 'switch-pet' && action.pet === id)
    if (swap) return swap
    // 击破奖励回合允许点选当前精灵空过。
    if (!actingPet.value && id === currentPlayer.value?.activePet) return waitAction.value
  }

  function handlePetSelect(id: string) {
    const action = petAction(id)
    if (!action) return
    if (action.type === 'switch-skill' && action.pet === id) draftPet.value = action.pet
    else store.sendplayerSelection(action)
    panelState.value = PanelState.SKILLS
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

  const pendingSurrender = shallowRef<{ system: typeof store.battleInterface; player: playerId }>()

  function requestSurrender() {
    if (!canSurrender.value || pendingSurrender.value) return
    pendingSurrender.value = { system: store.battleInterface, player: store.playerId as playerId }
  }

  async function resolveSurrender(confirmed: boolean) {
    const pending = pendingSurrender.value
    pendingSurrender.value = undefined
    if (!confirmed || !pending || !canSurrender.value) return
    if (pending.system !== store.battleInterface || pending.player !== store.playerId) return
    submittingSurrender.value = true
    try {
      await store.sendplayerSelection({ type: 'surrender', player: pending.player })
    } finally {
      submittingSurrender.value = false
    }
  }

  const isSkillAvailable = (id: skillId) => !!skillAction(id)
  const isPetSelectable = (id: petId) => !!petAction(id)

  watch(canSurrender, allowed => {
    if (!allowed) pendingSurrender.value = undefined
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

  return {
    availableSkills,
    actingPet,
    replacing,
    registeredActions,
    submitRegistered,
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
  }
}
