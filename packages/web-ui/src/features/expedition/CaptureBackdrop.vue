<script setup lang="ts">
import { computed, ref } from 'vue'
import { useElementSize } from '@vueuse/core'
import { battleScene } from '@/services/environmentMedia'
import { mediaEnvironment } from '@/services/mediaLoader'
import { useMediaImage } from '@/composition/useMediaImage'
import { useGameSettingStore } from '@/stores/gameSetting'
import { useBattleViewStore } from '@/stores/battleView'
import type { Run } from '@arcadia-eternity/expedition'
import PartnerArt from './PartnerArt.vue'

const props = defineProps<{ run: Run; scene?: string }>()
const box = ref<HTMLElement>()
const { width, height } = useElementSize(box)
const view = useBattleViewStore()
const scale = computed(() => Math.min(width.value / view.BATTLE_VIEW_WIDTH, height.value / view.BATTLE_VIEW_HEIGHT))
const settings = useGameSettingStore()
const { url } = useMediaImage(() => battleScene(mediaEnvironment(), 'background', props.scene ?? settings.background))
const lead = computed(() => props.run.team.find(m => m.id === props.run.lead))
</script>
<template>
  <div ref="box" class="battle-viewport">
    <div
      class="battle-shell"
      :style="{ transform: 'translate(-50%, -50%) scale(' + scale + ')' }"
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
