<script setup lang="ts">
import { computed } from 'vue'
import type { Run } from '@arcadia-eternity/expedition'

const props = defineProps<{ run: Run; caster?: string; skill: string; movie?: boolean }>()
const visible = computed(() => {
  const { run, caster, skill } = props
  if (skill !== 'skill_leishentianmingshan' || run.phase.kind !== 'battle') return false
  const contract = run.contract
  if (contract?.id !== 'ray' && contract?.id !== 'thunder-rescue') return false
  const enemy = run.phase.encounter.enemies[0]
  return (
    enemy?.species === 'pet_leiyi' &&
    enemy.id === caster &&
    contract.stages.some(stage => stage.at === run.wins && stage.roster[0] === 'pet_leiyi')
  )
})
</script>
<template>
  <img v-if="visible" class="thunder-shout" :class="{ movie }" src="./thunder-shout.png" alt="我要秒杀你！" />
</template>
<style scoped>
.thunder-shout {
  position: absolute;
  /* 1042.swf shapes 319 and 321 share lettering 320. Each half is one frame. */
  width: 340px;
  height: 204px;
  object-fit: cover;
  object-position: center top;
  right: 35%;
  top: 31%;
  z-index: 11;
  pointer-events: none;
  transform-origin: 95% 72%;
  animation: pop 120ms steps(3, end) both;
}
.movie {
  /* At 25 fps the callout occupies frames 39–70, growing over the first four. */
  visibility: hidden;
  animation:
    show-shout 1280ms 1520ms linear,
    pop 120ms 1520ms steps(3, end) both,
    initial-flash 80ms 1600ms steps(1, end),
    spark 120ms 1760ms steps(1, end) 9;
}
@keyframes show-shout {
  from,
  to {
    visibility: visible;
  }
}
@keyframes pop {
  from {
    transform: scale(0.17);
  }
  to {
    transform: scale(1);
  }
}
@keyframes initial-flash {
  from,
  to {
    object-position: center bottom;
  }
}
@keyframes spark {
  from {
    object-position: center bottom;
  }
  33.333% {
    object-position: center top;
  }
}
.battle-shell[data-motion='reduced'] .thunder-shout {
  animation: none;
  visibility: visible;
}
</style>
