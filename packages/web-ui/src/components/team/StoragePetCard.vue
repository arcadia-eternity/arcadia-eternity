<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLongPress } from '@vueuse/core'
import type { PetOrigin } from '@arcadia-eternity/local-profile'
import type { PetSchemaType } from '@arcadia-eternity/schema'
import { useGameDataStore } from '@/stores/gameData'
import { buildStatSteps, statList, statNames } from '@/utils/teamBuildComparison'
import PetIcon from '@/components/PetIcon.vue'
import GenderIcon from '@/components/GenderIcon.vue'
import UnresolvedSpecies from './UnresolvedSpecies.vue'
import { useStoragePetDisplay } from './useStoragePetDisplay'

const props = defineProps<{
  pet: PetSchemaType
  origin?: PetOrigin
  speciesLabel?: 'responsive' | 'hidden' | 'always'
}>()
const emit = defineEmits<{ move: []; menu: [event: MouseEvent] }>()
const data = useGameDataStore()
const { effectiveGender, getGenderText, getNatureText, getSpeciesName, getSkillName } = useStoragePetDisplay()
const species = computed(() => data.getSpecies(props.pet.species))
const gender = computed(() => effectiveGender(props.pet))
const stats = computed(() => buildStatSteps(props.pet, data))
const root = ref<HTMLElement>()
const isMobile = () => {
  return (
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
    window.innerWidth <= 768
  )
}

onLongPress(
  root,
  () => {
    if (!isMobile()) return
    emit('menu', new MouseEvent('contextmenu', { clientX: window.innerWidth / 2, clientY: window.innerHeight / 2 }))
    if (typeof navigator.vibrate === 'function') navigator.vibrate(50)
  },
  { delay: 600 },
)

let lastTap: number | undefined
function tap(event: MouseEvent) {
  if (!isMobile()) return
  if (lastTap !== undefined && event.timeStamp - lastTap < 300) {
    lastTap = undefined
    emit('move')
  } else lastTap = event.timeStamp
}
</script>
<template>
  <el-tooltip placement="top" :show-after="500" :hide-after="0" popper-class="pet-tooltip seer-popper-tip">
    <template #content>
      <div class="pet-tooltip-content">
        <div class="flex items-center space-x-3 mb-2">
          <PetIcon
            :skin-id="pet.skinId"
            :id="species?.num"
            :species="species"
            :is-unknown="!species"
            class="w-12 h-12"
          />
          <div>
            <div class="font-semibold text-white">{{ pet.name }}</div>
            <div class="text-(--seer-sub) text-sm">
              {{ getSpeciesName(pet.species) }}
            </div>
            <div class="text-(--seer-sub) text-xs">等级 {{ pet.level }}</div>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-2 text-xs">
          <div v-for="key in statList" :key="key" class="flex justify-between">
            <span class="text-(--seer-sub)">{{ statNames[key] }}:</span>
            <span class="text-white font-medium">{{ stats[key]?.total ?? '—' }}</span>
          </div>
        </div>
        <div class="mt-2 pt-2 border-t border-(--seer-rule) flex justify-between text-xs">
          <span class="text-(--seer-sub)">
            性格: <span class="text-white">{{ getNatureText(pet.nature) }}</span>
          </span>
          <span class="text-(--seer-sub)">
            性别: <span class="text-white">{{ getGenderText(pet) }}</span>
          </span>
        </div>
        <div v-if="pet.skills && pet.skills.length > 0" class="mt-2 pt-2 border-t border-(--seer-rule)">
          <div class="text-(--seer-sub) text-xs mb-1">技能配招:</div>
          <div class="flex flex-wrap gap-1">
            <span
              v-for="skillId in pet.skills"
              :key="skillId"
              class="inline-block px-2 py-1 bg-[#123244] text-(--seer-light) text-xs rounded"
            >
              {{ getSkillName(skillId) }}
            </span>
          </div>
        </div>
      </div>
    </template>
    <div
      ref="root"
      @click="tap"
      @dblclick="!isMobile() && emit('move')"
      @contextmenu.prevent="!isMobile() && emit('menu', $event)"
      class="seer-storage-card group touch-manipulation"
    >
      <div class="flex flex-col items-center space-y-1">
        <div class="seer-avatar-frame seer-storage-portrait">
          <PetIcon
            :skin-id="pet.skinId"
            :id="species?.num"
            :species="species"
            :is-unknown="!species"
            class="seer-storage-art"
          />
          <GenderIcon v-if="gender !== undefined" :gender="gender" class="seer-storage-gender" />
        </div>
        <div class="text-center w-full">
          <p class="text-xs font-medium text-(--seer-text) truncate">{{ pet.name }}</p>
          <p class="seer-storage-level">Lv.{{ pet.level }}</p>
          <UnresolvedSpecies v-if="!species" :species="pet.species" :origin="origin" />
          <p
            v-else-if="speciesLabel !== 'hidden'"
            class="text-xs text-(--seer-sub) truncate"
            :class="{ 'hidden sm:block': speciesLabel === 'responsive' }"
          >
            {{ getSpeciesName(pet.species) }}
          </p>
        </div>
        <!-- 移动端显示操作按钮，桌面端悬停显示 -->
        <button
          type="button"
          @click.stop="emit('menu', $event)"
          @dblclick.stop
          @pointerdown.stop
          class="seer-storage-more"
          aria-label="更多操作"
          title="更多操作"
        >
          <svg class="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="2"
              d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z"
            />
          </svg>
        </button>
      </div>
    </div>
  </el-tooltip>
</template>
<style scoped>
:global(.pet-tooltip) {
  max-width: 320px !important;
}

.pet-tooltip-content {
  padding: 2px;
}
</style>
