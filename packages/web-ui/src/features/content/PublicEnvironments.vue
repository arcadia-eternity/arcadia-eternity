<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import BrowserEnvironmentWorkspace from './BrowserEnvironmentWorkspace.vue'
import { browserEditorSnapshot, type BrowserWorkspaceEntry } from './browserEnvironmentEditor'
import EnvironmentLayout from './EnvironmentLayout.vue'
import EnvironmentDirectory from './EnvironmentDirectory.vue'
import EnvironmentPanel from './EnvironmentPanel.vue'
import EnvironmentDetailHeading from './EnvironmentDetailHeading.vue'
import EnvironmentPackageList from './EnvironmentPackageList.vue'
import { Refresh } from '@element-plus/icons-vue'
import { ElButton, ElTag, ElSkeleton, ElAlert, ElEmpty } from 'element-plus'
import { environmentPaths } from '@arcadia-eternity/protocol'
import { useEnvironmentVersionCheck } from './useEnvironmentVersionCheck'
import { getBackendOrigin } from '@/bootstrap/deployment'
import { listServerEnvironments, readServerEnvironmentContent } from '@/services/serverEnvironment'
import type { ServerEnvironmentContent, ServerEnvironmentDescriptor } from '@arcadia-eternity/protocol'
import {
  listBrowserEnvironments,
  readBrowserInstallation,
  browserDirectPackages,
  type BrowserEnvironmentMaterial,
} from '@/services/browserWorkshopLibrary'
import { readBuiltinWebEnvironment, readPreparedWebCatalog } from '@/services/preparedWebEnvironment'
import type { EnvironmentLocation } from './environmentGroups'
import { indexPackagePreviews, packagePreview } from './environmentPackagePreview'
import EnvironmentReleaseUpdates, { type EnvironmentReleaseTarget } from './EnvironmentReleaseUpdates.vue'
import { createWorkshopSource } from '../workshop/workshopSource'
const props = defineProps<{ bundled?: boolean; installedOnly?: boolean; selection?: string | null }>()
const emit = defineEmits<{
  select: [id: string]
  busy: [value: boolean]
  catalog: [rows: EnvironmentLocation[]]
  webUpdate: [available: boolean]
}>()
const heading = computed(() => (props.bundled ? '浏览器环境' : '公开环境'))
type EnvironmentRow = Pick<
  ServerEnvironmentDescriptor,
  'id' | 'environmentVersion' | 'environmentId' | 'environmentName' | 'isDefault' | 'executionPolicy'
