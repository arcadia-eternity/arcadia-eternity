<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useElementSize } from '@vueuse/core'
import type { SpeciesSchemaType } from '@arcadia-eternity/schema'
import { portraitStyle, resolveSpeciesPortraitUrl, resolveSpeciesSpriteAsset } from '@/utils/resourceResolver'
import { useTranslation } from 'i18next-vue'
import { useBattleViewStore } from '@/stores/battleView'
import { useGameDataStore } from '@/stores/gameData'
import { skinsForSpecies, skinForForm, type InstalledSkin } from '@/services/skins'
import SeerPetStage from '../SeerPetStage.vue'
import PetSprite from '../battle/PetSprite.vue'
import ResourceImage from '../ResourceImage.vue'
const props = defineProps<{ species?: SpeciesSchemaType; skin?: InstalledSkin }>()
const stage = ref<HTMLElement>()
const { width, height } = useElementSize(stage)
const sprite = ref<InstanceType<typeof PetSprite>>()
const model = ref(true),
  broken = ref(false)
const data = useGameDataStore()
const { i18next } = useTranslation()
const owner = computed(() => props.skin?.species ?? props.species?.id)
const formIds = computed(() => {
  const ids = new Set<string>()
  if (owner.value) {
    ids.add(owner.value)
    for (const { skin } of skinsForSpecies(owner.value)) {
      for (const id of Object.keys(skin.forms ?? {})) ids.add(id)
    }
  }
  for (const id of Object.keys(props.skin?.forms ?? {})) ids.add(id)
  return [...ids]
})
const selected = ref('')
watch(owner, () => {
  selected.value = ''
})
const formId = computed(() => (formIds.value.includes(selected.value) ? selected.value : owner.value))
const species = computed(() =>
  formId.value === props.species?.id ? props.species : data.getSpecies(formId.value ?? ''),
)
const appearance = computed(() => skinForForm(props.skin, formId.value))
const original = computed(() => resolveSpeciesSpriteAsset(species.value))
const portrait = computed(
  () => (!broken.value && appearance.value?.portrait) || resolveSpeciesPortraitUrl(species.value),
)
const { BATTLE_VIEW_WIDTH, BATTLE_VIEW_HEIGHT } = useBattleViewStore()
const sceneStyle = computed(() => ({
  width: BATTLE_VIEW_WIDTH + 'px',
  height: BATTLE_VIEW_HEIGHT + 'px',
  scale: Math.min(width.value / BATTLE_VIEW_WIDTH, height.value / BATTLE_VIEW_HEIGHT, 1),
}))
watch([species, appearance], () => {
  broken.value = false
})
</script>
<template>
  <SeerPetStage v-model="model">
    <template v-if="formIds.length > 1" #forms>
      <div class="seer-choices" role="group" aria-label="预览形态">
        <button
          v-for="id in formIds"
          :key="id"
          type="button"
          class="seer-tab"
          :aria-pressed="formId === id"
          @click="selected = id"
        >
          {{ i18next.t(id + '.name', { ns: 'species', nsSeparator: false, defaultValue: id }) }}
        </button>
      </div>
    </template>
    <div ref="stage" class="stage">
      <div v-if="model" class="scene" :style="sceneStyle">
        <PetSprite ref="sprite" :presentation="original" :skin="appearance" />
      </div>
      <ResourceImage v-else :src="portrait" :style="portraitStyle(portrait)" alt="精灵立绘" @error="broken = true" />
    </div>
    <template #actions>
      <button
        v-for="state in sprite?.availableState"
        :key="state"
        type="button"
        class="seer-btn seer-btn--clear"
        @click="sprite?.setState(state)"
      >{{ state }}</button>
    </template>
  </SeerPetStage>
</template>
<style scoped>
.stage {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}
.scene {
  position: absolute;
  pointer-events: none;
}
.stage img {
  position: absolute;
  width: 88%;
  height: 88%;
  object-fit: contain;
}
</style>
