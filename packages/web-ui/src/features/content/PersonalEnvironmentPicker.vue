<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import { ElInput, ElDropdown, ElDropdownMenu, ElDropdownItem, ElForm, ElFormItem } from 'element-plus'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ROOM_ENVIRONMENT_RELAY_MAX_BYTES } from '@arcadia-eternity/protocol'
import type { EnvironmentLocation } from './environmentGroups'
import { localEnvironmentRequest } from './localEnvironmentPackages'
import type {
  ManagedEnvironmentInstallation,
  PersonalEnvironmentReference,
  RoomEnvironmentShare,
} from '@arcadia-eternity/protocol'
import {
  createPersonalEnvironmentBundle,
  downloadPersonalEnvironment,
  encodePersonalEnvironmentBundle,
  parsePersonalEnvironmentBundle,
  PERSONAL_ENVIRONMENT_DOWNLOAD_MAX_BYTES,
  PERSONAL_ENVIRONMENT_MAX_BYTES,
  type PreparedPersonalEnvironment,
} from '@/services/personalEnvironment'
import { readResourceBytes } from '@/services/resourceTransport'
import { listSavedRoomEnvironments, loadRoomEnvironment, saveRoomEnvironment } from '@/services/savedRoomEnvironments'
import {
  listBrowserEnvironments,
  readBrowserInstallation,
  type BrowserEnvironmentInfo,
} from '@/services/browserWorkshopLibrary'
import { captureBrowserRoomEnvironment } from '@/services/browserRoomEnvironment'
import { readPackageSources } from '@/services/packageSources'
import { prepareBrowserWorkshopRoom } from '@/features/workshop/workshopSource'
import { getDesktopApi } from '@/utils/env'
import { attachRoomSkins } from '@/services/localContent'

const props = defineProps<{
  selection?: string
  expected?: PersonalEnvironmentReference
  prepared?: PreparedPersonalEnvironment
  share?: RoomEnvironmentShare
  fromRelay?: (
    signal: AbortSignal,
    progress?: (received: number, total: number) => void,
  ) => Promise<PreparedPersonalEnvironment>
  fromHost?: (
    signal: AbortSignal,
    progress?: (received: number, total: number) => void,
  ) => Promise<PreparedPersonalEnvironment>
  disabled?: boolean
}>()
const emit = defineEmits<{
  choices: [entries: EnvironmentLocation[]]
  prepared: [value: PreparedPersonalEnvironment, selection?: string]
  error: [message: string]
  busy: [value: boolean]
}>()
const saved = ref<Awaited<ReturnType<typeof listSavedRoomEnvironments>>>([])
const installed = ref<BrowserEnvironmentInfo[]>([])
const fetchingFailed = ref(false)
const saving = ref(false)
const progress = ref<number>()
const savedHere = computed(() => !!revision.value && saved.value.some(item => item.id === revision.value))
const fileInput = ref<HTMLInputElement>()
const url = ref('')
const busy = ref(false)
const error = ref('')
const desktop = getDesktopApi()
const localChoices = ref<{ id: string; name: string; version?: string }[]>([])
const captureLocal = desktop?.capturePersonalEnvironment?.bind(desktop)
const accepted = computed(
  () => props.prepared && (!props.expected || props.prepared.reference.descriptor.id === props.expected.descriptor.id),
)
const shown = computed(() => props.expected ?? props.prepared?.reference)
const revision = computed(() => shown.value?.descriptor.id)
const roomPackages = computed(() => {
  const content = shown.value?.descriptor.packages ?? []
  const workshop = props.share?.workshop ?? []
  return [
    ...content,
    ...workshop.filter(pin => !content.some(pkg => pkg.name === pin.name && pkg.version === pin.version)),
  ]
})
const personalChoices = computed(() => [
  ...localChoices.value.map(({ id, name, version }) => ({
    id,
    name,
    key: 'desktop/' + id,
    source: '本机',
    environmentVersion: version,
  })),
  ...(!localChoices.value.length && captureLocal
    ? [{ id: '', name: '本机当前环境', key: 'desktop/', source: '本机', environmentVersion: undefined }]
    : []),
  ...installed.value.map(({ id, name, environmentVersion }) => ({
    id,
    name,
    environmentVersion,
    key: 'browser/' + id,
    source: '此浏览器',
  })),
  ...saved.value.map(row => ({ ...row, key: 'saved/' + row.id, source: '已保存' })),
])
watch(personalChoices, entries => emit('choices', entries), { immediate: true })
const matchingInstallation = computed(() => {
  const version = props.share?.installationVersion
  if (!version) return undefined
  const desktop = localChoices.value.find(info => info.version === version)
  if (desktop) return { id: desktop.id, desktop: true }
  const browser = installed.value.find(info => info.environmentVersion === version)
  return browser ? { id: browser.id, desktop: false } : undefined
})
let pending: { controller: AbortController } | undefined
let disposed = false
const downloads = new Map<string, ReturnType<typeof setTimeout>>()

