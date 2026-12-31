<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import { seerSelect } from '@/components/seerSelect'
import { resolveEnvironmentMechanics } from '@arcadia-eternity/const'
import { Refresh, Loading } from '@element-plus/icons-vue'
import { createReusableTemplate } from '@vueuse/core'
import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import type { EnvironmentPreference, PetOrigin } from '@arcadia-eternity/local-profile'
import type { ManagedEnvironmentInstallation, ServerEnvironmentListing } from '@arcadia-eternity/protocol'
import { useAuthStore } from '@/stores/auth'
import { useBattleClientStore } from '@/stores/battleClient'
import { useGameDataStore } from '@/stores/gameData'
import { usePetStorageStore } from '@/stores/petStorage'
import { environmentGroupKey } from '@/features/content/environmentGroups'
import { acquireLocalContent, listPlayableBrowserEnvironments } from '@/services/localContent'
import { hasPreparedWebEnvironment } from '@/services/preparedWebEnvironment'
import { listServerEnvironments, prepareServerEnvironment } from '@/services/serverEnvironment'
import { getDesktopApi } from '@/utils/env'
import PersonalTeamEditor from './PersonalTeamEditor.vue'
import StorageManager from '@/pages/storageManager.vue'

const props = defineProps<{ warehouse: boolean }>()
const data = useGameDataStore()
const storage = usePetStorageStore()
const client = useBattleClientStore()
const auth = useAuthStore()
const desktop = getDesktopApi()
const preference = computed(() => storage.library.teams[storage.currentTeamIndex]?.environmentPreference)
const key = (value?: EnvironmentPreference) => (value ? JSON.stringify([value.source, value.environmentId]) : 'current')
type Choice = {
  name: string
  randomTeams: boolean
  revision: string
  preference: EnvironmentPreference
  previousEnvironmentIds?: string[]
  previousEnvironmentVersions?: string[]
  server?: ServerEnvironmentListing
}
const local = shallowRef<Choice[]>([])
const published = shallowRef<Choice[]>([])
const currentId = ref<string>()
const allChoices = computed(() => [...local.value, ...published.value])
const choices = computed(() => allChoices.value.filter(choice => !choice.randomTeams))
const assigned = computed(() =>
  local.value.some(choice => choice.randomTeams && choice.preference.environmentId === currentId.value),
)
const editorDefault = computed(() => {
  const editable = local.value.filter(choice => !choice.randomTeams)
  return (
    editable.find(choice => ['builtin-server', 'workshop:builtin-server'].includes(choice.preference.environmentId)) ??
    editable[0]
  )
})
const groupKey = (pref: EnvironmentPreference) =>
  environmentGroupKey({ key: key(pref), environmentVersion: pref.environmentVersion })
watch([allChoices, preference], ([available, saved]) => {
  if (!saved) return
  if (
    available.some(
      choice =>
        choice.randomTeams &&
        ((saved.environmentVersion && saved.environmentVersion === choice.preference.environmentVersion) ||
          (choice.preference.source === saved.source &&
            (choice.preference.environmentId === saved.environmentId ||
              choice.previousEnvironmentIds?.includes(saved.environmentId)) &&
            (!saved.environmentVersion || choice.previousEnvironmentVersions?.includes(saved.environmentVersion)))),
    )
  ) {
    storage.setEnvironmentPreference(storage.currentTeamIndex, undefined)
    return
  }
  const sameLocation = available.find(choice => key(choice.preference) === key(saved))
  const original =
    (sameLocation &&
    (!saved.environmentVersion || sameLocation.previousEnvironmentVersions?.includes(saved.environmentVersion))
      ? sameLocation
      : undefined) ??
    available.find(
      choice =>
        choice.preference.source === saved.source &&
        choice.previousEnvironmentIds?.includes(saved.environmentId) &&
        (!saved.environmentVersion ||
          choice.preference.environmentVersion === saved.environmentVersion ||
          choice.previousEnvironmentVersions?.includes(saved.environmentVersion)),
    )
  if (original && (original.preference.environmentVersion || key(original.preference) !== key(saved)))
    storage.setEnvironmentPreference(storage.currentTeamIndex, original.preference)
})
const choiceKey = (choice: Choice) =>
  JSON.stringify([
    key(choice.preference),
    groupKey(choice.preference),
    choice.revision,
    choice.server && client.serverUrl,
  ])
