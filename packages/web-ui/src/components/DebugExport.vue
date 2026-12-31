<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import { ref, shallowRef, computed } from 'vue'
import { mediaSnapshot } from '@/services/mediaDiagnostics'
import { diagnosticReport, diagnosticSummary, revision } from '@/services/diagnostics'
import { useGameDataStore } from '@/stores/gameData'
import { useGameSettingStore } from '@/stores/gameSetting'
import SeerDialog from './SeerDialog.vue'

const preview = ref<HTMLTextAreaElement>()
const report = shallowRef<ReturnType<typeof diagnosticReport>>()
const detailed = ref(false)
const status = ref('')
const json = computed(() => JSON.stringify(report.value, null, 2))
const text = computed(() => report.value && (detailed.value ? json.value : diagnosticSummary(report.value)))

function open() {
  const data = useGameDataStore()
  const settings = useGameSettingStore()
  report.value = diagnosticReport(
    {
      environment: revision(data.environmentVersion),
      loaded: data.gameDataLoaded,
      contentError: !!data.error,
      renderer: settings.battleRenderer,
      motion: settings.battleMotion,
      muted: !!settings.mute,
    },
    mediaSnapshot(),
  )
  status.value = ''
  detailed.value = false
}

function selectFormat(full: boolean) {
  detailed.value = full
  status.value = ''
}

async function copy() {
  const value = text.value
  if (!value) return
  try {
    await navigator.clipboard.writeText(value)
    if (text.value === value) status.value = '已复制'
  } catch {
    if (text.value !== value) return
    preview.value?.focus()
    preview.value?.select()
    status.value = '请手动复制选中的文本'
  }
}

function download() {
  try {
    const url = URL.createObjectURL(new Blob([json.value], { type: 'application/json' }))
    try {
      const link = document.createElement('a')
      link.href = url
      link.download = 'arcadia-debug-' + report.value?.createdAt.replace(/[:.]/g, '-') + '.json'
      link.click()
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
  } catch {
    detailed.value = true
    status.value = '无法下载，请复制 JSON'
  }
}
</script>
<template>
  <SeerButton variant="glass" class="debug-action" aria-haspopup="dialog" @click="open">导出调试信息</SeerButton>
  <SeerDialog v-if="report" title="调试信息" class="debug-report" @close="report = undefined">
    <div class="debug-body">
      <div class="debug-row">
        <button
          v-for="full in [false, true]"
          :key="String(full)"
          class="debug-action seer-tab"
          type="button"
          :aria-pressed="detailed === full"
          @click="selectFormat(full)"
        >
          {{ full ? 'JSON' : '摘要' }}
        </button>
      </div>
      <textarea ref="preview" class="seer-scroll-compact" readonly aria-label="调试信息预览" :value="text" />
      <div class="debug-row">
        <SeerButton variant="glass" class="debug-action" @click="copy">
          {{ detailed ? '复制 JSON' : '复制摘要' }}
        </SeerButton>
        <SeerButton variant="glass" class="debug-action" @click="download">下载 JSON</SeerButton>
      </div>
      <span v-if="status" role="status">{{ status }}</span>
    </div>
  </SeerDialog>
</template>
<style scoped>
button.debug-action {
  min-height: 38px;
  padding: 6px 12px;
  font-size: 15px;
}
.debug-report {
  --seer-dialog-width: 560px;
}
.debug-body {
  display: grid;
  gap: 12px;
}
.debug-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.debug-report textarea {
  box-sizing: border-box;
  min-width: 0;
  width: 100%;
  height: clamp(96px, 48dvh, 360px);
  padding: 10px;
  border-radius: 8px;
  background: #06182c;
  color: inherit;
  font: 13px/1.5 monospace;
  text-align: left;
  resize: none;
  -webkit-user-select: text;
  user-select: text;
}
</style>