onMounted(async () => {
  try {
    const entries = await listBrowserEnvironments()
    if (!disposed) installed.value = entries
  } catch (cause) {
    if (!disposed) report(cause)
  }
})
onMounted(async () => {
  try {
    const entries = await listSavedRoomEnvironments()
    if (!disposed) saved.value = entries
  } catch {
    /* Saved snapshots are optional in storage-restricted browsers. */
  }
})
onMounted(async () => {
  if (!captureLocal || !desktop?.localEnvironment) return
  try {
    const snapshot = await localEnvironmentRequest<{ installations: ManagedEnvironmentInstallation[] }>({
      action: 'snapshot',
    })
    if (!disposed)
      localChoices.value = snapshot.installations.flatMap(item =>
        item.status === 'ready'
          ? [{ id: item.installationId, name: item.document.name, version: item.environmentVersion }]
          : [],
      )
  } catch (cause) {
    if (!disposed) report(cause)
  }
})
watch(busy, value => emit('busy', value), { flush: 'sync' })

function report(cause: unknown) {
  const message = cause instanceof Error ? cause.message : '无法准备此环境，请检查文件或链接后重试。'
  error.value = message
  emit('error', message)
}
function cancel() {
  const job = pending
  pending = undefined
  busy.value = false
  job?.controller.abort(new DOMException('准备已取消', 'AbortError'))
}
watch(
  [() => props.expected?.descriptor.id, () => props.disabled],
  () => {
    cancel()
    error.value = ''
    fetchingFailed.value = false
  },
  { flush: 'sync' },
)

async function prepare(
  action: (signal: AbortSignal, expected?: PersonalEnvironmentReference) => Promise<PreparedPersonalEnvironment>,
) {
  if (props.disabled || disposed) return
  cancel()
  error.value = ''
  progress.value = undefined
  const expected = props.expected
    ? (JSON.parse(JSON.stringify(props.expected)) as PersonalEnvironmentReference)
    : undefined
  const selection = props.selection
  const job = { controller: new AbortController() }
  pending = job
  busy.value = true
  let candidate: PreparedPersonalEnvironment | undefined
  try {
    candidate = await action(job.controller.signal, expected)
    if (candidate.share?.installationVersion) {
      const selected = personalChoices.value.find(row => row.key === selection)
      const localId =
        selection?.startsWith('desktop/') || selection?.startsWith('browser/')
          ? selected?.id
          : matchingInstallation.value?.id
      await attachRoomSkins(candidate, job.controller.signal, localId)
    }
    if (disposed || pending !== job || job.controller.signal.aborted || props.disabled) {
      candidate.release()
      candidate = undefined
      return
    }
    if (expected && candidate.reference.descriptor.id !== expected.descriptor.id)
      throw new Error('此文件与房间约定的环境版本不同，请向房主取得相同版本。')
    // Accepted materials now belong to the parent. Do not abort their release-bound signal on unmount.
    pending = undefined
    busy.value = false
    const accepted = candidate
    candidate = undefined
    emit('prepared', accepted, selection)
  } catch (cause) {
    candidate?.release()
    if (pending === job && !disposed && !job.controller.signal.aborted) report(cause)
  } finally {
    if (pending === job) {
      pending = undefined
      busy.value = false
    }
  }
}