const candidates = computed(() => {
  const saved = preference.value
  if (!saved) return assigned.value && editorDefault.value ? [editorDefault.value] : []
  const matching = choices.value.filter(choice =>
    saved.environmentVersion
      ? choice.preference.environmentVersion === saved.environmentVersion
      : key(choice.preference) === key(saved),
  )
  return matching.sort((a, b) => Number(key(b.preference) === key(saved)) - Number(key(a.preference) === key(saved)))
})
const failures = ref(new Map<string, string>())
const selected = computed(() => candidates.value.find(choice => !failures.value.has(choiceKey(choice))))
watch(
  () => preference.value && groupKey(preference.value),
  () => failures.value.clear(),
  { flush: 'sync' },
)
watch(candidates, rows => {
  const available = new Set(rows.map(choiceKey))
  for (const failed of failures.value.keys()) if (!available.has(failed)) failures.value.delete(failed)
})
const defaultName = ref(desktop ? '本机当前环境' : '网页默认环境')
const [DefinePicker, EnvironmentPicker] = createReusableTemplate()
const pickerOpen = ref(false)
const refresh = ref(0)
const discovering = ref(false)
const discoveryError = ref('')
const serverSource = computed(() => 'server:' + (auth.serverInfo?.serverId || client.serverUrl))

watch(
  [
    () => !!desktop?.localEnvironment || hasPreparedWebEnvironment() || pickerOpen.value || !!preference.value,
    refresh,
    () => client.serverUrl,
    () => client.isConnected,
    serverSource,
  ],
  async ([needed, , url, connected, source], previous, cleanup) => {
    if (!connected || url !== previous?.[2] || source !== previous?.[4]) published.value = []
    discovering.value = false
    if (!needed) return
    const controller = new AbortController()
    cleanup(() => controller.abort())
    discovering.value = true
    discoveryError.value = ''
    const loads: Promise<void>[] = []
    if (desktop?.localEnvironment)
      loads.push(
        desktop.localEnvironment({ action: 'snapshot' }).then(response => {
          if (controller.signal.aborted) return
          if (response.error) throw new Error(response.error.message)
          const snapshot = response.result as {
            workspaceId: string
            builtinEnvironmentAliases?: Record<string, string>
            selectedEnvironmentId?: string
            installations: ManagedEnvironmentInstallation[]
          }
          currentId.value = snapshot.selectedEnvironmentId
          local.value = snapshot.installations.flatMap(item =>
            item.status === 'ready'
              ? [
                  {
                    name: item.document.name,
                    randomTeams: (item.ruleComposition?.rules ?? item.document.rules)?.team?.randomPool !== undefined,
                    previousEnvironmentIds: Object.entries(snapshot.builtinEnvironmentAliases ?? {})
                      .filter(([, id]) => id === item.environmentId)
                      .map(([oldId]) => oldId),
                    revision: JSON.stringify([item.draftRevision, item.contentRevision]),
                    preference: {
                      source: 'desktop:' + snapshot.workspaceId,
                      environmentId: item.environmentId,
                      environmentVersion: item.environmentVersion,
                    },
                  },
                ]
              : [],
          )
        }),
      )
    else if (!desktop)
      loads.push(
        listPlayableBrowserEnvironments().then(({ entries, defaultId }) => {
          if (controller.signal.aborted) return
          currentId.value = defaultId
          defaultName.value = entries.find(doc => doc.id === defaultId)?.name ?? '此浏览器'
          local.value = entries.map(doc => ({
            name: doc.name,
            randomTeams: !!doc.randomTeams,
            revision: doc.gameplayRevision,
            previousEnvironmentIds: [doc.id.slice('workshop:'.length)],
            previousEnvironmentVersions: doc.previousEnvironmentVersions,
            preference: { source: 'web', environmentId: doc.id, environmentVersion: doc.environmentVersion },
          }))
        }),
      )
    if (client.isConnected) {
      const source = serverSource.value
      loads.push(
        listServerEnvironments(client.serverUrl, fetch, controller.signal).then(items => {
          if (controller.signal.aborted) return
          published.value = items.map(server => ({
            randomTeams: server.rules?.team?.randomPool !== undefined,
            name: server.environmentName ?? (server.packages.map(pkg => pkg.name).join('、') || server.id.slice(0, 12)),
            revision: server.id,
            previousEnvironmentIds: [
              ...(server.previousEnvironmentIds ?? []),
              ...(server.environmentId ? [server.environmentId] : []),
            ],
            preference: {
              source,
              environmentId: server.environmentVersion ? (server.environmentId ?? server.id) : server.id,
              environmentVersion: server.environmentVersion,
            },
            server,
          }))
        }),
      )
    } else published.value = []
    const results = await Promise.allSettled(loads)
    if (controller.signal.aborted) return
    discovering.value = false
    discoveryError.value = results
      .flatMap(result => (result.status === 'rejected' ? [String(result.reason)] : []))
      .join('、')
  },
  { immediate: true },
)

