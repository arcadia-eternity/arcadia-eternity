<script setup lang="ts">
import { isRemoteContentActive } from '@/i18n/serverContent'
import { useGameDataStore } from '@/stores/gameData'
import semver from 'semver'
import PackageTargetPicker from '../content/PackageTargetPicker.vue'
import { environmentCopyName, type PackageEnvironmentTarget } from '../content/packageTarget'
import { joinLocalPackage } from '../content/localEnvironmentPackages'
import { createLocalContentLibraryClient } from '../content/contentLibraryClient'
import { isExternalBrowserEnvironment, listBrowserEnvironments } from '@/services/browserWorkshopLibrary'
import { browserWorkshopLockRegistry, readPackageSources } from '@/services/packageSources'
import '@/features/management/managementStyles'
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElDialog,
  ElDrawer,
  ElEmpty,
  ElIcon,
  ElInput,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElSkeleton,
  ElTag,
} from 'element-plus'
import {
  Box,
  CircleCheckFilled,
  Connection,
  Download,
  Grid,
  Link,
  Refresh,
  Picture,
  Search,
  Shop,
  WarningFilled,
} from '@element-plus/icons-vue'
import { useEventListener, useMediaQuery } from '@vueuse/core'
import { defineAsyncComponent, computed, h, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import type { WorkshopProject, WorkshopVersion } from '@arcadia-eternity/pack-loader/workshop'
import { eligibleUpdate } from '@arcadia-eternity/pack-loader/workshop'
import { matchesEnvironmentSource } from '../content/environmentUpdates'
import {
  workshopVersionSource,
  type WorkshopRegistryEntry,
  type WorkshopRegistryPreview,
  type WorkshopSummary,
} from '@/types/workshop'
import { localEnvironmentRequest } from '@/features/content/localEnvironmentPackages'
import { waitForEnvironmentApply } from '@/features/content/waitForEnvironmentApply'
import InstallProgress from '../content/InstallProgress.vue'
import ReleaseChanges from '../content/ReleaseChanges.vue'
import { workshopRelease } from '../content/workshopRelease'
import { stageLabels, useInstallProgress } from '../content/installProgress'
import WorkshopCover from './WorkshopCover.vue'
import WorkshopGitNotice from './WorkshopGitNotice.vue'
import {
  commitUrl,
  formatDate,
  formatTime,
  kindLabel,
  revocation,
  sourceLabel,
  sourceUrl,
  visibleTags,
  workshopCoverUrl,
} from './workshopFormat'
import { createWorkshopSource, workshopError } from './workshopSource'
import { useWorkshopPreviews } from './useWorkshopPreviews'

const SkinStudio = defineAsyncComponent(() => import('./SkinStudio.vue'))
const props = defineProps<{ source?: ReturnType<typeof createWorkshopSource> }>()
const source = props.source ?? createWorkshopSource()
const destination = source.installTarget === 'desktop' ? '本地客户端' : '此浏览器'
const router = useRouter()
const compact = useMediaQuery('(max-width: 720px)')

const registries = ref<WorkshopRegistryEntry[]>([])
const registry = ref('official')
const summary = shallowRef<WorkshopSummary>()
const { cardThumbnail, vCoverCard } = useWorkshopPreviews(summary, registries)
const gitAvailable = ref<boolean>()
const checkingGit = ref(false)
const gitFeedback = ref('')
const installError = ref('')
const loading = ref(false)
const error = ref('')
const notice = ref('')
const requested = router.currentRoute?.value.query
const requestedName = typeof requested?.package === 'string' ? requested.package : ''
const requestedVersion = typeof requested?.version === 'string' ? requested.version : ''
const query = ref(requestedName)
const kind = ref<'all' | WorkshopProject['kind']>('all')
const studio = ref(requested?.skins === '1')
const selectedId = ref('')
const version = ref('')
const versions = shallowRef<WorkshopVersion[]>([])
const versionsLoading = ref(false)
const versionsError = ref('')
let versionsToken = 0
const environmentId = ref('')
const packageTarget = ref<PackageEnvironmentTarget>()
const libraryOnly = ref(false)
const pickerGeneration = ref(0)
const installing = ref(false)
const { progress, report } = useInstallProgress()
const installed = ref<{ environmentId?: string; browserEnvironmentId?: string }>()
interface InstalledEnvironment {
  id: string
  name: string
  version: string
  revision: string
  resolved?: string
}
const installedEnvironments = shallowRef<InstalledEnvironment[]>([])
let disposed = false
let loadToken = 0

const kinds = [
  { value: 'all', label: '全部', icon: Shop },
  { value: 'package', label: '内容包', icon: Box },
  { value: 'environment', label: '环境', icon: Grid },
  { value: 'skin', label: '皮肤', icon: Picture },
] as const

const revoked = (name: string, release: string) => revocation(summary.value?.revocations ?? [], name, release)
const matching = computed(() => {
  const text = query.value.trim().toLowerCase()
  return (summary.value?.projects ?? [])
    .filter(
      project =>
        !text ||
        [project.title, project.summary, project.name, project.id, ...project.tags, ...project.authors].some(value =>
          value.toLowerCase().includes(text),
        ),
    )
    .sort((a, b) => Number(b.featured) - Number(a.featured) || a.title.localeCompare(b.title, 'zh-CN'))
})
const counts = computed(() => ({
  all: matching.value.length,
  skin: matching.value.filter(project => project.kind === 'skin').length,
  package: matching.value.filter(project => project.kind === 'package').length,
  environment: matching.value.filter(project => project.kind === 'environment').length,
}))
const projects = computed(() => matching.value.filter(project => kind.value === 'all' || project.kind === kind.value))
const selected = computed(() => summary.value?.projects.find(project => project.id === selectedId.value))
const gitBlocked = computed(
  () => selected.value?.kind !== 'skin' && selected.value?.source.type === 'git' && gitAvailable.value === false,
)
const selectedKey = computed(() => {
  const project = selected.value
  if (project) return JSON.stringify([summary.value?.registry, project.id, project.name, project.source])
  return undefined
})
const release = computed(() => versions.value.find(item => item.version === version.value))
const newestEnvironmentVersion = computed(() => eligibleUpdate(versions.value, ''))
const matchingInstallations = computed(() => {
  const project = selected.value
  if (!project || project.kind !== 'environment') return []
  const newest = newestEnvironmentVersion.value
  const npmRegistry =
    source.installTarget === 'browser' ? browserWorkshopLockRegistry() : readPackageSources().npmRegistry
  return installedEnvironments.value.flatMap(environment => {
    if (!matchesEnvironmentSource(project, environment, npmRegistry)) return []
    const nextVersion =
      newest &&
      semver.valid(environment.version) &&
      semver.gt(newest, environment.version) &&
      (!semver.prerelease(newest) || semver.prerelease(environment.version))
        ? newest
        : undefined
    return [{ ...environment, nextVersion }]
  })
})
const releaseRevoked = computed(() =>
  selected.value && release.value ? revoked(selected.value.name, release.value.version) : undefined,
)
const releaseCommitUrl = computed(() =>
  selected.value && release.value?.commit ? commitUrl(selected.value, release.value.commit) : undefined,
)
const stale = computed(() => summary.value?.freshness === 'stale')
const environmentIdInvalid = computed(
  () =>
    !!environmentId.value.trim() &&
    (!/^[a-z0-9][a-z0-9_-]{0,79}$/.test(environmentId.value.trim()) ||
      (source.installTarget === 'desktop' && environmentId.value.trim() === 'default')),
)
const drawerOpen = computed({
  get: () => !!selected.value,
  set: open => {
    if (!open && !installing.value) selectedId.value = ''
  },
})
const registryName = (item: WorkshopRegistryEntry) => (item.official ? '官方' : item.id)

async function loadVersions(view: WorkshopSummary, project: WorkshopProject, key: string) {
  const token = ++versionsToken
  versionsLoading.value = true
  versionsError.value = ''
  try {
    const found = await source.versions(view.registry, project.name, workshopVersionSource(project.source))
    if (disposed || token !== versionsToken || view !== summary.value || key !== selectedKey.value) return
    const available = found.filter(item => !revocation(view.revocations, project.name, item.version))
    const latest = eligibleUpdate(available, '')
    const installable = project.kind === 'environment' ? available.filter(item => item.version === latest) : available
    if (project.kind === 'environment') {
      const installed = await loadInstalledEnvironments(project)
      if (disposed || token !== versionsToken || view !== summary.value || key !== selectedKey.value) return
      installedEnvironments.value = installed
    }
    versions.value = installable
    if (requestedVersion && requestedName === project.name && !version.value) {
      if (project.kind === 'environment' && installable[0]?.version !== requestedVersion)
        versionsError.value = '环境发行包只能安装最新版本'
      else if (installable.some(item => item.version === requestedVersion)) version.value = requestedVersion
      else versionsError.value = '工坊中没有可安装的房间版本 ' + requestedVersion
    } else if (!installable.some(item => item.version === version.value)) version.value = installable[0]?.version ?? ''
  } catch (cause) {
    if (!disposed && token === versionsToken && view === summary.value) versionsError.value = workshopError(cause)
  } finally {
    if (token === versionsToken) versionsLoading.value = false
  }
}

async function loadInstalledEnvironments(project: WorkshopProject): Promise<InstalledEnvironment[]> {
  if (source.installTarget === 'desktop') {
    const snapshot = await localEnvironmentRequest<{
      environments: {
        document: { id: string; name: string }
        revision: string
        environmentPackage?: { name: string; version: string; resolved?: string }
      }[]
    }>({ action: 'snapshot' })
    return snapshot.environments.flatMap(environment => {
      const pkg = environment.environmentPackage
      return pkg?.name === project.name
        ? [
            {
              id: environment.document.id,
              name: environment.document.name,
              version: pkg.version,
              revision: environment.revision,
              ...(pkg.resolved && { resolved: pkg.resolved }),
            },
          ]
        : []
    })
  }
  const environments = await listBrowserEnvironments()
  return environments.flatMap(environment => {
    if (!isExternalBrowserEnvironment(environment)) return []
    const pkg = environment.environmentPackage ?? environment.direct.find(item => item.name === project.name)
    return pkg?.name === project.name
      ? [
          {
            id: environment.id,
            name: environment.name,
            version: pkg.version,
            revision: environment.editRevision,
            ...(pkg.resolved && { resolved: pkg.resolved }),
          },
        ]
      : []
  })
}
watch([selectedKey, summary, gitBlocked], ([key, view, blocked], [previousKey]) => {
  if (key !== previousKey || blocked) {
    versions.value = []
    version.value = ''
    versionsError.value = ''
  }
  if (key !== previousKey) {
    libraryOnly.value = false
    packageTarget.value = undefined
    installError.value = ''
    gitFeedback.value = ''
    environmentId.value = ''
    installed.value = undefined
    installedEnvironments.value = []
    notice.value = ''
  }
  if (key && view && selected.value && !blocked) void loadVersions(view, selected.value, key)
  else {
    versionsToken++
    versionsLoading.value = false
  }
})

async function checkGit(manual = false) {
  if (!source.checkGit || checkingGit.value) return
  checkingGit.value = true
  try {
    gitAvailable.value = await source.checkGit()
    if (gitAvailable.value) gitFeedback.value = ''
    else if (manual) gitFeedback.value = '仍未检测到 Git。如果已经装好，请完全退出并重新打开客户端。'
  } catch (cause) {
    if (manual) gitFeedback.value = workshopError(cause)
  } finally {
    checkingGit.value = false
  }
}

useEventListener(window, 'focus', () => {
  if (gitAvailable.value === false) void checkGit()
})

async function load(refresh: boolean, refreshStale = false) {
  const token = ++loadToken
  loading.value = true
  error.value = ''
  try {
    const next = await source.view(registry.value, refresh)
    if (disposed || token !== loadToken) return
    summary.value = next
    if (next.error) error.value = workshopError(next.error)
    if (selectedId.value && !next.projects.some(project => project.id === selectedId.value)) selectedId.value = ''
    // Show cached projects immediately, then check the live index before enabling installs.
    if (refreshStale && next.freshness === 'stale' && !next.error) await load(true)
  } catch (cause) {
    if (!disposed && token === loadToken) error.value = workshopError(cause)
  } finally {
    if (token === loadToken) loading.value = false
  }
}
async function loadRegistries() {
  registries.value = await source.registries()
  if (!registries.value.some(item => item.id === registry.value)) registry.value = 'official'
}
watch(registry, () => {
  summary.value = undefined
  selectedId.value = ''
  void load(false, true)
})

async function install() {
  const project = selected.value
  if (!project || !release.value || installing.value) return
  installing.value = true
  installError.value = ''
  error.value = ''
  notice.value = ''
  report({ stage: 'acquiring', name: project.title })
  try {
    if (project.kind === 'skin') {
      const chosen = release.value
      const key = selectedKey.value
      report({ stage: 'checking', name: project.title })
      const latest = await source.view(registry.value, true)
      if (disposed || key !== selectedKey.value) return
      summary.value = latest
      if (latest.freshness !== 'fresh') throw Error('请刷新工坊索引')
      if (key !== selectedKey.value || selected.value?.kind !== 'skin') throw Error('皮肤包来源已变更，请重新选择')
      if (revoked(project.name, chosen.version)) throw Error('此版本已被撤销')
      report({ stage: 'acquiring', name: project.title })
      const { confirmSkinInstall, fetchSkinRelease } = await import('./skinInstall')
      const { material, origin } = await fetchSkinRelease(project, chosen)
      report({ stage: 'verifying', name: project.title })
      if (disposed || key !== selectedKey.value || revoked(project.name, chosen.version)) return
      if (await confirmSkinInstall(material, origin)) {
        notice.value = project.title + ' ' + chosen.version + ' 已安装'
        selectedId.value = ''
        studio.value = true
      }
      return
    }
    const target = environmentId.value.trim()
    const choice =
      project.kind === 'package' && !libraryOnly.value && packageTarget.value ? { ...packageTarget.value } : undefined
    if (project.kind === 'package' && !choice && !libraryOnly.value) throw new Error('请选择目标环境')
    // npm's offline metadata cache is keyed by the registry used to acquire the package.
    const packageSources = source.installTarget === 'desktop' ? readPackageSources() : undefined
    const result = await source.install(
      {
        action: 'install',
        ...(packageSources && { packageSources }),
        ...(registry.value !== 'official' && { registry: registry.value }),
        name: project.name,
        version: release.value.version,
        expectedSource: workshopVersionSource(project.source),
        ...(project.kind === 'environment' && target && { environmentId: target }),
      },
      choice,
      report,
    )
    if ('browserEnvironmentId' in result) {
      installed.value = result
    } else if ('packageId' in result) {
      if (libraryOnly.value) {
        installed.value = undefined
        notice.value = `${project.title} ${release.value.version} 已加入包库`
        return
      }
      if (!choice) throw new Error('请选择目标环境')
      const pkg = (await createLocalContentLibraryClient(window.arcadiaDesktop)?.list())?.packages.find(
        item => item.id === result.packageId && !item.error,
      )
      if (!pkg) throw new Error('找不到已获取的内容包')
      const joined = await joinLocalPackage(choice, pkg, false, report, packageSources)
      if (joined.selected && !isRemoteContentActive()) await useGameDataStore().reload()
      installed.value = { environmentId: joined.id }
    } else {
      type Job = {
        id: string
        status: string
        error?: unknown
        progress?: { stage: string }
        result?: { environmentId?: string }
      }
      const job = await waitForEnvironmentApply(
        async () => {
          const snapshot = await localEnvironmentRequest<{ operations: Job[] }>({ action: 'snapshot' })
          return snapshot.operations.find(item => item.id === result.operationId)
        },
        () => !disposed,
        report,
      )
      if (disposed) return
      installed.value = { environmentId: job?.result?.environmentId }
    }
    if (disposed) return
    if (project.kind === 'environment') installedEnvironments.value = await loadInstalledEnvironments(project)
    if (choice) pickerGeneration.value++
    notice.value = choice
      ? `${project.title} 已加入${destination}环境「${choice.copyOnJoin ? environmentCopyName(choice.name) : choice.name}」`
      : `${project.title} ${release.value.version} 已安装到${destination}`
  } catch (cause) {
    if (!disposed) installError.value = workshopError(cause)
  } finally {
    installing.value = false
    progress.value = undefined
  }
}

async function updateInstalledEnvironment(environment: InstalledEnvironment, nextVersion?: string) {
  const project = selected.value
  if (!project || project.kind !== 'environment' || installing.value || !nextVersion) return
  installing.value = true
  installError.value = ''
  notice.value = ''
  report({ stage: 'resolving', name: environment.name })
  try {
    const plan = await workshopRelease(
      source,
      { ...environment, packageName: project.name },
      nextVersion,
      registry.value,
      workshopVersionSource(project.source),
      report,
      true,
      () => !disposed,
    )
    if (!plan || disposed) return
    progress.value = undefined
    const confirmed = await ElMessageBox.confirm(
      h(ReleaseChanges, { plan, packageName: project.name }),
      `${environment.name} · ${environment.version} → ${nextVersion}`,
      { confirmButtonText: '应用更新', cancelButtonText: '取消' },
    ).then(
      () => true,
      () => false,
    )
    if (!confirmed || disposed) return
    await plan.apply(report)
    if (disposed) return
    installed.value =
      source.installTarget === 'browser' ? { browserEnvironmentId: environment.id } : { environmentId: environment.id }
    installedEnvironments.value = await loadInstalledEnvironments(project)
    notice.value = `${environment.name} 已更新到 ${nextVersion}`
  } catch (cause) {
    if (!disposed) installError.value = workshopError(cause)
  } finally {
    installing.value = false
    progress.value = undefined
  }
}

const registryDialog = ref(false)
const site = ref('')
const preview = ref<WorkshopRegistryPreview>()
const registryBusy = ref(false)
const registryError = ref('')
function openRegistries() {
  site.value = ''
  preview.value = undefined
  registryError.value = ''
  registryDialog.value = true
}
async function registryAction(run: () => Promise<void>) {
  if (registryBusy.value) return
  registryBusy.value = true
  registryError.value = ''
  try {
    await run()
  } catch (cause) {
    registryError.value = workshopError(cause)
  } finally {
    registryBusy.value = false
  }
}
const previewRegistry = () =>
  registryAction(async () => {
    preview.value = undefined
    preview.value = await source.preview(site.value.trim())
  })
const addRegistry = () =>
  registryAction(async () => {
    const id = await source.addRegistry(preview.value!.site, preview.value!.id)
    await loadRegistries()
    preview.value = undefined
    site.value = ''
    registry.value = id
  })
const removeRegistry = (id: string) =>
  registryAction(async () => {
    await source.removeRegistry(id)
    if (registry.value === id) registry.value = 'official'
    await loadRegistries()
  })

onMounted(async () => {
  void checkGit()
  try {
    await loadRegistries()
  } catch (cause) {
    error.value = workshopError(cause)
  }
  if (!disposed) await load(false, true)
  if (requestedName && !disposed)
    selectedId.value = summary.value?.projects.find(item => item.name === requestedName)?.id ?? ''
})
onBeforeUnmount(() => {
  disposed = true
})
</script>

<template>
  <main class="workshop" :aria-busy="loading || installing">
    <header class="workshop-heading">
      <div class="heading-title">
        <ElIcon><Shop /></ElIcon>
        <h1>创意工坊</h1>
      </div>
      <div class="heading-tools">
        <ElButton :icon="Picture" @click="studio = true">皮肤库</ElButton>
        <SkinStudio v-if="studio" @close="studio = false" />
        <ElSelect
          v-if="registries.length > 1"
          v-model="registry"
          aria-label="工坊源"
          class="registry-select"
          :disabled="installing"
        >
          <ElOption v-for="item in registries" :key="item.id" :value="item.id" :label="registryName(item)" />
        </ElSelect>
        <ElButton v-if="source.canManageRegistries" :icon="Connection" :disabled="installing" @click="openRegistries"
          >工坊源</ElButton
        >
        <ElButton
          :icon="Refresh"
          :loading="loading"
          :disabled="installing"
          aria-label="刷新"
          :title="summary?.checkedAt ? '更新于 ' + formatTime(summary.checkedAt) : undefined"
          @click="load(true)"
          >刷新</ElButton
        >
      </div>
    </header>

    <div class="workshop-body">
      <div class="workshop-content">
        <WorkshopGitNotice v-if="gitAvailable === false && !selected" context="list" :checking="checkingGit" />
        <ElAlert v-if="error && !selected" type="error" :title="error" role="alert" :closable="false" show-icon />
        <ElAlert
          v-if="stale && !error && !loading"
          type="warning"
          :title="'离线 · ' + formatTime(summary?.checkedAt)"
          role="status"
          :closable="false"
          show-icon
        />
        <ElAlert
          v-for="item in summary?.revokedInstalled ?? []"
          :key="item.packageId + item.name + item.version"
          type="warning"
          :title="`${item.name} ${item.version} 已撤销 · ${item.reason}`"
          role="alert"
          :closable="false"
          show-icon
        />

        <div class="workshop-filters">
          <ElInput
            v-model="query"
            clearable
            placeholder="搜索名称、作者或标签"
            aria-label="搜索工坊"
            class="workshop-search"
            size="large"
            :prefix-icon="Search"
          />
          <div class="kind-tabs" role="tablist" aria-label="类型">
            <button
              v-for="item in kinds"
              :key="item.value"
              type="button"
              role="tab"
              class="kind-tab"
              :class="{ active: kind === item.value }"
              :aria-selected="kind === item.value"
              @click="kind = item.value"
            >
              <ElIcon><component :is="item.icon" /></ElIcon>
              {{ item.label }}
              <span class="count">{{ counts[item.value] }}</span>
            </button>
          </div>
        </div>

        <div v-if="!summary && loading" class="workshop-grid" aria-label="正在加载">
          <ElSkeleton v-for="n in 6" :key="n" animated class="card-skeleton">
            <template #template>
              <div class="skeleton-cover" />
              <div class="skeleton-lines"><span /><span /></div>
            </template>
          </ElSkeleton>
        </div>
        <ul v-else-if="projects.length" class="workshop-grid" aria-label="工坊项目">
          <li v-for="project in projects" :key="project.id" v-cover-card="project.id">
            <button
              type="button"
              class="workshop-card"
              :class="{ active: project.id === selectedId }"
              :aria-pressed="project.id === selectedId"
              @click="selectedId = project.id"
            >
              <WorkshopCover :id="project.id" :kind="project.kind" :thumbnail="cardThumbnail(project.id)" />
              <span class="card-body">
                <span class="card-badges">
                  <span class="kind-badge" :class="project.kind">{{ kindLabel(project.kind) }}</span>
                  <span v-if="project.official" class="official-badge">
                    <ElIcon><CircleCheckFilled /></ElIcon>官方
                  </span>
                </span>
                <strong class="card-title">{{ project.title }}</strong>
                <span class="card-summary">{{ project.summary }}</span>
                <span class="card-meta">
                  <span>{{ project.authors.join('、') }}</span>
                  <span class="card-version">{{ project.source.type === 'git' ? 'Git' : 'npm' }}</span>
                </span>
              </span>
            </button>
          </li>
        </ul>
        <ElEmpty v-else-if="summary" :image-size="72" description="没有匹配的项目">
          <ElButton v-if="query || kind !== 'all'" @click="((query = ''), (kind = 'all'))">清除筛选</ElButton>
        </ElEmpty>
      </div>
    </div>

    <ElDrawer
      v-model="drawerOpen"
      :size="compact ? '92%' : 'min(560px, 92vw)'"
      :direction="compact ? 'btt' : 'rtl'"
      :with-header="false"
      append-to-body
      class="workshop-drawer"
    >
      <article v-if="selected" class="detail" :aria-label="selected.title">
        <WorkshopCover
          :key="version"
          :id="selected.id"
          :kind="selected.kind"
          :src="versionsLoading || versionsError || releaseRevoked ? undefined : workshopCoverUrl(selected, release)"
          size="hero"
        />
        <header class="detail-heading">
          <div class="card-badges">
            <span class="kind-badge" :class="selected.kind">{{ kindLabel(selected.kind) }}</span>
            <span v-if="selected.official" class="official-badge">
              <ElIcon><CircleCheckFilled /></ElIcon>官方
            </span>
          </div>
          <h2>{{ selected.title }}</h2>
          <p v-if="selected.summary">{{ selected.summary }}</p>
          <div v-if="visibleTags(selected).length" class="detail-tags">
            <ElTag v-for="tag in visibleTags(selected)" :key="tag" size="small" effect="plain" round>{{ tag }}</ElTag>
          </div>
        </header>

        <section class="install-box" aria-label="安装">
          <WorkshopGitNotice
            v-if="gitBlocked"
            context="project"
            :checking="checkingGit"
            :feedback="gitFeedback"
            @retry="checkGit(true)"
          />
          <ElCheckbox
            v-if="
              source.installTarget === 'browser' &&
              selected.kind === 'package' &&
              selected.name !== '@arcadia-eternity/data-pack-base' &&
              source.canInstall
            "
            v-model="libraryOnly"
            :disabled="installing"
            >仅加入包库</ElCheckbox
          >
          <PackageTargetPicker
            v-if="selected.kind === 'package' && source.canInstall && !gitBlocked && !libraryOnly"
            :key="selected.id + pickerGeneration"
            v-model="packageTarget"
            :location="source.installTarget"
            :disabled="installing"
          />
          <ul v-if="selected.kind === 'environment' && matchingInstallations.length" class="installed-environments">
            <li v-for="environment in matchingInstallations" :key="environment.id">
              <span>已安装 · {{ environment.name }} · {{ environment.version }}</span>
              <ElButton
                v-if="environment.nextVersion"
                size="small"
                type="primary"
                :loading="installing"
                :disabled="installing || stale"
                @click="updateInstalledEnvironment(environment, environment.nextVersion)"
              >
                更新到 {{ environment.nextVersion }}
              </ElButton>
            </li>
          </ul>
          <div v-if="!gitBlocked" class="install-row">
            <ElSelect
              v-model="version"
              aria-label="版本"
              :loading="versionsLoading"
              :disabled="installing || versionsLoading"
              :placeholder="versionsLoading ? '读取版本' : '无可用版本'"
              class="version-select"
            >
              <ElOption v-for="item in versions" :key="item.version" :value="item.version" :label="item.version" />
            </ElSelect>
            <ElButton
              v-if="source.canInstall || selected.kind === 'skin'"
              type="primary"
              :icon="Download"
              :loading="installing"
              :disabled="
                !release ||
                !!releaseRevoked ||
                stale ||
                environmentIdInvalid ||
                (selected.kind === 'package' && !packageTarget && !libraryOnly)
              "
              class="install-button"
              @click="install"
            >
              {{
                installing
                  ? stageLabels[progress?.stage ?? ''] || '安装中'
                  : selected.kind === 'package'
                    ? libraryOnly
                      ? '加入包库'
                      : packageTarget?.copyOnJoin
                        ? '复制并加入'
                        : packageTarget?.revision === null
                          ? '创建并加入'
                          : '加入环境'
                    : '安装到' + destination
              }}
            </ElButton>
            <ElButton v-else type="primary" :icon="Download" class="install-button" @click="router.push('/download')"
              >下载客户端</ElButton
            >
          </div>
          <ElInput
            v-if="!gitBlocked && source.canInstall && selected.kind === 'environment'"
            v-model="environmentId"
            :placeholder="'环境标识 · ' + selected.name.split('/').pop()"
            aria-label="环境标识"
            :disabled="installing"
          />
          <p v-if="!gitBlocked && environmentIdInvalid" role="alert" class="field-error">
            {{
              source.installTarget === 'desktop' && environmentId.trim() === 'default'
                ? 'default 已被内置环境使用'
                : '小写字母或数字开头，可含 - 和 _'
            }}
          </p>
          <ElAlert
            v-if="stale && source.canInstall && !error && !loading"
            type="warning"
            title="离线，刷新后安装"
            :closable="false"
            show-icon
          />
          <InstallProgress :value="progress" />
          <ElAlert v-if="versionsError" type="error" :title="versionsError" role="alert" :closable="false" show-icon />
          <ElAlert v-if="error" type="error" :title="error" role="alert" :closable="false" show-icon />
          <ElAlert v-if="installError" type="error" :title="installError" role="alert" :closable="false" show-icon />
          <WorkshopGitNotice
            v-if="installError && gitAvailable === false && !gitBlocked"
            context="dependency"
            :checking="checkingGit"
            :feedback="gitFeedback"
            @retry="checkGit(true)"
          />
          <ElAlert v-if="notice" type="success" :title="notice" role="status" :closable="false" show-icon>
            <ElButton
              v-if="installed?.browserEnvironmentId"
              link
              type="primary"
              @click="router.push({ path: '/local-battle', query: { environment: installed.browserEnvironmentId } })"
              >本地对战</ElButton
            >
            <ElButton
              v-else-if="installed"
              link
              type="primary"
              @click="
                router.push({
                  path: '/environments',
                  query: {
                    target: 'local',
                    ...(installed.environmentId && { environmentId: installed.environmentId }),
                  },
                })
              "
              >查看环境</ElButton
            >
          </ElAlert>
        </section>

        <ul v-if="releaseRevoked" class="notes">
          <li class="danger">
            <ElIcon><WarningFilled /></ElIcon>已撤销 · {{ releaseRevoked.reason }}
          </li>
        </ul>

        <section class="detail-section">
          <h3>来源</h3>
          <dl class="source-list">
            <dt>作者</dt>
            <dd>{{ selected.authors.join('、') }}</dd>
            <dt>{{ selected.source.type === 'git' ? 'Git' : 'npm' }}</dt>
            <dd>
              <a :href="sourceUrl(selected)" target="_blank" rel="noopener noreferrer"
                ><ElIcon><Link /></ElIcon>{{ sourceLabel(selected) }}</a
              >
            </dd>
            <template v-if="selected.source.type === 'git'">
              <dt>包名</dt>
              <dd>
                <code>{{ selected.name }}</code>
              </dd>
            </template>
            <template v-if="release?.commit">
              <dt>提交</dt>
              <dd>
                <a v-if="releaseCommitUrl" :href="releaseCommitUrl" target="_blank" rel="noopener noreferrer"
                  ><ElIcon><Link /></ElIcon>{{ release.commit.slice(0, 7) }}</a
                >
                <code v-else>{{ release.commit.slice(0, 7) }}</code>
              </dd>
            </template>
            <template v-if="selected.license">
              <dt>许可</dt>
              <dd>{{ selected.license }}</dd>
            </template>
            <template v-if="selected.homepage">
              <dt>主页</dt>
              <dd>
                <a :href="selected.homepage" target="_blank" rel="noopener noreferrer"
                  ><ElIcon><Link /></ElIcon>{{ selected.homepage }}</a
                >
              </dd>
            </template>
          </dl>
        </section>
      </article>
    </ElDrawer>

    <ElDialog v-model="registryDialog" title="工坊源" width="min(560px, 92vw)">
      <ElAlert v-if="registryError" type="error" :title="registryError" role="alert" :closable="false" show-icon />
      <ul class="registry-list" aria-label="已添加的工坊源">
        <li v-for="item in registries" :key="item.id">
          <span>
            <strong>{{ registryName(item) }}</strong>
            <small>{{ item.site }}</small>
          </span>
          <ElButton v-if="!item.official" size="small" :disabled="registryBusy" @click="removeRegistry(item.id)"
            >移除</ElButton
          >
        </li>
      </ul>
      <form class="registry-add" @submit.prevent="previewRegistry">
        <ElInput
          v-model="site"
          placeholder="https://example.org/workshop/"
          aria-label="工坊源地址"
          :disabled="registryBusy"
          @input="preview = undefined"
        />
        <ElButton native-type="submit" :loading="registryBusy && !preview" :disabled="!site.trim()">读取</ElButton>
      </form>
      <section v-if="preview" class="registry-preview" aria-label="工坊源">
        <dl class="source-list">
          <dt>标识</dt>
          <dd>{{ preview.id }}</dd>
          <dt>项目</dt>
          <dd>{{ preview.projects }}</dd>
          <dt>更新</dt>
          <dd>{{ formatDate(preview.generatedAt) }}</dd>
        </dl>
        <ElButton type="primary" :loading="registryBusy" @click="addRegistry">添加</ElButton>
      </section>
    </ElDialog>
  </main>
</template>

<style scoped>
.workshop {
  min-height: 100%;
  display: flex;
  flex-direction: column;
  color: var(--el-text-color-primary);
  background: var(--el-bg-color-page);
}
.workshop-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  padding: 16px max(20px, calc((100% - 1280px) / 2));
  border-bottom: 1px solid var(--el-border-color-light);
  background: var(--el-bg-color);
}
.heading-title {
  display: flex;
  align-items: center;
  gap: 10px;
}
.heading-title .el-icon {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: 18px;
}
.heading-title h1 {
  margin: 0;
  font-size: 22px;
  font-weight: 600;
}
.heading-tools {
  display: flex;
  gap: 8px;
  align-items: center;
}
.heading-tools :deep(.el-button) {
  margin: 0;
}
.registry-select {
  width: 200px;
}
.workshop-body {
  flex: 1;
  padding: clamp(14px, 2.4vw, 32px) clamp(14px, 2vw, 20px) 80px;
}
.workshop-content {
  display: grid;
  gap: 16px;
  max-width: 1280px;
  margin-inline: auto;
}
.workshop-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
}
.workshop-search {
  flex: 1 1 320px;
  max-width: 480px;
}
.kind-tabs {
  display: flex;
  gap: 4px;
  padding: 4px;
  border-radius: 10px;
  background: var(--el-fill-color);
}
.kind-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 12px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--el-text-color-regular);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}
.kind-tab:hover {
  color: var(--el-text-color-primary);
}
.kind-tab.active {
  background: var(--el-bg-color);
  color: var(--el-color-primary);
  font-weight: 600;
  box-shadow: 0 1px 3px rgb(0 0 0 / 0.08);
}
.count {
  min-width: 20px;
  padding: 0 6px;
  border-radius: 10px;
  background: var(--el-fill-color-dark);
  color: var(--el-text-color-secondary);
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
  text-align: center;
}
.kind-tab.active .count {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}
.workshop-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.workshop-card {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  padding: 0;
  overflow: hidden;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
  background: var(--el-bg-color);
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    transform 0.15s ease,
    box-shadow 0.15s ease,
    border-color 0.15s ease;
}
.workshop-card:hover,
.workshop-card:focus-visible {
  transform: translateY(-2px);
  border-color: var(--el-border-color);
  box-shadow: 0 8px 24px rgb(15 23 42 / 0.08);
}
.workshop-card:focus-visible {
  outline: 2px solid var(--el-color-primary);
  outline-offset: 2px;
}
.workshop-card.active {
  border-color: var(--el-color-primary);
}
.card-body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6px;
  padding: 14px 16px 16px;
}
.card-badges {
  display: flex;
  gap: 6px;
  align-items: center;
}
.kind-badge,
.official-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 12px;
  line-height: 20px;
}
.kind-badge {
  background: var(--el-fill-color);
  color: var(--el-text-color-regular);
}
.kind-badge.environment {
  background: var(--el-color-success-light-9);
  color: var(--el-color-success-dark-2);
}
.official-badge {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}
.card-title {
  font-size: 16px;
  font-weight: 600;
  line-height: 1.4;
}
.card-summary {
  display: -webkit-box;
  overflow: hidden;
  color: var(--el-text-color-regular);
  font-size: 13px;
  line-height: 1.55;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}
