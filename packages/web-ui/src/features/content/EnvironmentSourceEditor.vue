<script setup lang="ts">
import { onMounted, ref, shallowRef } from 'vue'
import { ElAlert, ElButton } from 'element-plus'
import EnvironmentWorkspace from '@/features/management/EnvironmentWorkspace.vue'
import { authorCall } from '@/features/authoring/types'
import type { ManagedEnvironment, ManagedEnvironmentDocument } from '@/types/management'
import { createLocalContentLibraryClient } from './contentLibraryClient'
import type { InstalledContentPackage } from '@/types/contentPackages'
import { useEnvironmentDrafts, discardEnvironmentChanges } from './unsavedEnvironment'

const props = defineProps<{ id: string; readOnly: boolean }>()
const emit = defineEmits<{ saved: [] }>()
const drafts = useEnvironmentDrafts()
const environment = shallowRef<ManagedEnvironment>()
const materials = shallowRef<InstalledContentPackage[]>([])
const editing = ref(!props.readOnly)
const busy = ref(false)
const error = ref('')
const saved = ref(0)
async function load() {
  if (drafts.dirty() && !(await discardEnvironmentChanges())) return
  error.value = ''
  try {
    environment.value = await authorCall<ManagedEnvironment>({ action: 'read-environment', id: props.id })
    editing.value = !props.readOnly
    materials.value =
      (await createLocalContentLibraryClient(window.arcadiaDesktop)?.list())?.packages.filter(pkg => !pkg.error) ?? []
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  }
}
async function save(document: ManagedEnvironmentDocument, expectedVersion: string | null) {
  if (busy.value || !expectedVersion) return
  busy.value = true
  error.value = ''
  try {
    environment.value = await authorCall<ManagedEnvironment>({
      action: 'save-environment',
      id: props.id,
      document,
      expectedVersion,
    })
    saved.value++
    emit('saved')
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    busy.value = false
  }
}
onMounted(load)
</script>
<template>
  <div class="source-editor">
    <ElAlert v-if="error" type="error" :closable="false" :title="error">
      <ElButton :disabled="busy" @click="load">重新读取</ElButton>
    </ElAlert>
    <EnvironmentWorkspace
      v-if="environment"
      :key="environment.revision"
      heading="环境源码"
      v-model:edit-requested="editing"
      hide-navigation
      source-editor
      :environments="[environment]"
      :installations="[]"
      :available-packages="materials"
      :can-edit="!readOnly"
      :can-prepare="!readOnly"
      :busy="busy"
      :save-sequence="saved"
      @save="save"
    />
  </div>
</template>
<style scoped>
.source-editor {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 16px;
}
</style>