const busy = ref(false)
const displayed = ref(false)
const problem = ref('')
const version = ref('')
const creationOrigin = ref<PetOrigin>()
let disposeDisplay: (() => void) | undefined
onScopeDispose(() => disposeDisplay?.())
const target = computed(() => {
  if (!preference.value && !assigned.value) return discovering.value && !local.value.length ? 'discovering' : 'current'
  const choice = selected.value
  if (!choice) return discovering.value ? 'discovering' : 'missing'
  return choiceKey(choice)
})

watch(
  [target, () => preference.value && groupKey(preference.value), refresh],
  async ([targetKey, , request], previous, cleanup) => {
    const forceRefresh = previous?.[2] !== undefined && request !== previous[2]
    const controller = new AbortController()
    cleanup(() => controller.abort())
    busy.value = true
    problem.value = ''
    if (targetKey === 'discovering') return
    const choice = selected.value
    let name = choice?.name
    try {
      if ((preference.value || assigned.value) && !choice)
        throw new Error(failures.value.values().next().value ?? '所选环境不可用，请重试或选择其他环境')
      if (choice?.server) {
        const prepared = await prepareServerEnvironment(client.serverUrl, choice.server, fetch, controller.signal)
        controller.signal.throwIfAborted()
        const previousDisplay = disposeDisplay
        disposeDisplay = data.useLocalBattleContent(prepared.content, {
          environmentId: choice.preference.environmentId,
          environmentVersion: choice.server.environmentVersion,
          rules: choice.server.rules,
          packages: choice.server.packages,
          remote: true,
        })
        previousDisplay?.()
        version.value = choice.server.environmentVersion ?? choice.server.gameplayRevision ?? choice.server.id
      } else {
        if (!choice) {
          disposeDisplay?.()
          disposeDisplay = undefined
        }
        if (choice || hasPreparedWebEnvironment() || (desktop && data.serverFallback)) {
          const captured = await acquireLocalContent(choice?.preference.environmentId)
          if (!captured) throw new Error('本地环境不可用')
          try {
            controller.signal.throwIfAborted()
            if (
              choice?.preference.environmentVersion &&
              captured.environmentVersion !== choice.preference.environmentVersion
            )
              throw new Error('本地环境版本已变更，请刷新环境')
            const restore = data.useLocalBattleContent(captured.content, {
              environmentId: captured.environmentId,
              environmentVersion: captured.environmentVersion,
              rules: captured.rules,
              packages: captured.packages,
              effectMarkRelations: captured.effectMarkRelations,
            })
            disposeDisplay?.()
            disposeDisplay = () => {
              restore()
              void captured.release().catch(console.error)
            }
            name ??= captured.environmentName ?? captured.environmentId
            version.value = captured.environmentVersion ?? captured.gameplayRevision ?? ''
          } catch (cause) {
            await captured.release()
            throw cause
          }
        } else {
          if (forceRefresh || data.serverFallback) await data.reload()
          else if (!data.loaded) await data.whenReady()
          controller.signal.throwIfAborted()
          name = data.defaultEnvironmentName
          version.value = data.environmentVersion ?? data.defaultGameplayRevision ?? ''
        }
      }
      creationOrigin.value = name && version.value ? { name, version: version.value } : undefined
      displayed.value = true
    } catch (cause) {
      if (!controller.signal.aborted) {
        const message = cause instanceof Error ? cause.message : String(cause)
        if (choice) failures.value.set(targetKey, message)
        else {
          disposeDisplay?.()
          disposeDisplay = undefined
          creationOrigin.value = undefined
          problem.value = message
        }
      }
    } finally {
      if (!controller.signal.aborted) busy.value = false
    }
  },
  { immediate: true },
)

