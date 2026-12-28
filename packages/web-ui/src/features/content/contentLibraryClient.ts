import { readPackageSources } from '@/services/packageSources'
import type { ContentPackageAction } from '@/types/contentPackages'
import type { ArcadiaDesktopApi } from '@/types/desktop'
import type { WorkshopPackageSources } from '@/types/workshop'

/** Explicit local transport: remote management never acquires a desktop bridge. */
export function createLocalContentLibraryClient(api: ArcadiaDesktopApi | undefined) {
  if (!api?.listContentPackages || !api.contentPackageAction) return undefined
  return {
    list: () => api.listContentPackages!(),
    action: (input: ContentPackageAction) =>
      api.contentPackageAction!(
        input.action === 'check-update' || input.action === 'apply-update'
          ? { ...input, packageSources: readPackageSources() }
          : input,
      ),
    installFile: (options: { offline?: boolean }) => api.installContentPackageFile?.(options) ?? Promise.resolve(null),
    installNpm: (options: { spec: string; offline?: boolean; packageSources: WorkshopPackageSources }) => {
      if (!api.installNpmContentPackage) throw new Error('此客户端不支持 npm 内容获取')
      return api.installNpmContentPackage(options)
    },
  }
}
