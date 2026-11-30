<script setup lang="ts">
import { ElButton } from 'element-plus'
import { ref } from 'vue'

defineProps<{ context: 'list' | 'project' | 'dependency'; checking: boolean; feedback?: string }>()
defineEmits<{ retry: [] }>()

const guideError = ref(false)
async function openGuide(event: MouseEvent) {
  const open = window.arcadiaDesktop?.openGitInstallGuide
  if (!open) return
  event.preventDefault()
  try {
    await open()
    guideError.value = false
  } catch {
    guideError.value = true
  }
}
</script>

<template>
  <div class="git-notice" :class="{ compact: context === 'list' }">
    <span v-if="context === 'list'">此设备未检测到 Git，部分项目暂时无法安装。</span>
    <strong v-else-if="context === 'project'">安装此项目需要 Git</strong>
    <span v-else>此设备未检测到 Git。如果包中含有 Git 依赖，请安装 Git 后再试。</span>
    <div class="git-actions">
      <a href="https://git-scm.com/install/" target="_blank" rel="noopener noreferrer" @click="openGuide"
        >Git 安装指南 ↗</a
      >
      <ElButton v-if="context !== 'list'" link :loading="checking" @click="$emit('retry')">重新检测</ElButton>
    </div>
    <span v-if="guideError" role="alert">请用浏览器打开 https://git-scm.com/install/。</span>
    <span v-if="feedback" role="status">{{ feedback }}</span>
  </div>
</template>

<style scoped>
.git-notice {
  display: grid;
  gap: 8px;
  font-size: 14px;
  line-height: 1.5;
}
.compact,
.git-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 12px;
}
.compact {
  color: var(--el-text-color-regular);
}
.git-actions a {
  color: var(--el-color-primary);
  text-underline-offset: 3px;
}
</style>
