<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, toRaw, watch } from 'vue'
import EnvironmentWorkspace from '../management/EnvironmentWorkspace.vue'
import EnvironmentImportDialog from '../management/EnvironmentImportDialog.vue'
import type { ManagedEnvironment, ManagedEnvironmentDocument, ManagedEnvironmentInstallation } from '@/types/management'
import type {
  EnvironmentExportSelection,
  EnvironmentImportProbe,
} from '@arcadia-eternity/content-sdk/management-workspace'
import type { BrowserImport } from '../workshop/browserEnvironmentTransfer'
import {
  browserWorkspaceSnapshot,
  deleteBrowserEnvironment,
  type BrowserEnvironmentInfo as BrowserWorkspaceEntry,
} from '@/services/browserWorkshopLibrary'
import EnvironmentLayout from './EnvironmentLayout.vue'
import EnvironmentDirectory from './EnvironmentDirectory.vue'
import EnvironmentPanel from './EnvironmentPanel.vue'
import EnvironmentDetailHeading from './EnvironmentDetailHeading.vue'
import EnvironmentPackageList from './EnvironmentPackageList.vue'
import PackageTargetPicker from './PackageTargetPicker.vue'
import type { PackageEnvironmentTarget } from './packageTarget'
import type { InstalledContentPackage } from '@/types/contentPackages'
import { listBrowserPackages, saveBrowserPackage } from '@/services/browserWorkshopLibrary'
import { Refresh } from '@element-plus/icons-vue'
import { ElButton, ElDialog, ElTag, ElSkeleton, ElAlert, ElEmpty, ElMessage } from 'element-plus'
import { environmentPaths } from '@arcadia-eternity/protocol'
import { useEnvironmentVersionCheck } from './useEnvironmentVersionCheck'
import { useAuthStore } from '@/stores/auth'
import { listServerEnvironments, readServerEnvironmentContent, serverMediaScope } from '@/services/serverEnvironment'
import type { ServerEnvironmentContent, ServerEnvironmentDescriptor } from '@arcadia-eternity/protocol'
import {
  listBrowserEnvironments,
  isExternalBrowserEnvironment,
  readBrowserInstallation,
  browserDirectPackages,
  type BrowserEnvironmentMaterial,
} from '@/services/browserWorkshopLibrary'
import { readPreparedWebCatalog } from '@/services/preparedWebEnvironment'
import type { EnvironmentLocation } from './environmentGroups'
import { indexPackagePreviews, packagePreview } from './environmentPackagePreview'
import EnvironmentReleaseUpdates, { type EnvironmentReleaseTarget } from './EnvironmentReleaseUpdates.vue'
import { workshopRelease } from './workshopRelease'
import InstallProgress from './InstallProgress.vue'
import { useInstallProgress, type ReportProgress } from './installProgress'
import type { PreviewDependencies } from './environmentUpdates'
import { provideUpdateStatus } from './updateStatus'
import { useEnvironmentDrafts } from './unsavedEnvironment'
const drafts = useEnvironmentDrafts()
const updateStatus = provideUpdateStatus()
import { createWorkshopSource, applyBrowserPackageEdit, workshopError } from '../workshop/workshopSource'
const props = defineProps<{ bundled?: boolean; installedOnly?: boolean; selection?: string | null }>()
const emit = defineEmits<{
  select: [id: string]
  busy: [value: boolean]
  catalog: [rows: EnvironmentLocation[]]
}>()
const heading = computed(() => (props.bundled ? '浏览器环境' : '公开环境'))
type EnvironmentRow = Pick<
  ServerEnvironmentDescriptor,
  'id' | 'environmentVersion' | 'environmentId' | 'environmentName' | 'isDefault' | 'executionPolicy'
