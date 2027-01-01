<template>
  <div class="version-info">
    <button
      type="button"
      aria-haspopup="dialog"
      class="version-simple cursor-pointer text-xs text-gray-500 hover:text-gray-700 transition-colors"
      :title="detailedVersionString"
      @click="showDetails = true"
    >
      {{ versionString }}
    </button>

    <SeerDialog v-if="showDetails" title="版本信息" style="--seer-dialog-width: 400px" @close="close">
      <div class="version-details space-y-3">
        <dl class="seer-fields">
          <div>
            <dt>版本号</dt>
            <dd>{{ versionInfo.version }}</dd>
          </div>
          <div>
            <dt>环境</dt>
            <dd>{{ versionInfo.environment === 'production' ? '生产环境' : '开发环境' }}</dd>
          </div>
          <div>
            <dt>平台</dt>
            <dd>{{ versionInfo.isDesktop ? 'Electron桌面版' : 'Web版' }}</dd>
          </div>
          <div>
            <dt>构建时间</dt>
            <dd>{{ buildTimeFormatted }}</dd>
          </div>
          <div v-if="versionInfo.environment === 'development'">
            <dt>提交哈希</dt>
            <dd>{{ versionInfo.commitHash.substring(0, 7) }}</dd>
          </div>
        </dl>
        <ClientUpdateButton v-if="desktopApi?.checkForUpdates" @update-available="close">
          检查客户端更新
        </ClientUpdateButton>
        <button
          v-else-if="desktopApi?.openManualUpdate"
          type="button"
          class="seer-btn seer-btn--clear w-full"
          @click="openManualUpdate"
        >
          打开客户端下载页面
        </button>
        <p v-if="feedback" role="status">{{ feedback }}</p>
      </div>
      <template #footer>
        <SeerButton variant="reflect" @click="close">关闭</SeerButton>
        <SeerButton variant="reflect" tone="gold" @click="copyVersionInfo">复制版本信息</SeerButton>
      </template>
    </SeerDialog>
  </div>
</template>

<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import { ref, computed, onMounted } from 'vue'
import ClientUpdateButton from '@/features/servers/ClientUpdateButton.vue'
import SeerDialog from './SeerDialog.vue'
import {
  getVersionInfo,
  getVersionString,
  getDetailedVersionString,
  getVersionInfoAsync,
  getVersionStringAsync,
  getDetailedVersionStringAsync,
} from '@/utils/version'
import { getDesktopApi, isDesktop } from '@/utils/env'

const desktopApi = getDesktopApi()

// 版本信息
const versionInfo = ref(getVersionInfo())
const versionString = ref(getVersionString())
const detailedVersionString = ref(getDetailedVersionString())

// 状态
const showDetails = ref(false)
const feedback = ref('')

function close() {
  showDetails.value = false
  feedback.value = ''
}

// 在桌面端环境下异步更新版本信息
onMounted(async () => {
  if (isDesktop) {
    try {
      versionInfo.value = await getVersionInfoAsync()
      versionString.value = await getVersionStringAsync()
      detailedVersionString.value = await getDetailedVersionStringAsync()
    } catch (error) {
      console.warn('无法获取桌面端版本信息:', error)
    }
  }
})

// 格式化构建时间
const buildTimeFormatted = computed(() => {
  return new Date(versionInfo.value.buildTime).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
})

/**
 * 复制版本信息到剪贴板
 */
async function copyVersionInfo() {
  try {
    await navigator.clipboard.writeText(detailedVersionString.value)
    feedback.value = '版本信息已复制到剪贴板'
  } catch (error) {
    console.error('复制失败:', error)
    feedback.value = '复制失败，请手动复制'
  }
}

async function openManualUpdate() {
  try {
    await desktopApi?.openManualUpdate?.()
  } catch (error) {
    console.error('无法打开客户端下载页面:', error)
    feedback.value = '无法打开客户端下载页面'
  }
}
</script>

<style scoped>
.version-info {
  user-select: none;
}

.version-simple {
  font-family: 'SF Mono', 'Monaco', 'Inconsolata', 'Fira Code', 'Droid Sans Mono', 'Source Code Pro', monospace;
}

.version-details {
  user-select: text;
  font-size: 14px;
}
</style>
