import type { ContentPackageSummary, ManagedEnvironmentInstallation } from '@arcadia-eternity/protocol'
import type { InjectionKey, Ref } from 'vue'
import type { EnvironmentLocation } from '@/features/content/environmentGroups'
import { acquireBrowserEnvironment } from '@/services/browserWorkshopLibrary'
import { acquireLocalContent, listPlayableBrowserEnvironments } from '@/services/localContent'
import { listServerEnvironments, prepareServerEnvironment } from '@/services/serverEnvironment'
import { roomEnvironmentLabel } from '@/services/serverEnvironmentPolicy'
import { contentPackageName } from '@/i18n/contentPackage'
import { getDesktopApi } from '@/utils/env'

type DexContent = NonNullable<Awaited<ReturnType<typeof acquireLocalContent>>>
type DexDisplay = Pick<DexContent, 'environmentId' | 'environmentVersion' | 'content' | 'rules' | 'packages'> & {
  remote?: boolean
  release?: DexContent['release']
}
export type DexEnvironment = EnvironmentLocation & { read: (signal: AbortSignal) => Promise<DexDisplay | undefined> }

export const dexEnvironmentKey: InjectionKey<{
  environments: Ref<{ value: string; label: string }[]>
  packages: Ref<Map<string, ContentPackageSummary>>
  loading: Ref<boolean>
  error: Ref<string>
  retry: () => void
}> = Symbol('dexEnvironment')

export async function desktopDexEnvironments(): Promise<DexEnvironment[]> {
  const response = await getDesktopApi()?.localEnvironment?.({ action: 'snapshot' })
  if (!response) return []
  if (response.error) throw new Error(response.error.message)
  const { installations } = response.result as { installations: ManagedEnvironmentInstallation[] }
  return installations.flatMap(item => {
    if (item.status !== 'ready') return []
    const id = item.environmentId
    return [
      {
        id,
        key: 'desktop/' + id,
        name: item.document.name,
        environmentVersion: item.environmentVersion,
        source: '本机',
        read: () => acquireLocalContent(id),
      },
    ]
  })
}

export async function browserDexEnvironments(): Promise<DexEnvironment[]> {
  const { entries } = await listPlayableBrowserEnvironments()
  return entries.map(({ id, name, environmentVersion }) => ({
    id,
    key: 'browser/' + id,
    name,
    environmentVersion,
    source: '此浏览器',
    read: () => acquireBrowserEnvironment(id),
  }))
}

export async function serverDexEnvironments(server: string, signal: AbortSignal): Promise<DexEnvironment[]> {
  const entries = await listServerEnvironments(server, fetch, signal)
  return entries.map(entry => ({
    id: entry.id,
    key: 'server/' + entry.id,
    name:
      entry.environmentName ||
      entry.packages.map(pkg => contentPackageName(pkg, pkg.name) + ' ' + pkg.version).join('、') ||
      roomEnvironmentLabel(entry),
    environmentVersion: entry.environmentVersion,
    source: '服务器',
    read: async signal => ({
      content: (await prepareServerEnvironment(server, entry, fetch, signal)).content,
      environmentId: entry.environmentId ?? entry.id,
      environmentVersion: entry.environmentVersion,
      rules: entry.rules,
      packages: entry.packages,
      remote: true,
    }),
  }))
}
