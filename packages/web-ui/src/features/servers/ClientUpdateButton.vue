<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { applyAppUpdate, checkAppUpdate, subscribeToAppUpdate } from '@/app/registerWorker'
import { isDesktop } from '@/utils/env'
import { checkForUpdates } from '@/utils/version'

const ready = ref(false)
const deferred = ref(false)
const checking = ref(false)
const note = ref('')
let unsubscribe: (() => void) | undefined

async function check() {
  checking.value = true
  note.value = ''
  try {
    if (isDesktop) return await checkForUpdates()
    const result = await checkAppUpdate()
    if (result === 'current') note.value = '暂未检测到新版'
  } catch {
    note.value = '检查更新失败'
  } finally {
    checking.value = false
  }
}

onMounted(() => {
  if (isDesktop) return
  unsubscribe = subscribeToAppUpdate((value, blocked) => {
    ready.value = value
    deferred.value = blocked
  })
  if (!ready.value) void check()
})
onUnmounted(() => unsubscribe?.())

function refresh() {
  if (!deferred.value && !applyAppUpdate()) window.location.reload()
}
</script>

<template>
  <span v-if="!deferred" class="inline-flex items-center gap-2 text-sm">
    <span v-if="!ready && note" role="status">{{ note }}</span>
    <el-button v-if="isDesktop || (!ready && note)" type="primary" :loading="checking" @click="check">
      检查更新
    </el-button>
    <el-button v-else type="primary" :loading="checking && !ready" @click="refresh">
      {{ ready ? '刷新更新' : checking ? '正在检查更新' : '刷新页面' }}
    </el-button>
  </span>
</template>
