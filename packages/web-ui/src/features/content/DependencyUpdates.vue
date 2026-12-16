<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { ElButton, ElCheckbox, ElDialog } from 'element-plus'
import type { ManagedEnvironment, ManagedEnvironmentInstallation } from '@/types/management'
import { createWorkshopSource, workshopError } from '../workshop/workshopSource'
import {
  checkDependencies,
  type DependencyPreview,
  type PreviewDependencies,
  type UpdateRow,
  type UpdateSource,
} from './environmentUpdates'
import InstallProgress from './InstallProgress.vue'
import { useInstallProgress } from './installProgress'
import { useUpdateStatus } from './updateStatus'

const props = defineProps<{
  environment: ManagedEnvironment
  installation?: ManagedEnvironmentInstallation
  source?: UpdateSource
  disabled: boolean
  preview: PreviewDependencies
}>()
const visible = ref(false)
const setStatus = useUpdateStatus()
const rows = shallowRef<UpdateRow[]>([])
const selected = ref<string[]>([])
const plan = shallowRef<DependencyPreview>()
const error = ref('')
const notice = ref('')
const { progress, report } = useInstallProgress()
const working = computed(() => !!progress.value)
const count = computed(() => rows.value.filter(row => row.next).length)
const identity = computed(() =>
  JSON.stringify([
    props.environment.document.id,
    props.environment.revision,
    props.installation?.status === 'ready' && props.installation.environmentVersion,
  ]),
)
let request = new AbortController()
let committing = false
function cancel() {
  request.abort()
  progress.value = undefined
  plan.value = undefined
}
onBeforeUnmount(cancel)
watch(identity, () => {
  if (!committing) {
    cancel()
    visible.value = false
    rows.value = []
  }
})
async function run(action: (signal: AbortSignal) => Promise<void>) {
  if (working.value || props.disabled) return
  request = new AbortController()
  const { signal } = request
  error.value = notice.value = ''
  try {
    await action(signal)
  } catch (cause) {
    if (!signal.aborted) error.value = workshopError(cause)
  } finally {
    if (!signal.aborted) progress.value = undefined
  }
}
function check() {
  visible.value = true
  void run(async signal => {
    plan.value = undefined
    rows.value = []
    report({ stage: 'checking' })
    const checked = await checkDependencies(
      props.source ?? createWorkshopSource(),
      props.environment,
      props.installation,
      value => {
        if (!signal.aborted) report(value)
      },
      signal,
    )
    if (signal.aborted) return
    rows.value = checked
    selected.value = checked.filter(row => row.next).map(row => row.name)
    setStatus(
      props.environment.document.id,
      props.environment.revision,
      selected.value.length
        ? `${selected.value.length} 个包可更新`
        : checked.some(row => row.failed)
          ? '未能检查'
          : '无可用更新',
    )
    if (!checked.length) notice.value = '没有可检查的版本声明'
  })
}
function prepareSelection() {
  void run(async signal => {
    report({ stage: 'resolving' })
    const chosen = rows.value.filter(row => row.next && selected.value.includes(row.name))
    const versions = Object.fromEntries(chosen.map(row => [row.name, row.next!]))
    const changes = chosen.filter(row => row.newSource)
    const sourceChanges = Object.fromEntries(changes.map(row => [row.name, row.newSource!]))
    const selection = { versions, ...(changes.length && { sourceChanges }) }
    const result = await props.preview(props.environment, selection, value => {
      if (!signal.aborted) report(value)
    })
    if (
      changes.some(row => !result.changes.some(change => change.name === row.name && change.source === row.newSource))
    )
      throw new Error('请先升级服务端以切换来源')
    if (!signal.aborted) plan.value = result
  })
}
function apply() {
  void run(async signal => {
    committing = true
    report({ stage: 'committing' })
    try {
      await plan.value!.apply(value => {
        if (!signal.aborted) report(value)
      })
      if (signal.aborted) return
      rows.value = []
      setStatus(props.environment.document.id, props.environment.revision, '')
      notice.value = '已更新所选内容包'
    } finally {
      committing = false
      plan.value = undefined
    }
  })
}
</script>
<template>
  <ElButton :disabled="disabled || working" @click="check">更新依赖{{ count ? `（${count}）` : '' }}</ElButton>
  <ElDialog
    v-model="visible"
    append-to-body
    width="min(580px, 94vw)"
    :title="`${environment.document.name} · ${plan ? '确认更新' : '内容包更新'}`"
    :show-close="!working"
    :close-on-click-modal="!working"
    :close-on-press-escape="!working"
    @closed="cancel"
  >
    <InstallProgress :value="progress" />
    <p v-if="error" role="alert" class="failed">{{ error }}</p>
    <p v-if="notice" role="status">{{ notice }}</p>
    <template v-if="plan">
      <div v-for="change in plan.changes" :key="change.name" class="update-row">
        <span>
          {{ change.name }}
          <small v-if="change.source">切换到 {{ change.source }}</small>
          <small v-else-if="!selected.includes(change.name)">连带变更</small>
        </span>
        <span v-if="change.before === change.after">{{ change.after }}</span>
        <span v-else>{{ change.before ?? '新增' }} → {{ change.after ?? '移除' }}</span>
      </div>
    </template>
    <template v-else>
      <div v-for="row in rows" :key="row.name" class="update-row">
        <div>
          <ElCheckbox
            v-if="row.next"
            :model-value="selected.includes(row.name)"
            :disabled="working"
            @change="
              checked => (selected = checked ? [...selected, row.name] : selected.filter(name => name !== row.name))
            "
            >{{ row.name }}</ElCheckbox
          >
          <span v-else>{{ row.name }}</span>
          <small>{{ row.spec }}</small>
        </div>
        <div class="versions">
          {{ row.current }}<strong v-if="row.next && row.next !== row.current"> → {{ row.next }}</strong>
          <small v-if="row.newSource">切换到 {{ row.newSource }}</small>
          <small v-if="row.reason" :class="{ failed: row.failed }">{{ row.reason }}</small>
          <small v-if="row.outside">{{ row.outside }} 超出范围</small>
        </div>
      </div>
    </template>
    <template #footer>
      <ElButton v-if="plan" :disabled="working" @click="plan = undefined">返回</ElButton>
      <ElButton v-else :disabled="working || disabled" @click="check">重新检查</ElButton>
      <ElButton v-if="plan" type="primary" :disabled="working || disabled" @click="apply">应用更新</ElButton>
      <ElButton
        v-else-if="count"
        type="primary"
        :disabled="working || disabled || !selected.length"
        @click="prepareSelection"
        >预览更新（{{ selected.length }}）</ElButton
      >
    </template>
  </ElDialog>
</template>
<style scoped>
.update-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: space-between;
  align-items: center;
  padding: 12px 0;
  border-top: 1px solid var(--el-border-color-lighter);
  font-variant-numeric: tabular-nums;
}
.update-row > * {
  min-width: 0;
  overflow-wrap: anywhere;
}
.update-row :deep(.el-checkbox) {
  white-space: normal;
  height: auto;
  max-width: 100%;
}
.update-row small {
  display: block;
  margin-top: 3px;
  color: var(--el-text-color-regular);
}
.versions {
  margin-inline-start: auto;
  text-align: right;
}
.versions strong {
  color: var(--el-color-primary);
}
.failed,
.update-row .failed {
  color: var(--el-color-danger);
}
</style>