> & {
  entry?: BrowserWorkspaceEntry
  mediaScope?: string
  contentSha256?: string
  installedRevision?: string
  packages: { name: string; version: string; namespace?: string; projectId?: string }[]
}
const environments = shallowRef<EnvironmentRow[]>([])
const baseCatalog = shallowRef<Awaited<ReturnType<typeof readPreparedWebCatalog>>>()
const baseInstallation = computed(() => {
  const base = baseCatalog.value
  if (base?.packages?.length !== 1 || base.packages[0]?.name !== '@arcadia-eternity/data-pack-base') return
  return browserWorkspaceSnapshot(
    {
      id: 'workshop:base',
      name: '基础内容包',
      packages: base.packages,
      environmentVersion: base.environmentVersion ?? base.gameplayRevision,
      gameplayRevision: base.gameplayRevision,
      direct: [],
    },
    undefined,
    base.content,
  ).installation
})
const selectedId = ref('')
const logicalId = (row: EnvironmentRow) => row.environmentId ?? row.id
const sourceKey = (row: EnvironmentRow) => (props.bundled ? row.id : 'publication/' + row.id)
const selected = computed(() => {
  if (props.selection === null) return undefined
  if (props.selection) return environments.value.find(item => sourceKey(item) === props.selection)
  return (
    environments.value.find(item => sourceKey(item) === selectedId.value) ??
    environments.value.find(item => item.isDefault) ??
    environments.value[0]
  )
})
const editRequested = defineModel<boolean>('editRequested', { default: false })
const busy = ref(false)
const { progress, report } = useInstallProgress()
function setBusy(value: boolean) {
  busy.value = value
  emit('busy', value)
}
async function refreshBrowser(id?: string) {
  await refresh()
  if (id) {
    selectedId.value = id
    emit('select', id)
  }
}
const loading = ref(false)
const initialized = ref(false)
const error = ref('')
const content = shallowRef<ServerEnvironmentContent>()
const previewLoading = ref(false)
const previewError = ref(false)
const previews = computed(() => indexPackagePreviews(content.value))
const packages = computed(
  () => selected.value?.packages.map(pkg => ({ ...pkg, preview: packagePreview(previews.value, pkg) })) ?? [],
)
const workshopSource = createWorkshopSource()
const releaseTargets = computed<EnvironmentReleaseTarget[]>(() =>
  environments.value.flatMap(row => {
    const entry = row.entry
    if (!row.installedRevision || !entry || !isExternalBrowserEnvironment(entry)) return []
    const packages = entry.environmentPackage ? [entry.environmentPackage] : browserDirectPackages(entry)
    return packages.map(pkg => ({
      id: entry.id,
      name: entry.name,
      packageName: pkg.name,
      version: pkg.version,
      revision: row.installedRevision!,
      ...(pkg.resolved && { resolved: pkg.resolved }),
    }))
  }),
)
const material = shallowRef<BrowserEnvironmentMaterial>()
const workspace = computed(
  () => selected.value?.entry && browserWorkspaceSnapshot(selected.value.entry, material.value, content.value),
)
const saveSequence = ref(0)
const applyError = ref('')
const importing = ref(false)
const library = shallowRef<InstalledContentPackage[]>([])
const member = ref('')
const memberTarget = ref<PackageEnvironmentTarget>()
const destinations = computed(() =>
  environments.value.flatMap(row =>
    row.entry && row.installedRevision && row.id !== selected.value?.id
      ? [
          {
            id: row.id,
            name: row.entry.name,
            revision: row.installedRevision,
            copyOnJoin: isExternalBrowserEnvironment(row.entry),
          },
        ]
      : [],
  ),
)
function chooseMember(name: string) {
  memberTarget.value = undefined
  applyError.value = ''
  member.value = name
}
async function reuseMember(name: string, target?: PackageEnvironmentTarget) {
  const row = selected.value
  if (!row?.installedRevision || !name || drafts.open()) return
  const success = await applyChange(async () => {
    const { browserMember, joinBrowserPackage } = await import('../workshop/browserPackageLibrary')
    const entry = await browserMember(row.id, row.installedRevision!, name)
    if (target) return joinBrowserPackage(target, entry, report)
    await saveBrowserPackage(entry.pkg, entry.tree)
    ElMessage.success(`${name} ${entry.pkg.version} 已加入包库`)
    return {}
  })
  if (success) member.value = ''
}
const canAttachMedia = !!globalThis.caches && !window.arcadiaRemotePlay
function openImport() {
  applyError.value = ''
  importing.value = true
}
async function previewExport(id: string) {
  return (await import('../workshop/browserEnvironmentTransfer')).previewBrowserExport(id)
}
async function checkArchives(probe: EnvironmentImportProbe) {
  return (await import('../workshop/environmentMaterials')).missingBrowserArchives(probe)
}
async function exportEnvironment(
  version: ManagedEnvironmentInstallation,
  mode: EnvironmentExportSelection,
  media?: boolean,
) {
  if (busy.value || version.status !== 'ready') return
  setBusy(true)
  applyError.value = ''
  try {
    const { exportBrowserEnvironment } = await import('../workshop/browserEnvironmentTransfer')
    const result = await exportBrowserEnvironment(version.installationId, mode, media)
    if (result) ElMessage.success(`已附带 ${result.files} 个缓存资源`)
  } catch (cause) {
    applyError.value = workshopError(cause)
  } finally {
    setBusy(false)
  }
}
async function importEnvironment(input: BrowserImport) {
  const success = await applyChange(async () => {
    const { importBrowserEnvironment } = await import('../workshop/browserEnvironmentTransfer')
    const result = await importBrowserEnvironment(input, report)
    if (result.warning) ElMessage.warning(result.warning)
    return result
  })
  if (success) importing.value = false
}
async function applyChange(action: () => Promise<{ browserEnvironmentId?: string }>) {
  if (busy.value) return false
  setBusy(true)
  applyError.value = ''
  try {
    const result = await action()
    report({ stage: 'refreshing' })
    await refreshBrowser(result.browserEnvironmentId)
    saveSequence.value++
    return true
  } catch (cause) {
    applyError.value = workshopError(cause)
    return false
  } finally {
    progress.value = undefined
    setBusy(false)
  }
}
function save(document: ManagedEnvironmentDocument, expectedRevision: string | null, copyFrom?: string) {
  return applyChange(() =>
    applyBrowserPackageEdit({
      report,
      document: toRaw(document),
      expectedRevision,
      ...(copyFrom &&
        selected.value?.entry &&
        workspace.value && {
          copyFrom: { id: selected.value.entry.id, revision: workspace.value.environment.revision },
        }),
    }),
  )
}
const updateDependencies: PreviewDependencies = async (environment, versions, notify) => {
  const prepared = await applyBrowserPackageEdit({
    document: toRaw(environment.document),
    expectedRevision: environment.revision,
    versions,
    report: notify,
  })
  const plan = prepared.plan
  if (!plan) throw new Error('无法预览更新')
  return {
    changes: plan.changes,
    async apply(current) {
      const success = await applyChange(async () => {
        await plan.apply(current)
        return { browserEnvironmentId: prepared.browserEnvironmentId }
      })
      if (!success) throw new Error(applyError.value || '更新失败')
    },
  }
}
function remove(environment: ManagedEnvironment) {
  const entry = selected.value?.entry
  if (entry)
    void applyChange(async () => {
      await deleteBrowserEnvironment(entry.id, environment.revision)
      return {}
    })
}

