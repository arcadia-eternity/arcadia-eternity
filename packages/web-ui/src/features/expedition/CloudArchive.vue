<script setup lang="ts">
import { isStaticMode } from '@/utils/env'
import { computed, inject, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { nanoid } from 'nanoid'
import { migrationWarning } from './migration'
import { commitCheckpoint, expeditionSlots, readCheckpoint } from '@arcadia-eternity/expedition'
import { toyHistory, toyLocalStore, toyGuest, migrateToyGuest } from '@arcadia-eternity/expedition/browser'
import { Cloudy } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import type { Checkpoint, ExpeditionContent, SaveStore } from '@arcadia-eternity/expedition'
import { pauseForRollback, inspectSync } from './cloudSync'
import { lampCloud, toyCloud, toySDK, toyAccount, recheckToyAccount } from './cloudAdapters'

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
const busy = ref(false)
const message = ref('')
const refresh = inject(recheckToyAccount, undefined)
const guest = shallowRef<ReturnType<typeof readCheckpoint>>()
const action = ref<'upload' | 'download' | 'migrate' | 'merge'>()
const slot = shallowRef<Awaited<ReturnType<typeof inspectSync>>>()
let controller: AbortController | undefined
const history = shallowRef<Awaited<ReturnType<typeof toyHistory>>>()
const selected = shallowRef<Awaited<ReturnType<typeof toyHistory>>[number]>()
const rows = computed(() => [props.local, slot.value?.remote])
function close() {
  history.value = undefined
  selected.value = undefined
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
  busy.value = true
  try {
    if (selected.value) {
      const { save } = selected.value
      pauseForRollback(props.store)
      const saved = await commitCheckpoint(
        props.store,
        props.content,
        props.local,
        save.campaign,
        save.battle,
        save.parked ?? null,
        'rollback',
      )
      signal.throwIfAborted()
      emit('restored', saved)
      message.value = '已恢复本机版本，自动同步已暂停'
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
      action.value = undefined
      slot.value = undefined
      guest.value = undefined
    }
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
    class="camp-exit cloud-open"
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
    <template v-else-if="selected">
      <p>
        恢复到本机 v{{ selected.save.sequence }} 将替换当前进度并暂停自动同步。{{ migrationWarning(selected.losses) }}
      </p>
      <footer>
        <button @click="selected = undefined">取消</button>
        <button @click="confirm">确认恢复</button>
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
        <button @click="selected = item">恢复</button>
        <time>{{ new Date(item.time).toLocaleString() }}</time>
      </section>
    </template>
    <template v-else-if="guest && action === 'migrate'">
      <p>访客进度将转入当前 Toy 账号的本机档案，访客档案将重置。{{ migrationWarning(guest.losses) }}</p>
      <footer>
        <button @click="action = undefined">取消</button>
        <button @click="confirm">确认迁移</button>
      </footer>
    </template>
    <p v-else-if="message" role="status">{{ message }}</p>
    <template v-else-if="slot">
      <p v-if="slot.decision === 'conflict'">请选择要保留的存档</p>
      <p v-else-if="slot.decision === 'unbound' || (!toy && !slot.remote)">首次上传后自动同步</p>
      <section v-for="(row, i) in rows" :key="i">
        <b>{{ i ? '云端' : '本机' }}{{ i && slot.remote ? ' v' + slot.revision : '' }}</b>
        <template v-if="row">
          <span
            >{{ Object.keys(row.campaign.profile.collection).length }} 种 · {{ row.campaign.profile.eggs.length }} 个蛋
            · {{ row.campaign.profile.clears }} 次通关</span
          >
          <span>{{ expeditionSlots(row).length }} 个探索存档</span>
          <time v-if="i && slot.updatedAt">{{ new Date(slot.updatedAt).toLocaleString() }}</time>
        </template>
        <span v-else>暂无存档</span>
      </section>
      <p v-if="action === 'download'">将覆盖本机的收藏、履历和所有探索存档。{{ migrationWarning(slot.losses) }}</p>
      <p v-else-if="action === 'upload' && slot.remote">将覆盖云端的收藏、履历和所有探索存档。</p>
      <p v-else-if="action === 'merge'">合并后将自动同步到云端。</p>
      <footer v-if="action">
        <button @click="action = undefined">取消</button>
        <button @click="confirm">
          {{ action === 'merge' ? '确认合并' : action === 'upload' ? '确认上传' : '确认恢复' }}
        </button>
      </footer>
      <footer v-else>
        <button v-if="slot.decision === 'merge'" @click="action = 'merge'">合并进度</button>
        <button @click="action = 'upload'">存入云端</button>
        <button :disabled="!slot.remote" @click="action = 'download'">恢复到本机</button>
      </footer>
    </template>
    <button v-if="guest && !busy && !action" @click="action = 'migrate'">迁移访客进度</button>
    <button
      v-if="toy && store.owner.account !== toyGuest && !history && !action && (!busy || !slot)"
      class="close"
      @click="versions"
    >
      本机历史
    </button>
    <button v-if="!action && !selected && (!busy || !slot)" class="close" @click="close">关闭</button>
  </dialog>
</template>
<style scoped>
.voyage-home button.cloud-open {
  position: absolute;
  top: max(12px, 3cqh);
  left: max(12px, 3cqw);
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
</style>
