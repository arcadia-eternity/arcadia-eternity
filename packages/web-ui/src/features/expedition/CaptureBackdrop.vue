<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useBattleViewport } from '@/composition/battle/useBattleViewport'
import { battleScene } from '@/services/environmentMedia'
import { mediaEnvironment } from '@/services/mediaLoader'
import { useMediaImage } from '@/composition/useMediaImage'
import { useGameSettingStore } from '@/stores/gameSetting'
import { openingMember, type Run } from '@arcadia-eternity/expedition'
import PartnerArt from './PartnerArt.vue'

const props = defineProps<{ run: Run; scene?: string }>()
const box = ref<HTMLElement | null>(null)
const { shellStyle, portrait, initAdaptiveScaling } = useBattleViewport(box)
onMounted(initAdaptiveScaling)
const settings = useGameSettingStore()
const { url } = useMediaImage(() => battleScene(mediaEnvironment(), 'background', props.scene ?? settings.background))
const lead = computed(() => openingMember(props.run))
</script>
<template>
  <div ref="box" class="battle-viewport">
    <div
      class="battle-shell"
      :class="{ 'battle-portrait': portrait }"
      :style="shellStyle"
      :data-motion="settings.battleMotion"
    >
      <div class="battle-stage">
        <div class="battle-stage__backdrop" :style="{ backgroundImage: url ? 'url(' + url + ')' : undefined }" />
        <PartnerArt v-if="lead" :species="lead.species" class="resting" />
        <PartnerArt
          v-if="run.phase.kind === 'capture' || run.phase.kind === 'recruit'"
          class="resting opponent"
          :species="run.phase.target.species"
        />
      </div>
      <slot />
    </div>
  </div>
</template>
<style scoped>
.resting {
  position: absolute;
  left: 14%;
  width: 34%;
  top: 21%;
  height: 48%;
}
.opponent {
  left: 52%;
  transform: scaleX(-1);
}
</style>
