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
  <span class="item-art" :class="{ bundle: icon.bundle }" aria-hidden="true">
    <MarkIcon v-if="icon.markId" :mark-id="icon.markId" />
    <template v-else>
      <ExpeditionImage
        v-for="n in icon.bundle ? 3 : 1"
        :key="n"
        :asset="source && !failed ? icon.asset : 'items-201080'"
        alt=""
        draggable="false"
        @error="failed = true"
      />
    </template>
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
.item-art.bundle img {
  grid-area: 1 / 1;
  width: 70%;
  height: 70%;
}
.bundle img:first-child {
  transform: translate(-30%, -12%) rotate(-20deg);
}
.bundle img:nth-child(2) {
  transform: translate(30%, -12%) rotate(20deg);
}
.bundle img:last-child {
  transform: translateY(20%);
}
.item-art .mark-icon {
  width: 100% !important;
  height: 100% !important;
  min-height: 0 !important;
}
</style>
