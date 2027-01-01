import { computed, ref, watch, type Ref } from 'vue'
import {
  BattlePhase,
  resolveTeamSelectionConfig,
  type BattleTeamSelection,
  type playerId,
} from '@arcadia-eternity/const'
import { useBattleStore } from '@/stores/battle'
import { useGameDataStore } from '@/stores/gameData'

export function useTeamSelection({
  isReplayMode,
  isSpectatorMode,
  selfDisconnected,
}: {
  isReplayMode: Readonly<Ref<boolean>>
  isSpectatorMode: Readonly<Ref<boolean>>
  selfDisconnected: Readonly<Ref<boolean>>
}) {
  const store = useBattleStore()
  const gameData = useGameDataStore()
  const submission = ref<'idle' | 'sending' | 'sent'>('idle')
  const remainingTime = ref(0)
  // Keep the draft while a disconnect temporarily unmounts the panel.
  const teamDraft = ref<BattleTeamSelection>()
  const snapshotSelection = computed(() =>
    store.battleState?.currentPhase === BattlePhase.TeamSelectionPhase
      ? gameData.rules?.mechanics?.teamSelection
      : undefined,
  )

  // The selection phase continues while a disconnect hides the panel.
  const phaseConfig = computed(() => {
    if (isReplayMode.value || isSpectatorMode.value) return
    const rules = snapshotSelection.value
    return store.teamSelectionConfig ?? (rules?.enabled ? resolveTeamSelectionConfig(rules) : undefined)
  })

  const teamSelection = computed(() => {
    const config = phaseConfig.value
    if (!config || selfDisconnected.value || submission.value === 'sent') return
    if (!store.teamSelectionActive && !store.availableActions.some(action => action.type === 'team-selection')) return
    return {
      config,
      fullTeam: store.currentPlayer?.team ?? [],
      opponentTeam: store.teamSelectionOpponent?.pets,
      remainingTime: remainingTime.value,
      submitting: submission.value === 'sending',
    }
  })

  watch(
    () => phaseConfig.value && (phaseConfig.value.timeLimit ?? 0),
    (seconds, _, onCleanup) => {
      if (seconds === undefined) {
        teamDraft.value = undefined
        submission.value = 'idle'
      }
      remainingTime.value = seconds ?? 0
      if (!seconds) return
      const deadline = Date.now() + seconds * 1000
      const timer = setInterval(() => {
        remainingTime.value = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
        if (!remainingTime.value) clearInterval(timer)
      }, 1000)
      onCleanup(() => clearInterval(timer))
    },
    { immediate: true },
  )

  async function onTeamSelectionConfirm({ selectedPets, starterPetId }: BattleTeamSelection) {
    if (!teamSelection.value || submission.value !== 'idle') return
    submission.value = 'sending'
    store.errorMessage = null
    await store.sendplayerSelection({
      type: 'team-selection',
      player: store.playerId as playerId,
      selectedPets: [...selectedPets],
      starterPetId,
    })
    if (submission.value === 'sending') submission.value = store.errorMessage ? 'idle' : 'sent'
  }

  watch(
    () => remainingTime.value === 0 && !!teamSelection.value?.config.timeLimit,
    expired => {
      const panel = teamSelection.value
      if (!expired || !panel?.fullTeam.length) return
      const { fullTeam, config } = panel
      return onTeamSelectionConfirm({
        selectedPets: fullTeam.slice(0, config.maxTeamSize || 6).map(pet => pet.id),
        starterPetId: fullTeam[0].id,
      })
    },
  )

  return { teamSelection, teamDraft, snapshotSelection, onTeamSelectionConfirm }
}
