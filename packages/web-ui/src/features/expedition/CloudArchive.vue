<script setup lang="ts">
import { isStaticMode } from '@/utils/env'
import { computed, inject, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { nanoid } from 'nanoid'
import { migrationWarning } from './migration'
import { expeditionSlots, readCheckpoint } from '@arcadia-eternity/expedition'
import { toyHistory, toyLocalStore, toyGuest, migrateToyGuest } from '@arcadia-eternity/expedition/browser'
import { Cloudy } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import type { Checkpoint, ExpeditionContent, SaveStore } from '@arcadia-eternity/expedition'
import { inspectSync, restoreLocal } from './cloudSync'
import { lampCloud, toyCloud, toySDK, toyAccount, recheckToyAccount } from './cloudAdapters'
import { parseSaveFile, SaveFileError, serializeSaveFile, saveFileBlob, maxSaveFileBytes } from './saveFile'

const props = defineProps<{
  content: ExpeditionContent
  local: Checkpoint
  store: SaveStore
  status: string
  disabled: boolean
}>()
const emit = defineEmits<{ restored: [save: Checkpoint]; manual: [active: boolean] }>()
const toy = import.meta.env.MODE === 'expedition-toy'
const auth = toy ? undefined : useAuthStore()
const dialog = ref<HTMLDialogElement>()
const fileInput = ref<HTMLInputElement>()
const pasteField = ref<HTMLTextAreaElement>()
const pasteState = ref<'pending' | 'manual'>()
const copyField = ref<HTMLTextAreaElement>()
const copyState = shallowRef<'pending' | 'copied' | { text: string }>()
const busy = ref(false)
const message = ref('')
const refresh = inject(recheckToyAccount, undefined)
const guest = shallowRef<ReturnType<typeof readCheckpoint>>()
const action = ref<'upload' | 'download' | 'migrate' | 'merge'>()
const slot = shallowRef<Awaited<ReturnType<typeof inspectSync>>>()
const importCandidate = shallowRef<Awaited<ReturnType<typeof readCheckpoint>>>()
let controller: AbortController | undefined
const history = shallowRef<Awaited<ReturnType<typeof toyHistory>>>()
const selected = shallowRef<Awaited<ReturnType<typeof toyHistory>>[number]>()
const importActive = computed(() => !!pasteState.value || !!importCandidate.value)
const rows = computed(() => [props.local, slot.value?.remote])
function close() {
  pasteState.value = undefined
  copyState.value = undefined
  history.value = undefined
  selected.value = undefined
  importCandidate.value = undefined
  controller?.abort()
  emit('manual', false)
  guest.value = undefined
  dialog.value?.close()
  action.value = undefined
  slot.value = undefined
}
onBeforeUnmount(close)
if (auth)
  watch(
    [
      () => auth.serverGeneration,
      () => auth.session?.serverId,
      () => (auth.session?.principal.kind === 'account' ? auth.session.principal.accountId : undefined),
    ],
    close,
  )

function rejectChangedUser() {
  close()
  void refresh?.()
}

async function versions() {
  copyState.value = undefined
  controller?.abort()
  controller = new AbortController()
  const { signal } = controller
  busy.value = true
  message.value = ''
  slot.value = undefined
  guest.value = undefined
  try {
    const list = await toyHistory(props.content, props.store.owner.account)
    if (!signal.aborted) history.value = list
  } catch {
    if (!signal.aborted) message.value = '无法读取本机历史'
  } finally {
    if (!signal.aborted) busy.value = false
  }
}

async function open() {
  emit('manual', true)
  dialog.value?.showModal()
  controller = new AbortController()
  const { signal } = controller
  busy.value = true
  message.value = ''
  try {
    const sdk = toySDK()
    if (!auth && !sdk) throw Error('云存档暂不可用，请在 Toy 中打开')
    if (!auth && sdk) {
      if ((await toyAccount(sdk, signal)) !== props.store.owner.account) return rejectChangedUser()
      if (props.local.sequence === 0) {
        const store = toyLocalStore(toyGuest)
        const record = await store.read()
        signal.throwIfAborted()
        if (record) {
          try {
            const loaded = readCheckpoint(props.content, store.owner, record)
            const { save } = loaded
            if (save.campaign.attempts || save.campaign.profile.serial) guest.value = loaded
          } catch {
            // A corrupt or incompatible guest record must not disable the account slot.
            guest.value = undefined
          }
        }
      }
    }
    const remote = auth ? lampCloud(auth, signal) : await toyCloud(sdk!, signal)
    const next = await inspectSync(props.content, props.store, props.local, remote)
    if (!signal.aborted) slot.value = next
  } catch (error) {
    if (!signal.aborted) message.value = feedback(error)
  } finally {
    if (!signal.aborted) busy.value = false
  }
}
function feedback(error: unknown) {
  if (error instanceof Error) {
    if (
      toy &&
      (error.message === '登录账号已变化' ||
        (error.message === '无法确认 Toy 账号' && props.store.owner.account !== toyGuest))
    )
      rejectChangedUser()
    if (error.message === 'Wrong save owner') return '云存档与账号不匹配'
    if (error.message === 'Stale expedition save') return '本机进度已变化，请重新读取'
    if (error.message === 'Content revision mismatch') return '云存档与当前版本不匹配'
    if (/^[\u4e00-\u9fff]/.test(error.message)) return error.message
  }
  return '云存档暂不可用，本机进度已保留'
}
async function confirm() {
  const current = slot.value
  const signal = controller?.signal
  if (!signal || busy.value) return
  copyState.value = undefined
  busy.value = true
  try {
    if (importCandidate.value || selected.value) {
      const candidate = importCandidate.value ?? selected.value!
      const importing = !!importCandidate.value
      const { store, local, content } = props
      const localOnly = toy && store.owner.account === toyGuest
      const openToy = async () => {
        const sdk = toySDK()
        if (!sdk) throw Error('无法核对云端存档，本机进度已保留')
        return toyCloud(sdk, signal)
      }
      const saved = await restoreLocal(
        store,
        content,
        local,
        candidate.save,
        importing ? 'download' : 'rollback',
        toy && !localOnly ? openToy : undefined,
        signal,
      )
      signal.throwIfAborted()
      emit('restored', saved)
      message.value = (importing ? '已导入存档' : '已恢复本机版本') + (localOnly ? '' : '，自动同步已暂停')
    } else if (action.value === 'migrate' && guest.value) {
      const sdk = toySDK()
      if (!sdk || (await toyAccount(sdk, signal)) !== props.store.owner.account) return rejectChangedUser()
      const saved = await migrateToyGuest(props.content, props.local, guest.value.save, nanoid(), signal)
      signal.throwIfAborted()
      emit('restored', saved)
      guest.value = undefined
      message.value = '已迁移访客进度'
    } else if (!current) return
    else if (action.value === 'merge') {
      const saved = await current.merge()
      signal.throwIfAborted()
      emit('restored', saved)
      message.value = '已在本机合并，等待同步'
    } else if (action.value === 'upload') {
      await current.upload()
      message.value = '已存入云端'
    } else if (action.value === 'download') {
      const saved = await current.download()
      signal.throwIfAborted()
      emit('restored', saved)
      message.value = '已恢复云端进度'
    }
  } catch (error) {
    if (!signal.aborted) message.value = feedback(error)
  } finally {
    if (!signal.aborted) {
      busy.value = false
      history.value = undefined
      selected.value = undefined
      importCandidate.value = undefined
      action.value = undefined
      slot.value = undefined
      guest.value = undefined
    }
  }
}

function exportLocal() {
  const blob = saveFileBlob(props.local)
  if (blob.size > maxSaveFileBytes) message.value = '完整备份超过 32 MiB，仅供留存，无法直接导入'
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `arcadia-expedition-${new Date().toISOString().slice(0, 10)}.json`
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

function selectSave() {
  copyField.value?.focus()
  copyField.value?.select()
}

async function copyLocal() {
  const signal = controller?.signal
  if (!signal || signal.aborted || copyState.value === 'pending') return
  const text = serializeSaveFile(props.local, 'compact')
  copyState.value = 'pending'
  try {
    await navigator.clipboard.writeText(text)
    if (!signal.aborted && copyState.value === 'pending') copyState.value = 'copied'
  } catch {
    if (signal.aborted || copyState.value !== 'pending') return
    copyState.value = { text }
    await nextTick()
    if (!copyField.value || signal.aborted) return
    selectSave()
    try {
      if (document.execCommand('copy')) copyState.value = 'copied'
    } catch {
      // Embedded browsers may only allow copying through the selection menu.
    }
  }
}

function cancelPaste() {
  pasteState.value = undefined
  message.value = ''
}

function previewPaste(text: string) {
  message.value = ''
  try {
    if (new Blob([text]).size > maxSaveFileBytes) throw new SaveFileError('存档超过 32 MiB，无法导入')
    if (!text.trim()) throw new SaveFileError('请先复制存档文本')
    importCandidate.value = parseSaveFile(props.content, text)
    pasteState.value = undefined
  } catch (error) {
    message.value = error instanceof SaveFileError ? error.message : '存档文本无效'
  }
}

async function importClipboard() {
  const signal = controller?.signal
  if (!signal || signal.aborted || busy.value || pasteState.value) return
  copyState.value = undefined
  message.value = ''
  pasteState.value = 'pending'
  try {
    const text = await navigator.clipboard.readText()
    if (!signal.aborted) {
      pasteState.value = undefined
      previewPaste(text)
    }
  } catch {
    if (signal.aborted) return
    pasteState.value = 'manual'
    await nextTick()
    pasteField.value?.focus()
  }
}

function chooseImport() {
  if (!busy.value) fileInput.value?.click()
}

async function importFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  const signal = controller?.signal
  if (!file || busy.value || !signal || signal.aborted) return
  copyState.value = undefined
  busy.value = true
  message.value = ''
  importCandidate.value = undefined
  try {
    if (file.size > maxSaveFileBytes) throw new SaveFileError('存档文件超过 32 MiB，无法导入')
    const text = await file.text()
    if (!signal.aborted) importCandidate.value = parseSaveFile(props.content, text)
  } catch (error) {
    if (!signal.aborted) message.value = error instanceof SaveFileError ? error.message : '无法读取存档文件'
  } finally {
    if (!signal.aborted) busy.value = false
  }
}
</script>
<template>
  <button
    v-if="toy || auth?.isAccount"
    type="button"
    aria-label="云存档"
    :disabled="disabled"
    :title="status || '云存档'"
    class="camp-exit seer-glass-surface cloud-open"
    :class="{ 'camp-cloud': !toy }"
    @click="open"
  >
    <Cloudy aria-hidden="true" />
    <b v-if="status" class="sync-status">!</b>
  </button>
  <dialog ref="dialog" class="cloud-archive" aria-label="云存档" @cancel.prevent="!busy && close()">
    <h2>云存档</h2>
    <router-link v-if="auth && !isStaticMode && !busy" class="underline" to="/account?returnTo=expedition">
      {{ auth.isAccount ? '我的账号' : '前往登录' }}
    </router-link>
    <p v-if="busy" role="status">同步中…</p>
    <p v-else-if="pasteState === 'pending'" role="status">正在读取剪贴板…</p>
    <footer v-else-if="pasteState === 'manual'" class="file-actions">
      <textarea ref="pasteField" aria-label="存档文本" placeholder="请手动粘贴存档文本" rows="4" spellcheck="false" />
      <span v-if="message" role="status">{{ message }}</span>
      <button @click="cancelPaste">取消</button>
      <button @click="previewPaste(pasteField?.value ?? '')">导入存档</button>
    </footer>
    <template v-else-if="selected">
      <p>
        恢复到本机 v{{ selected.save.sequence }} 将替换当前进度并暂停自动同步。{{ migrationWarning(selected.losses) }}
      </p>
      <footer>
        <button class="seer-glass exp-action" @click="selected = undefined">取消</button>
        <button class="seer-glass exp-action" @click="confirm">确认恢复</button>
      </footer>
    </template>
    <template v-else-if="importCandidate">
      <p>
        导入存档将替换本机进度、历史和探索存档{{
          toy && store.owner.account === toyGuest ? '' : '，并暂停自动同步'
        }}。{{ migrationWarning(importCandidate.losses) }}
      </p>
      <footer>
        <button class="seer-glass exp-action" @click="importCandidate = undefined">取消</button>
        <button class="seer-glass exp-action" @click="confirm">确认导入</button>
      </footer>
    </template>
    <template v-else-if="history">
      <h3>本机历史</h3>
      <p v-if="!history.length">暂无可恢复版本</p>
      <section v-for="item in history" :key="item.save.sequence">
        <b>v{{ item.save.sequence }}</b>
        <span
          >{{
            item.backup === 'merge'
              ? '合并前'
              : item.backup === 'download'
                ? '云端恢复前'
                : item.backup
                  ? '本机回退前'
                  : ''
          }}
          {{ item.save.campaign.attempts }} 次探索 · {{ expeditionSlots(item.save).length }} 个存档</span
        >
        <button class="seer-glass exp-action" @click="selected = item">恢复</button>
        <time>{{ new Date(item.time).toLocaleString() }}</time>
      </section>
    </template>
    <template v-else-if="guest && action === 'migrate'">
      <p>访客进度将转入当前 Toy 账号的本机档案，访客档案将重置。{{ migrationWarning(guest.losses) }}</p>
      <footer>
        <button class="seer-glass exp-action" @click="action = undefined">取消</button>
        <button class="seer-glass exp-action" @click="confirm">确认迁移</button>
      </footer>
    </template>
    <p v-else-if="message" role="status">{{ message }}</p>
    <template v-else-if="slot">
      <p v-if="slot.decision === 'conflict'">请选择要保留的存档</p>
      <p v-else-if="slot.decision === 'unbound' || (!toy && !slot.revision)">首次上传后自动同步</p>
      <section v-for="(row, i) in rows" :key="i">
        <b>{{ i ? '云端' : '本机' }}{{ i && slot.revision ? ' v' + slot.revision : '' }}</b>
        <template v-if="row">
          <span
            >{{ Object.keys(row.campaign.profile.collection).filter(id => !content.find(id)?.archived).length }} 种 ·
            {{ row.campaign.profile.eggs.length }} 个蛋 · {{ row.campaign.profile.clears }} 次通关</span
          >
          <span>{{ expeditionSlots(row).length }} 个探索存档</span>
          <time v-if="i && slot.updatedAt">{{ new Date(slot.updatedAt).toLocaleString() }}</time>
        </template>
        <span v-else>{{ slot.unreadable ? '无法读取云端存档' : '暂无存档' }}</span>
      </section>
      <p v-if="action === 'download'">
        将恢复云端的收藏、统计进度和探索存档，本机历史会保留。{{ migrationWarning(slot.losses) }}
      </p>
      <p v-else-if="action === 'upload' && slot.revision">将覆盖云端的收藏、统计进度和探索存档。</p>
      <p v-else-if="action === 'merge'">合并后将自动同步到云端。</p>
      <footer v-if="action">
        <button class="seer-glass exp-action" @click="action = undefined">取消</button>
        <button class="seer-glass exp-action" @click="confirm">
          {{ action === 'merge' ? '确认合并' : action === 'upload' ? '确认上传' : '确认恢复' }}
        </button>
      </footer>
      <footer v-else>
        <button class="seer-glass exp-action" v-if="slot.decision === 'merge'" @click="action = 'merge'">
          合并进度
        </button>
        <button class="seer-glass exp-action" @click="action = 'upload'">存入云端</button>
        <button class="seer-glass exp-action" :disabled="!slot.remote" @click="action = 'download'">恢复到本机</button>
      </footer>
    </template>
    <button class="seer-glass exp-action" v-if="guest && !importActive && !busy && !action" @click="action = 'migrate'">
      迁移访客进度
    </button>
    <button
      v-if="toy && store.owner.account !== toyGuest && !importActive && !history && !action && (!busy || !slot)"
      class="close seer-glass exp-action"
      @click="versions"
    >
      本机历史
    </button>
    <button v-if="!action && !selected && (!busy || !slot)" class="close seer-glass exp-action" @click="close">
      关闭
    </button>
    <footer v-if="!busy && !importActive && !selected && !action && !history" class="file-actions">
      <button class="seer-glass exp-action" @click="exportLocal">导出本机存档</button>
      <button class="seer-glass exp-action" @click="chooseImport">导入存档文件</button>
      <button class="seer-glass exp-action" :disabled="copyState === 'pending'" @click="copyLocal">复制本机存档</button>
      <button class="seer-glass exp-action" @click="importClipboard">从剪贴板导入</button>
      <span v-if="copyState === 'copied'" role="status">本机存档已复制到剪贴板</span>
      <template v-else-if="typeof copyState === 'object'">
        <span role="status">请长按文本，手动复制存档</span>
        <textarea
          class="seer-input seer-scroll"
          ref="copyField"
          aria-label="本机存档文本"
          :value="copyState.text"
          readonly
          rows="3"
        />
        <button class="seer-glass exp-action" @click="selectSave">全选</button>
      </template>
    </footer>
    <input ref="fileInput" type="file" accept=".json,application/json" hidden @change="importFile" />
  </dialog>
</template>
<style scoped>
.voyage-home button.cloud-open {
  position: absolute;
  top: var(--camp-top);
  left: var(--camp-side);
  padding: 9px;
  width: 44px;
  height: 44px;
  min-width: 44px;
}
.sync-status {
  position: absolute;
  top: 0;
  right: 0;
  color: #ffd568;
}
.cloud-open svg {
  width: 24px;
  height: 24px;
}
dialog {
  margin: auto;
  width: min(95vw, 440px);
  max-height: 90dvh;
  padding: 22px;
  color: #f6fbff;
  background: linear-gradient(#1f4865, #08192b);
  border: 2px solid #69bace;
  border-radius: 16px;
}
dialog::backdrop {
  background: #020c20bf;
}
h2 {
  font-size: 1.45rem;
  font-weight: 900;
  margin-bottom: 16px;
}
section {
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: 8px;
  align-items: center;
  padding: 12px 0;
  border-bottom: 1px solid #99d8fb40;
}
b {
  color: #ffdc82;
}
time {
  grid-column: 2/-1;
  font-size: 0.83rem;
  justify-self: end;
}
footer {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
}
p {
  margin: 16px 0;
}
.close {
  margin-top: 16px;
}
.file-actions button {
  padding-inline: 10px;
}
.file-actions span,
.file-actions textarea {
  width: 100%;
}
.file-actions textarea {
  padding: 8px;
  border: 1px solid #8ea7be;
  border-radius: 8px;
  background: #06182c;
  color: #f6fbff;
  text-align: left;
  -webkit-user-select: text;
  user-select: text;
}
.file-actions textarea::selection {
  color: white;
  background: #166084;
}
</style>
