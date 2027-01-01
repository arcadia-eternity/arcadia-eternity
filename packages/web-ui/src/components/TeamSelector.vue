<template>
  <div class="seer-inset seer-team-select p-3 sm:p-4">
    <h3 class="seer-section-label mb-3 flex items-center gap-2">
      <el-icon><User /></el-icon>
      选择队伍
    </h3>
    <div v-if="!isInitialized" class="text-center py-8 text-(--seer-sub)" role="status">正在加载游戏和队伍数据…</div>
    <div v-else-if="teams.length" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-4">
      <button
        v-for="(team, index) in teams"
        :key="team.id"
        type="button"
        :aria-pressed="selectedTeamIndex === index"
        :data-testid="`team-option-${index}`"
        class="seer-team-option text-left cursor-pointer"
        @click="selectTeam(index)"
      >
        <div class="flex items-center justify-between">
          <span class="font-medium text-(--seer-text)">{{ team.name }}</span>
          <span class="text-sm text-(--seer-sub)">{{ team.pets.length }}只</span>
        </div>
        <div class="text-sm text-(--seer-sub) mt-1">{{ team.pets.map(pet => pet.name).join('、') }}</div>
      </button>
    </div>
    <p v-if="roomCode && modelValue && selectedTeamIndex < 0">{{ modelValue.name }} · 本场配法</p>
    <ul v-if="validationErrors.length" class="text-sm text-(--seer-gold) space-y-1" role="alert">
      <li v-for="error in validationErrors" :key="error">{{ error }}</li>
    </ul>
    <router-link v-if="isInitialized" :to="editorRoute" class="seer-tab mt-2">
      {{ teams.length ? '编辑队伍' : '创建队伍' }}
    </router-link>
  </div>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { User } from '@element-plus/icons-vue'
import { usePetStorageStore } from '@/stores/petStorage'
import { useGameDataStore } from '@/stores/gameData'
import { validateBasicTeam } from '@/utils/basicTeamValidation'

type SelectedTeam = { id?: string; name: string; pets: unknown[]; ruleSetId?: string }
const props = defineProps<{ modelValue: SelectedTeam | null; roomCode?: string }>()
const emit = defineEmits<{
  'update:modelValue': [team: SelectedTeam | null]
  'update:isValid': [isValid: boolean]
  'update:validationErrors': [errors: string[]]
}>()
const petStorageStore = usePetStorageStore()
const gameDataStore = useGameDataStore()
const teams = computed(() => petStorageStore.teams)
const editorRoute = computed(() => ({
  path: '/team-builder',
  query: props.roomCode ? { roomCode: props.roomCode } : {},
}))
const isInitialized = computed(() => gameDataStore.loaded && petStorageStore.initialized)
const selectedTeamIndex = computed(() =>
  props.modelValue
    ? teams.value.findIndex(
        team =>
          team.id === props.modelValue?.id || team === props.modelValue || (team.name === props.modelValue?.name && team.pets === props.modelValue?.pets),
      )
    : -1,
)
const validationErrors = computed(() =>
  isInitialized.value && props.modelValue ? validateBasicTeam(props.modelValue.pets, gameDataStore) : [],
)
function selectTeam(index: number) {
  const team = teams.value[index]
  if (!team) return
  emit('update:modelValue', { id: team.id, name: team.name, ruleSetId: team.ruleSetId,
    pets: JSON.parse(JSON.stringify(team.pets)) })
}
watch(
  [isInitialized, () => props.modelValue, validationErrors],
  () => {
    emit('update:isValid', isInitialized.value && !!props.modelValue && validationErrors.value.length === 0)
    emit('update:validationErrors', validationErrors.value)
  },
  { immediate: true, deep: true },
)
</script>
