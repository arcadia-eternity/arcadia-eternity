<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElAlert, ElButton, ElDrawer, ElSkeleton } from 'element-plus'
import { useManagementController } from '@/features/management/useManagementController'
import { Refresh } from '@element-plus/icons-vue'
import ManagementEnvironments from '@/features/management/ManagementEnvironments.vue'
import ManagementTasks from '@/features/management/ManagementTasks.vue'
import PublicEnvironments from './PublicEnvironments.vue'
import EnvironmentServerUsage from '@/features/management/EnvironmentServerUsage.vue'
import EnvironmentReleaseUpdates, { type EnvironmentReleaseTarget } from './EnvironmentReleaseUpdates.vue'
import type { WorkshopSource } from '../workshop/workshopSource'
import type { ManagementOperation } from '@/types/management'
import { waitForEnvironmentApply } from './waitForEnvironmentApply'
import type { ReportProgress } from './installProgress'
import type { PreparedUpdate } from './environmentUpdates'
import { provideUpdateStatus } from './updateStatus'
import '@/features/management/managementStyles'
import '@/features/management/management.css'
import { managedLocation, type EnvironmentLocation } from './environmentGroups'
const editRequested = defineModel<boolean>('editRequested', { default: false })
const emit = defineEmits<{ catalog: [rows: EnvironmentLocation[]]; busy: [value: boolean]; select: [key: string] }>()
const props = defineProps<{
  target: 'local' | 'server'
  managementWindow?: boolean
  relatedEnvironmentId?: string
  bindingsOnly?: boolean
  environmentId?: string
  selection?: string | null
}>()
// This component is remounted by the hub when its target changes.
const controller = useManagementController(
  { initialTarget: props.target, initialTab: 'environments', scope: 'content' },
  () => {},
)
const { isAdministrator, loginRequired, error, notice, busy, loading, initialized, state, tab, activeOperations } =
  controller
