<script setup lang="ts">
import type { EnvironmentImportProbe } from '@arcadia-eternity/content-sdk/management-workspace'
import { ElForm, ElFormItem, ElSelect, ElOption, ElButton, ElInput, ElCheckbox } from 'element-plus'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { dismissedExportRecords } from './exportRecords'
import InstallProgress from '../content/InstallProgress.vue'
import ArchiveDownloadPage from './ArchiveDownloadPage.vue'
import type { ManagedEnvironmentInstallation, ManagementOperation } from '@/types/management'
import type { EnvironmentMediaImport } from '@/types/mediaCacheArchive'

const props = defineProps<{
  checkArchives?: (probe: EnvironmentImportProbe) => Promise<string[]>
  allowDownload?: boolean
  externalDownloadPage?: string
  mode?: 'all' | 'import' | 'results'
  dialog?: boolean
  installations: ManagedEnvironmentInstallation[]
  operations: ManagementOperation[]
  busy: boolean
  canImport: boolean
  canExport: boolean
  canImportMedia?: boolean
}>()
const emit = defineEmits<{
  import: [
    input: {
      bundle: unknown
      environmentId?: string
      expectedRevision: null
      allowDownload?: boolean
      mediaArchive?: EnvironmentMediaImport
    },
  ]
  export: [version: ManagedEnvironmentInstallation]
  download: [operation: ManagementOperation]
}>()
const basePackageName = '@arcadia-eternity/data-pack-base'
const maxBytes = 128 * 1024 * 1024
const selectedVersion = ref('')
const selectedFile = ref('')
const fileBytes = ref(0)
const importId = ref('')
type ExternalArchive = { name: string; version: string; integrity: string; manual: boolean }
const external = ref<ExternalArchive[]>([])
const hasReferences = ref(false)
const supplied = shallowRef<Record<string, string>>({})
const downloadMissing = ref(false)
async function supplyArchive(event: Event, dependency: ExternalArchive) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  const next = { ...supplied.value }
  delete next[dependency.integrity]
  supplied.value = next
  if (!file) return
  const bytes = Object.values(next).reduce((total, data) => total + data.length, fileBytes.value)
  if (bytes + Math.ceil(file.size / 3) * 4 > maxBytes) {
    validation.value = '环境与补充归档合计超过 128 MiB。'
    return
  }
  const generation = readGeneration
  const reader = new FileReader()
  reading.value = true
  try {
    const result = await new Promise<string>((resolve, reject) => {
      reader.onload = () => resolve(String(reader.result).split(',')[1])
      reader.onerror = () => reject(new Error('无法读取依赖归档'))
      reader.readAsDataURL(file)
    })
    if (generation === readGeneration) {
      supplied.value = { ...next, [dependency.integrity]: result }
      validation.value = ''
    }
  } catch {
    if (generation === readGeneration) validation.value = '无法读取依赖归档'
  } finally {
    if (generation === readGeneration) reading.value = false
  }
}
const bundle = shallowRef<unknown>()
const mediaArchive = shallowRef<EnvironmentMediaImport>()
const preview = ref<{ name: string; id: string; contentRevision: string; packageCount: number; fileCount: number }>()
const validation = ref('')
const reading = ref(false)
const fileInput = ref<HTMLInputElement>()
const chooseButton = ref<InstanceType<typeof ElButton>>()
const now = ref(Date.now())
let readGeneration = 0
let reader: FileReader | undefined
let timer: ReturnType<typeof setInterval> | undefined
const readyVersions = computed(() => props.installations.filter(version => version.status === 'ready'))
const dismissed = dismissedExportRecords
const exports = computed(() =>
  props.operations.filter(operation => operation.kind === 'environment.export' && !dismissed.has(operation.id)),
)
const canDismiss = (operation: ManagementOperation) => !['queued', 'running'].includes(operation.status)
function dismissCompleted() {
  for (const operation of exports.value) if (canDismiss(operation)) dismissed.add(operation.id)
}
const statuses: Record<ManagementOperation['status'], string> = {
  queued: '等待中',
  running: '导出中',
  succeeded: '已完成',
  failed: '失败',
  cancelled: '已取消',
  interrupted: '执行中断',
}
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const formatBytes = (bytes: number) =>
  bytes < 1024
    ? `${bytes} B`
    : bytes < 1024 * 1024
      ? `${(bytes / 1024).toFixed(1)} KiB`
      : `${(bytes / 1024 / 1024).toFixed(2)} MiB`
