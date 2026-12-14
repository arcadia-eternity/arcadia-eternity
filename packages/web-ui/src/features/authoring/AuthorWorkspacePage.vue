<script setup lang="ts">
import { arcadiaRangeError, useNewPackageRange } from './useNewPackageRange'
import { ElInput, ElMessageBox } from 'element-plus'
import type { DependencyReferenceCatalog } from '@arcadia-eternity/content-sdk/workspace'
import { defineAsyncComponent, nextTick, computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import { useEnvironmentDrafts, discardEnvironmentChanges } from '@/features/content/unsavedEnvironment'
import EnvironmentSourceEditor from '@/features/content/EnvironmentSourceEditor.vue'
import { localStorageUnavailable } from '@/services/localStorage'
import {
  PencilSquareIcon,
  ArrowsRightLeftIcon,
  CloudArrowUpIcon,
  Cog6ToothIcon,
  ChevronDownIcon,
  ChatBubbleLeftRightIcon,
} from '@heroicons/vue/24/outline'
import AuthorConnectionPage from './AuthorConnectionPage.vue'
import AuthorCoverEditor from './AuthorCoverEditor.vue'
import ObjectIcon from './ObjectIcon.vue'
import ContentTraits from './ContentTraits.vue'
import { skillCategories } from './traits'
import RecordForm from './RecordForm.vue'
import LocaleFields from './LocaleFields.vue'
import ChangeReview from './ChangeReview.vue'
import SourceMediaPreview from './SourceMediaPreview.vue'
import { contentTypes, objectType, initialRecord, localeFor } from './objects'
import { mediaKindForResource, PresentationBindingSchema } from '@arcadia-eternity/schema'
import { loadMedia } from '@/services/mediaLoader'
import type { MediaPreview } from './SourceMediaPreview.vue'
import { projectMedia } from './projectMedia'
import AuthorDescription, { descriptionProblem } from './AuthorDescription'
import { useAuthorDraftStorage, useAuthorDrafts, isConflict, recordKey, reviewToken, type AuthorDraft } from './drafts'
import { clone, object, sharedAt, sharedFieldsUnder } from './fields'
import type { Json } from '@arcadia-eternity/pack-loader/native'
import { createCatalogIndex, textSource } from './catalog'
import {
  authorCall,
  editablePack,
  projectRoute,
  jobStates,
  type AuthorSnapshot,
  type SourceRecord,
  type SourceProject,
  type ContentRow,
  type LocaleText,
  type AuthorJob,
} from './types'

const { arcadiaRange, defaultRange, rangeError } = useNewPackageRange()
const projects = ref<SourceProject[]>([]),
  project = ref<SourceProject>(),
  snapshot = shallowRef<AuthorSnapshot>()
const store = useAuthorDrafts(useAuthorDraftStorage()),
  { drafts, pending, conflicts } = store
const busy = ref(false),
  error = ref(''),
  notice = ref(''),
  name = ref(''),
  search = ref('')
const route = useRoute()
const router = useRouter()
const environmentDrafts = useEnvironmentDrafts()
const packProjects = computed(() => projects.value.filter(editablePack))
const tab = ref('species'),
  selectedId = ref(''),
  section = ref<'base' | 'references' | 'media'>('base')
const screen = ref<'editor' | 'save' | 'conflict' | 'discard' | 'create'>('editor')
const recent = ref<string[]>([]),
  localeScope = ref<string[] | null>(null)
const newType = ref('skills'),
  newName = ref(''),
  newId = ref(''),
  newFile = ref('')
const createRelation = ref<{ row: SourceRecord; slot: string }>()
const copyFrom = ref<ContentRow>()
const copyMediaFrom = ref<ContentRow>()
const languageInput = ref('')
const AuthorGitWorkspace = defineAsyncComponent(() => import('./AuthorGitWorkspace.vue'))
const commitMessage = ref('')
type ProjectView = 'editor' | 'ai' | 'git' | 'release' | 'settings'
const projectViews = [
  { id: 'ai', label: 'AI 助手', icon: ChatBubbleLeftRightIcon },
  { id: 'editor', label: '内容编辑', icon: PencilSquareIcon },
  { id: 'git', label: 'Git 版本管理', icon: ArrowsRightLeftIcon },
  { id: 'release', label: '发布新版本', icon: CloudArrowUpIcon },
  { id: 'settings', label: '项目设置', icon: Cog6ToothIcon },
] as const
const environmentProject = computed(() => snapshot.value?.project.kind === 'environment')
const visibleProjectViews = computed(() =>
  projectViews.filter(view => {
    if (view.id === 'editor' || view.id === 'ai') return !project.value?.localEnvironmentId
    if (view.id === 'release') return !readOnly.value
    return view.id !== 'git' || !readOnly.value
  }),
)
const projectView = computed<ProjectView>(() => {
  const requested = route.query?.view
  return (
    visibleProjectViews.value.find(view => view.id === requested)?.id ??
    (project.value?.localEnvironmentId ? 'release' : environmentProject.value ? 'editor' : 'ai')
  )
})
function projectLocation(view: ProjectView) {
  return { path: route.path, query: { ...route.query, view } }
}
const rangeDraft = ref<{ original: string; value: string }>()
const savedRange = computed(() => snapshot.value?.arcadiaRange ?? '')
const projectRange = computed({
  get: () => rangeDraft.value?.value ?? savedRange.value,
  set: (value: string) => {
    rangeDraft.value =
      value === savedRange.value ? undefined : { original: rangeDraft.value?.original ?? savedRange.value, value }
  },
})
const rangeConflict = computed(() => !!rangeDraft.value && rangeDraft.value.original !== savedRange.value)
const projectRangeError = computed(() => arcadiaRangeError(projectRange.value))

function mayDiscardRange() {
  return !rangeDraft.value || window.confirm('放弃未保存的兼容范围修改？')
}
async function editPackage(field: 'version' | 'dependency' | 'name', name?: string, remove = false) {
  const current = snapshot.value,
    id = project.value?.id
  if (!current || !id) return
  const options = { confirmButtonText: '保存', cancelButtonText: '取消' }
  try {
    if (field === 'dependency' && !name)
      name = (await ElMessageBox.prompt('npm 包名', '添加运行依赖', options)).value.trim()
    let value: string | null = null
    if (remove) await ElMessageBox.confirm(name, '移除运行依赖？', { ...options, confirmButtonText: '移除' })
    else if (field === 'name')
      value = (
        await ElMessageBox.prompt('npm 包名', '更改发行包名', { ...options, inputValue: current.name })
      ).value.trim()
    else
      value = (
        await ElMessageBox.prompt(field === 'version' ? 'npm 版本号' : '依赖版本范围', name || '更改包版本', {
          ...options,
          inputValue: field === 'version' ? current.version : current.dependencies?.[name!],
        })
      ).value.trim()
    await authorCall({ action: 'edit-package', id, field, name, value, expectedVersion: current.manifestVersion })
    await refresh()
    updateJobs(await action<AuthorJob[]>({ action: 'jobs' }))
  } catch (cause) {
    if (cause === 'cancel' || cause === 'close') return
    await refresh()
    throw cause
  }
}
async function saveProjectRange() {
  if (!rangeDraft.value || projectRangeError.value) return
  try {
    await action({ action: 'save-arcadia-range', range: projectRange.value.trim(), expectedRange: savedRange.value })
    rangeDraft.value = undefined
    await refresh()
    updateJobs(await action<AuthorJob[]>({ action: 'jobs' }))
    notice.value = '已保存兼容范围。'
  } catch (cause) {
    if (cause instanceof Error && 'code' in cause && cause.code === 'REVISION_CONFLICT') await refresh()
    throw cause
  }
}
const readOnly = computed(() => snapshot.value?.capabilities?.sourceEditing === false)
const libraryLimit = ref(60)
const skillCategory = ref('all')
watch([tab, search, skillCategory], () => {
  libraryLimit.value = 60
})
const locale = ref(localStorage.getItem('arcadia-author-locale') || 'zh-CN')
const editor = ref(localStorage.getItem('arcadia-author-editor') || 'code')
const jobs = ref<AuthorJob[]>([]),
  choices = ref<Record<string, string>>({}),
  reviewed = ref<Record<string, string>>({})
type ViewState = {
  kind: string
  id: string
  recordKind: string
  section: 'base' | 'references' | 'media'
  search: string
  category: string
  scroll: number
  limit: number
}
const history = ref<ViewState[]>([])
const categoryViews = new Map<string, ViewState>()
const objectList = ref<HTMLElement>()
function captureView(): ViewState {
  return {
    kind: tab.value,
    id: selectedId.value,
    recordKind: selectedKind.value,
    section: section.value,
    search: search.value,
    category: skillCategory.value,
    scroll: objectList.value?.scrollTop ?? 0,
    limit: libraryLimit.value,
  }
}
async function restoreView(view: ViewState) {
  lastFocused.value = view.id ? { kind: view.recordKind, id: view.id } : undefined
  selectedKind.value = view.recordKind
  tab.value = view.kind
  selectedId.value = view.id
  section.value = view.section
  search.value = view.search
  skillCategory.value = view.category
  await nextTick()
  libraryLimit.value = view.limit
  await nextTick()
  if (objectList.value) objectList.value.scrollTop = view.scroll
}
const selectedKind = ref('species')
const selectedAssetId = ref('')
const asset = shallowRef<{ file: string; preview?: MediaPreview }>(),
  assetLoading = ref(false)
const autoOpenPreview = ref('')
const runPanelOpen = ref(false)
const runActions = ref<HTMLDetailsElement>()
const jobTitles: Record<string, string> = {
  check: '检查',
  test: '场景测试',
  demo: '演示对战',
  preview: '画面试玩',
  pack: '打包',
  release: '发行检查',
}
const tabs: Record<string, string> = {
  ...contentTypes,
  assets: '资源',
  locales: '多语言',
  effects: '效果代码',
}
const visibleTabs = computed(() =>
  Object.fromEntries(Object.entries(tabs).filter(([key]) => !readOnly.value || key !== 'effects')),
)
let epoch = 0,
  mediaEpoch = 0,
  disposed = false,
  unsubscribe: (() => void) | undefined
let timer: ReturnType<typeof setInterval>,
  refreshTimer: ReturnType<typeof setTimeout>,
  mediaController: AbortController | undefined
let reviewedPayload = ''
const dirty = computed(() => pending.value.length > 0)
const hasUnsavedChanges = computed(() => dirty.value || !!rangeDraft.value || environmentDrafts.dirty())
const pendingFiles = computed(() => [
  ...new Set([...pending.value.map(draft => draft.file), ...(rangeDraft.value ? ['package.json'] : [])]),
])
const projectId = computed(() => snapshot.value?.project.projectId ?? '')
const keyFor = (kind: string, id: string) => recordKey({ kind, record: { id } })
const effectiveRecords = computed<SourceRecord[]>(() =>
  [
    ...(snapshot.value?.records ?? []),
    ...pending.value
      .filter(draft => draft.created)
      .map(draft => ({
        kind: draft.kind,
        file: draft.file,
        index: null,
        version: null,
        record: draft.value as ContentRow,
      })),
  ].map(row => ({
    ...row,
    record: (drafts[recordKey(row)]?.value ?? row.record) as ContentRow,
  })),
)
const selected = computed<SourceRecord | undefined>(() => {
  const found =
    snapshot.value?.records.filter(row => row.kind === selectedKind.value && row.record.id === selectedId.value) ?? []
  if (found.length === 1) return found[0]
  const draft = drafts[keyFor(selectedKind.value, selectedId.value)]
  return draft
    ? {
        kind: draft.kind,
        file: draft.file,
        index: draft.index,
        version: draft.version,
        record: (draft.created ? draft.value : draft.base) as ContentRow,
        sharedFields: draft.sharedFields,
      }
    : undefined
})
const currentDraft = computed(() => (selected.value ? drafts[recordKey(selected.value)] : undefined))
function openDraft(draft: AuthorDraft) {
  if (draft.kind === 'presentations' && object(draft.value.target)) {
    navigate(String(draft.value.target.kind), String(draft.value.target.id))
    section.value = 'media'
  } else if (draft.kind === 'resources') {
    tab.value = 'assets'
    search.value = draft.id
  } else navigate(draft.kind, draft.id)
  if (draft.language) locale.value = draft.language
}
const currentRecord = computed(() =>
  selected.value ? ((currentDraft.value?.value ?? selected.value.record) as ContentRow) : undefined,
)
const languages = computed(() => [
  ...new Set([
    locale.value,
    ...(snapshot.value?.localeSources ?? []).map(source => source.language),
    ...pending.value.flatMap(draft => (draft.language ? [draft.language] : [])),
  ]),
])
const defaultLanguage = computed(() =>
  snapshot.value?.localeSources.some(source => source.language === 'zh-CN')
    ? 'zh-CN'
    : (snapshot.value?.localeSources[0]?.language ?? 'zh-CN'),
)
function localized(row: SourceRecord, language: string): LocaleText {
  const pendingText = pending.value.find(
    draft =>
      draft.type === 'locale' && draft.kind === row.kind && draft.id === row.record.id && draft.language === language,
  )
  if (pendingText) return pendingText.value as LocaleText
  const source = textSource(snapshot.value?.localeSources ?? [], row, language)
  if (!source) return {}
  return (Object.hasOwn(source.entries, row.record.id) ? source.entries[row.record.id] : {}) ?? {}
}
function label(row: SourceRecord) {
  return (
    localized(row, locale.value).name ||
    localized(row, defaultLanguage.value).name ||
    String(row.record.name || row.record.id)
  )
}
const labels = computed(() =>
  Object.fromEntries(effectiveRecords.value.map(row => [`${row.kind}:${row.record.id}`, label(row)])),
)
const resultType = (row: SourceRecord) => (row.kind === 'resources' ? '资源' : contentTypes[objectType(row)])
const rows = computed(() => {
  const searching = !!search.value.trim()
  const results = effectiveRecords.value.filter(
    row =>
      (searching ? ['species', 'skills', 'marks', 'resources'] : ['species', 'skills', 'marks']).includes(row.kind) &&
      (searching || objectType(row) === tab.value) &&
      (searching ||
        tab.value !== 'skills' ||
        skillCategory.value === 'all' ||
        row.record.category === skillCategory.value) &&
      `${label(row)} ${row.record.id}`.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase()),
  )
  if (searching) {
    const order = [...Object.keys(contentTypes), 'resources']
    results.sort((a, b) => order.indexOf(objectType(a)) - order.indexOf(objectType(b)))
  }
  return results
})
const skillCounts = computed(() => {
  const counts: Record<string, number> = { all: 0 }
  for (const row of effectiveRecords.value) {
    if (row.kind !== 'skills') continue
    counts.all!++
    const category = String(row.record.category)
    counts[category] = (counts[category] ?? 0) + 1
  }
  return counts
})
const contentCounts = computed(() => {
  const counts: Record<string, number> = {}
  for (const row of effectiveRecords.value) {
    if (!['species', 'skills', 'marks'].includes(row.kind)) continue
    const type = objectType(row)
    counts[type] = (counts[type] ?? 0) + 1
  }
  return counts
})
const currentLocaleSource = computed(() => (selected.value ? localeSourceFor(selected.value, locale.value) : undefined))
function localeSourceFor(row: SourceRecord, language: string) {
  return localeFor(
    snapshot.value?.localeSources ?? [],
    row,
    language,
    snapshot.value?.files.map(file => file.file) ?? [],
  )
}
const localeRows = computed(() =>
  effectiveRecords.value.filter(
    row =>
      ['species', 'skills', 'marks'].includes(row.kind) &&
      (localeScope.value === null || localeScope.value.includes(recordKey(row))),
  ),
)
const recentRows = computed(() =>
  recent.value.flatMap(key => effectiveRecords.value.find(row => recordKey(row) === key) ?? []),
)
const currentLocaleDraft = computed(() =>
  pending.value.find(
    draft =>
      draft.type === 'locale' &&
      draft.kind === selectedKind.value &&
      draft.id === selectedId.value &&
      draft.language === locale.value,
  ),
)
const currentText = computed<LocaleText>(
  () =>
    (currentLocaleDraft.value?.value as LocaleText | undefined) ??
    (selected.value ? localized(selected.value, locale.value) : {}),
)
const fallbackText = computed(() =>
  selected.value && locale.value !== defaultLanguage.value ? localized(selected.value, defaultLanguage.value) : {},
)
const localeShared = computed(
  () =>
    currentLocaleDraft.value?.sharedFields ??
    sharedFieldsUnder(currentLocaleSource.value?.sharedFields ?? [], [selectedId.value]),
)
const marks = computed(() =>
  effectiveRecords.value
    .filter(row => row.kind === 'marks')
    .map(row => ({
      id: row.record.id,
      name: label(row),
      reference: `${snapshot.value?.project.namespace}:${row.record.id}`,
      tags: Array.isArray(row.record.tags)
        ? row.record.tags.filter((tag): tag is string => typeof tag === 'string')
        : [],
    })),
)
const catalogIndex = computed(() => createCatalogIndex(effectiveRecords.value, projectId.value))
const fileVersions = computed(() => new Map(snapshot.value?.files.map(file => [file.file, file.modified])))
function contentConsumers(row: SourceRecord) {
  return catalogIndex.value
    .consumers(row.kind, row.record.id)
    .filter(row => ['species', 'skills', 'marks'].includes(row.kind))
}
const usedBy = computed(() => (selected.value ? contentConsumers(selected.value) : []))
const impacts = computed(() =>
  Object.fromEntries(
    pending.value.map(draft => [draft.key, catalogIndex.value.consumers(draft.kind, draft.id).map(label)]),
  ),
)
function iconMedia(owner: SourceRecord) {
  const binding = catalogIndex.value.presentation(owner.kind, owner.record.id)
  const id = binding?.record.icon
  const resource = typeof id === 'string' ? catalogIndex.value.record('resources', id)?.record : undefined
  if (resource && typeof resource.source === 'string') {
    const media = projectMedia(project.value?.id, resource.source, resource, fileVersions.value.get(resource.source))
    if (media.kind === 'image') return media.source
  }
}
const resourceRows = computed(() => effectiveRecords.value.filter(row => row.kind === 'resources'))
const assets = computed(() =>
  resourceRows.value.map(row => ({
    id: row.record.id,
    source: String(row.record.source ?? ''),
    kind: String(row.record.kind ?? ''),
    name: String(row.record.name || row.record.id),
  })),
)
const visibleAssets = computed(() =>
  assets.value.filter(row =>
    `${row.name} ${row.id} ${row.source}`.toLocaleLowerCase().includes(search.value.toLocaleLowerCase()),
  ),
)
const assetRecord = computed(() => resourceRows.value.find(row => row.record.id === selectedAssetId.value))
const skinUsers = computed(
  () =>
    snapshot.value?.assets
      .find(asset => asset.id === selectedAssetId.value)
      ?.references.filter(ref => ref.kind === 'skins') ?? [],
)
const assetUsers = computed(() => {
  if (!assetRecord.value) return []
  const owners = catalogIndex.value.consumers('resources', assetRecord.value.record.id).flatMap(row => {
    const target = row.record.target
    if (row.kind !== 'presentations' || !object(target)) return []
    const owner = catalogIndex.value.record(String(target.kind), String(target.id))
    return owner ? [owner] : []
  })
  return [...new Set(owners)]
})
const currentMedia = computed<SourceRecord>(() => {
  const owner = selected.value
  const found = owner ? catalogIndex.value.presentation(owner.kind, owner.record.id) : undefined
  if (found) return found
  const id = `${owner?.kind}.${owner?.record.id}`
  return {
    kind: 'presentations',
    file: `data/presentations/${encodeURIComponent(id)}.yaml`,
    index: null,
    version: null,
    record: { id, target: { kind: owner?.kind ?? 'species', id: owner?.record.id ?? '' } },
  }
})
function editMedia(record: ContentRow) {
  const row = currentMedia.value
  if (row.version === null && !drafts[recordKey(row)]) store.createRecord({ ...row, record })
  else store.editRecord(row, record)
  if (snapshot.value) store.sync(snapshot.value)
}
function editAssetSource(location: string) {
  if (readOnly.value || !assetRecord.value) return
  const row = assetRecord.value
  store.editRecord(row, { ...row.record, source: location })
  void attempt(() => readAsset(location, row.record.id))
  notice.value = '资源位置已加入草稿；所有使用者继续使用原资源 ID。'
}
const files = computed(
  () => snapshot.value?.files.filter(row => row.file.startsWith('src/') || row.file.endsWith('.effect.ts')) ?? [],
)
const effectRows = computed(() =>
  (snapshot.value?.effectCatalog?.definitions ?? []).map(effect => ({
    ...effect,
    users: catalogIndex.value
      .consumers('behaviors', effect.id)
      .filter(row => row.kind === 'skills' || row.kind === 'marks'),
  })),
)
const testFiles = computed(() => snapshot.value?.files.filter(row => /^(test|tests)\//.test(row.file)) ?? [])
const running = computed(() => jobs.value.some(job => ['queued', 'running'].includes(job.state)))
async function useBuiltPack() {
  if (hasUnsavedChanges.value || !project.value) return
  await router.push({ path: '/environments', query: { target: 'local', projectId: project.value.id } })
}
const latestJob = computed(() => jobs.value[0])
const latestOutput = computed(() =>
  (latestJob.value?.output ?? '')
    .split('\n')
    .filter(line => !/^(?:# )?ARCADIA_RESULT=/.test(line))
    .join('\n')
    .trim(),
)
const latestPreview = computed(() => jobs.value.find(job => job.kind === 'preview'))
const activePreview = computed(() =>
  jobs.value.find(job => job.kind === 'preview' && job.state === 'succeeded' && job.result?.preview),
)
const previewStatus = computed(() => {
  if (hasUnsavedChanges.value) return '有未保存修改 · 保存后可试玩'
  if (latestPreview.value && ['queued', 'running'].includes(latestPreview.value.state))
    return '正在准备试玩，可继续编辑'
  if (latestPreview.value?.state === 'failed')
    return latestJob.value?.jobId === latestPreview.value.jobId
      ? '试玩准备失败 · 在底部输出中查看原因'
      : '上次试玩准备失败 · 可重新调试'
  if (activePreview.value?.stale) return '内容已更新 · 下次调试会使用最新内容'
  if (activePreview.value) return '调试窗口已就绪 · 可配置双方测试队伍'
  return '配置测试队伍，试玩已保存的内容'
})
let jobsLoaded = false
function updateJobs(result: AuthorJob[]) {
  // Ignore persisted failures on first load and failures from tasks no longer displayed.
  const latest = result[0]
  const previous = jobs.value.find(job => job.jobId === latest?.jobId)
  if (latest?.state === 'failed' && previous?.state !== 'failed' && (jobsLoaded || previous)) runPanelOpen.value = true
  jobsLoaded = true
  jobs.value = result
}
watch(jobs, async result => {
  if (disposed || !autoOpenPreview.value) return
  const job = result.find(row => row.jobId === autoOpenPreview.value)
  if (!job || ['queued', 'running'].includes(job.state)) return
  autoOpenPreview.value = ''
  if (job.state !== 'succeeded') return
  const id = project.value?.id
  try {
    await authorCall({ action: 'preview-open', id, jobId: job.jobId })
  } catch (cause) {
    if (!disposed && project.value?.id === id) error.value = String(cause)
  }
})
const validation = computed(() =>
  pending.value.flatMap(draft => {
    const issues: string[] = []
    if (draft.type === 'locale' && typeof draft.value.description === 'string') {
      const problem = descriptionProblem(draft.value.description, draft.language ?? 'zh-CN')
      if (problem)
        issues.push(`${labels.value[`${draft.kind}:${draft.id}`] || draft.id} · ${draft.language}：${problem}`)
    }
    return issues
  }),
)
const selectedSources = computed(() => [
  ...new Set(
    [
      currentDraft.value?.file ?? selected.value?.file,
      currentLocaleDraft.value?.file ?? currentLocaleSource.value?.file,
      currentMedia.value.version !== null || drafts[recordKey(currentMedia.value)]
        ? currentMedia.value.file
        : undefined,
    ].filter((file): file is string => !!file),
  ),
])

const lastFocused = ref<{ kind: string; id: string }>()
const contextError = ref('')
let contextTimer: ReturnType<typeof setTimeout>
let contextHeartbeat: ReturnType<typeof setInterval>
const workbenchContext = computed(() => {
  const focus = lastFocused.value
  const row = focus ? catalogIndex.value.record(focus.kind, focus.id) : undefined
  return {
    project: snapshot.value?.project,
    packageVersion: snapshot.value?.version,
    published: !!project.value?.published,
    readOnly: readOnly.value,
    view: {
      projectView: projectView.value,
      category: tab.value,
      section: section.value,
      screen: screen.value,
      search: search.value,
      skillCategory: skillCategory.value,
    },
    language: locale.value,
    localeScope: tab.value === 'locales' ? localeScope.value : undefined,
    creation:
      screen.value === 'create'
        ? {
            type: newType.value,
            id: newId.value,
            name: newName.value,
            relation: createRelation.value
              ? {
                  kind: createRelation.value.row.kind,
                  id: createRelation.value.row.record.id,
                  slot: createRelation.value.slot,
                }
              : null,
          }
        : undefined,
    focus: row
      ? {
          kind: row.kind,
          id: row.record.id,
          name: label(row),
          source: { file: row.file, version: row.version, index: row.index, sharedFields: row.sharedFields ?? [] },
          record: row.record,
          text: localized(row, locale.value),
          visible:
            tab.value === 'assets'
              ? row.kind === 'resources'
              : selected.value?.kind === row.kind && selectedId.value === row.record.id,
        }
      : null,
    drafts: pending.value.map(draft => ({
      kind: draft.kind,
      id: draft.id,
      type: draft.type,
      language: draft.language,
      file: draft.file,
      expectedVersion: draft.version,
      created: !!draft.created,
      base: draft.base,
      value: draft.value,
      conflict: isConflict(draft),
      latest: isConflict(draft) ? (draft.latest ?? null) : undefined,
    })),
  }
})
async function publishContext() {
  const id = project.value?.id
  if (disposed || !id || !snapshot.value) return
  try {
    await authorCall({ action: 'context', id, state: workbenchContext.value })
    if (!disposed && id === project.value?.id) contextError.value = ''
  } catch (cause) {
    if (!disposed && id === project.value?.id) contextError.value = String(cause)
  }
}
watch(
  () => JSON.stringify(workbenchContext.value),
  () => {
    clearTimeout(contextTimer)
    contextTimer = setTimeout(() => void publishContext(), 200)
  },
)

const dependencyCatalog = shallowRef<DependencyReferenceCatalog>()
watch(
  [
    () =>
      section.value === 'references' && selected.value?.kind === 'species' && screen.value === 'editor'
        ? project.value?.id
        : undefined,
    locale,
    () => snapshot.value?.files.find(file => file.file === 'package.json')?.modified,
    () => snapshot.value?.files.find(file => file.file === 'package-lock.json')?.modified,
  ],
  async ([id, language], _, onCleanup) => {
    dependencyCatalog.value = undefined
    if (!id) return
    let current = true
    onCleanup(() => {
      current = false
    })
    try {
      const result = await authorCall<DependencyReferenceCatalog>({
        action: 'dependency-references',
        id,
        locale: language,
      })
      if (current) dependencyCatalog.value = result
    } catch (cause) {
      if (current)
        dependencyCatalog.value = { items: [], diagnostics: [cause instanceof Error ? cause.message : String(cause)] }
    }
  },
)
async function action<T>(input: Record<string, unknown>) {
  return authorCall<T>({ id: project.value?.id, ...input })
}
async function attempt<T>(operation: () => Promise<T>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    return await operation()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    busy.value = false
  }
}
function captureConflict() {
  reviewed.value = Object.fromEntries(conflicts.value.map(draft => [draft.key, reviewToken(draft)]))
  choices.value = {}
}
async function refresh() {
  if (!project.value || disposed) return
  const id = project.value.id,
    request = ++epoch
  const next = await authorCall<AuthorSnapshot>({ action: 'snapshot', id })
  if (disposed || project.value?.id !== id || request !== epoch) return
  const oldAsset = snapshot.value?.assets.find(row => row.id === selectedAssetId.value)
  snapshot.value = next
  store.sync(next)
  if (screen.value === 'conflict' && conflicts.value.some(draft => reviewed.value[draft.key] !== reviewToken(draft))) {
    captureConflict()
    notice.value = '外部来源再次变化，请根据最新内容重新选择。'
  }
  if (asset.value && selectedAssetId.value) {
    const current = next.assets.find(row => row.id === selectedAssetId.value)
    const source = assetRecord.value?.record.source
    if (
      typeof source === 'string' &&
      (asset.value.file !== source || oldAsset?.modified !== current?.modified || oldAsset?.size !== current?.size)
    ) {
      try {
        await readAsset(source, selectedAssetId.value)
      } catch {
        error.value = '素材暂时无法读取；资源关联仍保留，可以修改素材位置重新定位。'
      }
    }
  }

  return next
}
async function chooseProjectFolder() {
  const row = await authorCall<SourceProject | null>({ action: 'open' })
  if (row) {
    projects.value = await authorCall({ action: 'list' })
    await openProject(row)
  }
}
function switchProject(event: Event) {
  const select = event.target as HTMLSelectElement
  const selectedId = select.value
  select.value = project.value?.id ?? ''
  if (!selectedId) return void attempt(chooseProjectFolder)
  const next = projects.value.find(row => row.id === selectedId)
  if (next) void attempt(() => openProject(next))
}
async function openProject(next: SourceProject) {
  if (dirty.value) throw new Error('请先保存或放弃草稿，再切换项目。')
  if (!mayDiscardRange()) return
  rangeDraft.value = undefined
  if (next.kind === 'environment' && route.name !== 'EnvironmentSource') {
    busy.value = false
    await router.replace(projectRoute(next, typeof route.query.view === 'string' ? route.query.view : 'editor'))
    return
  }
  const previous = project.value?.id
  epoch++
  mediaEpoch++
  mediaController?.abort()
  clearTimeout(contextTimer)
  lastFocused.value = undefined
  autoOpenPreview.value = ''
  runPanelOpen.value = false
  if (runActions.value) runActions.value.open = false
  commitMessage.value = ''
  project.value = next
  snapshot.value = undefined
  selectedId.value = ''
  asset.value = undefined
  selectedAssetId.value = ''
  assetLoading.value = false
  jobs.value = []
  jobsLoaded = false
  history.value = []
  recent.value = []
  localeScope.value = null
  screen.value = 'editor'
  store.activate(next.id, !!next.published || !!next.readOnly)
  if (previous && previous !== next.id) await authorCall({ action: 'close', id: previous })
  await refresh()
  categoryViews.clear()
  search.value = ''
  skillCategory.value = 'all'
  const lastTab = localStorage.getItem(`arcadia-author-tab:${next.id}`) || 'species'
  tab.value = Object.hasOwn(contentTypes, lastTab) ? lastTab : 'species'
  if (next.published || environmentProject.value) return
  localStorage.setItem('arcadia-author-project', next.id)
  if (route.params.projectId !== next.id)
    await router.replace({ name: 'AuthorWorkspace', params: { projectId: next.id } })
}
function switchTab(key: string) {
  if (key === tab.value && screen.value === 'editor') return
  if (Object.hasOwn(contentTypes, tab.value)) categoryViews.set(tab.value, captureView())
  notice.value = ''
  if (key === 'locales') localeScope.value = null
  if (key === 'assets')
    lastFocused.value = selectedAssetId.value ? { kind: 'resources', id: selectedAssetId.value } : undefined
  screen.value = 'editor'
  history.value = []
  error.value = ''
  const previous = categoryViews.get(key)
  if (previous) void restoreView(previous)
  else {
    tab.value = key
    selectedId.value = ''
    search.value = ''
    skillCategory.value = 'all'
  }
  if (project.value && !project.value.published && Object.hasOwn(contentTypes, key))
    localStorage.setItem(`arcadia-author-tab:${project.value.id}`, key)
}
function navigate(kind: string, id: string, fromList = false) {
  if (selected.value?.kind === kind && selectedId.value === id && screen.value === 'editor') return
  if (kind === 'presentations') {
    const target = effectiveRecords.value.find(row => row.kind === kind && row.record.id === id)?.record.target
    if (object(target)) {
      navigate(String(target.kind), String(target.id))
      section.value = 'media'
    }
    return
  }
  if (kind === 'resources') {
    const resource = assets.value.find(row => row.id === id)
    if (resource) void attempt(() => preview(resource.source, id))
    return
  }
  const matches = effectiveRecords.value.filter(row => row.kind === kind && row.record.id === id)
  const row = matches.length === 1 ? matches[0] : undefined
  if (kind === 'behaviors') {
    const effect = snapshot.value?.effectCatalog?.definitions.find(effect => effect.id === id)
    void attempt(() => external(row?.file ?? effect?.file, row ? undefined : effect?.line))
    return
  }
  if (!row || matches.length !== 1) {
    error.value = '未找到唯一的内容对象，请检查外部引用、重复 ID 或依赖。'
    return
  }
  history.value.push(captureView())
  recent.value = [recordKey(row), ...recent.value.filter(key => key !== recordKey(row))].slice(0, 6)
  if (Object.hasOwn(contentTypes, tab.value)) categoryViews.set(tab.value, captureView())
  if (!fromList) {
    search.value = ''
    if (row.kind === 'skills' && row.record.category !== skillCategory.value) skillCategory.value = 'all'
  }
  if (!fromList) tab.value = objectType(row)
  selectedKind.value = row.kind
  selectedId.value = id
  lastFocused.value = { kind: row.kind, id }
  section.value = 'base'
  screen.value = 'editor'
  error.value = ''
}
function returnToList() {
  selectedId.value = ''
  lastFocused.value = undefined
  history.value = []
}
function back() {
  const previous = history.value.pop()
  if (previous) void restoreView(previous)
  else returnToList()
  screen.value = 'editor'
}
function editRecord(record: ContentRow) {
  if (readOnly.value) return
  if (selected.value) {
    store.editRecord(selected.value, record)
    if (snapshot.value) store.sync(snapshot.value)
  }
}
function editText(text: LocaleText) {
  if (readOnly.value) return
  if (selected.value && currentLocaleSource.value) {
    store.editLocale(currentLocaleSource.value, selectedId.value, selectedKind.value, text)
    if (snapshot.value) store.sync(snapshot.value)
  }
}
function editRowText(row: SourceRecord, text: LocaleText) {
  if (readOnly.value) return
  const source = localeSourceFor(row, locale.value)
  if (!source) throw new Error('对应语言来源不唯一或无法读取，请先在外部修复')
  store.editLocale(source, row.record.id, row.kind, text)
  if (snapshot.value) store.sync(snapshot.value)
}
function languageFields(row: SourceRecord) {
  const draft = pending.value.find(
    draft =>
      draft.type === 'locale' &&
      draft.kind === row.kind &&
      draft.id === row.record.id &&
      draft.language === locale.value,
  )
  return (
    draft?.sharedFields ?? sharedFieldsUnder(localeSourceFor(row, locale.value)?.sharedFields ?? [], [row.record.id])
  )
}
function openLocales(keys: string[]) {
  history.value.push(captureView())
  localeScope.value = keys
  tab.value = 'locales'
  selectedId.value = ''
  screen.value = 'editor'
}
function suggestFile() {
  const kind = ['ability', 'emblem'].includes(newType.value) ? 'marks' : newType.value
  newFile.value = `data/${kind}/${newId.value}.yaml`
}
function beginCreate(type = 'skills', slot?: string, duplicate = false) {
  if (readOnly.value) return
  createRelation.value = slot && selected.value ? { row: selected.value, slot } : undefined
  copyFrom.value = duplicate && currentRecord.value ? clone(currentRecord.value) : undefined
  copyMediaFrom.value =
    duplicate && (currentMedia.value.version !== null || drafts[recordKey(currentMedia.value)])
      ? clone(currentMedia.value.record)
      : undefined
  newType.value = type
  newId.value = `content-${crypto.randomUUID().slice(0, 8)}`
  newName.value = duplicate && selected.value ? label(selected.value) + ' · 副本' : ''
  suggestFile()
  screen.value = 'create'
}
function createObject() {
  if (!snapshot.value || !newName.value.trim() || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(newId.value))
    throw new Error('请填写名称，并使用字母、数字、连字符或下划线作为标识')
  const kind = ['ability', 'emblem'].includes(newType.value) ? 'marks' : newType.value
  if (
    !newFile.value.startsWith(`data/${kind}/`) ||
    !/\.(json|ya?ml)$/.test(newFile.value) ||
    newFile.value.split('/').some(part => !part || ['.', '..'].includes(part)) ||
    /[\\:\0]/.test(newFile.value)
  )
    throw new Error('请选择此类型数据目录内的新 JSON 或 YAML 文件')
  if (
    effectiveRecords.value.some(row => row.kind === kind && row.record.id === newId.value) ||
    snapshot.value.files.some(row => row.file === newFile.value) ||
    pending.value.some(draft => draft.file === newFile.value)
  )
    throw new Error('标识或新建位置已被占用，请换一个位置')
  const row: SourceRecord = {
    kind,
    file: newFile.value,
    index: null,
    version: null,
    record: copyFrom.value ? { ...clone(copyFrom.value), id: newId.value } : initialRecord(newType.value, newId.value),
  }
  const source = localeSourceFor(row, locale.value)
  if (!source) throw new Error('名称语言来源存在问题，请先在外部修复')
  const relation = createRelation.value
  if (
    relation &&
    sharedAt(drafts[recordKey(relation.row)]?.sharedFields ?? relation.row.sharedFields ?? [], [relation.slot])
  )
    throw new Error('关联字段来自共享 YAML，请在外部修改')
  if (copyMediaFrom.value) {
    const file = `data/presentations/${encodeURIComponent(`${kind}.${row.record.id}`)}.yaml`
    if (snapshot.value.files.some(row => row.file === file) || pending.value.some(draft => draft.file === file))
      throw new Error('副本的表现文件位置已被占用，请使用其他对象标识')
  }
  store.createRecord(row)
  if (copyMediaFrom.value) {
    const id = `${kind}.${row.record.id}`
    store.createRecord({
      kind: 'presentations',
      file: `data/presentations/${encodeURIComponent(id)}.yaml`,
      index: null,
      version: null,
      record: { ...clone(copyMediaFrom.value), id, target: { kind, id: row.record.id } },
    })
  }
  store.editLocale(source, row.record.id, kind, { name: newName.value.trim() })
  if (relation) {
    const record = clone((drafts[recordKey(relation.row)]?.value ?? relation.row.record) as ContentRow)
    const refValue = {
      $ref: { projectId: projectId.value, kind: kind === 'skills' ? 'skill' : 'mark', id: row.record.id },
    }
    const values: Json[] = Array.isArray(record[relation.slot]) ? (record[relation.slot] as Json[]) : []
    record[relation.slot] = [
      ...values,
      relation.slot === 'learnable_skills' ? { skill_id: refValue, level: 1, hidden: false } : refValue,
    ]
    store.editRecord(relation.row, record)
  }
  store.sync(snapshot.value)
  navigate(kind, row.record.id)
  notice.value = '已创建草稿；名称、关联和内容定义会一起进入保存核对。'
}
async function importAsset() {
  const result = await action<{ file: string; name: string } | null>({ action: 'import-asset' })
  if (result) {
    await refresh()
    tab.value = 'assets'
    selectedId.value = ''
    let id = result.file
      .split('/')
      .at(-1)!
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '-')
    if (!/^[a-zA-Z0-9]/.test(id)) id = 'media-' + id
    const base = id
    let suffix = 2
    while (assets.value.some(row => row.id === id)) id = `${base}-${suffix++}`
    store.createRecord({
      kind: 'resources',
      file: `data/resources/${id}.yaml`,
      index: null,
      version: null,
      record: {
        id,
        name: result.name,
        kind: mediaKindForResource({ source: result.file }) ?? 'image',
        source: result.file,
      },
    })
    await readAsset(result.file)
    notice.value = '素材已导入，资源定义已加入草稿，可继续关联后一起保存。'
  }
}
async function review() {
  await refresh()
  if (!dirty.value) return
  if (conflicts.value.length) {
    captureConflict()
    screen.value = 'conflict'
  } else {
    reviewedPayload = JSON.stringify(store.payload())
    screen.value = 'save'
  }
}
async function save() {
  if (!dirty.value) return
  await refresh()
  if (conflicts.value.length) {
    captureConflict()
    screen.value = 'conflict'
    throw new Error('来源已变化，请先核对。')
  }
  if (validation.value.length) throw new Error('请先修正名称与描述中的格式问题。')
  if (reviewedPayload !== JSON.stringify(store.payload())) throw new Error('草稿已经变化，请重新查看保存内容。')
  try {
    const result = await action<{
      results: { file: string; saved: boolean; diagnostic?: { message: string } }[]
      complete: boolean
    }>({ action: 'save-changes', changes: store.payload() })
    const saved = result.results.filter(row => row.saved).map(row => row.file)
    store.clear(saved)
    await refresh()
    screen.value = 'editor'
    notice.value = result.complete
      ? `已保存 ${saved.length} 个源文件。`
      : `已保存 ${saved.length} 个源文件，其余修改仍保留在草稿中。`
    if (!result.complete)
      error.value = result.results.find(row => !row.saved)?.diagnostic?.message ?? '保存未全部完成，请核对剩余修改。'
  } catch (cause) {
    await refresh()
    if (conflicts.value.length) {
      captureConflict()
      screen.value = 'conflict'
    }
    throw cause
  }
}
async function reconcile() {
  await refresh()
  store.reconcile(choices.value, reviewed.value)
  screen.value = 'editor'
  notice.value = '已按选择更新草稿，尚未写入文件。请再次查看并保存。'
}
async function discard() {
  store.clear()
  await refresh()
  screen.value = 'editor'
  notice.value = '已放弃草稿并读取当前源文件。'
}
async function external(file?: string, line?: number, column?: number) {
  if (readOnly.value) return action({ action: 'show', file })
  if (file && pending.value.some(draft => draft.file === file && draft.version === null))
    throw new Error('此来源尚未创建，请先查看并保存草稿，再用外部编辑器打开。')
  localStorage.setItem('arcadia-author-editor', editor.value)
  await action({ action: 'editor', file, editor: editor.value, line, column })
}
async function start(kind: string) {
  if (hasUnsavedChanges.value) throw new Error('请先保存修改，运行任务读取的是磁盘内容。')
  if (runActions.value) runActions.value.open = false
  if (kind !== 'preview' && projectView.value !== 'release') runPanelOpen.value = true
  const job = await action<AuthorJob>({ action: 'start', kind })
  if (job.state === 'failed') runPanelOpen.value = true
  jobs.value = [job, ...jobs.value.filter(row => row.jobId !== job.jobId)]
  return job
}
async function playPreview() {
  if (hasUnsavedChanges.value) throw new Error('请先保存修改，再开始调试。')
  // Recheck disk state on click; the periodic UI refresh may still show the previous revision.
  const currentJobs = await action<AuthorJob[]>({ action: 'jobs' })
  updateJobs(currentJobs)
  const current = currentJobs.find(
    job => job.kind === 'preview' && job.state === 'succeeded' && !job.stale && job.result?.preview,
  )
  if (current) {
    const result = await action<{ opened: boolean } | undefined>({
      action: 'preview-open',
      jobId: current.jobId,
      requireCurrent: true,
    })
    if (result?.opened !== false) return
  }
  const job = await start('preview')
  autoOpenPreview.value = job.jobId
}
function animationPreview(kind: 'unity' | 'swf', source: ReturnType<typeof projectMedia>['source']): MediaPreview {
  const id = selectedAssetId.value
  const candidates = [currentMedia.value, ...catalogIndex.value.consumers('resources', id)]
  for (const row of candidates) {
    const binding = PresentationBindingSchema.safeParse(row.record).data
    const model = binding?.battle
    if (!model || model.source !== id || model.renderer === 'image') continue
    const material = resourceRows.value.find(item => item.record.id === model.materials)?.record
    if (model.materials && typeof material?.source !== 'string') throw Error('预览需要本地材质资源')
    const materials =
      typeof material?.source === 'string'
        ? projectMedia(project.value?.id, material.source, material, fileVersions.value.get(material.source)).source
        : undefined
    return { kind: 'animation', model: { renderer: model.renderer, source, materials }, actions: binding?.actions }
  }
  return { kind: 'animation', model: { renderer: kind === 'unity' ? 'unity-mesh' : 'seer2-swf', source } }
}
async function readAsset(file: string, resourceId?: string) {
  selectedAssetId.value = resourceId ?? assets.value.find(row => row.source === file)?.id ?? ''
  if (tab.value === 'assets')
    lastFocused.value = selectedAssetId.value ? { kind: 'resources', id: selectedAssetId.value } : undefined
  const id = project.value?.id,
    request = ++mediaEpoch
  mediaController?.abort()
  mediaController = new AbortController()
  assetLoading.value = true
  asset.value = { file }
  try {
    const record = assetRecord.value?.record
    const { kind, source } = projectMedia(
      id,
      file,
      record?.source === file ? record : undefined,
      fileVersions.value.get(file),
    )
    if (!kind) return
    const signal = mediaController.signal
    const preview: MediaPreview =
      kind === 'swf' || kind === 'unity'
        ? animationPreview(kind, source)
        : { kind, blob: await loadMedia(kind, source, signal) }
    if (!disposed && request === mediaEpoch && project.value?.id === id) asset.value = { file, preview }
  } catch (cause) {
    if (!disposed && request === mediaEpoch && project.value?.id === id) throw cause
  } finally {
    if (request === mediaEpoch) assetLoading.value = false
  }
}
async function preview(file: string, resourceId?: string) {
  if (Object.hasOwn(contentTypes, tab.value)) history.value.push(captureView())
  tab.value = 'assets'
  screen.value = 'editor'
  search.value = ''
  await readAsset(file, resourceId)
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (environmentDrafts.dirty() || rangeDraft.value || (dirty.value && localStorageUnavailable.value)) {
    event.preventDefault()
    event.returnValue = ''
  }
}
watch(locale, value => localStorage.setItem('arcadia-author-locale', value))
watch(pendingFiles, (next, previous) => {
  const id = project.value?.id
  if (!id) return
  for (const file of new Set([...next, ...(previous ?? [])]))
    void authorCall({ action: 'dirty', id, file, dirty: next.includes(file) }).catch(cause => {
      error.value = String(cause)
    })
})
const allowEnvironmentLeave = () => !environmentDrafts.dirty() || discardEnvironmentChanges()
onBeforeRouteUpdate(
  (to, from) => (to.path === from.path && to.query.view === from.query.view) || allowEnvironmentLeave(),
)
onBeforeRouteLeave(() => !busy.value && mayDiscardRange() && allowEnvironmentLeave())
onMounted(async () => {
  window.addEventListener('beforeunload', beforeUnload)
  contextHeartbeat = setInterval(() => void publishContext(), 30000)
  unsubscribe = window.arcadiaDesktop?.onAuthorChanged?.(event => {
    if (event.id !== project.value?.id) return
    clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => {
      void refresh().catch(cause => {
        error.value = String(cause)
      })
    }, 200)
  })
  timer = setInterval(() => {
    const id = project.value?.id
    if (id)
      void authorCall<AuthorJob[]>({ action: 'jobs', id })
        .then(result => {
          if (!disposed && project.value?.id === id) updateJobs(result)
        })
        .catch(cause => {
          error.value = String(cause)
        })
  }, 1000)
  await attempt(async () => {
    projects.value = await authorCall({ action: 'list' })
    const last = packProjects.value.find(row => row.id === localStorage.getItem('arcadia-author-project'))
    const id = route.params.projectId
    const requested =
      typeof id === 'string' && id
        ? (projects.value.find(row => row.id === id) ??
          (await authorCall<SourceProject>({ action: 'browse-package', packageId: id })))
        : undefined
    if (route.name === 'EnvironmentSource' && requested?.kind !== 'environment') throw new Error('找不到环境源码')
    if (disposed) return
    if (requested || last) await openProject((requested || last)!)
  })
})
onBeforeUnmount(() => {
  disposed = true
  epoch++
  mediaEpoch++
  mediaController?.abort()
  unsubscribe?.()
  clearInterval(timer)
  clearInterval(contextHeartbeat)
  clearTimeout(contextTimer)
  clearTimeout(refreshTimer)
  window.removeEventListener('beforeunload', beforeUnload)
  if (project.value) void action({ action: 'close' }).catch(() => {})
})
</script>

<template>
  <main class="author-page">
    <header class="app-header">
      <div class="brand">
        <router-link
          v-if="environmentProject"
          :to="{ path: '/environments', query: { environmentId: project?.localEnvironmentId } }"
          >环境</router-link
        >
        <router-link v-else-if="project?.published" to="/packages">本地包库</router-link>
        <router-link v-else to="/creation">创作</router-link>
        <span v-if="project" aria-hidden="true">/</span>
        <strong v-if="environmentProject || project?.published">{{ project?.name }}</strong>
        <select
          v-else-if="project"
          class="project-switch"
          aria-label="切换项目"
          :value="project.id"
          :disabled="busy || dirty"
          @change="switchProject"
        >
          <option v-for="row in packProjects" :key="row.id" :value="row.id">{{ row.name }}</option>
          <option value="">打开项目文件夹…</option>
        </select>
        <span v-if="readOnly" class="badge">只读</span>
        <small v-if="project?.published">已安装 {{ snapshot?.version }}</small>
      </div>
      <label v-if="project && !environmentProject && projectView === 'editor'"
        >内容语言<select v-model="locale" :disabled="busy">
          <option v-for="language in languages" :key="language">{{ language }}</option>
        </select></label
      >
      <div v-if="project && snapshot">
        <button class="external-tools-trigger" popovertarget="author-external-tools">
          外部工具 <ChevronDownIcon aria-hidden="true" />
        </button>
        <div id="author-external-tools" class="external-tools-menu" popover="auto" role="group" aria-label="外部工具">
          <label v-if="!readOnly"
            >外部编辑器<select v-model="editor">
              <option value="code">VS Code</option>
              <option value="codium">VSCodium</option>
              <option value="cursor">Cursor</option>
              <option value="zed">Zed</option>
            </select></label
          ><button
            v-if="!readOnly"
            popovertarget="author-external-tools"
            popovertargetaction="hide"
            :disabled="busy"
            @click="attempt(() => external())"
          >
            打开编辑器</button
          ><button
            popovertarget="author-external-tools"
            popovertargetaction="hide"
            :disabled="busy"
            @click="attempt(() => action({ action: 'show' }))"
          >
            显示项目文件夹</button
          ><button
            v-if="!readOnly"
            popovertarget="author-external-tools"
            popovertargetaction="hide"
            :disabled="busy"
            @click="
              attempt(async () => {
                await action({ action: 'sdk' })
                notice = '已连接本机开发 SDK。'
              })
            "
          >
            连接本机 SDK
          </button>
          <button
            v-if="!readOnly"
            popovertarget="author-external-tools"
            popovertargetaction="hide"
            :disabled="busy"
            @click="attempt(() => external('skills/arcadia-content-authoring/SKILL.md'))"
          >
            打开项目 Skill ↗
          </button>
        </div>
      </div>
      <div v-if="dirty && projectView === 'editor'" class="tools save-actions">
        <button v-if="dirty" :disabled="busy" @click="screen = 'discard'">放弃修改</button
        ><button
          v-if="conflicts.length"
          :disabled="busy"
          @click="
            attempt(async () => {
              await refresh()
              captureConflict()
              screen = 'conflict'
            })
          "
        >
          核对外部变化</button
        ><button class="primary" :disabled="busy || !dirty" @click="attempt(review)">
          查看并保存{{ dirty ? `（${pending.length}）` : '' }}
        </button>
      </div>
    </header>
    <div v-if="project && snapshot" class="play-toolbar">
      <nav class="project-views" aria-label="项目视图">
        <RouterLink
          v-if="project.localEnvironmentId"
          :to="{ path: '/environments', query: { environmentId: project.localEnvironmentId, edit: '1' } }"
        >
          <PencilSquareIcon aria-hidden="true" />编辑环境
        </RouterLink>
        <RouterLink
          v-for="view in visibleProjectViews"
          :key="view.id"
          :to="projectLocation(view.id)"
          :aria-current="projectView === view.id ? 'page' : undefined"
        >
          <component :is="view.icon" aria-hidden="true" />{{
            environmentProject && view.id === 'editor' ? '编辑环境' : view.label
          }}
        </RouterLink>
      </nav>
      <template v-if="!readOnly && (projectView === 'editor' || environmentProject)">
        <p role="status">{{ previewStatus }}</p>
        <details ref="runActions" class="run-actions">
          <summary>更多操作</summary>
          <div class="run-actions-menu">
            <button :disabled="busy || running || hasUnsavedChanges" @click="attempt(() => start('check'))">
              {{ environmentProject ? '检查环境' : '检查内容与类型' }}
            </button>
            <button
              v-if="!environmentProject || testFiles.length"
              :disabled="busy || running || hasUnsavedChanges"
              @click="attempt(() => start('test'))"
            >
              运行场景测试
            </button>
            <button :disabled="busy || running || hasUnsavedChanges" @click="attempt(() => start('demo'))">
              无界面演示对战
            </button>
            <button :disabled="busy || running || hasUnsavedChanges" @click="attempt(() => start('release'))">
              检查并生成发行包
            </button>
            <small>任务使用已保存的内容</small>
          </div>
        </details>
        <button class="primary" :disabled="busy || running || hasUnsavedChanges" @click="attempt(playPreview)">
          {{
            running && latestPreview && ['queued', 'running'].includes(latestPreview.state) ? '正在准备…' : '调试试玩'
          }}
        </button>
      </template>
    </div>
    <section v-if="!project && route.name !== 'EnvironmentSource'" class="project-picker">
      <h1>打开创作项目</h1>
      <div class="tools">
        <label
          >项目<select
            value=""
            :disabled="busy || dirty"
            @change="
              attempt(async () => {
                const row = packProjects.find(row => row.id === ($event.target as HTMLSelectElement).value)
                if (row) await openProject(row)
              })
            "
          >
            <option value="">选择项目</option>
            <option v-for="row in packProjects" :key="row.id" :value="row.id">{{ row.name }}</option>
          </select></label
        ><button :disabled="busy || dirty" @click="attempt(chooseProjectFolder)">打开项目</button
        ><label>新项目名称<ElInput v-model="name" placeholder="给内容包起个名字" /></label
        ><label
          >新包兼容范围<ElInput v-model="arcadiaRange" aria-label="新包兼容范围" maxlength="256" /><span
            v-if="rangeError"
            role="alert"
            >{{ rangeError }}</span
          ></label
        >
        <button
          :disabled="busy || dirty || !name.trim() || !!rangeError"
          @click="
            attempt(async () => {
              const row = await authorCall<SourceProject>({ action: 'create', name, arcadiaRange: arcadiaRange.trim() })
              projects = await authorCall({ action: 'list' })
              await openProject(row)
              name = ''
              arcadiaRange = defaultRange
            })
          "
        >
          从模板创建项目
        </button>
      </div>
    </section>
    <p v-if="error" class="banner error" role="alert">{{ error }}</p>
    <div v-if="notice" class="banner notice" role="status">
      <span>{{ notice }}</span><button aria-label="关闭提示" @click="notice = ''">×</button>
    </div>
    <section v-if="projectView === 'settings' && project && snapshot" class="settings-view" aria-label="项目设置">
      <section class="settings-group">
        <h1>项目设置</h1>
        <div class="tools">
          <strong>{{ snapshot.name }}@{{ snapshot.version }}</strong>
          <button
            v-if="environmentProject && !readOnly"
            :disabled="busy || !!rangeDraft"
            @click="attempt(() => editPackage('name'))"
          >
            更改发行包名
          </button>
          <button v-if="!readOnly" :disabled="busy || !!rangeDraft" @click="attempt(() => editPackage('version'))">
            更改包版本
          </button>
        </div>
        <dl class="project-metadata">
          <dt>{{ environmentProject ? '环境 ID' : '项目 ID' }}</dt>
          <dd>{{ snapshot.project.id ?? snapshot.project.projectId }}</dd>
          <template v-if="!environmentProject">
            <dt>命名空间</dt>
            <dd>{{ snapshot.project.namespace }}</dd>
            <dt>SDK API</dt>
            <dd>{{ snapshot.project.sdkApi ?? '未声明' }}</dd>
          </template>
          <dt>项目文件夹</dt>
          <dd>{{ project.directory }}</dd>
        </dl>
      </section>
      <AuthorCoverEditor
        v-if="!readOnly && !project.readOnly && !project.published"
        :key="project.id"
        class="settings-group"
        :project="project.id"
        :disabled="busy || running"
      />
      <section v-if="!environmentProject" class="settings-group">
        <div class="tools">
          <h3>运行依赖</h3>
          <button v-if="!readOnly" :disabled="busy || !!rangeDraft" @click="attempt(() => editPackage('dependency'))">
            添加依赖
          </button>
        </div>
        <div v-for="(range, dependency) in snapshot.dependencies" :key="dependency" class="tools">
          <code>{{ dependency }} {{ range }}</code>
          <template v-if="!readOnly">
            <button :disabled="busy || !!rangeDraft" @click="attempt(() => editPackage('dependency', dependency))">
              调整版本
            </button>
            <button
              :disabled="busy || !!rangeDraft"
              @click="attempt(() => editPackage('dependency', dependency, true))"
            >
              移除依赖
            </button>
          </template>
        </div>
      </section>
      <form class="settings-group tools" @submit.prevent="attempt(saveProjectRange)">
        <label
          >Arcadia 兼容范围<ElInput
            v-model="projectRange"
            aria-label="Arcadia 兼容范围"
            :readonly="readOnly"
            :disabled="busy"
            maxlength="256"
            placeholder="未声明"
        /></label>
        <span v-if="projectRangeError" role="alert">{{ projectRangeError }}</span>
        <span v-if="rangeConflict" role="alert">文件中的范围已变为 {{ savedRange || '未声明' }}。</span>
        <button v-if="!readOnly" type="submit" :disabled="busy || !rangeDraft || !!projectRangeError">
          {{ rangeConflict ? '覆盖并保存范围' : '保存兼容范围' }}
        </button>
        <button v-if="rangeDraft" type="button" :disabled="busy" @click="rangeDraft = undefined">取消修改</button>
      </form>
      <section class="settings-group">
        <h3>{{ environmentProject ? '环境项目' : '内容包' }}</h3>
        <div class="tools">
          <button :disabled="busy || hasUnsavedChanges" @click="attempt(() => action({ action: 'export' }))">
            {{ project.published ? '导出包目录' : '导出源项目' }}</button><button
            v-if="!readOnly"
            :disabled="busy || running || hasUnsavedChanges"
            @click="attempt(() => start('pack'))"
          >
            {{ environmentProject ? '构建环境包' : '构建内容包' }}</button
          ><button
            v-if="!readOnly && !environmentProject"
            :disabled="busy || running || hasUnsavedChanges"
            @click="useBuiltPack"
          >
            用于环境
          </button>
        </div>
      </section>
    </section>
    <AuthorConnectionPage
      v-else-if="project && snapshot && projectView === 'ai'"
      :key="project.id"
      class="settings-view"
      :project="project"
      :read-only="readOnly"
      :context-error="contextError"
      :environment-project="environmentProject"
    />
    <AuthorGitWorkspace
      v-else-if="project && snapshot && (projectView === 'git' || projectView === 'release')"
      :key="project.id"
      :project="project.id"
      :project-name="project.name"
      v-model:message="commitMessage"
      :release-open="projectView === 'release'"
      :dirty="hasUnsavedChanges"
      :running="running || busy"
      :version="snapshot?.version"
      :environment-package="environmentProject ? snapshot.name : undefined"
      :license="snapshot.license"
      :has-lock="snapshot.files.some(file => file.file === 'package-lock.json')"
      :pack="jobs.find(job => job.kind === 'release')"
      @git="router.push(projectLocation('git'))"
      @release="attempt(() => start('release'))"
      @version="attempt(() => editPackage('version'))"
      @rename="attempt(() => editPackage('name'))"
    />
    <EnvironmentSourceEditor
      v-else-if="project && environmentProject && projectView === 'editor'"
      :id="project.id"
      :read-only="readOnly"
      @saved="attempt(refresh)"
    />
    <div v-else-if="project && projectView === 'editor'" class="workspace">
      <aside class="sidebar">
        <small>{{ project.name }}</small>
        <nav aria-label="内容分类">
          <button
            v-for="(title, key) in visibleTabs"
            :key="key"
            :aria-pressed="tab === key && screen === 'editor'"
            @click="switchTab(key)"
          >
            {{ title }}<span v-if="Object.hasOwn(contentTypes, key)">{{ contentCounts[key] ?? 0 }}</span>
          </button>
        </nav>
        <details v-if="dirty" open class="draft-list">
          <summary>未保存草稿 · {{ pending.length }}</summary>
          <button v-for="draft in pending" :key="draft.key" @click="openDraft(draft)">
            {{ labels[`${draft.kind}:${draft.id}`] || draft.id
            }}<small
              >{{ draft.type === 'locale' ? draft.language : '内容定义'
              }}{{ isConflict(draft) ? ' · 来源已变化' : '' }}</small
            >
          </button>
        </details>
      </aside>
      <section class="workspace-content" :aria-busy="busy">
        <nav v-if="recentRows.length && screen === 'editor'" class="recent-objects" aria-label="最近打开">
          <small>最近打开</small
          ><button v-for="row in recentRows" :key="recordKey(row)" @click="navigate(row.kind, row.record.id)">
            {{ label(row) }}
          </button>
        </nav>
        <template v-if="screen === 'save'"
          ><header class="page-heading">
            <div>
              <h1>确认保存</h1>
            </div>
            <button @click="screen = 'editor'">返回继续编辑</button>
          </header>
          <ChangeReview
            :drafts="pending"
            mode="save"
            :project-id="projectId"
            :labels="labels"
            :impacts="impacts"
            :choices="{}"
            @external="file => attempt(() => external(file))"
          />
          <p v-for="message in validation" :key="message" class="error" role="alert">{{ message }}</p>
          <footer class="review-actions">
            <small>{{ pendingFiles.length }} 个源文件将分别保存；若中途失败，已保存结果会明确列出，其余草稿保留。</small
            ><button
              class="primary"
              :disabled="busy || !dirty || !!validation.length || !!conflicts.length"
              @click="attempt(save)"
            >
              确认保存
            </button>
          </footer></template
        >
        <template v-else-if="screen === 'conflict'"
          ><header class="page-heading">
            <div>
              <h1>核对外部变化</h1>
              <p>核对后仍需保存。</p>
            </div>
            <button @click="screen = 'editor'">稍后处理，保留草稿</button>
          </header>
          <ChangeReview
            :drafts="conflicts"
            mode="conflict"
            :project-id="projectId"
            :labels="labels"
            :impacts="impacts"
            :choices="choices"
            @choose="(key, value) => (choices[key] = value)"
            @external="file => attempt(() => external(file))"
          />
          <p v-if="!conflicts.length" class="hint">当前没有需要核对的外部变化。</p>
          <footer class="review-actions">
            <small>未在草稿中修改的字段采用外部最新值。</small
            ><button
              class="primary"
              :disabled="busy || !conflicts.length || conflicts.some(draft => !draft.latest)"
              @click="attempt(reconcile)"
            >
              按选择更新草稿
            </button>
          </footer></template
        >
        <template v-else-if="screen === 'discard'"
          ><header class="page-heading">
            <div>
              <h1>放弃这些修改？</h1>
              <p>将丢弃当前项目的 {{ pending.length }} 项内容草稿，重新读取磁盘内容。</p>
            </div>
          </header>
          <ul>
            <li v-for="draft in pending" :key="draft.key">
              {{ labels[`${draft.kind}:${draft.id}`] || draft.id }} · {{ draft.language || '内容定义' }}
            </li>
          </ul>
          <div class="tools">
            <button @click="screen = 'editor'">继续编辑</button
            ><button :disabled="busy" @click="attempt(discard)">确认放弃修改</button>
          </div></template
        >
        <template v-else-if="screen === 'create'">
          <header class="page-heading">
            <div>
              <h1>{{ copyFrom ? '创建独立副本' : '新建内容' }}</h1>
              <p>
                {{
                  createRelation ? '创建后关联到当前对象，全部修改先保留为草稿。' : '独立创建内容，关联可以稍后再加。'
                }}
              </p>
            </div>
            <button @click="screen = 'editor'">取消</button>
          </header>
          <form class="create-object" @submit.prevent="attempt(async () => createObject())">
            <label
              >内容类型<select
                aria-label="内容类型"
                v-model="newType"
                :disabled="!!createRelation || !!copyFrom"
                @change="suggestFile"
              >
                <option v-for="(title, key) in contentTypes" :key="key" :value="key">
                  {{ title }}
                </option>
              </select></label
            >
            <label>显示名称<ElInput v-model="newName" required /></label>
            <details>
              <summary>对象标识与保存位置</summary>
              <label>稳定标识<ElInput v-model="newId" @input="suggestFile" required /></label
              ><label>新文件位置<ElInput v-model="newFile" required /></label
              ><small>在对应数据目录内自由安排新文件；已有文件的合并与整理可在外部完成。</small>
            </details>
            <button class="primary" :disabled="busy" type="submit">创建草稿</button>
          </form>
        </template>
        <template v-else-if="tab === 'locales'">
          <header class="page-heading">
            <div>
              <h1>名称与描述</h1>
              <p>{{ localeScope ? `所选 ${localeRows.length} 项内容` : '整个内容包' }} · {{ locale }}</p>
            </div>
            <div class="tools">
              <button v-if="localeScope" @click="localeScope = null">显示整个内容包</button>
            </div>
          </header>
          <form
            v-if="!readOnly"
            class="tools"
            @submit.prevent="/^[A-Za-z][A-Za-z0-9-]*$/.test(languageInput) && (locale = languageInput)"
          >
            <label
              >添加编辑语言<ElInput
                v-model="languageInput"
                placeholder="例如 en"
                pattern="[A-Za-z][A-Za-z0-9-]*"
                required /></label
            ><button type="submit">切换语言</button>
          </form>
          <article v-for="row in localeRows.slice(0, libraryLimit)" :key="recordKey(row)" class="locale-object">
            <header class="page-heading">
              <h2>{{ label(row) }}</h2>
              <button @click="navigate(row.kind, row.record.id)">打开对象</button>
            </header>
            <LocaleFields
              :read-only="readOnly || busy"
              :text="localized(row, locale)"
              :fallback="locale !== defaultLanguage ? localized(row, defaultLanguage) : {}"
              :record="row.record"
              :language="locale"
              :shared-fields="languageFields(row)"
              :available="!!localeSourceFor(row, locale)"
              :marks="marks"
              @change="text => editRowText(row, text)"
              @navigate="navigate"
              @external="
                () =>
                  attempt(() =>
                    external(localeSourceFor(row, locale)?.version ? localeSourceFor(row, locale)?.file : undefined),
                  )
              "
            />
          </article>
          <button v-if="localeRows.length > libraryLimit" @click="libraryLimit += 60">显示更多</button>
          <p v-if="!localeRows.length" class="hint">没有选择可编辑文本的对象。</p>
        </template>
        <div
          v-else-if="Object.hasOwn(contentTypes, tab)"
          class="object-workspace"
          :class="{ 'has-selection': !!selected }"
        >
          <section class="object-browser" aria-label="对象列表">
            <header class="page-heading">
              <div>
                <h1>{{ search.trim() ? '搜索结果' : tabs[tab] }}</h1>
              </div>
              <ElInput clearable v-model="search" type="search" aria-label="搜索内容" placeholder="搜索包内名称或 ID" />
              <button v-if="!readOnly" class="primary" @click="beginCreate(tab)">新建内容</button>
            </header>
            <nav v-if="tab === 'skills' && !search.trim()" class="skill-categories" aria-label="技能类别">
              <button
                v-for="(title, category) in { all: '全部技能', ...skillCategories }"
                :key="category"
                :aria-pressed="skillCategory === category"
                @click="skillCategory = category"
              >
                {{ title }} <span>{{ skillCounts[category] ?? 0 }}</span>
              </button>
            </nav>
            <div ref="objectList" class="catalog object-library">
              <template v-for="(row, index) in rows.slice(0, libraryLimit)" :key="recordKey(row) + row.file">
                <h2
                  v-if="search.trim() && (!index || objectType(rows[index - 1]!) !== objectType(row))"
                  class="search-group"
                >
                  {{ resultType(row) }}
                </h2>
                <article
                  :data-kind="row.kind"
                  class="library-entry"
                  :class="{ active: selected?.kind === row.kind && selectedId === row.record.id }"
                >
                  <button
                    class="content-card"
                    :aria-pressed="selected?.kind === row.kind && selectedId === row.record.id"
                    @click="navigate(row.kind, row.record.id, true)"
                  >
                    <span class="object-title"
                      ><ObjectIcon
                        v-if="row.kind === 'species' || row.kind === 'marks'"
                        :kind="row.kind"
                        :source="iconMedia(row)"
                      /><strong>{{ label(row) }}</strong></span
                    ><span class="object-metadata"
                      ><small v-if="drafts[recordKey(row)]">有草稿</small>
                      <ContentTraits :kind="row.kind" :record="row.record"
                    /></span>
                    <AuthorDescription
                      v-if="localized(row, locale).description || localized(row, defaultLanguage).description"
                      :text="localized(row, locale).description || localized(row, defaultLanguage).description || ''"
                      :language="localized(row, locale).description ? locale : defaultLanguage"
                      :context="row.record"
                      :marks="marks"
                      :interactive="false"
                      compact
                    />
                    <span v-if="row.kind === 'skills'" class="skill-numbers"
                      >威力 {{ row.record.power ?? '—' }} · 怒气 {{ row.record.rage ?? '—' }}</span
                    >
                  </button>
                </article>
              </template>
              <button v-if="rows.length > libraryLimit" @click="libraryLimit += 60">
                显示更多（{{ libraryLimit }} / {{ rows.length }}）
              </button>
              <p v-if="!rows.length" class="hint">无匹配内容</p>
            </div>
          </section>
          <section v-if="selected && currentRecord" class="object-inspector" aria-label="对象编辑">
            <button class="browser-back" @click="returnToList">返回列表</button
            ><button class="back-link" @click="back">← {{ history.length ? '返回上一项' : '返回列表' }}</button>
            <header class="page-heading">
              <div>
                <h1>
                  <ObjectIcon v-if="selected.kind !== 'skills'" :kind="selected.kind" :source="iconMedia(selected)" />
                  {{ labels[`${selectedKind}:${selectedId}`] || currentRecord.name || selectedId
                  }}<span v-if="currentDraft" class="badge">草稿</span>
                </h1>
                <div class="object-metadata">
                  <small>{{ contentTypes[objectType(selected)] }}</small>
                  <ContentTraits :kind="selected.kind" :record="currentRecord" />
                </div>
              </div>
              <div class="tools">
                <button @click="openLocales([recordKey(selected)])">多语言</button
                ><button v-if="!readOnly" @click="beginCreate(objectType(selected), undefined, true)">
                  创建独立副本
                </button>
              </div>
            </header>
            <div v-if="usedBy.length" class="used-by">
              <small>被以下内容使用</small
              ><button v-for="row in usedBy" :key="recordKey(row)" @click="navigate(row.kind, row.record.id)">
                {{ label(row) }} ↗
              </button>
            </div>
            <div class="tabs" role="group" aria-label="对象详情">
              <button :aria-pressed="section === 'base'" @click="section = 'base'">规则与资料</button
              ><button :aria-pressed="section === 'references'" @click="section = 'references'">
                {{ selected.kind === 'species' ? '技能、特性与纹章' : '效果引用' }}</button
              ><button :aria-pressed="section === 'media'" @click="section = 'media'">形象与声音</button>
            </div>
            <fieldset :disabled="busy" class="editor-fields">
              <div class="form-panel">
                <RecordForm
                  :read-only="readOnly || busy"
                  :key="recordKey(selected)"
                  :record="section === 'media' ? currentMedia.record : currentRecord"
                  :kind="selected.kind"
                  :records="effectiveRecords"
                  :dependency-catalog="dependencyCatalog"
                  :effect-catalog="snapshot?.effectCatalog"
                  :project-id="projectId"
                  :assets="assets"
                  :shared-fields="
                    section === 'media'
                      ? currentMedia.sharedFields
                      : (currentDraft?.sharedFields ?? selected.sharedFields)
                  "
                  :section="section"
                  hide-identity
                  :labels="labels"
                  @change="record => (section === 'media' ? editMedia(record) : editRecord(record))"
                  @navigate="navigate"
                  @preview="id => attempt(() => preview(assets.find(row => row.id === id)?.source || id, id))"
                  @create="(type, slot) => beginCreate(type, slot)"
                  @external="
                    (line, column) =>
                      attempt(() =>
                        external(
                          section === 'media' ? currentMedia.file : (currentDraft?.file ?? selected?.file),
                          line ?? (section === 'media' ? currentMedia.line : selected?.line),
                          column ?? (section === 'media' ? currentMedia.column : selected?.column),
                        ),
                      )
                  "
                />
              </div>
              <LocaleFields
                v-if="section === 'base'"
                :read-only="readOnly || busy"
                :text="currentText"
                :fallback="fallbackText"
                :record="currentRecord"
                :language="locale"
                :shared-fields="localeShared"
                :available="!!currentLocaleSource"
                :marks="marks"
                @change="editText"
                @external="
                  (line, column) =>
                    attempt(() =>
                      external(
                        currentLocaleDraft?.file ?? currentLocaleSource?.file,
                        line ?? currentLocaleSource?.locations?.[selectedId]?.line,
                        column ?? currentLocaleSource?.locations?.[selectedId]?.column,
                      ),
                    )
                "
                @navigate="navigate"
              />
            </fieldset>
            <details class="source-details">
              <summary>来源详情与对象标识</summary>
              <p>ID：{{ selectedId }}</p>
              <p v-for="file in selectedSources" :key="file">
                {{ file }} <button @click="attempt(() => external(file))">打开 ↗</button>
              </p>
            </details>
          </section>
        </div>
        <template v-else-if="tab === 'assets'"
          ><button v-if="history.length" class="back-link" @click="back">← 返回内容</button>
          <header class="page-heading">
            <div>
              <h1>资源</h1>
            </div>
            <ElInput clearable v-model="search" type="search" aria-label="搜索资源" placeholder="搜索资源名称" />
            <button v-if="!readOnly" :disabled="busy" @click="attempt(importAsset)">导入资源</button>
          </header>
          <div class="asset-layout">
            <div class="resource-list">
              <button
                v-for="resource in visibleAssets.slice(0, libraryLimit)"
                :key="resource.id"
                :aria-pressed="selectedAssetId === resource.id"
                @click="attempt(() => readAsset(resource.source, resource.id))"
              >
                <strong>{{ resource.name }}</strong><small
                  >{{ /^https?:/.test(resource.source) ? '远程资源' : '项目资源' }} ·
                  {{ catalogIndex.consumers('resources', resource.id).length }}
                  处使用</small
                >
              </button>
              <button v-if="visibleAssets.length > libraryLimit" @click="libraryLimit += 60">
                显示更多资源（{{ libraryLimit }} / {{ visibleAssets.length }}）
              </button>
            </div>
            <section v-if="asset" class="asset-detail">
              <p v-if="assetLoading" role="status">正在读取资源…</p>
              <SourceMediaPreview v-if="asset.preview" :file="asset.file" :media="asset.preview" />
              <label v-if="assetRecord"
                >素材位置
                <ElInput
                  :model-value="String(assetRecord.record.source)"
                  :model-modifiers="{ lazy: true }"
                  :disabled="readOnly || !!sharedAt(assetRecord.sharedFields ?? [], ['source'])"
                  @change="editAssetSource"
                />
              </label>
              <p v-if="assetRecord" class="hint">资源 ID：{{ assetRecord.record.id }} · 修改位置会保留全部关联</p>
              <h3>使用此资源的内容</h3>
              <button v-for="row in assetUsers" :key="recordKey(row)" @click="navigate(row.kind, row.record.id)">
                {{ label(row) }} ↗
              </button>
              <button v-for="skin in skinUsers" :key="skin.id" @click="attempt(() => external(skin.file))">
                皮肤 · {{ skin.id }} ↗
              </button>
              <p v-if="!assetUsers.length && !skinUsers.length" class="hint">
                目前没有静态引用。效果代码中的动态使用需在外部确认。
              </p>
              <details class="source-details">
                <summary>来源详情</summary>
                <p>{{ asset.file }}</p>
                <button
                  v-if="assetRecord && !readOnly"
                  @click="attempt(() => external(assetRecord?.file, assetRecord?.line, assetRecord?.column))"
                >
                  在外部编辑器打开资源定义 ↗
                </button>
                <button
                  v-if="!/^https?:/.test(asset.file)"
                  @click="attempt(() => action({ action: 'show', file: asset!.file }))"
                >
                  在文件管理器中显示
                </button>
              </details>
            </section>
            <p v-else class="hint">{{ assetLoading ? '正在读取资源…' : '选择一项资源进行预览' }}</p>
          </div></template
        >
        <template v-else-if="tab === 'effects'">
          <header class="page-heading">
            <h1>效果代码</h1>
          </header>
          <section v-if="snapshot?.effectCatalog" class="effect-catalog" aria-label="已识别效果">
            <h3>已识别效果 · {{ effectRows.length }}</h3>
            <table v-if="effectRows.length">
              <thead>
                <tr>
                  <th>效果 ID</th>
                  <th>可关联到</th>
                  <th>当前引用</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="effect in effectRows" :key="effect.id">
                  <th scope="row">
                    <code>{{ effect.id }}</code>
                  </th>
                  <td>{{ effect.sourceKind === 'skill' ? '技能' : '印记' }}</td>
                  <td>
                    <div v-if="effect.users.length" class="tools">
                      <button
                        v-for="row in effect.users"
                        :key="recordKey(row)"
                        @click="navigate(row.kind, row.record.id)"
                      >
                        {{ label(row) }}
                      </button>
                    </div>
                    <span v-else>未关联</span>
                  </td>
                </tr>
              </tbody>
            </table>
            <p v-if="!effectRows.length && !snapshot.effectCatalog.issues.length" class="hint">
              在效果目录的 *.effect.ts 文件中导出带 @effect 的类。
            </p>
            <p v-for="(issue, index) in snapshot.effectCatalog.issues" :key="index" class="error">
              {{ issue.file }} · {{ issue.message }}
            </p>
          </section>
          <details v-if="files.length" class="source-details">
            <summary>效果源文件</summary>
            <div class="file-links">
              <button v-for="file in files" :key="file.file" @click="attempt(() => external(file.file))">
                {{ file.file }} ↗
              </button>
            </div>
          </details>
          <details v-if="testFiles.length" class="source-details">
            <summary>测试源文件</summary>
            <div class="file-links">
              <button v-for="file in testFiles" :key="file.file" @click="attempt(() => external(file.file))">
                {{ file.file }} ↗
              </button>
            </div>
          </details>
        </template>
      </section>
    </div>
    <section v-if="project && !readOnly" class="run-panel" aria-label="输出">
      <button
        class="run-panel-toggle"
        :aria-expanded="runPanelOpen"
        aria-controls="author-run-output"
        @click="runPanelOpen = !runPanelOpen"
      >
        <span>{{ runPanelOpen ? '▾' : '▸' }} 输出</span>
        <small v-if="latestJob"
          >{{ jobTitles[latestJob.kind] || latestJob.kind }} ·
          {{ jobStates[latestJob.state] || latestJob.state }}</small
        >
      </button>
      <div v-show="runPanelOpen" id="author-run-output" class="run-panel-body">
        <p v-if="!latestJob" class="hint">暂无任务输出</p>
        <article v-if="latestJob" :key="latestJob.jobId" class="job">
          <header>
            <h3>
              {{ jobTitles[latestJob.kind] || latestJob.kind }} · {{ jobStates[latestJob.state] || latestJob.state }}
            </h3>
            <button
              v-if="['queued', 'running'].includes(latestJob.state)"
              :disabled="busy"
              @click="attempt(() => action({ action: 'cancel', jobId: latestJob.jobId }))"
            >
              停止
            </button>
          </header>
          <p v-if="latestJob.stale" class="hint">内容已修改，请重新运行。</p>
          <p v-for="(item, index) in latestJob.diagnostics" :key="index" class="error">
            {{ item.message }}
            <button v-if="item.file" @click="attempt(() => external(item.file, item.line, item.column))">
              打开位置
            </button>
          </p>
          <details v-if="latestJob.state === 'succeeded' && latestJob.result?.files?.length">
            <summary>{{ latestJob.result.filename }} · {{ latestJob.result.files.length }} 个文件</summary>
            <ul>
              <li v-for="file in latestJob.result.files" :key="file">{{ file }}</li>
            </ul>
          </details>
          <pre>{{
            latestOutput || (['queued', 'running'].includes(latestJob.state) ? '等待输出…' : '没有额外输出。')
          }}</pre>
        </article>
      </div>
    </section>
    <details v-if="snapshot?.diagnostics.length" class="diagnostics">
      <summary>{{ snapshot.diagnostics.length }} 个源内容问题</summary>
      <p v-for="(item, index) in snapshot.diagnostics" :key="index">
        {{ item.message }}
        <button v-if="item.file" @click="attempt(() => external(item.file, item.line, item.column))">打开位置 ↗</button>
      </p>
    </details>
  </main>
</template>
<style scoped src="./author-workspace.css"></style>
