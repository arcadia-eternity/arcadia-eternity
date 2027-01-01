<script setup lang="ts" generic="T extends string | number | undefined">
const value = defineModel<T>({ required: true })
</script>

<template>
  <select v-model="value" class="seer-select">
    <slot />
  </select>
</template>
