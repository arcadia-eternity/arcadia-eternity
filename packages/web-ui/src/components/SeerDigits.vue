<script setup lang="ts">
defineProps<{ value: number | string; tone: 'cyan' | 'gold' }>()

const glyphs = import.meta.glob<string>('../assets/digits/*.svg', { eager: true, import: 'default' })
</script>

<template>
  <span class="seer-digits">
    <span class="sr-only">{{ value }}</span>
    <img v-for="(n, index) in String(value)" :key="index" :src="glyphs[`../assets/digits/${tone}-${n}.svg`]" alt="" />
  </span>
</template>