const currentGroup = computed(() => {
  if (assigned.value && editorDefault.value) return groupKey(editorDefault.value.preference)
  const current = local.value.find(choice => choice.preference.environmentId === currentId.value)
  return current ? groupKey(current.preference) : '@current'
})
const groupId = computed(() => (preference.value ? groupKey(preference.value) : currentGroup.value))
const defaultSource = desktop ? '本机' : hasPreparedWebEnvironment() ? '此浏览器' : '网页内容包'
const sourceName = (choice: Choice) => {
  if (choice.server) return '服务器'
  if (choice.preference.source === 'web' && choice.preference.environmentId.startsWith('workshop:')) return '此浏览器'
  return defaultSource
}
const activeSource = computed(() => {
  if (busy.value || problem.value || !displayed.value) return undefined
  return selected.value ? sourceName(selected.value) : defaultSource
})
type PickerOption = { name: string; detail?: string; sources: Set<string> }
const options = computed(() => {
  const groups = new Map<string, PickerOption>()
  if (!assigned.value || editorDefault.value)
    groups.set(currentGroup.value, {
      name: assigned.value ? editorDefault.value!.name : defaultName.value,
      sources: new Set([defaultSource]),
    })
  for (const choice of choices.value) {
    const id = groupKey(choice.preference)
    const row = groups.get(id) ?? { name: choice.name, sources: new Set<string>() }
    if (selected.value === choice || (choice.preference.environmentId === currentId.value && !choice.server))
      row.name = choice.name
    row.sources.add(sourceName(choice))
    row.detail ??= choice.preference.environmentVersion?.slice(0, 8) ?? choice.preference.environmentId
    groups.set(id, row)
  }
  const saved = preference.value
  if (saved && !groups.has(groupId.value))
    groups.set(groupId.value, {
      name: saved.environmentId,
      detail: saved.environmentVersion?.slice(0, 8),
      sources: new Set(),
    })
  const counts = new Map<string, number>()
  for (const { name } of groups.values()) counts.set(name, (counts.get(name) ?? 0) + 1)
  for (const row of groups.values()) if (counts.get(row.name) === 1) row.detail = undefined
  return groups
})
function selectGroup(id: string) {
  const previousMax =
    displayed.value && !busy.value && !problem.value
      ? resolveEnvironmentMechanics(data.rules).individualValues.max
      : undefined
  if (id === currentGroup.value)
    storage.setEnvironmentPreference(storage.currentTeamIndex, undefined, previousMax, props.warehouse)
  else {
    const choice = choices.value.find(item => groupKey(item.preference) === id)
    if (choice)
      storage.setEnvironmentPreference(storage.currentTeamIndex, choice.preference, previousMax, props.warehouse)
  }
}
function retrySelection() {
  failures.value.clear()
  refresh.value++
}
</script>

