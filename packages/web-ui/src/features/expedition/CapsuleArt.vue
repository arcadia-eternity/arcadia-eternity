<script setup lang="ts">
import type { Capsule } from '@arcadia-eternity/expedition'
import regular from '@/assets/battle/capsules/200001.png'
import great from '@/assets/battle/capsules/200002.png'
import ultra from '@/assets/battle/capsules/200003.png'
import rogue from '@/assets/battle/capsules/200004.png'
import master from '@/assets/battle/capsules/200006.png'

const icons = { regular, great, ultra, rogue, master } satisfies Record<Capsule, string>
defineProps<{ item: Capsule }>()
</script>
<template>
  <img :src="icons[item]" class="capsule-art" draggable="false" alt="" aria-hidden="true" />
</template>
<style scoped>
.capsule-art {
  object-fit: contain;
}
</style>
