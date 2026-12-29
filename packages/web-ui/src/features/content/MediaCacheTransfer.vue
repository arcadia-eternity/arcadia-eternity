<script setup lang="ts">
import { ref } from 'vue'
import { ElButton, ElDialog, ElMessage, ElMessageBox } from 'element-plus'
import { clearMediaCache, listBrowserMediaCaches, mediaEnvironment } from '@/services/mediaLoader'

const desktop = window.arcadiaDesktop
const browser = !desktop && !window.arcadiaRemotePlay && !!globalThis.caches
const picker = ref<HTMLInputElement>()
const busy = ref(false)
const visible = ref(false)
const usage = ref<Awaited<ReturnType<typeof listBrowserMediaCaches>>>([])

function scopeLabel(scope: string) {
  if (scope === 'shared') return '共享缓存'
  if (scope === 'expedition-assets') return '远征素材'
  let fields = [scope]
  if (scope.startsWith('[')) {
    try {
      const data = JSON.parse(scope)
      if (Array.isArray(data) && data.every(field => typeof field === 'string')) fields = data
    } catch {
      // Older or standalone scopes may just be opaque identifiers.
    }
  }
  return fields.map(field => field.replace(/[a-f0-9]{64}/g, hash => hash.slice(0, 12))).join(' · ')
}

async function inspect() {
  if (busy.value) return
  busy.value = true
  try {
    usage.value = await listBrowserMediaCaches()
    visible.value = true
  } catch {
    ElMessage.error('缓存用量暂不可用')
  } finally {
    busy.value = false
  }
}

async function clear(scope: string) {
  if (busy.value) return
  busy.value = true
  try {
    const allowed = await ElMessageBox.confirm(
      `清除「${scopeLabel(scope)}」？其他环境或标签页可能无法离线播放这些资源。`,
      '清理缓存',
      { confirmButtonText: '清除', cancelButtonText: '取消', type: 'warning' },
    ).then(
      () => true,
      () => false,
    )
    if (!allowed) return
    await clearMediaCache(scope)
    usage.value = usage.value.filter(item => item.scope !== scope)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '缓存清理失败')
  } finally {
    busy.value = false
  }
}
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
    <ElButton v-if="browser" :disabled="busy" @click="inspect">缓存用量</ElButton>
    <ElDialog v-if="browser" v-model="visible" title="资源缓存用量" width="min(580px, 92vw)" append-to-body>
      <p v-if="!usage.length">暂无资源缓存</p>
      <ul v-else class="max-h-[55dvh] divide-y divide-slate-200 overflow-y-auto">
        <li v-for="item in usage" :key="item.scope" class="flex items-center justify-between gap-4 py-3">
          <div class="min-w-0">
            <div class="break-all font-medium" :title="item.scope">{{ scopeLabel(item.scope) }}</div>
            <small>
              {{ item.files }} 个文件 ·
              {{ (item.bytes / 1048576).toLocaleString(undefined, { maximumFractionDigits: 2 }) }} MiB
            </small>
          </div>
          <span v-if="item.scope === mediaEnvironment().scope" class="whitespace-nowrap">使用中</span>
          <ElButton v-else plain type="danger" :disabled="busy" @click="clear(item.scope)">清除</ElButton>
        </li>
      </ul>
    </ElDialog>
  </div>
</template>