const managed = computed(() => initialized.value && isAdministrator.value && !loginRequired.value)
const publicRows = ref<EnvironmentLocation[]>([])
const updateStatus = provideUpdateStatus()
const managedEntries = computed(() =>
  controller.environments.value.map(environment => ({
    ...managedLocation(environment, 'server', '服务器', controller.installations.value),
    updateStatus: updateStatus(environment.document.id, environment.revision),
    workspaceId: state.workspaceId.value,
    serverId: controller.server.value?.id,
  })),
)
const releaseTargets = computed<EnvironmentReleaseTarget[]>(() => {
  if (
    controller.target.value !== 'server' ||
    !isAdministrator.value ||
    !controller.supported('workspace.workshop.install')
  )
    return []
  return controller.environments.value.flatMap(environment => {
    const pkg = environment.environmentPackage
    if (!pkg || environment.builtin) return []
    return [
      {
        id: environment.document.id,
        name: environment.document.name,
        packageName: pkg.name,
        version: pkg.version,
        revision: environment.revision,
        ...(pkg.resolved && { resolved: pkg.resolved }),
      },
    ]
  })
})
const serverWorkshopSource: Pick<WorkshopSource, 'registries' | 'view' | 'versions'> = {
  async registries() {
    const current = controller.client.value
    if (!current) throw new Error('管理连接已断开')
    const result = await current.request<{ registries: Awaited<ReturnType<WorkshopSource['registries']>> }>(
      'GET',
      controller.workspacePath.value + '/workshop/registries',
    )
    return result.registries
  },
  async view(registry, refresh) {
    const current = controller.client.value
    if (!current) throw new Error('管理连接已断开')
    return current.request(
      'GET',
      controller.workspacePath.value +
        '/workshop/registries/' +
        encodeURIComponent(registry) +
        (refresh ? '?refresh=1' : ''),
    )
  },
  async versions(registry, name, expectedSource) {
    const current = controller.client.value
    if (!current) throw new Error('管理连接已断开')
    const query = new URLSearchParams({ name })
    if (expectedSource) query.set('expectedSource', expectedSource)
    const result = await current.request<{ versions: Awaited<ReturnType<WorkshopSource['versions']>> }>(
      'GET',
      `${controller.workspacePath.value}/workshop/registries/${encodeURIComponent(registry)}/versions?${query}`,
    )
    return result.versions
  },
}
async function applyServerEnvironmentUpdate(
  target: EnvironmentReleaseTarget,
  version: string,
  registry: string,
  expectedSource: string,
  report: ReportProgress,
  preview = false,
) {
  const current = controller.client.value
  if (!current) throw new Error('管理连接已断开')
  const submit = async (notify: ReportProgress, releaseUpdate?: 'preview' | { token: string }) => {
    if (current !== controller.client.value) throw new Error('管理连接已断开')
    let result: unknown
    const submitted = await state.mutate<ManagementOperation>(
      'POST',
      controller.workspacePath.value + '/workshop/install',
      {
        registry,
        name: target.packageName,
        version,
        environmentId: target.id,
        expectedRevision: target.revision,
        expectedSource,
        ...(releaseUpdate && { releaseUpdate }),
      },
      undefined,
      async operation => {
        result = (
          await waitForEnvironmentApply(
            () => current.request<ManagementOperation>('GET', `/operations/${encodeURIComponent(operation.id)}`),
            () => controller.client.value === current,
            notify,
          )
        )?.result
      },
    )
    if (!submitted) throw new Error(state.error.value || '环境更新失败')
    notice.value = ''
    return result
  }
  if (!preview) {
    await submit(report)
    return
  }
  const plan = (await submit(report, 'preview')) as PreparedUpdate
  if (!plan?.token || !Array.isArray(plan.changes)) throw new Error('无法预览更新')
  return {
    changes: plan.changes,
    rules: plan.rules,
    async apply(notify: ReportProgress) {
      await submit(notify, { token: plan.token })
    },
  }
}
watch(
  () => (managed.value ? managedEntries.value : publicRows.value),
  rows => emit('catalog', rows),
  { immediate: true },
)
watch(busy, value => emit('busy', value), { immediate: true })
const tasksOpen = ref(false)
watch(tab, value => {
  if (value === 'tasks') {
    tasksOpen.value = true
    tab.value = 'environments'
  }
})
</script>
<template>
  <section v-show="selection !== null" class="server-content" aria-label="服务器环境">
    <ElSkeleton v-if="!initialized" :rows="8" animated aria-label="正在加载环境" />
    <ElAlert v-if="error && !loginRequired" type="error" :title="error" :closable="false" show-icon role="alert" />
    <ElAlert v-if="notice" type="success" :title="notice" :closable="false" show-icon role="status" />
    <template v-if="initialized && isAdministrator && !loginRequired">
      <EnvironmentServerUsage
        v-if="bindingsOnly && environmentId"
        :controller="controller"
        :environment-id="environmentId"
      />
      <ManagementEnvironments
        v-else-if="selection !== null"
        :key="selection"
        :controller="controller"
        @navigate="key => emit('select', key)"
        :update-source="serverWorkshopSource"
        v-model:edit-requested="editRequested"
        :hide-navigation="selection !== undefined"
        :navigation="selection !== undefined ? { entries: managedEntries, selected: selection } : undefined"
      >
        <template #release="{ environment }">
          <EnvironmentReleaseUpdates
            v-if="releaseTargets.some(item => item.id === environment.document.id)"
            :targets="releaseTargets.filter(item => item.id === environment.document.id)"
            :busy="busy"
            :can-preview="controller.supported('workspace.release-preview')"
            :source="serverWorkshopSource"
            :apply="applyServerEnvironmentUpdate"
          />
        </template>
        <template #toolbar>
          <ElButton @click="tasksOpen = true">任务{{ activeOperations ? `（${activeOperations}）` : '' }}</ElButton>
          <ElButton :icon="Refresh" :disabled="busy" :loading="loading" @click="state.refresh">刷新</ElButton>
          <EnvironmentReleaseUpdates
            v-if="releaseTargets.length"
            all
            :targets="releaseTargets"
            :can-preview="controller.supported('workspace.release-preview')"
            :busy="busy"
            :source="serverWorkshopSource"
            :apply="applyServerEnvironmentUpdate"
          />
        </template>
      </ManagementEnvironments>
      <ElDrawer v-if="!bindingsOnly" v-model="tasksOpen" title="环境任务" size="min(860px, 100vw)" append-to-body
        ><ManagementTasks :controller="controller" content-only
      /></ElDrawer>
    </template>
    <RouterLink v-else-if="initialized && managementWindow" to="/management?target=server">返回管理后台</RouterLink>
    <PublicEnvironments
      v-else-if="initialized && target === 'server'"
      :selection="selection"
      @catalog="publicRows = $event"
    />
    <RouterLink v-else-if="initialized && !loading" to="/servers">启动本机服务器</RouterLink>
  </section>
  <EnvironmentServerUsage
    v-if="managed && selection === null && relatedEnvironmentId"
    class="server-content"
    :controller="controller"
    :environment-id="relatedEnvironmentId"
  />
</template>
<style scoped>
.server-content {
  min-width: 0;
}
.server-content > .el-alert {
  margin-bottom: 12px;
}
</style>