function downloadInfo(operation: ManagementOperation) {
  const result = operation.result
  if (
    operation.status !== 'succeeded' ||
    !record(result) ||
    !text(result.filename) ||
    !text(result.downloadPath) ||
    !/^\/api\/management\/v1\/transfers\/[a-f0-9]{64}$/.test(result.downloadPath) ||
    typeof result.bytes !== 'number' ||
    !Number.isSafeInteger(result.bytes) ||
    result.bytes < 0 ||
    typeof result.expiresAt !== 'number' ||
    !Number.isFinite(result.expiresAt)
  )
    return undefined
  return { filename: result.filename, bytes: result.bytes, expiresAt: result.expiresAt }
}
function clearFile(resetInput = true) {
  readGeneration++
  reader?.abort()
  reader = undefined
  reading.value = false
  bundle.value = undefined
  mediaArchive.value = undefined
  preview.value = undefined
  supplied.value = {}
  external.value = []
  hasReferences.value = false
  downloadMissing.value = props.allowDownload === true
  selectedFile.value = ''
  fileBytes.value = 0
  importId.value = ''
  validation.value = ''
  if (resetInput && fileInput.value) fileInput.value.value = ''
}
async function chooseFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  clearFile(false)
  if (!file || !props.canImport || props.busy) return
  const previewArchive = props.canImportMedia && /\.tar$/i.test(file.name)
  if (!previewArchive && file.size > maxBytes) {
    validation.value = '环境文件超过 128 MiB，请缩小导出内容后重试。'
    return
  }
  const generation = readGeneration
  const currentReader = new FileReader()
  reader = currentReader
  reading.value = true
  try {
    const attached = previewArchive
      ? await (
          window.arcadiaDesktop?.previewEnvironmentMediaArchive ??
          (await import('@/services/browserMediaArchive')).previewBrowserMedia
        )(file)
      : undefined
    const contents =
      attached?.json ??
      (await new Promise<string>((resolve, reject) => {
        currentReader.onload = () => resolve(String(currentReader.result))
        currentReader.onerror = () => reject(new Error('无法读取此文件。'))
        currentReader.onabort = () => reject(new Error('读取已取消。'))
        currentReader.readAsText(file)
      }))
    if (generation !== readGeneration || !props.canImport) return
    const parsed: unknown = JSON.parse(contents)
    if (
      !record(parsed) ||
      (parsed.format !== 'arcadia.environment-export/2' &&
        ((parsed.format !== 'arcadia.environment-export/3' && parsed.format !== 'arcadia.environment-export/4') ||
          !Array.isArray(parsed.archives))) ||
      !record(parsed.document) ||
      parsed.document.schemaVersion !== 2 ||
      !text(parsed.document.id) ||
      !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(parsed.document.id) ||
      !text(parsed.document.name) ||
      !record(parsed.document.packages) ||
      !Array.isArray(parsed.files) ||
      !text(parsed.contentRevision)
    ) {
      throw new Error('此文件不是支持的环境导出文件。')
    }
    if (Array.isArray(parsed.archives)) {
      const items = new Map<string, ExternalArchive>()
      for (const archive of parsed.archives) {
        if (!record(archive)) throw new Error('环境材料清单无效')
        const item = archive.external
        if (
          item === undefined ||
          (typeof archive.location === 'string' &&
            ('/' + archive.location.toLowerCase() + '/').includes('/node_modules/' + basePackageName + '/'))
        )
          continue
        if (
          !record(item) ||
          !text(item.name) ||
          !text(item.version) ||
          !text(item.integrity) ||
          typeof item.manual !== 'boolean'
        )
          throw new Error('环境依赖清单无效')
        items.set(item.integrity, {
          name: item.name,
          version: item.version,
          integrity: item.integrity,
          manual: item.manual,
        })
      }
      hasReferences.value = items.size > 0
      if (record(parsed.suppliedArchives)) {
        for (const [integrity, data] of Object.entries(parsed.suppliedArchives)) {
          if (items.has(integrity) && typeof data === 'string') items.delete(integrity)
        }
      }
      if (items.size && props.checkArchives) {
        const lock = parsed.files.find(file => record(file) && file.path === 'package-lock.json')
        if (!lock || typeof lock.data !== 'string') throw new Error('环境文件缺少依赖锁')
        const missing = new Set(
          await props.checkArchives({
            lock: { path: 'package-lock.json', data: lock.data },
            archives: parsed.archives.filter(ref => ref.external && items.has(ref.external.integrity)),
          }),
        )
        if (generation !== readGeneration) return
        external.value = [...items.values()].filter(item => missing.has(item.integrity))
      } else external.value = [...items.values()]
    }
    bundle.value = parsed
    if (attached) mediaArchive.value = { file, sha256: attached.sha256 }
    selectedFile.value = file.name
    fileBytes.value = attached ? new TextEncoder().encode(contents).length : file.size
    preview.value = {
      name: parsed.document.name,
      id: parsed.document.id,
      contentRevision: parsed.contentRevision,
      packageCount: Object.keys(parsed.document.packages).filter(name => name !== basePackageName).length,
      fileCount: parsed.files.length,
    }
  } catch (cause) {
    if (generation === readGeneration)
      validation.value =
        cause instanceof SyntaxError
          ? '无法解析 JSON，请选择完整的环境导出文件。'
          : cause instanceof Error
            ? cause.message
            : '无法读取环境文件。'
  } finally {
    if (generation === readGeneration) {
      reading.value = false
      reader = undefined
    }
  }
}
function importEnvironment() {
  if (!canSubmit.value || !bundle.value) return
  const environmentId = importId.value.trim()
  if (environmentId && !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(environmentId)) {
    validation.value = '环境标识须为小写字母、数字、下划线或连字符，最多 80 个字符。'
    return
  }
  validation.value = ''
  const complete =
    Object.keys(supplied.value).length && record(bundle.value)
      ? {
          ...bundle.value,
          suppliedArchives: {
            ...(record(bundle.value.suppliedArchives) ? bundle.value.suppliedArchives : {}),
            ...supplied.value,
          },
        }
      : bundle.value
  emit('import', {
    bundle: complete,
    ...(hasReferences.value ? { allowDownload: publicMissing.value.length > 0 && downloadMissing.value } : {}),
    ...(environmentId ? { environmentId } : {}),
    ...(mediaArchive.value ? { mediaArchive: mediaArchive.value } : {}),
    expectedRevision: null,
  })
}
function exportEnvironment() {
  const version = readyVersions.value.find(version => version.installationId === selectedVersion.value)
  if (!props.busy && props.canExport && version) emit('export', version)
}
function download(operation: ManagementOperation) {
  if (props.externalDownloadPage) return
  const info = downloadInfo(operation)
  if (!props.busy && props.canExport && info && info.expiresAt > Date.now()) emit('download', operation)
}
watch(
  () => props.mode,
  () => clearFile(),
)
watch(
  () => props.canImport,
  allowed => {
    if (!allowed) clearFile()
  },
)
watch(readyVersions, installations => {
  if (!installations.some(version => version.installationId === selectedVersion.value)) selectedVersion.value = ''
})
onMounted(() => {
  timer = setInterval(() => {
    now.value = Date.now()
  }, 1000)
})
onBeforeUnmount(() => {
  clearInterval(timer)
  clearFile()
})
const publicMissing = computed(() => external.value.filter(item => !item.manual && !supplied.value[item.integrity]))
const canSubmit = computed(
  () =>
    !!preview.value &&
    !reading.value &&
    props.canImport &&
    !props.busy &&
    (!props.checkArchives ||
      external.value.every(item => supplied.value[item.integrity] || (!item.manual && downloadMissing.value))),
)
defineExpose({
  submit: importEnvironment,
  canSubmit,
  focusFile: () => (chooseButton.value?.$el as HTMLButtonElement | undefined)?.focus(),
})
</script>

