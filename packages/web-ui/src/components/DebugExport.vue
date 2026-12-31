<script setup lang="ts">
import { ref, shallowRef, computed } from 'vue'
import { mediaSnapshot } from '@/services/mediaDiagnostics'
import { diagnosticReport, diagnosticSummary, revision } from '@/services/diagnostics'
import { useGameDataStore } from '@/stores/gameData'
import { useGameSettingStore } from '@/stores/gameSetting'

const dialog = ref<HTMLDialogElement>()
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
  dialog.value?.showModal()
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
  <button class="debug-action" type="button" aria-haspopup="dialog" @click="open">导出调试信息</button>
  <dialog
    ref="dialog"
    class="debug-report"
    aria-label="调试信息"
    @close="report = undefined"
    @click.self="dialog?.close()"
    @keydown.stop
  >
    <div class="debug-body">
      <div class="debug-row">
        <strong>调试信息</strong>
        <button type="button" class="debug-action" @click="dialog?.close()">关闭</button>
      </div>
      <div class="debug-row">
        <button
          v-for="full in [false, true]"
          :key="String(full)"
          class="debug-action"
          type="button"
          :aria-pressed="detailed === full"
          @click="selectFormat(full)"
        >
          {{ full ? 'JSON' : '摘要' }}
        </button>
      </div>
      <textarea ref="preview" readonly aria-label="调试信息预览" :value="text" />
      <div class="debug-row">
        <button type="button" class="debug-action" @click="copy">{{ detailed ? '复制 JSON' : '复制摘要' }}</button>
        <button type="button" class="debug-action" @click="download">下载 JSON</button>
      </div>
      <span v-if="status" role="status">{{ status }}</span>
    </div>
  </dialog>
</template>
<style scoped>
button.debug-action {
  min-height: 40px;
  padding: 6px 12px;
  margin: 0;
  border: 1px solid #86a2be;
  border-radius: 8px;
  color: inherit;
  background: transparent;
  font: 600 14px/1.4 system-ui;
  cursor: pointer;
}
.debug-report {
  box-sizing: border-box;
  width: min(560px, 94vw);
  max-height: 94dvh;
  overflow: auto;
  margin: auto;
  padding: 0;
  border: 1px solid #81a8c8;
  border-radius: 14px;
  color: #f3f9ff;
  background: #10263f;
  text-align: left;
  font: 16px/1.4 system-ui;
}
.debug-report::backdrop {
  background: #020e20aa;
}
.debug-body {
  display: grid;
  gap: 12px;
  padding: 16px;
}
.debug-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.debug-row strong {
  margin-right: auto;
  font-size: 18px;
}
.debug-row button[aria-pressed='true'],
.debug-row button:hover {
  color: #93fff4;
  background: #154459;
  border-color: #6de3dc;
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
