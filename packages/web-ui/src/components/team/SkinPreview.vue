<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useElementSize } from '@vueuse/core'
import type { SpeciesSchemaType } from '@arcadia-eternity/schema'
import { portraitStyle, resolveSpeciesPortraitUrl, resolveSpeciesSpriteAsset } from '@/utils/resourceResolver'
import { useTranslation } from 'i18next-vue'
import { useGameDataStore } from '@/stores/gameData'
import { skinsForSpecies, skinForForm, type InstalledSkin } from '@/services/skins'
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
const zoom = computed(() => Math.min(width.value / 610, height.value / 530, 1))
watch([species, appearance], () => {
  broken.value = false
})
</script>
<template>
  <div class="preview">
    <div class="flex flex-wrap gap-2 justify-center">
      <el-radio-group
        v-if="formIds.length > 1"
        :model-value="formId"
        size="small"
        aria-label="预览形态"
        @change="selected = String($event)"
      >
        <el-radio-button v-for="id in formIds" :key="id" :value="id">
          {{ i18next.t(id + '.name', { ns: 'species', nsSeparator: false, defaultValue: id }) }}
        </el-radio-button>
      </el-radio-group>
      <el-radio-group v-model="model" size="small" aria-label="预览方式"
        ><el-radio-button :value="true">战斗模型</el-radio-button
        ><el-radio-button :value="false">立绘</el-radio-button></el-radio-group
      >
    </div>
    <div ref="stage" class="stage">
      <div v-if="model" class="scene" :style="{ transform: 'scale(' + zoom + ')' }">
        <PetSprite ref="sprite" :presentation="original" :skin="appearance" preview />
      </div>
      <ResourceImage v-else :src="portrait" :style="portraitStyle(portrait)" alt="精灵立绘" @error="broken = true" />
    </div>
    <div v-if="model" class="flex flex-wrap gap-1 justify-center">
      <el-button v-for="state in sprite?.availableState" :key="state" size="small" @click="sprite?.setState(state)">{{
        state
      }}</el-button>
    </div>
  </div>
</template>
<style scoped>
.preview {
  min-width: 0;
  padding: 12px;
  background: var(--el-fill-color-lighter);
  border-radius: 10px;
}
.stage {
  width: 100%;
  aspect-ratio: 610 / 530;
  max-height: clamp(220px, 36vh, 410px);
  position: relative;
  overflow: hidden;
  display: grid;
  place-items: center;
}
.scene {
  position: absolute;
  left: calc(50% - 415px);
  top: calc(50% - 420px);
  width: 1600px;
  height: 900px;
  transform-origin: 415px 420px;
  pointer-events: none;
}
.stage img {
  position: absolute;
  width: 88%;
  height: 88%;
  object-fit: contain;
}
.preview .el-button {
  margin: 0;
}
</style>