<template>
  <section class="environment-transfers" :class="{ dialog }" aria-label="环境导入导出">
    <h2 v-if="!mode || mode === 'all'">导入与导出</h2>
    <div v-if="mode !== 'results'" class="transfer-grid">
      <ElForm
        v-if="!mode || mode === 'all'"
        aria-label="导出环境"
        @submit.prevent="exportEnvironment"
        label-position="top"
      >
        <h3>导出环境</h3>
        <ElFormItem label="环境">
          <ElSelect v-model="selectedVersion" :disabled="busy || !canExport">
            <ElOption value="" disabled label="选择环境" />
            <ElOption
              v-for="version in readyVersions"
              :key="version.installationId"
              :value="version.installationId"
              :label="String(version.document.name) + ' · ' + String(version.installationId)"
            />
          </ElSelect>
        </ElFormItem>
        <ElButton :disabled="busy || !canExport || !selectedVersion" native-type="submit">创建导出文件</ElButton>
        <p v-if="!canExport" class="hint">导出需要此工作区的导出权限。</p>
        <p v-else-if="!readyVersions.length" class="hint">请先准备环境。</p>
      </ElForm>
      <ElForm aria-label="导入环境" @submit.prevent="importEnvironment" label-position="top">
        <h3 v-if="!dialog">导入环境文件</h3>
        <ElFormItem :label="canImportMedia ? '环境文件' : '环境 JSON 文件'">
          <input
            hidden
            ref="fileInput"
            type="file"
            :accept="canImportMedia ? '.json,.tar,application/json' : '.json,application/json'"
            :disabled="busy || !canImport || reading"
            @change="chooseFile"
          />
          <ElButton ref="chooseButton" :disabled="busy || !canImport || reading" @click="fileInput?.click()">{{
            selectedFile ? '更换文件' : '选择环境文件'
          }}</ElButton>
          <span v-if="selectedFile" class="selected-file">{{ selectedFile }}</span>
        </ElFormItem>
        <p class="hint">环境 JSON 上限 128 MiB。导入需要唯一的环境标识。</p>
        <p v-if="!canImport" class="hint">导入需要此工作区的编辑和准备权限。</p>
        <InstallProgress v-if="reading" :value="{ stage: 'importing', message: '正在读取环境文件…' }" />
        <p v-if="validation" role="alert" class="error">{{ validation }}</p>
        <div v-if="preview" class="import-preview">
          <h4>确认导入内容</h4>
          <p>{{ selectedFile }} · {{ formatBytes(mediaArchive?.file.size ?? fileBytes) }}</p>
          <dl>
            <dt>环境</dt>
            <dd>{{ preview.name }}（{{ preview.id }}）</dd>
            <dt>内容版本</dt>
            <dd>
              <code :title="preview.contentRevision">{{ preview.contentRevision.slice(0, 12) }}</code>
            </dd>
            <dt>内容材料</dt>
            <dd>{{ preview.packageCount }} 个额外内容包 · {{ preview.fileCount }} 个文件</dd>
          </dl>
          <ElCheckbox v-if="publicMissing.length" v-model="downloadMissing"
            >下载缺失的 {{ publicMissing.length }} 个公共依赖</ElCheckbox
          >
          <details v-if="external.length" :open="external.some(item => item.manual)">
            <summary>补充依赖归档（{{ external.length }}）</summary>
            <ElFormItem v-for="item in external" :key="item.integrity" :label="item.name + '@' + item.version">
              <code>{{ item.integrity }}</code>
              <input
                type="file"
                accept=".tgz,.gz"
                :disabled="reading || busy"
                :aria-label="'补充 ' + item.name"
                @change="supplyArchive($event, item)"
              />
            </ElFormItem>
          </details>
          <ElFormItem label="新环境标识（可选）">
            <ElInput
              v-model="importId"
              pattern="[a-z0-9][a-z0-9_\-]{0,79}"
              maxlength="80"
              :placeholder="preview.id"
              :disabled="busy || !canImport"
            />
          </ElFormItem>
          <div v-if="!dialog" class="actions">
            <ElButton class="primary" :disabled="!canSubmit" native-type="submit" type="primary"
              >确认导入新环境</ElButton
            >
            <ElButton :disabled="busy" @click="clearFile()" native-type="button">取消导入</ElButton>
          </div>
        </div>
      </ElForm>
    </div>
    <div v-if="mode !== 'import' && exports.length" class="export-results" aria-label="导出任务">
      <header class="results-heading">
        <h3>导出文件</h3>
        <ElButton text :disabled="!exports.some(canDismiss)" @click="dismissCompleted">清空已完成记录</ElButton>
      </header>
      <article v-for="operation in exports" :key="operation.id" class="export-result">
        <strong>{{ downloadInfo(operation)?.filename ?? '环境导出' }}</strong>
        <span>{{ statuses[operation.status] }}</span>
        <ElButton v-if="canDismiss(operation)" text aria-label="移除导出记录" @click="dismissed.add(operation.id)"
          >移除记录</ElButton
        >
        <template v-if="downloadInfo(operation)">
          <p>
            {{ formatBytes(downloadInfo(operation)!.bytes) }} · 有效至
            {{ new Date(downloadInfo(operation)!.expiresAt).toLocaleString() }}
          </p>
          <ArchiveDownloadPage
            v-if="canExport && externalDownloadPage && downloadInfo(operation)!.expiresAt > now"
            :url="externalDownloadPage"
          />
          <ElButton
            v-else
            :disabled="busy || !canExport || downloadInfo(operation)!.expiresAt <= now"
            @click="download(operation)"
            native-type="button"
            >{{ downloadInfo(operation)!.expiresAt <= now ? '文件已过期' : '下载导出文件' }}</ElButton
          >
        </template>
        <p v-else-if="operation.status === 'succeeded'" class="hint">此任务没有可用的下载信息，请重新导出。</p>
        <p v-else-if="operation.status === 'failed' || operation.status === 'interrupted'" class="hint">
          请在“任务”查看失败原因或重试。
        </p>
      </article>
    </div>
  </section>