> & {
  entry?: BrowserWorkspaceEntry
  installedRevision?: string
  packages: { name: string; version: string; namespace?: string; projectId?: string }[]
}
const environments = shallowRef<EnvironmentRow[]>([])
const baseCatalog = shallowRef<Awaited<ReturnType<typeof readPreparedWebCatalog>>>()
const baseInstallation = computed(() => {
  const base = baseCatalog.value
  const preset = base?.builtins?.find(
    entry =>
      entry.material === 'environment' &&
      entry.packages.length === 1 &&
      entry.packages[0]?.name === '@arcadia-eternity/data-pack-base',
  )
  return preset && browserEditorSnapshot(preset, undefined, base?.content).installation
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
const releaseTargets = computed<EnvironmentReleaseTarget[]>(() =>
  environments.value.flatMap(row => {
    const entry = row.entry
    if (!row.installedRevision || !entry || 'material' in entry) return []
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
    const catalog = props.bundled
      ? (await readBuiltinWebEnvironment(environment.id)).content
      : await readServerEnvironmentContent(getBackendOrigin(), environment.id, fetch, signal)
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
    name: name(row),
    key: sourceKey(row),
    editable: !!row.installedRevision,
    source: !props.bundled ? '服务器' : row.installedRevision ? '此浏览器' : '网页内置',
  })),
)
watch(entries, rows => emit('catalog', rows), { immediate: true })
let controller: AbortController | undefined
let versions: string | undefined
const checkVersions = useEnvironmentVersionCheck(
  () =>
    props.bundled
      ? new URL(import.meta.env.BASE_URL + 'environment/versions.json', window.location.href).href
      : getBackendOrigin() + environmentPaths.versions,
  () => (props.installedOnly || loading.value ? undefined : (versions ?? (error.value ? '' : undefined))),
  async changed => {
    if (error.value || (!props.bundled && changed)) await refresh(true)
    else if (props.bundled) emit('webUpdate', changed)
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
      const [catalog, workshop] = await Promise.allSettled([
        props.installedOnly ? undefined : readPreparedWebCatalog(),
        listBrowserEnvironments(),
      ])
      if (workshop.status === 'rejected') throw workshop.reason
      if (catalog.status === 'rejected' && !workshop.value.length) throw catalog.reason
      const builtin = catalog.status === 'fulfilled' ? catalog.value : undefined
      if (!request.signal.aborted) baseCatalog.value = builtin
      result = [
        ...(builtin?.builtins ?? []).map(doc => ({
          ...doc,
          entry: doc,
          environmentName: doc.name,
          isDefault: doc.id === builtin?.defaultEnvironment,
        })),
        ...workshop.value.map(doc => ({
          ...doc,
          entry: doc,
          environmentName: doc.name,
          installedRevision: doc.editRevision ?? doc.environmentVersion,
        })),
      ]
    } else
      result = (await listServerEnvironments(getBackendOrigin(), fetch, request.signal)).map(row => ({
        ...row,
        installedRevision: undefined,
      }))
    if (!request.signal.aborted) {
      versions =
        props.bundled && baseCatalog.value?.shippedRevision
          ? JSON.stringify([['release', baseCatalog.value.shippedRevision]])
          : props.bundled && baseCatalog.value?.releaseRevision
            ? JSON.stringify([['release', baseCatalog.value.releaseRevision]])
            : JSON.stringify(result.filter(row => !row.installedRevision).map(row => [row.id, row.environmentVersion]))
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
async function refreshManually() {
  await refresh()
  if (props.bundled && !controller?.signal.aborted) await checkVersions()
}
async function applyEnvironmentUpdate(
  target: EnvironmentReleaseTarget,
  version: string,
  registry: string,
  expectedSource: string,
) {
  const result = await createWorkshopSource().install(
    {
      action: 'install',
      registry,
      name: target.packageName,
      version,
      expectedSource,
    },
    { id: target.id, name: target.name, revision: target.revision },
  )
  if (!('browserEnvironmentId' in result)) throw new Error('工坊未返回更新后的环境')
  await refreshBrowser(result.browserEnvironmentId)
}
const contentUpdated = () => {
  if (props.bundled) void refresh(true)
}
onMounted(() => window.addEventListener('arcadia-web-content-updated', contentUpdated))
onBeforeUnmount(() => window.removeEventListener('arcadia-web-content-updated', contentUpdated))
onMounted(refreshManually)
onBeforeUnmount(() => controller?.abort())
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
      <BrowserEnvironmentWorkspace
        v-if="bundled && initialized && !error"
        :key="selected?.id"
        :entry="selected?.entry"
        :material="material"
        :content="content"
        :base-installation="baseInstallation"
        :refresh="refreshBrowser"
        v-model:edit-requested="editRequested"
        @busy="setBusy"
      >
        <template #status><ElTag v-if="selected?.isDefault" size="small">默认</ElTag></template>
        <template #toolbar
          ><EnvironmentReleaseUpdates
            v-if="releaseTargets.length"
            :targets="releaseTargets"
            :busy="busy || loading"
            :apply="applyEnvironmentUpdate"
            @busy="setBusy"
          /><ElButton :disabled="busy" :loading="loading" :icon="Refresh" @click="refreshManually"
            >刷新</ElButton
          ></template
        >
        <EnvironmentPackageList
          v-if="selected"
          :id="selected.id"
          :packages="packages"
          :loading="previewLoading"
          :error="previewError"
        />
      </BrowserEnvironmentWorkspace>
      <EnvironmentPanel v-else :heading="heading">
        <template #tools>
          <ElButton :loading="loading" :icon="Refresh" @click="refreshManually">刷新</ElButton>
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
  </section>
</template>