function readFile(file: File, signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    const cleanup = () => signal.removeEventListener('abort', abort)
    const abort = () => {
      cleanup()
      reader.abort()
      reject(signal.reason ?? new DOMException('准备已取消', 'AbortError'))
    }
    reader.onload = () => {
      cleanup()
      resolve(String(reader.result))
    }
    reader.onerror = () => {
      cleanup()
      reject(new Error('无法读取此环境文件。'))
    }
    reader.onabort = () => {
      cleanup()
      reject(signal.reason ?? new DOMException('准备已取消', 'AbortError'))
    }
    if (signal.aborted) {
      abort()
      return
    }
    signal.addEventListener('abort', abort, { once: true })
    reader.readAsText(file)
  })
}
async function importFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || props.disabled) return
  if (file.size > PERSONAL_ENVIRONMENT_MAX_BYTES) {
    cancel()
    report(new Error('环境文件超过 128 MiB，请使用较小的环境文件。'))
    return
  }
  await prepare(async signal =>
    parsePersonalEnvironmentBundle(await readFile(file, signal), { kind: 'file', name: file.name }, signal),
  )
}
async function acceptUrl() {
  if (props.disabled) return
  const address = url.value.trim()
  let source: URL
  try {
    source = new URL(address)
    if (address.length > 8192 || source.protocol !== 'https:' || source.username || source.password || source.hash)
      throw new Error('invalid URL')
  } catch {
    report(new Error('请输入不含账户信息的 HTTPS 环境链接。'))
    return
  }
  const location = source.toString()
  await prepare(async signal => {
    const bytes = await readResourceBytes(location, { signal, maxBytes: PERSONAL_ENVIRONMENT_DOWNLOAD_MAX_BYTES })
    return parsePersonalEnvironmentBundle(
      new TextDecoder('utf-8', { fatal: true }).decode(bytes),
      { kind: 'https', url: location },
      signal,
    )
  })
}
async function acceptExpected() {
  await prepare(async (signal, expected) => {
    if (!expected || expected.source.kind !== 'https') throw new Error('此环境没有可下载的链接。')
    return downloadPersonalEnvironment(expected, signal)
  })
}
async function readInstalled(id: string, signal: AbortSignal) {
  const { info, material } = await readBrowserInstallation(id)
  signal.throwIfAborted()
  const { bundle, share } = await captureBrowserRoomEnvironment(info, material)
  const prepared = await parsePersonalEnvironmentBundle(bundle, undefined, signal)
  prepared.share = share
  return prepared
}
function updateProgress(received: number, total: number) {
  progress.value = Math.floor((100 * received) / total)
}
function receiveFromRelay(signal: AbortSignal) {
  if (!props.fromRelay) throw new Error('中转不可用')
  return props.fromRelay(signal, updateProgress)
}
function receiveFromHost(signal: AbortSignal) {
  if (!props.fromHost) throw new Error('房主直传不可用')
  return props.fromHost(signal, updateProgress)
}
function acquireRoom() {
  const expected = props.expected
  if (!expected) return
  const workshop = props.share?.workshop
  const match = matchingInstallation.value
  return prepare(async signal => {
    try {
      if (savedHere.value && !fetchingFailed.value) return await loadRoomEnvironment(expected.descriptor.id, signal)
      if (match && !fetchingFailed.value) {
        const local = match.desktop
          ? await readDesktop(match.id, signal, expected)
          : await readInstalled(match.id, signal)
        if (local.reference.descriptor.id === expected.descriptor.id) return local
        local.release()
        throw new Error('本地环境版本不同，请重新获取本房环境')
      }
      if (workshop?.length) {
        const pins = JSON.parse(JSON.stringify(workshop))
        const bundle = desktop?.captureWorkshopRoom
          ? await createPersonalEnvironmentBundle(
              await desktop.captureWorkshopRoom({
                workshop: pins,
                packageSources: readPackageSources(),
                baseVersion: expected.descriptor.packages.find(pkg => pkg.namespace === 'base')?.version,
              }),
              expected.rules,
              signal,
            )
          : (
              await prepareBrowserWorkshopRoom({
                reference: JSON.parse(JSON.stringify(expected)),
                workshop: pins,
                workshopLock: props.share?.workshopLock,
              })
            ).bundle
        const prepared = await parsePersonalEnvironmentBundle(bundle, expected.source, signal)
        prepared.share = props.share
        return prepared
      }
      if (expected.source.kind === 'https') return await downloadPersonalEnvironment(expected, signal)
      if (props.fromHost) return await receiveFromHost(signal)
      throw new Error('请选择房主分享的环境文件')
    } catch (error) {
      if (!signal.aborted) fetchingFailed.value = true
      throw error
    }
  })
}
async function saveCurrent() {
  if (!props.prepared || saving.value) return
  const prepared = props.prepared
  saving.value = true
  try {
    await saveRoomEnvironment(prepared)
    saved.value = await listSavedRoomEnvironments()
  } catch (cause) {
    report(cause)
  } finally {
    saving.value = false
  }
}
async function readDesktop(
  environmentId: string | undefined,
  signal: AbortSignal,
  expected?: PersonalEnvironmentReference,
) {
  if (!captureLocal) throw new Error('本机环境不可用')
  const capture = await captureLocal(environmentId)
  signal.throwIfAborted()
  const bundle = await createPersonalEnvironmentBundle(capture, expected?.rules, signal)
  const prepared = await parsePersonalEnvironmentBundle(
    bundle,
    { kind: 'file', name: 'personal-environment.arcadia.json' },
    signal,
  )
  prepared.share = capture.share
  return prepared
}
function acceptLocal(environmentId?: string) {
  return prepare((signal, expected) => readDesktop(environmentId, signal, expected))
}
async function prepareSelection() {
  cancel()
  error.value = ''
  const choice = personalChoices.value.find(row => row.key === props.selection)
  if (!choice) return
  await prepare(async signal => {
    const value = choice.key.startsWith('desktop/')
      ? await readDesktop(choice.id || undefined, signal)
      : choice.key.startsWith('browser/')
        ? await readInstalled(choice.id, signal)
        : await loadRoomEnvironment(choice.id, signal)
    if (choice.environmentVersion && choice.environmentVersion !== value.share?.installationVersion) {
      value.release()
      throw new Error('环境版本已变化，请重新打开建房窗口。')
    }
    return value
  })
}
watch(() => props.selection, prepareSelection, { flush: 'sync' })
function exportCurrent() {
  if (!props.prepared || props.disabled) return
  try {
    const contents = encodePersonalEnvironmentBundle(props.prepared.bundle)
    const objectUrl = URL.createObjectURL(new Blob([contents], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = `arcadia-environment-${props.prepared.reference.descriptor.id.slice(0, 12)}.json`
    document.body.appendChild(link)
    try {
      link.click()
    } finally {
      link.remove()
      const timer = setTimeout(() => {
        URL.revokeObjectURL(objectUrl)
        downloads.delete(objectUrl)
      }, 0)
      downloads.set(objectUrl, timer)
    }
  } catch (cause) {
    report(cause)
  }
}
onBeforeUnmount(() => {
  disposed = true
  cancel()
  for (const [objectUrl, timer] of downloads) {
    clearTimeout(timer)
    URL.revokeObjectURL(objectUrl)
  }
  downloads.clear()
})
</script>

<template>
  <section v-if="expected || selection" class="personal-environment seer-inset seer-controls" aria-label="私人挑战环境">
    <header v-if="expected || accepted">
      <h3 v-if="expected">私人挑战环境</h3>
      <span v-if="accepted" class="accepted">已接受此版本</span>
    </header>
    <p v-if="expected">双方需接受同一版本才能准备。</p>
    <div v-if="shown" class="selection">
      <p>
        版本：<code :title="revision">{{ revision?.slice(0, 16) }}</code>
      </p>
      <ul v-if="roomPackages.length">
        <li v-for="pack in roomPackages" :key="pack.name + '@' + pack.version">
          <RouterLink
            v-if="share?.workshop?.some(item => item.name === pack.name && item.version === pack.version)"
            :to="{ path: '/workshop', query: { package: pack.name, version: pack.version } }"
            >{{ pack.name }}</RouterLink
          >
          <template v-else>{{ pack.name }}</template> <span>{{ pack.version }}</span>
        </li>
      </ul>
      <p v-else>官方基础内容</p>
      <p v-if="expected && !accepted">请确认来源后，选择文件或下载环境。</p>
    </div>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <p v-if="busy" role="status">
      {{ progress === undefined ? '正在读取并准备环境…' : '正在接收环境 ' + progress + '%' }}
    </p>
    <div class="actions">
      <SeerButton
        v-if="
          expected &&
          !accepted &&
          (savedHere || matchingInstallation || share?.workshop?.length || fromHost || expected.source.kind === 'https')
        "
        type="primary"
        :disabled="disabled || busy"
        @click="acquireRoom"
        >获取本房环境</SeerButton
      >
      <SeerButton
        v-if="
          expected &&
          !accepted &&
          fromHost &&
          (fetchingFailed || share?.workshop?.length || expected.source.kind === 'https')
        "
        :disabled="disabled || busy"
        @click="prepare(receiveFromHost)"
        >从房主直传</SeerButton
      >
      <SeerButton
        v-if="expected && !accepted && fromRelay"
        :disabled="disabled || busy"
        @click="prepare(receiveFromRelay)"
        >中转获取（最多 {{ ROOM_ENVIRONMENT_RELAY_MAX_BYTES / 1024 ** 2 }} MiB）</SeerButton
      >
      <SeerButton v-if="expected && accepted" :disabled="disabled || busy || saving || savedHere" @click="saveCurrent">{{
        savedHere ? '已保存本房环境' : '保存本房环境'
      }}</SeerButton>
      <SeerButton
        v-if="error && selection && selection !== 'import'"
        :disabled="disabled || busy"
        @click="prepareSelection"
        >重试</SeerButton
      >
      <SeerButton
        v-if="expected || selection === 'import'"
        native-type="button"
        :disabled="disabled || busy"
        @click="fileInput?.click()"
        >选择并接受环境文件</SeerButton
      >
      <input
        ref="fileInput"
        class="file-input"
        type="file"
        accept=".json,application/json"
        aria-label="私人环境文件"
        :disabled="disabled || busy"
        @change="importFile"
      />
      <ElDropdown
        popper-class="seer-menu"
        v-if="expected && localChoices.length"
        trigger="click"
        :disabled="disabled || busy"
        @command="acceptLocal"
      >
        <SeerButton native-type="button" :disabled="disabled || busy">选择并接受本机环境</SeerButton>
        <template #dropdown>
          <ElDropdownMenu>
            <ElDropdownItem v-for="choice in localChoices" :key="choice.id" :command="choice.id">{{
              choice.name
            }}</ElDropdownItem>
          </ElDropdownMenu>
        </template>
      </ElDropdown>
      <SeerButton
        v-else-if="expected && captureLocal"
        native-type="button"
        :disabled="disabled || busy"
        @click="acceptLocal()"
      >
        使用并接受本机环境
      </SeerButton>
      <SeerButton
        v-if="expected?.source.kind === 'https'"
        native-type="button"
        :disabled="disabled || busy"
        @click="acceptExpected"
      >
        下载并接受房间环境
      </SeerButton>
      <SeerButton v-if="accepted" native-type="button" :disabled="disabled || busy" @click="exportCurrent">
        导出已接受的环境
      </SeerButton>
      <SeerButton v-if="busy" native-type="button" @click="cancel">取消准备</SeerButton>
    </div>
    <ElForm label-position="top" v-if="selection === 'import' || fromHost" class="url-form" @submit.prevent="acceptUrl">
      <ElFormItem label="环境分享链接"
        ><ElInput class="seer-textbox"
          v-model="url"
          type="url"
          placeholder="https://…"
          :disabled="disabled || busy"
          required
          maxlength="8192"
          autocomplete="off"
      /></ElFormItem>
      <SeerButton native-type="submit" type="primary" :disabled="disabled || busy || !url.trim()"
        >下载并接受链接环境</SeerButton
      >
    </ElForm>
    <p v-if="expected || selection === 'import'" class="hint">环境文件上限 128 MiB，链接下载上限 64 MiB。</p>
  </section>
</template>

<style scoped>
.personal-environment {
  padding: 1rem;
  color: var(--seer-text);
}
.personal-environment header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.7rem;
}
.personal-environment h3 {
  margin: 0;
  color: var(--seer-cyan);
}
.personal-environment p {
  font-size: 0.9rem;
  line-height: 1.6;
}
.accepted {
  color: var(--seer-green);
  background: #102d28;
  padding: 0.2rem 0.5rem;
  border-radius: 5px;
  font-size: 0.8rem;
}
.selection {
  border-radius: 7px;
  background: #071e31;
  padding: 0.4rem 0.8rem;
  margin: 0.8rem 0;
}
.selection p {
  margin: 0.4rem 0;
}
.selection ul {
  padding-left: 1.2rem;
  font-size: 0.85rem;
  overflow-wrap: anywhere;
}
.selection span {
  color: var(--seer-sub);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.file-input {
  display: none;
}
.url-form {
  display: flex;
  align-items: end;
  gap: 0.6rem;
  margin-top: 0.8rem;
}
.url-form .el-form-item {
  flex: 1;
  min-width: 0;
  margin-bottom: 0;
}
.hint {
  color: var(--seer-sub);
}
.error {
  color: var(--seer-red);
}
code {
  overflow-wrap: anywhere;
}
@media (max-width: 600px) {
  .url-form {
    flex-direction: column;
    align-items: stretch;
  }
  .personal-environment header {
    align-items: start;
    flex-direction: column;
  }
}
</style>
