<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useElementSize } from '@vueuse/core'
import type { SpeciesSchemaType } from '@arcadia-eternity/schema'
import { resolveSpeciesPortraitUrl, resolveSpeciesSpriteAsset } from '@/utils/resourceResolver'
import type { InstalledSkin } from '@/services/skins'
import PetSprite from '../battle/PetSprite.vue'
import ResourceImage from '../ResourceImage.vue'
const props = defineProps<{ species?: SpeciesSchemaType; skin?: InstalledSkin }>()
const stage = ref<HTMLElement>()
const { width, height } = useElementSize(stage)
const sprite = ref<InstanceType<typeof PetSprite>>()
const model = ref(true),
  broken = ref(false)
const original = computed(() => resolveSpeciesSpriteAsset(props.species))
const portrait = computed(() => (!broken.value && props.skin?.portrait) || resolveSpeciesPortraitUrl(props.species))
const zoom = computed(() => Math.min(width.value / 610, height.value / 530, 1))
watch(
  () => [props.species, props.skin],
  () => {
    broken.value = false
  },
)
</script>
<template>
  <div class="preview">
    <div class="flex gap-2 justify-center">
      <el-radio-group v-model="model" size="small" aria-label="预览方式"
        ><el-radio-button :value="true">战斗模型</el-radio-button
        ><el-radio-button :value="false">立绘</el-radio-button></el-radio-group
      >
    </div>
    <div ref="stage" class="stage">
      <div v-if="model" class="scene" :style="{ transform: 'scale(' + zoom + ')' }">
        <PetSprite ref="sprite" :presentation="original" :skin="skin" preview />
      </div>
      <ResourceImage v-else :src="portrait" alt="精灵立绘" @error="broken = true" />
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
  height: clamp(220px, 36vh, 410px);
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
