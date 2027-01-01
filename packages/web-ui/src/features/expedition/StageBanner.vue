<script setup lang="ts">
import { Compass } from '@element-plus/icons-vue'
import SeerDigits from '@/components/SeerDigits.vue'
import { standardLength } from '@arcadia-eternity/expedition'
defineProps<{ battle: number }>()
</script>
<template>
  <h2 class="seer-stage-banner">
    <Compass /> 第 <SeerDigits tone="cyan" :value="battle" /> 战 <small>/ {{ standardLength }}</small>
  </h2>
</template>
<style scoped>
.seer-stage-banner {
  display: flex;
  align-items: center;
  gap: 0.35em;
}
svg {
  width: 1.1em;
  height: 1.1em;
  flex: none;
  color: var(--seer-cyan);
}
</style>
