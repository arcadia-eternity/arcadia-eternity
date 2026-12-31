<script setup lang="ts">
import { Compass } from '@element-plus/icons-vue'
import ResourceImage from '@/components/ResourceImage.vue'
import ExpeditionImage from './ExpeditionImage.vue'
import PartnerArt from './PartnerArt.vue'
defineProps<{
  scene: string
  backdrop?: string
  region: string
  location: string
  doubles?: boolean
  opponents?: readonly string[]
}>()
</script>
<template>
  <article class="path-choice seer-map-preview" :data-scene="scene">
    <ResourceImage v-if="backdrop" class="path-scene" :src="backdrop" alt="" />
    <ExpeditionImage v-else class="path-scene" :asset="scene" alt="" />
    <template v-if="opponents">
      <PartnerArt :species="opponents[0]" class="path-opponent" :class="{ paired: doubles }" />
      <PartnerArt v-if="doubles" :species="opponents[1]" class="path-opponent" />
    </template>
    <span class="path-details"
      ><em
        ><slot name="heading"
          ><Compass aria-hidden="true" />{{ region }} · {{ location }}<strong v-if="doubles">双打</strong></slot
        ></em
      ><slot
    /></span>
  </article>
</template>
<style scoped>
.path-choice em svg {
  display: inline-block;
  width: 1.2em;
  height: 1.2em;
  vertical-align: middle;
  color: var(--seer-light);
  margin-right: 0.4em;
}
.path-choice {
  position: relative;
  isolation: isolate;
  display: grid;
  align-items: end;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.5rem;

  min-width: 0;
  min-height: clamp(160px, 24cqh, 270px);
  overflow: hidden;
  overflow-wrap: anywhere;

  padding: 14px;
  background: #17334d;
  color: #fff;
  text-shadow: 0 1px 4px #030d18;
}
.path-scene {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  z-index: -3;
}
.path-choice::before {
  position: absolute;
  content: '';
  inset: 0;
  background: linear-gradient(0deg, #061322f5 0%, #06132299 44%, transparent 82%);
  z-index: -1;
}
.path-opponent {
  position: absolute;
  right: 2%;
  top: 2%;
  width: 48%;
  height: 76%;
  z-index: -2;
}
.path-opponent.paired {
  right: 50%;
}
.path-choice:has(.paired) {
  --pair-height: clamp(4em, 10cqh, 6em);
  grid-template-columns: minmax(0, 1fr);
  padding-block-start: var(--pair-height);
}
.path-choice:has(.paired) .path-opponent {
  height: var(--pair-height);
  top: 0;
}
.path-choice:has(.paired) :slotted(b) {
  display: inline-block;
  margin: 0 0 0 0.7em;
}
.path-details em strong {
  margin-inline-start: 0.7em;
}
.path-details {
  min-width: 0;
}
.path-choice em {
  font-style: normal;
  color: #fff7b1;
  font: 1.16em var(--seer-title);
}
.path-choice :slotted(b) {
  display: block;
  margin: 3px 0;
}
</style>