<template>
  <DefinePicker>
    <div class="environment-field" @dblclick.stop>
      <span class="text-xs text-(--el-text-color-regular)">对战环境</span>
      <el-select
        v-bind="seerSelect"
        size="small"
        aria-label="对战环境"
        :model-value="groupId"
        @visible-change="pickerOpen = $event"
        @change="selectGroup"
      >
        <el-option
          v-for="[id, row] in options"
          :key="id"
          :value="id"
          :label="row.detail ? row.name + ' · ' + row.detail : row.name"
          class="environment-option"
          :disabled="id !== currentGroup && id === groupId && !candidates.length"
        >
          <span class="option-name">{{ row.name }}</span>
          <span class="option-meta">
            <span v-for="source in row.sources" :key="source" class="source-tag">{{ source }}</span>
            <span v-if="!row.sources.size && !discovering" class="source-tag">不可用</span>
            <small v-if="row.detail" class="option-version">{{ row.detail }}</small>
          </span>
        </el-option>
        <template #label="{ label }">
          <span class="selected-environment" :title="label">
            <span class="option-name">{{ options.get(groupId)?.name ?? label }}</span>
            <span v-if="activeSource" class="source-tag">{{ activeSource }}</span>
          </span>
        </template>
        <template #footer>
          <div class="flex items-center justify-between gap-2">
            <el-text size="small" type="info">{{
              version && !busy && !problem ? '版本 ' + version.slice(0, 8) : ''
            }}</el-text>
            <SeerButton text size="small" :icon="Refresh" :loading="discovering" @click="retrySelection"
              >刷新环境</SeerButton
            >
          </div>
        </template>
      </el-select>
      <el-icon v-if="busy" class="animate-spin" role="status" aria-label="正在切换环境"><Loading /></el-icon>
      <SeerButton v-if="problem || (discoveryError && !selected)" link type="primary" @click="retrySelection"
        >重试</SeerButton
      >
    </div>
    <el-alert
      v-if="discoveryError && !selected"
      class="mt-1"
      :title="discoveryError"
      type="warning"
      :closable="false"
    />
  </DefinePicker>
  <div>
    <component
      v-if="(displayed || problem) && storage.initialized"
      :is="warehouse ? StorageManager : PersonalTeamEditor"
      v-bind="!warehouse ? { creationOrigin } : {}"
      :unavailable="problem"
      :environment-busy="busy"
    >
      <template #environment><EnvironmentPicker /></template>
    </component>
    <el-card v-else class="environment-placeholder" shadow="never" aria-busy="true">
      <template #header
        ><h1 class="font-medium">{{ warehouse ? '精灵仓库' : '队伍编辑器' }}</h1></template
      >
      <el-alert v-if="storage.loadFailed" type="error" title="无法读取仓库数据" show-icon :closable="false" />
      <el-skeleton v-else animated :rows="3" aria-label="正在加载环境" />
      <EnvironmentPicker v-if="preference" />
    </el-card>
  </div>
</template>

<style scoped>
.environment-field {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-block: 8px;
}
.environment-field > span {
  flex-shrink: 0;
}
.environment-field .el-select {
  min-width: 0;
  width: min(100%, 14rem);
}
.selected-environment,
.option-meta {
  display: flex;
  align-items: center;
  gap: 6px;
}
.option-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.environment-option {
  display: grid;
  align-content: center;
  gap: 4px;
  height: auto;
  min-height: 52px;
  line-height: 1.25;
  padding-inline: 14px;
}
.source-tag {
  flex: none;
  padding: 1px 5px;
  border: 1px solid var(--el-border-color-light);
  border-radius: 4px;
  color: var(--el-text-color-regular);
  background: var(--el-bg-color);
  font-size: 11px;
  font-weight: 400;
  line-height: 14px;
}
.option-version {
  margin-inline-start: auto;
  color: var(--el-text-color-regular);
  font-family: var(--el-font-family-monospace, monospace);
  font-weight: 400;
}
.environment-placeholder {
  max-width: 76rem;
  margin: 1rem auto;
}
</style>
