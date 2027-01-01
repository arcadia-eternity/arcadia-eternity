<script setup lang="ts">
import SeerButton from '@/components/SeerButton.vue'
import { computed, provide, ref, shallowRef, watch } from 'vue'
import type { ContentPackageSummary } from '@arcadia-eternity/protocol'
import { useRoute } from 'vue-router'
import { useTranslation } from 'i18next-vue'
import { useGameDataStore } from '@/stores/gameData'
import { useBattleClientStore } from '@/stores/battleClient'
import { acquireLocalContent } from '@/services/localContent'
import { groupEnvironments } from '@/features/content/environmentGroups'
import { contentIdNamespace, contentPackageNamespace } from '@/features/content/environmentPackagePreview'
import { isDesktop, isStaticMode } from '@/utils/env'
import {
  browserDexEnvironments,
  desktopDexEnvironments,
  dexEnvironmentKey,
  serverDexEnvironments,
  type DexEnvironment,
} from './dexEnvironment'

const route = useRoute()
const { i18next } = useTranslation()
const data = useGameDataStore()
const client = useBattleClientStore()
const request = ref(0)
const retry = () => request.value++
const desktopEntries = shallowRef<DexEnvironment[]>([])
const browserEntries = shallowRef<DexEnvironment[]>([])
const serverEntries = shallowRef<DexEnvironment[]>([])
const localLoading = ref(true)
const serverLoading = ref(false)
const server = computed(() => (!isStaticMode && (!isDesktop || client.isConnected) ? client.serverUrl : undefined))

watch(
  request,
  async (_, __, cleanup) => {
    const controller = new AbortController()
    cleanup(() => controller.abort())
    localLoading.value = true
    await Promise.allSettled([
      desktopDexEnvironments().then(entries => {
        if (!controller.signal.aborted) desktopEntries.value = entries
      }),
      browserDexEnvironments().then(entries => {
        if (!controller.signal.aborted) browserEntries.value = entries
      }),
    ])
    if (!controller.signal.aborted) localLoading.value = false
  },
  { immediate: true },
)

watch(
  [server, request],
  async ([url], previous, cleanup) => {
    if (url !== previous?.[0]) serverEntries.value = []
    if (!url) {
      serverLoading.value = false
      return
    }
    const controller = new AbortController()
    cleanup(() => controller.abort())
    serverLoading.value = true
    try {
      const entries = await serverDexEnvironments(url, controller.signal)
      if (!controller.signal.aborted) serverEntries.value = entries
    } catch {
      if (!controller.signal.aborted) serverEntries.value = []
    } finally {
      if (!controller.signal.aborted) serverLoading.value = false
    }
  },
  { immediate: true },
)

const groups = computed(() =>
  groupEnvironments([...desktopEntries.value, ...browserEntries.value, ...serverEntries.value]),
)
const environments = computed(() => {
  const names = new Map<string, number>()
  for (const [entry] of groups.value.values()) names.set(entry.name, (names.get(entry.name) ?? 0) + 1)
  return Array.from(groups.value, ([value, [entry, ...matches]]) => ({
    value,
    label: [
      entry.name,
      [...new Set([entry, ...matches].map(row => row.source))].join('、'),
      (names.get(entry.name) ?? 0) > 1 ? (entry.environmentVersion?.slice(0, 8) ?? entry.id) : '',
    ]
      .filter(Boolean)
      .join(' · '),
  }))
})
const selected = computed(() => (typeof route.query.environment === 'string' ? route.query.environment : ''))
const target = computed(() => groups.value.get(selected.value)?.[0])
const discovering = computed(() => !!selected.value && !target.value && (localLoading.value || serverLoading.value))
const loading = ref(true)
const error = ref('')
const packages = computed(() => {
  const options = new Map<string, ContentPackageSummary>()
  if (loading.value || error.value) return options
  const namespaces = new Set(
    [data.species.allIds, data.skills.allIds, data.marks.allIds].flatMap(ids => ids.map(contentIdNamespace)),
  )
  for (const pkg of data.packages) {
    const namespace = contentPackageNamespace(pkg)
    if (namespace !== undefined && namespaces.has(namespace)) options.set(namespace || 'base', pkg)
  }
  for (const namespace of namespaces) {
    const key = namespace || 'base'
    if (!options.has(key)) options.set(key, { name: key, version: '' })
  }
  return options
})

watch(
  [selected, target, discovering, request],
  async ([selectedKey, entry, waiting], _, cleanup) => {
    const controller = new AbortController()
    const { signal } = controller
    let dispose: (() => void) | undefined
    cleanup(() => {
      controller.abort()
      dispose?.()
      dispose = undefined
    })
    loading.value = true
    error.value = ''
    if (waiting) return
    try {
      if (selectedKey && !entry) throw new Error('所选环境不可用')
      // Keep the default catalog ready for other views when the dex releases its selection.
      const initialized = data.initialize().catch(() => undefined)
      const captured = entry ? await entry.read(signal) : await acquireLocalContent()
      dispose = () => void captured?.release?.().catch(console.error)
      try {
        signal.throwIfAborted()
        if (
          entry &&
          (!captured || (entry.environmentVersion && captured.environmentVersion !== entry.environmentVersion))
        )
          throw new Error('环境版本已变更，请刷新环境')
        await initialized
        signal.throwIfAborted()
        if (captured) {
          const restore = data.useLocalBattleContent(captured.content, { ...captured, pinned: true })
          dispose = () => {
            restore()
            void captured.release?.().catch(console.error)
          }
        } else if (!data.loaded) {
          throw new Error(data.error ?? '加载数据失败')
        }
      } catch (cause) {
        dispose?.()
        dispose = undefined
        throw cause
      }
    } catch (cause) {
      if (!signal.aborted) error.value = cause instanceof Error ? cause.message : String(cause)
    } finally {
      if (!signal.aborted) loading.value = false
    }
  },
  { immediate: true },
)

provide(dexEnvironmentKey, { environments, packages, loading, error, retry })
</script>

<template>
  <RouterView v-if="route.name === 'Dex' || (!loading && !error)" v-slot="{ Component }">
    <component :is="Component" :key="route.path" />
  </RouterView>
  <div v-else class="mx-auto max-w-7xl px-4 py-8">
    <p v-if="loading" role="status">{{ i18next.t('dex.loading', { ns: 'webui' }) }}</p>
    <template v-else>
      <p role="alert" class="mb-3 text-red-800">{{ error }}</p>
      <SeerButton @click="retry">{{ i18next.t('dex.retry', { ns: 'webui' }) }}</SeerButton>
      <RouterLink :to="{ name: 'Dex' }" class="ml-3 text-teal-800 hover:underline">
        {{ i18next.t('dex.backToDex', { ns: 'webui' }) }}
      </RouterLink>
    </template>
  </div>
</template>
