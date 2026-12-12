<script setup lang="ts">
import PackageTargetPicker from '../content/PackageTargetPicker.vue'
import InstallProgress from '../content/InstallProgress.vue'
import { useInstallProgress } from '../content/installProgress'
import type { ManagementOperation } from '@/types/management'
import type { PackageEnvironmentTarget } from '../content/packageTarget'
import { computed, ref, shallowRef, watch } from 'vue'
import { ElAlert, ElButton, ElDialog, ElForm, ElFormItem, ElInput } from 'element-plus'
import { isExactVersion, revocationFor } from '@arcadia-eternity/pack-loader/workshop'
import type { WorkshopSummary, WorkshopRegistryEntry } from '@/types/workshop'
import { workshopError } from '../workshop/workshopSource'
import type { ManagementController } from './useManagementController'

const { controller } = defineProps<{ controller: ManagementController }>()
const { client, server, workspacePath, environments, bindings, busy, state } = controller
const open = ref(false)
const { progress, report } = useInstallProgress()
const registry = ref('')
const registries = shallowRef<WorkshopRegistryEntry[]>([])
const index = shallowRef<WorkshopSummary>()
const projectId = ref('')
const version = ref('')
const target = ref<PackageEnvironmentTarget>()
const error = ref('')
const project = computed(() => index.value?.projects.find(item => item.id === projectId.value))
const eligible = computed(() =>
  environments.value
    .filter(
      env =>
        !env.builtin && !env.readOnly && !bindings.value.some(binding => binding.environmentId === env.document.id),
    )
    .map(env => ({ id: env.document.id, name: env.document.name, revision: env.revision })),
)
const revoked = computed(
  () => project.value && index.value && revocationFor(index.value, project.value.name, version.value),
)
const ready = computed(
  () =>
    index.value?.freshness === 'fresh' &&
    project.value &&
    isExactVersion(version.value) &&
    !revoked.value &&
    (project.value.kind === 'environment' || target.value) &&
    !busy.value,
)
const destination = computed(() => server.value?.name || client.value?.context.endpoint)

watch(open, async (visible, _, onCleanup) => {
  registry.value = ''
  registries.value = []
  error.value = ''
  if (!visible || !client.value) return
  state.error.value = ''
  const abort = new AbortController()
  onCleanup(() => abort.abort())
  try {
    const response = await client.value.request<{ registries: WorkshopRegistryEntry[] }>(
      'GET',
      workspacePath.value + '/workshop/registries',
      { signal: abort.signal },
    )
    if (abort.signal.aborted) return
    registries.value = response.registries
    registry.value = response.registries.find(item => item.official)?.id ?? response.registries[0]?.id ?? ''
  } catch (cause) {
    if (!abort.signal.aborted) error.value = workshopError(cause)
  }
})
watch(registry, async (id, _, onCleanup) => {
  index.value = undefined
  projectId.value = ''
  if (!id || !client.value) return
  error.value = ''
  const abort = new AbortController()
  onCleanup(() => abort.abort())
  try {
    const view = await client.value.request<WorkshopSummary>(
      'GET',
      workspacePath.value + '/workshop/registries/' + encodeURIComponent(id) + '?refresh=1',
      { signal: abort.signal },
    )
    if (abort.signal.aborted) return
    index.value = view
    if (view.error || view.freshness !== 'fresh')
      error.value = workshopError(view.error ?? { code: 'WORKSHOP_INDEX_STALE' })
  } catch (cause) {
    if (!abort.signal.aborted) error.value = workshopError(cause)
  }
})
watch(projectId, () => {
  version.value = ''
  target.value = undefined
})

async function install() {
  if (!ready.value || !project.value) return
  const owner = client.value
  const serverName = destination.value
  report({ stage: 'acquiring', name: project.value.name })
  const submitted = await state.mutate<ManagementOperation>(
    'POST',
    workspacePath.value + '/workshop/install',
    {
      registry: registry.value,
      name: project.value.name,
      version: version.value,
      ...(project.value.kind === 'package' &&
        target.value && {
          environmentId: target.value.id,
          ...(target.value.revision === null && { newEnvironmentName: target.value.name }),
          expectedRevision: target.value.revision,
        }),
    },
    undefined,
    async operation => {
      await controller.followOperation(operation, report)
    },
  )
  progress.value = undefined
  if (submitted && owner === client.value) {
    state.notice.value = `已安装到「${serverName}」`
    open.value = false
  }
}
</script>

<template>
  <ElButton :disabled="busy" @click="open = true">安装到服务器</ElButton>
  <ElDialog
    v-model="open"
    append-to-body
    title="安装到服务器"
    width="min(30rem, 94vw)"
    :show-close="!busy"
    :close-on-click-modal="!busy"
    :close-on-press-escape="!busy"
  >
    <ElForm label-position="top" @submit.prevent="install">
      <ElFormItem label="目标服务器">{{ destination }}</ElFormItem>
      <ElFormItem v-if="registries.length > 1" label="工坊源">
        <select v-model="registry" aria-label="工坊源" :disabled="busy">
          <option v-for="item in registries" :key="item.id" :value="item.id">
            {{ item.official ? '官方' : item.id }}
          </option>
        </select>
      </ElFormItem>
      <ElFormItem label="工坊项目">
        <select v-model="projectId" aria-label="工坊项目" :disabled="busy || !index">
          <option value="" disabled>选择项目</option>
          <option v-for="item in index?.projects.filter(row => row.kind !== 'skin')" :key="item.id" :value="item.id">
            {{ item.title }}（{{ item.name }}）
          </option>
        </select>
      </ElFormItem>
      <ElFormItem
        label="发行版本"
        :error="revoked ? '此版本已撤销' : version && !isExactVersion(version) ? '请输入完整发行版本' : undefined"
      >
        <ElInput v-model.trim="version" aria-label="发行版本" placeholder="例如 1.0.0" :disabled="busy || !project" />
      </ElFormItem>
      <PackageTargetPicker
        v-if="project?.kind === 'package'"
        :key="project.id"
        location="server"
        v-model="target"
        :options="eligible"
        :existing-only="!controller.supported('workspace.workshop.create-environment')"
        :disabled="busy"
      />
      <ElAlert
        v-if="error || state.error.value"
        :title="error || state.error.value"
        type="error"
        :closable="false"
        role="alert"
      />
      <InstallProgress :value="progress" />
      <ElButton type="primary" native-type="submit" :disabled="!ready" :loading="busy">{{
        project?.kind === 'package'
          ? target?.revision === null
            ? '创建服务器环境并加入'
            : '添加到服务器环境'
          : '在服务器上创建环境'
      }}</ElButton>
    </ElForm>
  </ElDialog>
</template>

<style scoped>
select {
  width: 100%;
  min-height: 32px;
  padding-inline: 0.6rem;
  border: 1px solid var(--el-border-color);
  border-radius: var(--el-border-radius-base);
  color: var(--el-text-color-primary);
  background: var(--el-fill-color-blank);
}
</style>
