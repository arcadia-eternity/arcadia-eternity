<script setup lang="ts">
import { onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { ElButton, ElDialog } from 'element-plus'
import InstallProgress from './InstallProgress.vue'
import ReleaseChanges from './ReleaseChanges.vue'
import { useInstallProgress, type ReportProgress } from './installProgress'
import { createWorkshopSource } from '../workshop/workshopSource'
import { newestWorkshopUpdate, matchesEnvironmentSource, type DependencyPreview } from './environmentUpdates'
import { useUpdateStatus } from './updateStatus'
import { revocation } from '../workshop/workshopFormat'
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

const props = withDefaults(
  defineProps<{
    targets: EnvironmentReleaseTarget[]
    busy: boolean
    all?: boolean
    apply: (
      target: EnvironmentReleaseTarget,
      version: string,
      registry: string,
      expectedSource: string,
      report: ReportProgress,
      preview?: boolean,
    ) => Promise<void | DependencyPreview>
    canPreview?: boolean
    source?: Pick<WorkshopSource, 'registries' | 'view' | 'versions'>
    npmRegistry?: string
    matchesSource?: (project: WorkshopProject, target: EnvironmentReleaseTarget) => boolean
  }>(),
  { canPreview: true },
)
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
const setStatus = useUpdateStatus()
const plan = shallowRef<{ candidate: UpdateCandidate; preview: DependencyPreview }>()
const completedNames = ref<string[]>([])
const { progress, report } = useInstallProgress()
const skipped = ref<string[]>([])
const completed = ref(0)
const total = ref(0)
watch(
  () => JSON.stringify(props.targets.map(({ id, revision, version }) => [id, revision, version])),
  () => {
    if (!applying.value) {
      checked.value = false
      candidates.value = []
      plan.value = undefined
    }
  },
)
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
  skipped.value = []
  completedNames.value = []
  plan.value = undefined
  completed.value = total.value = 0
  report({ stage: 'checking' })
  try {
    const registries = await workshop.registries()
    const views = new Map<string, ReturnType<typeof workshop.view>>()
    const next: UpdateCandidate[] = []
    for (const target of props.targets) {
      lifetime.signal.throwIfAborted()
      report({ stage: 'checking', name: target.name, completed: completed.value++, total: props.targets.length })
      let issue = '工坊未收录'
      for (const registry of registries) {
        try {
          let viewPromise = views.get(registry.id)
          if (!viewPromise) {
            viewPromise = workshop.view(registry.id, true)
            views.set(registry.id, viewPromise)
          }
          const view = await viewPromise
          if (view.freshness !== 'fresh') {
            issue = '索引已过期'
            continue
          }
          const project = view.projects.find(row => row.name === target.packageName && row.kind === 'environment')
          const npmRegistry =
            props.npmRegistry ??
            ('installTarget' in workshop && workshop.installTarget === 'browser'
              ? browserWorkshopLockRegistry()
              : readPackageSources().npmRegistry)
          if (!project) continue
          if (
            !(props.matchesSource
              ? props.matchesSource(project, target)
              : matchesEnvironmentSource(project, target, npmRegistry))
          ) {
            issue = '来源已变更'
            continue
          }
          const nextVersion = await newestWorkshopUpdate(
            workshop,
            registry.id,
            project,
            target.version,
            version => !!revocation(view.revocations, target.packageName, version),
          )
          issue = ''
          if (nextVersion)
            next.push({
              ...target,
              registry: registry.id,
              expectedSource: project.source.type === 'git' ? project.source.url : project.source.type,
              nextVersion,
            })
          break
        } catch (cause) {
          issue = cause instanceof Error ? cause.message : '检查失败'
        }
      }
      if (issue) skipped.value.push(`${target.name} · ${issue}`)
      setStatus(
        target.id,
        target.revision,
        issue ? '未能检查' : next.some(item => item.id === target.id) ? '有新版' : '已是最新',
      )
    }
    if (!lifetime.signal.aborted) {
      candidates.value = next
      checked.value = true
    }
  } catch (cause) {
    if (!lifetime.signal.aborted) error.value = cause instanceof Error ? cause.message : '无法检查环境版本'
  } finally {
    checking.value = false
    progress.value = undefined
    completed.value = 0
  }
}

