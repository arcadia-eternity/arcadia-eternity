<script setup lang="ts">
import { showSkins } from '@/services/skins'
</script>
<template>
  <label class="skin-toggle">皮肤<input class="seer-switch" type="checkbox" v-model="showSkins" /></label>
</template>
<style scoped>
.skin-toggle {
  display: inline-flex;
  gap: 8px;
  align-items: center;
  cursor: pointer;
  color: var(--battle-text);
  font-size: 14px;
  min-height: 36px;
}
</style>
