<script setup lang="ts">
import { Refresh } from '@element-plus/icons-vue'
import SeerButton from '@/components/SeerButton.vue'

defineProps<{ price: number }>()
</script>

<template>
  <SeerButton variant="reflect" class="seer-refresh">
    <Refresh aria-hidden="true" />
    <template v-if="price">重抽 · <span class="seer-currency">{{ price }} 赛尔豆</span></template>
    <template v-else>时沙 · 免费重抽</template>
  </SeerButton>
</template>
