<script setup lang="ts">
import { computed, useId } from 'vue'
import type { Capsule } from '@arcadia-eternity/expedition'
const props = defineProps<{ item: Capsule }>()
const palette: Record<Capsule, string> = {
  regular: '#ff7029',
  great: '#14b2ff',
  ultra: '#ffbc17',
  rogue: '#ab53f5',
  master: '#ed367d',
}
const color = computed(() => palette[props.item])
const id = useId()
</script>
<template>
  <svg viewBox="0 0 64 64" aria-hidden="true">
    <defs>
      <linearGradient :id="id + 'metal'" x2="0.3" y2="1">
        <stop stop-color="#e5ffff" />
        <stop offset=".52" stop-color="#fff" />
        <stop offset=".77" stop-color="#a1c8db" />
        <stop offset="1" stop-color="#476795" />
      </linearGradient>
      <radialGradient :id="id + 'energy'" cx=".33" cy=".2" r=".88">
        <stop stop-color="#fffac8" />
        <stop offset=".47" :stop-color="color" />
        <stop offset=".8" :stop-color="color" />
        <stop offset="1" stop-color="#1c195a" />
      </radialGradient>
    </defs>
    <g stroke="#092642" stroke-width="2.4" stroke-linejoin="round">
      <g transform="rotate(38 32 32)">
        <rect x="13" y="4" width="38" height="56" rx="19" :fill="'url(#' + id + 'metal)'" />
        <path d="M13 30v-7a19 19 0 0 1 38 0v7l-19 6Z" :fill="'url(#' + id + 'energy)'" />
        <path d="M13 26l19 5 19-5v9l-19 5-19-5Z" fill="#204262" />
        <path d="M19 21q1-7 8-10" fill="none" stroke="white" stroke-linecap="round" stroke-width="4" opacity=".85" />
        <circle cx="32" cy="35" r="10" :fill="'url(#' + id + 'metal)'" />
        <circle cx="32" cy="35" r="5.7" :fill="color" />
        <path v-if="item !== 'regular'" d="m25 47 7 4 7-4" fill="none" :stroke="color" stroke-width="4" />
      </g>
    </g>
  </svg>
</template>
