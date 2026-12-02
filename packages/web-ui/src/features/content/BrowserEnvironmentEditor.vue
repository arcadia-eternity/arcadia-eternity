<script setup lang="ts">
import { onMounted, ref, shallowRef } from 'vue'
import { ElAlert, ElButton, ElSkeleton } from 'element-plus'
import type { ManagedEnvironmentDocument } from '@/types/management'
import { readBrowserInstallation } from '@/services/browserWorkshopLibrary'
import EnvironmentWorkspace from '../management/EnvironmentWorkspace.vue'
import { workshopError } from '../workshop/workshopSource'
import { applyBrowserEnvironmentEdit, browserEditorSnapshot } from './browserEnvironmentEditor'

const props = defineProps<{ id: string }>()
const emit = defineEmits<{ close: []; saved: []; busy: [value: boolean] }>()
const editor = shallowRef<ReturnType<typeof browserEditorSnapshot>>()
let current: Awaited<ReturnType<typeof readBrowserInstallation>>
const error = ref('')
const busy = ref(false)
const edit = ref(true)
onMounted(async () => {
  try {
    current = await readBrowserInstallation(props.id)
    editor.value = browserEditorSnapshot(current)
  } catch (cause) {
    error.value = workshopError(cause)
  }
})
async function save(document: ManagedEnvironmentDocument) {
  if (!editor.value || busy.value) return
  busy.value = true
  emit('busy', true)
  error.value = ''
  try {
    await applyBrowserEnvironmentEdit(current, editor.value.environment.document, document)
    emit('saved')
  } catch (cause) {
    error.value = workshopError(cause)
  } finally {
    busy.value = false
    emit('busy', false)
  }
}
</script>
<template>
  <section>
    <ElAlert v-if="error" type="error" role="alert" :closable="false" :title="error" />
    <EnvironmentWorkspace
      v-if="editor"
      browser-installation
      hide-navigation
      heading="浏览器环境"
      v-model:edit-requested="edit"
      :environments="[editor.environment]"
      :installations="[editor.installation]"
      :can-edit="true"
      :can-prepare="true"
      :busy="busy"
      @save="save"
      @close="emit('close')"
    />
    <ElButton v-else-if="error" @click="emit('close')">关闭编辑</ElButton>
    <ElSkeleton v-else animated :rows="6" aria-label="正在读取浏览器环境" />
  </section>
</template>