async function applyOne(candidate: UpdateCandidate, preview = false) {
  if (applying.value || props.busy) return
  applying.value = true
  applyingId.value = candidate.id
  error.value = ''
  report({ stage: 'acquiring', name: candidate.name })
  try {
    if (preview) {
      const result = await props.apply(
        candidate,
        candidate.nextVersion,
        candidate.registry,
        candidate.expectedSource,
        report,
        true,
      )
      if (!result) throw new Error('无法预览更新')
      plan.value = { candidate, preview: result }
      return
    }
    if (plan.value) await plan.value.preview.apply(report)
    else await props.apply(candidate, candidate.nextVersion, candidate.registry, candidate.expectedSource, report)
    plan.value = undefined
    completedNames.value.push(`${candidate.name} 已更新至 ${candidate.nextVersion}`)
    setStatus(candidate.id, candidate.revision, '')
    candidates.value = candidates.value.filter(row => row.id !== candidate.id)
  } catch (cause) {
    plan.value = undefined
    error.value = cause instanceof Error ? cause.message : `无法更新「${candidate.name}」`
  } finally {
    applying.value = false
    applyingId.value = ''
    progress.value = undefined
  }
}

async function applyAll() {
  if (applying.value || props.busy || !candidates.value.length) return
  applying.value = true
  error.value = ''
  const failures: string[] = []
  total.value = candidates.value.length
  completed.value = 0
  for (const candidate of [...candidates.value]) {
    if (lifetime.signal.aborted) break
    applyingId.value = candidate.id
    report({ stage: 'acquiring', name: candidate.name })
    try {
      await props.apply(candidate, candidate.nextVersion, candidate.registry, candidate.expectedSource, report)
      completedNames.value.push(`${candidate.name} 已更新至 ${candidate.nextVersion}`)
      setStatus(candidate.id, candidate.revision, '')
      candidates.value = candidates.value.filter(row => row.id !== candidate.id)
    } catch (cause) {
      failures.push(candidate.name + (cause instanceof Error ? `（${cause.message}）` : ''))
    }
    completed.value++
  }
  if (failures.length) error.value = `更新失败：${failures.join('、')}`
  applying.value = false
  progress.value = undefined
  applyingId.value = ''
  total.value = 0
}

function show() {
  open.value = true
  if (!checking.value) void check()
}
</script>

<template>
  <ElButton :disabled="busy" :loading="checking" @click="show">{{ all ? '检查全部订阅' : '检查环境版本' }}</ElButton>
  <ElDialog
    v-model="open"
    title="环境版本更新"
    width="min(560px, 94vw)"
    append-to-body
    :close-on-click-modal="!applying"
    :close-on-press-escape="!applying"
    :show-close="!applying"
    @closed="plan = undefined"
  >
    <p v-if="total" role="status">已完成 {{ completed }} / {{ total }}</p>
    <InstallProgress :value="progress" />
    <p v-for="name in completedNames" :key="name" role="status">{{ name }}</p>
    <p
      v-if="!checking && checked && !candidates.length && !completedNames.length && !error && !skipped.length"
      role="status"
    >
      {{ all ? '已检查的订阅均为最新版本。' : '当前环境已是最新版本。' }}
    </p>
    <p v-for="item in skipped" :key="item" role="alert">未能检查 · {{ item }}</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="plan">
      <strong>{{ plan.candidate.name }} · {{ plan.candidate.version }} → {{ plan.candidate.nextVersion }}</strong>
      <ReleaseChanges :plan="plan.preview" :package-name="plan.candidate.packageName" />
    </template>
    <ul v-else-if="candidates.length" class="updates">
      <li v-for="candidate in candidates" :key="candidate.id">
        <span>{{ candidate.name }} · {{ candidate.version }} → {{ candidate.nextVersion }}</span>
        <ElButton
          size="small"
          :disabled="applying || busy"
          :loading="applyingId === candidate.id"
          @click="applyOne(candidate, canPreview !== false)"
          >{{ canPreview === false ? '更新' : '查看变更' }}</ElButton
        >
      </li>
    </ul>
    <template #footer>
      <template v-if="plan">
        <ElButton :disabled="applying" @click="plan = undefined">返回</ElButton>
        <ElButton type="primary" :disabled="applying || busy" :loading="applying" @click="applyOne(plan.candidate)"
          >应用更新</ElButton
        >
      </template>
      <ElButton v-else :disabled="applying || busy" :loading="checking" @click="check">重新检查</ElButton>
      <ElButton
        v-if="!plan && all && candidates.length > 1"
        type="primary"
        :disabled="applying || busy"
        :loading="applying"
        @click="applyAll"
        >更新全部订阅（{{ candidates.length }}）</ElButton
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
  overflow-wrap: anywhere;
  flex-wrap: wrap;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-block: 8px;
  border-bottom: 1px solid var(--el-border-color-lighter);
}
</style>