let publicRequest = fetch
watch(selected, async (environment, _, onCleanup) => {
  material.value = undefined
  content.value = undefined
  previewError.value = false
  previewLoading.value = !!environment?.packages.length
  if (!environment || (!environment.installedRevision && !environment.packages.length)) return
  const request = new AbortController()
  const { signal } = request
  onCleanup(() => request.abort())
  try {
    if (environment.installedRevision) {
      const captured = await readBrowserInstallation(environment.id)
      if (signal.aborted) return
      if ((captured.info.editRevision ?? captured.info.environmentVersion) !== environment.installedRevision) {
        await refresh()
        return
      }
      material.value = captured.material
      content.value = captured.material.content
      return
    }
    const catalog = await readServerEnvironmentContent(
      useAuthStore().serverUrl,
      environment.id,
      publicRequest,
      signal,
      environment.contentSha256,
    )
    if (!signal.aborted) content.value = catalog
  } catch {
    if (!signal.aborted) previewError.value = true
  } finally {
    if (!signal.aborted) previewLoading.value = false
  }
})
const name = (environment: EnvironmentRow) =>
  environment.environmentName || (environment.isDefault ? '默认环境' : `环境 ${environment.id.slice(0, 8)}`)
const entries = computed(() =>
  environments.value.map(row => ({
    id: logicalId(row),
    environmentVersion: row.environmentVersion,
    mediaScope: row.mediaScope,
    name: name(row),
    key: sourceKey(row),
    updateStatus: updateStatus(row.id, row.installedRevision),
    editable: !!row.installedRevision && !!row.entry && !isExternalBrowserEnvironment(row.entry),
    source: props.bundled ? '此浏览器' : '服务器',
  })),
)
watch(entries, rows => emit('catalog', rows), { immediate: true })
let controller: AbortController | undefined
let versions: string | undefined
if (!props.bundled) {
  const auth = useAuthStore()
  watch(
    () => [auth.serverUrl, auth.serverGeneration, auth.serverInfo?.bootId, auth.session?.sessionId],
    () => {
      publicRequest = fetch.bind(globalThis)
      versions = undefined
      environments.value = []
      void refresh()
    },
  )
}
useEnvironmentVersionCheck(
  () => useAuthStore().serverUrl + environmentPaths.versions,
  () => (props.bundled || loading.value ? undefined : (versions ?? (error.value ? '' : undefined))),
  async changed => {
    if (error.value || changed) await refresh(true)
  },
)
async function refresh(background = false) {
  controller?.abort()
  const request = new AbortController()
  controller = request
  loading.value = true
  if (!background) error.value = ''
  try {
    let result: EnvironmentRow[]
    if (props.bundled) {
      const [catalog, workshop, packages] = await Promise.allSettled([
        props.installedOnly ? undefined : readPreparedWebCatalog(),
        listBrowserEnvironments(),
        typeof indexedDB === 'undefined' ? [] : listBrowserPackages(),
      ])
      if (!request.signal.aborted && packages.status === 'fulfilled') library.value = packages.value
      if (workshop.status === 'rejected') throw workshop.reason
      if (catalog.status === 'rejected' && !workshop.value.length) throw catalog.reason
      if (!request.signal.aborted) baseCatalog.value = catalog.status === 'fulfilled' ? catalog.value : undefined
      result = workshop.value.map(doc => ({
        ...doc,
        entry: doc,
        environmentName: doc.name,
        isDefault:
          isExternalBrowserEnvironment(doc) && doc.environmentPackage?.name === '@arcadia-eternity/environment-default',
        installedRevision: doc.editRevision ?? doc.environmentVersion,
      }))
    } else {
      const server = useAuthStore().serverUrl
      result = (await listServerEnvironments(server, publicRequest, request.signal)).map(row => ({
        ...row,
        mediaScope: serverMediaScope(server, row),
        installedRevision: undefined,
      }))
    }
    if (!request.signal.aborted) {
      if (!props.bundled) versions = JSON.stringify(result.map(row => [row.id, row.environmentVersion]))
      error.value = ''
      environments.value = result
    }
  } catch (cause) {
    if (!request.signal.aborted && !background)
      error.value = cause instanceof Error ? cause.message : '无法读取公开环境'
  } finally {
    if (!request.signal.aborted) {
      loading.value = false
      initialized.value = true
    }
  }
}
async function applyEnvironmentUpdate(
  target: EnvironmentReleaseTarget,
  version: string,
  registry: string,
  expectedSource: string,
  notify: ReportProgress,
  preview = false,
) {
  const plan = await workshopRelease(
    workshopSource,
    target,
    version,
    registry,
    expectedSource,
    notify,
    preview,
    () => true,
  )
  if (plan) {
    return {
      ...plan,
      async apply(current: ReportProgress) {
        await plan.apply(current)
        await refreshBrowser()
      },
    }
  }
  await refreshBrowser()
}
const contentUpdated = () => {
  if (props.bundled) void refresh(true)
}
onMounted(() => window.addEventListener('arcadia-web-content-updated', contentUpdated))
onBeforeUnmount(() => window.removeEventListener('arcadia-web-content-updated', contentUpdated))
onMounted(() => void refresh())
onBeforeUnmount(() => {
  controller?.abort()
  if (busy.value) emit('busy', false)
})
</script>
<template>
  <section v-if="selection !== null" :aria-label="heading" class="public-environments">
    <EnvironmentLayout>
      <template v-if="selection === undefined" #directory>
        <EnvironmentDirectory
          :entries="entries"
          :selected="selected && sourceKey(selected)"
          :label="'选择' + heading"
          @select="selectedId = $event"
        />
      </template>
      <EnvironmentWorkspace
        v-if="bundled && initialized && !error"
        :key="selected?.id"
        aria-label="浏览器环境详情"
        browser-installation
        hide-navigation
        heading="浏览器环境"
        v-model:edit-requested="editRequested"
        :environments="workspace ? [workspace.environment] : []"
        :installations="workspace ? [workspace.installation] : []"
        :default-installation="baseInstallation"
        :available-packages="library"
        :can-edit="true"
        :can-edit-selected="!selected?.entry || !!material"
        :can-prepare="true"
        :can-delete="true"
        :can-export="!!material"
        :can-attach-media="canAttachMedia"
        :preview-export="previewExport"
        @export="exportEnvironment"
        :show-use-actions="false"
        :save-sequence="saveSequence"
        :busy="busy"
        :update-dependencies="updateDependencies"
        @save="save"
        @delete-draft="remove"
      >
        <template #status><ElTag v-if="selected?.isDefault" size="small">默认</ElTag></template>
        <template #release>
          <EnvironmentReleaseUpdates
            v-if="selected && releaseTargets.some(target => target.id === selected?.id)"
            :targets="releaseTargets.filter(target => target.id === selected?.id)"
            :source="workshopSource"
            :busy="busy || loading"
            :apply="applyEnvironmentUpdate"
            @busy="setBusy"
          />
        </template>
        <template #toolbar>
          <ElButton :disabled="busy || drafts.open()" @click="$router.push('/packages')">浏览器包库</ElButton>
          <ElButton :disabled="busy || drafts.open()" @click="openImport">导入环境</ElButton>
          <EnvironmentReleaseUpdates
            v-if="releaseTargets.length"
            all
            :targets="releaseTargets"
            :source="workshopSource"
            :busy="busy || loading"
            :apply="applyEnvironmentUpdate"
            @busy="setBusy"
          />
          <ElButton :disabled="busy" :loading="loading" :icon="Refresh" @click="refresh()">刷新</ElButton>
        </template>
        <template v-if="!importing" #error>
          <InstallProgress :value="progress" />
          <ElAlert v-if="applyError" type="error" role="alert" :closable="false" :title="applyError" />
        </template>
        <template #members>
          <EnvironmentPackageList
            v-if="selected"
            :id="selected.id"
            :packages="packages"
            :loading="previewLoading"
            :error="previewError"
          >
            <template #actions="{ pkg }">
              <template
                v-if="
                  material?.lockfile &&
                  pkg.name !== '@arcadia-eternity/data-pack-base' &&
                  selected.entry?.packages.some(item => item.name === pkg.name && item.namespace)
                "
              >
                <ElButton link type="primary" :disabled="busy || drafts.open()" @click="reuseMember(pkg.name)"
                  >保存到包库</ElButton
                >
                <ElButton link type="primary" :disabled="busy || drafts.open()" @click="chooseMember(pkg.name)"
                  >用于其他环境</ElButton
                >
              </template>
            </template>
          </EnvironmentPackageList>
        </template>
      </EnvironmentWorkspace>
      <EnvironmentPanel v-else :heading="heading">
        <template #tools>
          <ElButton :loading="loading" :icon="Refresh" @click="refresh()">刷新</ElButton>
        </template>
        <ElSkeleton v-if="!initialized" :rows="6" animated :aria-label="'正在加载' + heading" />
        <ElAlert v-else-if="error" type="error" role="alert" :title="error" show-icon :closable="false" />
        <ElEmpty
          v-else-if="!environments.length"
          :image-size="64"
          :description="bundled ? '暂无浏览器环境。' : '服务器暂无公开环境。'"
        />
        <article v-else-if="selected" :aria-label="heading + '详情'">
          <EnvironmentDetailHeading :name="name(selected)" :environment-version="selected.environmentVersion" readonly>
            <template #status>
              <ElTag v-if="selected.isDefault" size="small">默认</ElTag>
              <ElTag v-if="!bundled" size="small" type="info">{{
                selected.executionPolicy === 'peer' ? '由玩家托管' : '服务器执行'
              }}</ElTag>
            </template>
          </EnvironmentDetailHeading>
          <EnvironmentPackageList
            :id="selected.id"
            :packages="packages"
            :loading="previewLoading"
            :error="previewError"
          />
        </article>
        <ElEmpty v-else role="status" :image-size="64" description="此来源的环境已不可用。" />
      </EnvironmentPanel>
    </EnvironmentLayout>
    <ElDialog
      :model-value="!!member"
      title="用于其他环境"
      width="min(460px, 94vw)"
      :show-close="!busy"
      :close-on-click-modal="!busy"
      :close-on-press-escape="!busy"
      @close="member = ''"
    >
      <p>{{ member }}</p>
      <PackageTargetPicker
        v-if="member"
        v-model="memberTarget"
        location="browser"
        :options="destinations"
        :disabled="busy"
      />
      <InstallProgress :value="progress" />
      <ElAlert v-if="applyError" :title="applyError" type="error" :closable="false" />
      <template #footer>
        <ElButton :disabled="busy" @click="member = ''">取消</ElButton>
        <ElButton type="primary" :loading="busy" :disabled="!memberTarget" @click="reuseMember(member, memberTarget)">{{
          memberTarget?.copyOnJoin ? '复制并加入' : memberTarget?.revision === null ? '创建并加入' : '加入环境'
        }}</ElButton>
      </template>
    </ElDialog>
    <EnvironmentImportDialog
      v-if="bundled"
      v-model="importing"
      :busy="busy"
      :check-archives="checkArchives"
      :can-import-media="canAttachMedia"
      :error="applyError"
      @import="importEnvironment"
    >
      <InstallProgress :value="progress" />
    </EnvironmentImportDialog>
  </section>
</template>
