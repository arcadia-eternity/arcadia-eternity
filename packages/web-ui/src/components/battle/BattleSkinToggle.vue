<script setup lang="ts">
import { showSkins } from '@/services/skins'
</script>
<template>
  <label class="skin-toggle">皮肤<input type="checkbox" v-model="showSkins" /></label>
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
input {
  appearance: none;
  cursor: pointer;
  width: 34px;
  height: 20px;
  background: #071421;
  border: 1px solid #718798;
  border-radius: 16px;
  padding: 3px;
}
input::before {
  content: '';
  display: block;
  background: #a3bac9;
  border-radius: 50%;
  width: 12px;
  height: 12px;
}
input:checked {
  border-color: #6ff;
  background: #145765;
}
input:checked::before {
  background: #6ff;
  transform: translateX(14px);
  box-shadow: 0 0 6px #66ffff88;
}
input:focus-visible {
  outline: 2px solid #6ff;
  outline-offset: 3px;
}
</style>
