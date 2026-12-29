<script setup lang="ts">
import type { EncounterRules } from '@arcadia-eternity/expedition'
import ThunderShout from './ThunderShout.vue'

defineProps<{ overlay?: EncounterRules['overlay']; caster?: string; skill: string; movie?: boolean }>()
const overlays = new Map([['thunder-shout', ThunderShout]])
</script>
<template>
  <component
    v-if="overlay && overlay.caster === caster && overlay.skill === skill"
    :is="overlays.get(overlay.kind)"
    :movie="movie"
  />
</template>
