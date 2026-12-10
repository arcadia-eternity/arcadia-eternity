<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { ElButton, ElDialog } from 'element-plus'
import { createWorkshopSource } from '../workshop/workshopSource'
import { newestWorkshopUpdate } from './environmentUpdates'
import { revocation } from '../workshop/workshopFormat'
import { matchesWorkshopSource } from '@arcadia-eternity/pack-loader/workshop'
import { browserWorkshopLockRegistry, readPackageSources } from '@/services/packageSources'
import type { WorkshopProject } from '@arcadia-eternity/pack-loader/workshop'
import type { WorkshopSource } from '../workshop/workshopSource'

export interface EnvironmentReleaseTarget {
  id: string
  name: string
  packageName: string
  version: string
  revision: string
  resolved?: string
}

interface UpdateCandidate extends EnvironmentReleaseTarget {
  registry: string
  expectedSource: string
  nextVersion: string
}

const props = defineProps<{
  targets: EnvironmentReleaseTarget[]
  busy: boolean
  apply: (target: EnvironmentReleaseTarget, version: string, registry: string, expectedSource: string) => Promise<void>
  source?: Pick<WorkshopSource, 'registries' | 'view' | 'versions'>
  npmRegistry?: string
  matchesSource?: (project: WorkshopProject, target: EnvironmentReleaseTarget) => boolean
}>()
const emit = defineEmits<{ busy: [value: boolean] }>()
const workshop = props.source ?? createWorkshopSource()
const open = ref(false)
const checking = ref(false)
const applying = ref(false)
const checked = ref(false)
const error = ref('')
const candidates = shallowRef<UpdateCandidate[]>([])
const lifetime = new AbortController()
const applyingId = ref('')
watch([checking, applying], ([isChecking, isApplying]) => emit('busy', isChecking || isApplying), { flush: 'sync' })
onBeforeUnmount(() => {
  lifetime.abort()
  emit('busy', false)
})

async function check() {
  if (checking.value || applying.value || props.busy) return
  checking.value = true
  checked.value = false
  error.value = ''
  candidates.value = []
  try {
    const registries = await workshop.registries()
    const views = new Map<string, ReturnType<typeof workshop.view>>()
    const next: UpdateCandidate[] = []
    for (const target of props.targets) {
      lifetime.signal.throwIfAborted()
      for (const registry of registries) {
        let viewPromise = views.get(registry.id)
        if (!viewPromise) {
          viewPromise = workshop.view(registry.id, true)
          views.set(registry.id, viewPromise)
        }
        const view = await viewPromise
        if (view.freshness !== 'fresh') continue
        const project = view.projects.find(row => row.name === target.packageName && row.kind === 'environment')
        const npmRegistry =
          props.npmRegistry ??
          ('installTarget' in workshop && workshop.installTarget === 'browser'
            ? browserWorkshopLockRegistry()
            : readPackageSources().npmRegistry)
        if (
          !project ||
          !(props.matchesSource
            ? props.matchesSource(project, target)
            : matchesWorkshopSource(project, target.resolved, { version: target.version, npmRegistry }))
        )
          continue
        const nextVersion = await newestWorkshopUpdate(
          workshop,
          registry.id,
          project,
          target.version,
          version => !!revocation(view.revocations, target.packageName, version),
        )
        if (nextVersion)
          next.push({
            ...target,
            registry: registry.id,
            expectedSource: project.source.type === 'git' ? project.source.url : project.source.type,
            nextVersion,
          })
        break
      }
    }
    if (!lifetime.signal.aborted) {
      candidates.value = next
      checked.value = true
    }
  } catch (cause) {
    if (!lifetime.signal.aborted) error.value = cause instanceof Error ? cause.message : '无法检查环境版本'
  } finally {
    checking.value = false
  }
}

async function applyOne(candidate: UpdateCandidate) {
  if (applying.value || props.busy) return
  applying.value = true
  applyingId.value = candidate.id
  error.value = ''
  try {
    await props.apply(candidate, candidate.nextVersion, candidate.registry, candidate.expectedSource)
    candidates.value = candidates.value.filter(row => row.id !== candidate.id)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : `无法更新「${candidate.name}」`
  } finally {
    applying.value = false
    applyingId.value = ''
  }
}

async function applyAll() {
  if (applying.value || props.busy || !candidates.value.length) return
  applying.value = true
  error.value = ''
  const failures: string[] = []
  for (const candidate of [...candidates.value]) {
    try {
      await props.apply(candidate, candidate.nextVersion, candidate.registry, candidate.expectedSource)
      candidates.value = candidates.value.filter(row => row.id !== candidate.id)
    } catch {
      failures.push(candidate.name)
    }
  }
  if (failures.length) error.value = `更新失败：${failures.join('、')}`
  applying.value = false
}

function show() {
  open.value = true
  if (!checked.value && !checking.value) void check()
}
</script>

<template>
  <ElButton :disabled="busy" :loading="checking" @click="show">检查环境版本</ElButton>
  <ElDialog
    v-model="open"
    title="环境版本更新"
    width="min(560px, 94vw)"
    append-to-body
    :close-on-click-modal="!applying"
    :close-on-press-escape="!applying"
    :show-close="!applying"
  >
    <p v-if="checking" role="status">正在检查环境版本…</p>
    <p v-else-if="checked && !candidates.length && !error" role="status">所有环境均为最新版本。</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <ul v-if="candidates.length" class="updates">
      <li v-for="candidate in candidates" :key="candidate.id">
        <span>{{ candidate.name }} · {{ candidate.version }} → {{ candidate.nextVersion }}</span>
        <ElButton
          size="small"
          :disabled="applying || busy"
          :loading="applyingId === candidate.id"
          @click="applyOne(candidate)"
          >更新</ElButton
        >
      </li>
    </ul>
    <template #footer>
      <ElButton :disabled="applying || busy" :loading="checking" @click="check">重新检查</ElButton>
      <ElButton
        v-if="candidates.length"
        type="primary"
        :disabled="applying || busy"
        :loading="applying"
        @click="applyAll"
        >更新全部环境</ElButton
      >
    </template>
  </ElDialog>
</template>

<style scoped>
.updates {
  padding: 0;
  list-style: none;
}

.updates li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-block: 8px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
</style>
