<script setup lang="ts">
import ItemIcon from './ItemIcon.vue'
import { rewardIcon } from './itemArt'
import { pulls } from '@arcadia-eternity/expedition'
defineProps<{ ticket: keyof typeof pulls; remaining: number; free: number }>()
</script>
<template>
  <button type="button" class="seer-ticket">
    {{ pulls[ticket] === 1 ? '单抽' : pulls[ticket] + ' 连抽' }}
    <span
      ><ItemIcon :icon="rewardIcon('voucher.' + ticket)" />{{
        remaining && free < pulls[ticket] ? '舱位不足' : '余 ' + remaining + ' 张'
      }}</span
    >
  </button>
</template>
<style scoped>
.seer-ticket .item-art {
  width: 1.3em;
  height: 1.3em;
}
</style>
