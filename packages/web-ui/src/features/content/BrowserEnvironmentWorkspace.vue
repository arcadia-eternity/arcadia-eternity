<script setup lang="ts">
import { computed, onBeforeUnmount, ref, toRaw, watch } from 'vue'
import type { ManagedReadyEnvironmentInstallation, ServerEnvironmentContent } from '@arcadia-eternity/protocol'
import { usesWebInstallation } from '@/services/webInstallation'
import { ElAlert } from 'element-plus'
import type { ManagedEnvironment, ManagedEnvironmentDocument } from '@/types/management'
import {
  browserDirectPackages,
  deleteBrowserEnvironment,
  type BrowserEnvironmentMaterial,
} from '@/services/browserWorkshopLibrary'
import EnvironmentWorkspace from '../management/EnvironmentWorkspace.vue'
import { createWorkshopSource, workshopError } from '../workshop/workshopSource'
import EnvironmentDependencyUpdates from './EnvironmentDependencyUpdates.vue'
import type { DependencyUpdate } from './environmentUpdates'
import {
  browserEditorSnapshot,
  saveBrowserWorkspaceDocument,
  type BrowserWorkspaceEntry,
} from './browserEnvironmentEditor'

const props = defineProps<{
  entry?: BrowserWorkspaceEntry
  material?: BrowserEnvironmentMaterial
  baseInstallation?: ManagedReadyEnvironmentInstallation
  content?: ServerEnvironmentContent
  refresh: (id?: string) => Promise<void>
}>()
const emit = defineEmits<{ busy: [value: boolean] }>()
const edit = defineModel<boolean>('editRequested', { default: false })
const snapshot = computed(() => props.entry && browserEditorSnapshot(props.entry, props.material, props.content))
const installed = computed(() => props.entry)
const updates = computed(
  () =>
    props.entry &&
    snapshot.value && {
      environmentId: snapshot.value.environment.document.id,
      draftRevision: snapshot.value.environment.revision,
      members: [
        ...(installed.value
          ? browserDirectPackages(installed.value).filter(
              pkg =>
                pkg.name !== '@arcadia-eternity/data-pack-base' &&
                pkg.name !== installed.value?.environmentPackage?.name,
            )
          : []),
        ...(usesWebInstallation && !installed.value?.environmentPackage
          ? props.entry.packages.filter(pkg => pkg.name === '@arcadia-eternity/data-pack-base')
          : []),
      ].map(pkg => ({ ...pkg, direct: true })),
    },
)
const error = ref('')
const busy = ref(false)
const saveSequence = ref(0)
watch(busy, value => emit('busy', value), { flush: 'sync' })
onBeforeUnmount(() => {
  if (busy.value) emit('busy', false)
})
async function run(action: () => Promise<string | undefined>) {
  if (busy.value) return false
  busy.value = true
  error.value = ''
  try {
    const id = await action()
    await props.refresh(id)
    saveSequence.value++
    return true
  } catch (cause) {
    error.value = workshopError(cause)
    return false
  } finally {
    busy.value = false
  }
}
function save(document: ManagedEnvironmentDocument, revision: string | null, copyFrom?: string) {
  const source =
    (revision !== null || copyFrom) && props.entry && snapshot.value
      ? {
          entry: toRaw(props.entry),
          environment: snapshot.value.environment,
          material: props.material && toRaw(props.material),
        }
      : undefined
  return run(() => saveBrowserWorkspaceDocument(document, revision, source))
}
function applyUpdates(environment: ManagedEnvironment, changes: DependencyUpdate[]) {
  return run(async () => {
    const document = structuredClone(toRaw(environment.document))
    for (const { project, version, registry, officialBase } of changes) {
      if (officialBase)
        await createWorkshopSource().install({
          action: 'install',
          registry,
          name: project.name,
          version,
          expectedSource: 'npm',
        })
      document.packages[project.name] = version
    }
    const { applyBrowserPackageEdit } = await import('../workshop/workshopSource')
    const result = await applyBrowserPackageEdit({
      document: { ...document, id: installed.value!.id },
      expectedRevision: environment.revision,
    })
    return result.browserEnvironmentId
  })
}
function remove(environment: ManagedEnvironment) {
  const entry = installed.value
  if (entry)
    void run(async () => {
      await deleteBrowserEnvironment(entry.id, environment.revision)
      return undefined
    })
}
</script>
<template>
  <article aria-label="浏览器环境详情">
    <ElAlert v-if="error" type="error" role="alert" :closable="false" :title="error" />
    <EnvironmentWorkspace
      browser-installation
      hide-navigation
      heading="浏览器环境"
      v-model:edit-requested="edit"
      :environments="snapshot ? [snapshot.environment] : []"
      :installations="snapshot ? [snapshot.installation] : []"
      :default-installation="baseInstallation"
      :can-edit="true"
      :can-edit-selected="!installed || !!material"
      :can-prepare="true"
      :can-delete="true"
      :show-use-actions="false"
      :save-sequence="saveSequence"
      :busy="busy"
      @save="save"
      @delete-draft="remove"
    >
      <template #status><slot name="status" /></template>
      <template #toolbar><slot name="toolbar" /></template>
      <template #members>
        <EnvironmentDependencyUpdates
          v-if="updates?.members.length && snapshot && !snapshot.environment.readOnly && material"
          :key="snapshot.environment.revision"
          :environment="snapshot.environment"
          :installation="updates"
          :busy="busy"
          :apply-error="error"
          :apply="applyUpdates"
        />
        <slot />
      </template>
    </EnvironmentWorkspace>
  </article>
</template>
