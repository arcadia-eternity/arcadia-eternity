<script setup lang="ts">
import { ref } from 'vue'
import { ElButton, ElMessage } from 'element-plus'

const desktop = window.arcadiaDesktop
const busy = ref(false)
async function transfer(action: 'import' | 'export') {
  const execute = action === 'import' ? desktop?.importMediaCache : desktop?.exportMediaCache
  if (!execute || busy.value) return
  busy.value = true
  try {
    const result = await execute()
    if (result) ElMessage.success(`${action === 'import' ? '已导入' : '已导出'} ${result.files} 个缓存资源`)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '资源缓存操作失败')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div v-if="desktop?.importMediaCache || desktop?.exportMediaCache" class="flex flex-wrap gap-2">
    <ElButton v-if="desktop.importMediaCache" :disabled="busy" @click="transfer('import')">导入资源缓存</ElButton>
    <ElButton v-if="desktop.exportMediaCache" :disabled="busy" @click="transfer('export')">导出资源缓存</ElButton>
  </div>
</template>