.card-meta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-top: auto;
  padding-top: 8px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.card-version {
  font-family: var(--el-font-family-mono, ui-monospace, monospace);
}
.card-skeleton {
  overflow: hidden;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
  background: var(--el-bg-color);
}
.skeleton-cover {
  aspect-ratio: 16 / 7;
  background: var(--el-fill-color);
}
.skeleton-lines {
  display: grid;
  gap: 8px;
  padding: 16px;
}
.skeleton-lines span {
  height: 12px;
  border-radius: 6px;
  background: var(--el-fill-color);
}
.skeleton-lines span:last-child {
  width: 60%;
}

.detail {
  display: grid;
  gap: 20px;
}
.detail-heading {
  display: grid;
  gap: 8px;
}
.detail-heading h2 {
  margin: 0;
  font-size: 22px;
  font-weight: 600;
}
.detail-heading p {
  margin: 0;
  color: var(--el-text-color-regular);
  line-height: 1.6;
}
.detail-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.install-box {
  display: grid;
  gap: 10px;
  padding: 14px;
  border-radius: 12px;
  background: var(--el-fill-color-light);
}
.install-row {
  display: flex;
  gap: 8px;
}
.installed-environments {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.installed-environments li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.version-select {
  flex: 1;
}
.install-button {
  min-width: 120px;
  margin: 0;
}
.field-error {
  margin: 0;
  color: var(--el-color-danger);
  font-size: 12px;
}
.notes {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
}
.notes li {
  display: flex;
  gap: 8px;
  align-items: center;
  color: var(--el-color-warning-dark-2);
}
.notes li.danger {
  color: var(--el-color-danger);
}
.detail-section {
  display: grid;
  gap: 10px;
}
.detail-section h3 {
  margin: 0;
  color: var(--el-text-color-secondary);
  font-size: 13px;
  font-weight: 600;
}
.source-list {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 8px 16px;
  margin: 0;
  font-size: 13px;
}
.source-list dt {
  color: var(--el-text-color-secondary);
}
.source-list dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.source-list a {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--el-color-primary);
  text-decoration: none;
}
.source-list a:hover {
  text-decoration: underline;
}
.registry-list {
  display: grid;
  gap: 8px;
  margin: 0 0 12px;
  padding: 0;
  list-style: none;
}
.registry-list li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.registry-list span {
  display: grid;
  gap: 2px;
  min-width: 0;
}
.registry-list small {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  overflow-wrap: anywhere;
}
.registry-add {
  display: flex;
  gap: 8px;
}
.registry-preview {
  display: grid;
  gap: 10px;
  margin-top: 12px;
}
@media (max-width: 720px) {
  .workshop-heading {
    padding: 12px 16px;
  }
  .heading-title h1 {
    font-size: 19px;
  }
  .workshop-search {
    max-width: none;
  }
  .kind-tabs {
    width: 100%;
  }
  .kind-tab {
    flex: 1;
    justify-content: center;
  }
  .workshop-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
}
</style>

<style>
.workshop-drawer .el-drawer__body {
  padding: 20px;
}
.workshop-drawer.btt {
  border-radius: 16px 16px 0 0;
}
</style>
