<template>
  <div class="selection seer-window seer-window--metal">
    <header class="selection-header">
      <h2 class="seer-title">{{ title }}</h2>
      <div v-if="config.timeLimit" class="flex items-center gap-2">
        <span
          class="seer-meter"
          :class="{ 'seer-meter--orange': timerProgress < 30 }"
          :style="{ '--value': timerProgress + '%' }"
        ></span>
        <span class="selection-clock" :class="{ urgent: timerProgress < 10 }">{{ formatTime(remainingTime) }}</span>
      </div>
      <button
        type="button"
        class="battle-control seer-glass-surface battle-control--danger"
        data-testid="surrender-button"
        :disabled="!canSurrender"
        @click="emit('surrender')"
      >
        <BattleGlyph name="flag" />{{ $t('surrunder', { ns: 'battle' }) }}
      </button>
    </header>

    <div class="selection-teams seer-scroll seer-scan">
      <h3 class="seer-section-title">{{ $t('teamSelection.fullTeam', { ns: 'battle' }) }}</h3>
      <div class="selection-roster">
        <button
          v-for="pet in fullTeam"
          :key="pet.id"
          type="button"
          class="selection-pet seer-slot"
          :class="{ starter: pet.id === starterPetId }"
          :aria-pressed="isSelected(pet.id)"
          :disabled="submitting || !canSelectPet(pet.id)"
          @click="togglePetSelection(pet.id)"
        >
          <PetIcon v-bind="petIconProps(pet, gameDataStore)" class="selection-avatar" />
          <span class="selection-name">{{ pet.name }}</span>
          <span>{{ $t('levelShort', { ns: 'webui' }) }}{{ petStat(pet, 'level') }}</span>
          <span class="selection-hp">{{ petStat(pet, 'currentHp') }}/{{ petStat(pet, 'maxHp') }}</span>
          <span v-if="isSelected(pet.id)" class="selection-order">{{ getSelectionOrder(pet.id) }}</span>
          <span v-if="pet.id === starterPetId" class="selection-star">★</span>
        </button>
      </div>

      <template v-if="config.showOpponentTeam && config.teamInfoVisibility !== 'HIDDEN' && opponentTeam">
        <h3 class="seer-section-title">{{ $t('teamSelection.opponentTeam', { ns: 'battle' }) }}</h3>
        <div class="selection-roster">
          <div v-for="pet in opponentTeam" :key="pet.id" class="selection-pet seer-tile">
            <PetIcon v-bind="petIconProps(pet, gameDataStore)" class="selection-avatar" />
            <span class="selection-name">{{ pet.name }}</span>
            <template v-if="config.teamInfoVisibility === 'FULL'">
              <span>{{ $t('levelShort', { ns: 'webui' }) }}{{ petStat(pet, 'level') }}</span>
              <span class="selection-hp">{{ petStat(pet, 'currentHp') }}/{{ petStat(pet, 'maxHp') }}</span>
            </template>
          </div>
        </div>
      </template>
    </div>

    <div v-if="config.mode === 'TEAM_SELECTION'" class="flex flex-wrap justify-center gap-x-5">
      <span>
        {{ $t('teamSelection.selected', { ns: 'battle' }) }}:
        <strong>{{ selectedPets.length }}/{{ config.maxTeamSize || 6 }}</strong>
      </span>
      <span v-if="config.allowStarterSelection">
        {{ $t('teamSelection.starter', { ns: 'battle' }) }}:
        <strong>{{ starterPetId ? getPetById(starterPetId)?.name : $t('teamSelection.notSelected', { ns: 'battle' }) }}</strong>
      </span>
    </div>
    <div v-if="config.mode !== 'VIEW_ONLY'" class="selection-actions">
      <SeerButton variant="reflect" :disabled="submitting || !canReset" @click="resetSelection">
        {{ $t('teamSelection.reset', { ns: 'battle' }) }}
      </SeerButton>
      <SeerButton variant="reflect" tone="gold" :disabled="submitting || !canConfirm" @click="emit('confirm', selection)">
        {{ $t('teamSelection.confirm', { ns: 'battle' }) }}
      </SeerButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import { ref, computed, onMounted } from 'vue'
import { useGameDataStore } from '@/stores/gameData'
import PetIcon from '../PetIcon.vue'
import { petIconProps, petStat } from './commandDock'
import BattleGlyph from './BattleGlyph.vue'
import type { BattleTeamSelection, TeamSelectionConfig, PetMessage } from '@arcadia-eternity/const'
import i18next from 'i18next'

interface Props {
  canSurrender: boolean
  fullTeam: PetMessage[]
  opponentTeam?: PetMessage[]
  config: TeamSelectionConfig
  initialSelection?: BattleTeamSelection
  remainingTime: number
  submitting: boolean
}

interface Emits {
  (e: 'surrender'): void
  (e: 'selectionChange', selection: BattleTeamSelection): void
  (e: 'confirm', selection: BattleTeamSelection): void
}

const props = defineProps<Props>()
const emit = defineEmits<Emits>()

const gameDataStore = useGameDataStore()

const selectedPets = ref<string[]>([...(props.initialSelection?.selectedPets ?? [])])
const starterPetId = ref<string>(props.initialSelection?.starterPetId || '')
const title = computed(() => {
  switch (props.config.mode) {
    case 'VIEW_ONLY':
      return i18next.t('battle:teamSelection.titles.viewOnly')
    case 'TEAM_SELECTION':
      return i18next.t('battle:teamSelection.titles.teamSelection')
    case 'FULL_TEAM':
      return props.config.allowStarterSelection
        ? i18next.t('battle:teamSelection.titles.fullTeamWithStarter')
        : i18next.t('battle:teamSelection.titles.fullTeamPreview')
    default:
      return i18next.t('battle:teamSelection.titles.default')
  }
})

