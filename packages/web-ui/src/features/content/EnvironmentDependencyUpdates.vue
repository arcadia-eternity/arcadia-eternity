<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { ElButton, ElCheckbox, ElCheckboxGroup, ElDialog } from 'element-plus'
import type { ManagedEnvironment, ManagedEnvironmentInstallation } from '@/types/management'
import { createWorkshopSource, workshopError } from '../workshop/workshopSource'
import { createLocalContentLibraryClient } from './contentLibraryClient'
import { findEnvironmentUpdates, type DependencyUpdate } from './environmentUpdates'

const props = defineProps<{
  environment: ManagedEnvironment
  installation: Extract<ManagedEnvironmentInstallation, { status: 'ready' }>
  busy: boolean
  applyError: string
  apply: (environment: ManagedEnvironment, updates: DependencyUpdate[], baseVersion?: string) => Promise<boolean>
}>()
const workshop = createWorkshopSource()
const library = createLocalContentLibraryClient(window.arcadiaDesktop)
const updates = shallowRef<DependencyUpdate[]>([])
const errors = ref<string[]>([])
const selected = ref<string[]>([])
const checked = ref(false)
const checking = ref(false)
const open = ref(false)
const baseVersion = ref<string>()
const chosen = computed(() => updates.value.filter(item => selected.value.includes(item.project.name)))
const allSelected = computed({
  get: () => updates.value.length > 0 && chosen.value.length === updates.value.length,
  set: (value: boolean) => {
    selected.value = value ? updates.value.map(row => row.project.name) : []
  },
})
const lifetime = new AbortController()
onBeforeUnmount(() => lifetime.abort())
async function check() {
  if (checking.value || props.busy) return
  checking.value = true
  checked.value = false
  errors.value = []
  updates.value = []
  selected.value = []
  try {
    const base = (await library?.list())?.packages.find(pkg => pkg.bundled && !pkg.error)
    baseVersion.value = base?.version
    const result = await findEnvironmentUpdates(
      props.environment,
      props.installation,
      workshop,
      base,
      async id => library?.action({ action: 'check-update', packageId: id }),
      lifetime.signal,
    )
    if (lifetime.signal.aborted) return
    updates.value = result.updates
    errors.value = result.errors
    checked.value = true
  } catch (error) {
    if (!lifetime.signal.aborted) errors.value = [workshopError(error)]
  } finally {
    checking.value = false
  }
}
async function applySelected() {
  if (!chosen.value.length || props.busy) return
  if (await props.apply(props.environment, chosen.value, baseVersion.value)) open.value = false
}
function showUpdates() {
  open.value = true
  if (!checked.value && !checking.value) void check()
}
onMounted(check)
</script>
<template>
  <ElButton :disabled="busy" @click="showUpdates">
    {{ updates.length ? `可更新依赖（${updates.length}）` : '检查依赖更新' }}
  </ElButton>
  <ElDialog
    v-model="open"
    :title="`${environment.document.name} · 依赖更新`"
    width="min(540px, 94vw)"
    append-to-body
    :close-on-click-modal="!busy"
    :close-on-press-escape="!busy"
    :show-close="!busy"
  >
    <p v-if="checking" role="status">正在检查依赖更新…</p>
    <p v-else-if="checked && !updates.length && !errors.length" role="status">没有可更新的工坊依赖。</p>
    <p v-for="message in errors" :key="message" role="alert">{{ message }}</p>
    <div v-if="updates.length > 1" class="selection-heading">
      <ElCheckbox v-model="allSelected" :indeterminate="chosen.length > 0 && !allSelected" :disabled="busy"
        >全选</ElCheckbox
      >
      <span>已选 {{ chosen.length }} / {{ updates.length }}</span>
    </div>
    <ElCheckboxGroup v-model="selected">
      <div v-for="row in updates" :key="row.project.name" class="dependency-update">
        <ElCheckbox :value="row.project.name" :disabled="busy">
          {{ row.project.title }} · {{ row.current }} 升至 {{ row.version }}
        </ElCheckbox>
        <small>{{ row.project.name }}</small>
      </div>
    </ElCheckboxGroup>
    <p v-if="applyError" role="alert">{{ applyError }}</p>
    <p v-if="chosen.some(row => row.officialBase && row.version !== baseVersion)">
      基础包更新也会更新本机的官方预设环境。
    </p>
    <template #footer>
      <ElButton :loading="checking" :disabled="busy" @click="check">重新检查</ElButton>
      <ElButton type="primary" :disabled="!chosen.length || checking" :loading="busy" @click="applySelected">
        应用所选更新
      </ElButton>
    </template>
  </ElDialog>
</template>
<style scoped>
.selection-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--el-border-color-lighter);
  color: var(--el-text-color-secondary);
}
.dependency-update {
  margin-block: 8px;
}
.dependency-update small {
  display: block;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
