<script setup lang="ts">
import ExpeditionApp from '@arcadia-eternity/expedition-ui'
import { useRouter } from 'vue-router'
import { browserHost } from '../features/expedition/browser'
import { isStaticMode } from '../utils/env'
const router = useRouter()
</script>
<template>
  <ExpeditionApp
    :host="browserHost"
    :exit-label="isStaticMode ? '本地对战' : '返回大厅'"
    @exit="router.push(isStaticMode ? '/local-battle' : '/')"
  />
</template>