const timerProgress = computed(() => {
  if (!props.config.timeLimit) return 100
  return (props.remainingTime / props.config.timeLimit) * 100
})

const canConfirm = computed(() => {
  if (props.config.mode === 'VIEW_ONLY') return true
  if (props.config.mode === 'FULL_TEAM') {
    return !props.config.allowStarterSelection || starterPetId.value !== ''
  }

  const minSize = props.config.minTeamSize || 1
  const maxSize = props.config.maxTeamSize || 6
  const hasValidSelection = selectedPets.value.length >= minSize && selectedPets.value.length <= maxSize
  const hasValidStarter =
    !props.config.allowStarterSelection || (starterPetId.value && selectedPets.value.includes(starterPetId.value))

  return hasValidSelection && hasValidStarter
})

const canReset = computed(() => {
  return selectedPets.value.length > 0 || starterPetId.value !== ''
})

// Methods
const isSelected = (petId: string): boolean => {
  return selectedPets.value.includes(petId)
}

const canSelectPet = (petId: string): boolean => {
  if (props.config.mode === 'TEAM_SELECTION') {
    const maxSize = props.config.maxTeamSize || 6
    return isSelected(petId) || selectedPets.value.length < maxSize
  }

  return true
}

const getPetById = (petId: string): PetMessage | undefined => {
  return props.fullTeam.find(pet => pet.id === petId)
}

const getSelectionOrder = (petId: string): number => {
  return selectedPets.value.indexOf(petId) + 1
}

const togglePetSelection = (petId: string): void => {
  if (props.config.mode !== 'TEAM_SELECTION') {
    if (props.config.allowStarterSelection) {
      starterPetId.value = petId
      emitSelectionChange()
    }
    return
  }

  if (!canSelectPet(petId)) return

  if (isSelected(petId)) {
    removePetFromSelection(petId)
  } else {
    selectedPets.value.push(petId)
    if (!starterPetId.value || !selectedPets.value.includes(starterPetId.value)) {
      starterPetId.value = petId
    }
  }

  emitSelectionChange()
}

const removePetFromSelection = (petId: string): void => {
  const index = selectedPets.value.indexOf(petId)
  if (index > -1) {
    selectedPets.value.splice(index, 1)
    if (starterPetId.value === petId) {
      starterPetId.value = selectedPets.value[0] || ''
    }
  }
}

const resetSelection = (): void => {
  selectedPets.value = []
  starterPetId.value = ''
  emitSelectionChange()
}

const selection = computed(
  () =>
    ({
      selectedPets: props.config.mode === 'TEAM_SELECTION' ? selectedPets.value : props.fullTeam.map(pet => pet.id),
      starterPetId: starterPetId.value || selectedPets.value[0] || props.fullTeam[0]?.id || '',
    }) as BattleTeamSelection,
)

const emitSelectionChange = () => emit('selectionChange', selection.value)

const formatTime = (seconds: number): string => {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

onMounted(() => {
  if (props.config.mode === 'FULL_TEAM' && !props.initialSelection) {
    selectedPets.value = props.fullTeam.map(pet => pet.id)
    starterPetId.value = selectedPets.value[0] || ''
    emitSelectionChange()
  }
})
</script>

<style scoped>
.selection {
  box-sizing: border-box;
  width: min(100%, 1000px);
  max-height: 100%;
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  font: 15px/1.35 var(--seer-body);
  container-type: inline-size;
}
.selection-header,
.selection-actions,
.selection-roster {
  display: flex;
  justify-content: center;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}
.selection-header .seer-title {
  flex: 1 1 220px;
}
.selection-clock {
  font: 18px var(--seer-number);
  min-width: 4ch;
}
.selection-clock.urgent {
  color: var(--seer-red);
}
.selection-header .seer-meter {
  width: 108px;
}
.selection-teams {
  overflow: auto;
  min-height: 0;
  padding: 0 4px 6px;
}
.selection-teams h3 {
  margin: 0 0 10px;
}
.selection-roster + h3 {
  margin-top: 16px;
}
.selection-pet {
  position: relative;
  box-sizing: border-box;
  width: 120px;
  display: grid;
  justify-items: center;
  padding: 8px 3px;
  font: 14px/1.35 var(--seer-body);
  color: var(--seer-sub);
}
.selection-avatar {
  width: 60px;
  aspect-ratio: 1;
}
.selection-name {
  font: 16px/1.4 var(--seer-title);
  color: var(--seer-light);
  overflow-wrap: anywhere;
}
.selection-hp {
  color: var(--seer-green);
}
.selection-order,
.selection-star {
  position: absolute;
  top: 3px;
  text-shadow: 0 1px 2px #000;
}
.selection-order {
  left: 5px;
  color: var(--seer-light);
  font: 18px var(--seer-number);
}
.selection-star {
  right: 4px;
  font-size: 17px;
}
.selection-pet.starter {
  border-color: var(--seer-gold);
  box-shadow: inset 0 -3px var(--seer-gold);
}
.selection-star,
.selection strong {
  color: var(--seer-gold);
}
.selection-actions .seer-btn {
  min-height: 44px;
  min-width: min(42%, 150px);
}
@container (width < 800px) {
  .selection-roster {
    gap: 8px;
  }
  .selection-pet {
    width: min(108px, (100% - 16px) / 3);
    min-width: 0;
    font-size: 12px;
  }
  .selection-avatar {
    width: 48px;
  }
}
</style>
