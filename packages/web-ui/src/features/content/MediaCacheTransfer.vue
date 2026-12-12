<script setup lang="ts">
import { ref } from 'vue'
import { ElButton, ElMessage } from 'element-plus'

const desktop = window.arcadiaDesktop
const browser = !desktop && !window.arcadiaRemotePlay && !!globalThis.caches
const picker = ref<HTMLInputElement>()
const busy = ref(false)
async function transfer(action: 'import' | 'export', file?: File) {
  if (browser && action === 'import' && !file) return picker.value?.click()
  const execute = browser
    ? async () => {
        const archive = await import('@/services/browserMediaArchive')
        return file ? archive.importBrowserMedia(file) : archive.exportBrowserMedia()
      }
    : action === 'import'
      ? desktop?.importMediaCache
      : desktop?.exportMediaCache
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
function chooseFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) void transfer('import', file)
}
</script>

<template>
  <div v-if="browser || desktop?.importMediaCache || desktop?.exportMediaCache" class="flex flex-wrap gap-2">
    <input v-if="browser" ref="picker" hidden type="file" accept=".tar" @change="chooseFile" />
    <ElButton v-if="browser || desktop?.importMediaCache" :disabled="busy" @click="transfer('import')"
      >导入资源缓存</ElButton
    >
    <ElButton v-if="browser || desktop?.exportMediaCache" :disabled="busy" @click="transfer('export')"
      >导出资源缓存</ElButton
    >
  </div>
</template>