</template>

<style scoped>
.results-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.results-heading h3 {
  margin: 0;
}
.export-results {
  display: grid;
  gap: 12px;
}
.dialog.environment-transfers {
  margin: 0;
}
.dialog form {
  border: 0;
  padding: 0;
}
.selected-file {
  margin-left: 10px;
  overflow-wrap: anywhere;
}
.environment-transfers {
  margin-top: 2rem;
}
h2,
h3,
h4 {
  margin: 0 0 0.75rem;
}
.hint {
  color: var(--el-text-color-secondary);
  font-size: 0.9rem;
}
.transfer-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
  gap: 1rem;
}
form,
.export-result {
  background: var(--el-bg-color);
  border: 1px solid var(--el-border-color-light);
  border-radius: 12px;
  padding: 1rem;
}
.actions {
  display: flex;
  gap: 0.65rem;
  flex-wrap: wrap;
}
.import-preview {
  border-top: 1px solid var(--el-border-color-light);
  margin-top: 1rem;
  padding-top: 1rem;
  overflow-wrap: anywhere;
}
dl {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.5rem 1rem;
  font-size: 0.9rem;
}
dt {
  color: var(--el-text-color-secondary);
}
dd {
  margin: 0;
}
.export-results {
  margin-top: 1rem;
}
.export-result {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  overflow-wrap: anywhere;
}
.export-result > strong {
  flex: 1;
  min-width: 160px;
}
.export-result > p {
  flex-basis: 100%;
  margin: 0;
  color: var(--el-text-color-secondary);
}
.export-result :deep(.el-button) {
  margin-left: 0;
}
.error {
  color: var(--el-color-danger);
}
</style>
