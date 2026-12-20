<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { expeditionArt } from './expeditionArt'
import type { ItemIcon } from './itemArt'
import MarkIcon from '@/components/MarkIcon.vue'
import ExpeditionImage from './ExpeditionImage.vue'

const props = defineProps<{ icon: ItemIcon }>()
const source = computed(() => expeditionArt(props.icon.asset))
const failed = ref(false)
watch(source, () => {
  failed.value = false
})
</script>

<template>
  <span class="item-art" aria-hidden="true">
    <MarkIcon v-if="icon.markId" :mark-id="icon.markId" />
    <ExpeditionImage
      v-else
      :asset="source && !failed ? icon.asset : 'items-201080'"
      alt=""
      draggable="false"
      @error="failed = true"
    />
  </span>
</template>

<style scoped>
.item-art {
  display: inline-grid;
  position: relative;
  place-items: center;
  width: 1.75em;
  height: 1.75em;
  flex: none;
  vertical-align: middle;
}
.item-art img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.item-art .mark-icon {
  width: 100% !important;
  height: 100% !important;
  min-height: 0 !important;
}
</style>
