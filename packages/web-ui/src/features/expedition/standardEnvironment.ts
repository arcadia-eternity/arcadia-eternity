import { readNatureCatalog } from '@arcadia-eternity/const'
import type { ContentPrototypeData } from '@arcadia-eternity/battle/engine'
import type { ServerEnvironmentContent } from '@arcadia-eternity/protocol'
import { readExtensions } from './startup'
import { standardPack } from '@arcadia-eternity/expedition'
import { releaseMedia } from './releaseMedia'
import communityGroups from 'virtual:expedition/community-groups'
import groups from '@arcadia-eternity/data-pack-base/content-groups.json'
import eggPools from '../../../../expedition/egg-pools.yaml?raw'
import departureCosts from '../../../../expedition/departure-costs.yaml?raw'
import pins from '../../../../expedition/standard-packages'
import { assembleBundledInstallation } from '@/services/shippedBrowserInstallations'
import { leaseBrowserInstallation } from '@/services/browserWorkshopLibrary'
import { readWebBase, readWebInstallation, usesWebInstallation } from '@/services/webInstallation'
import { acquireLocalContent } from '@/services/localContent'

export async function acquireStandardContent(signal: AbortSignal, advance?: () => void) {
  if (!usesWebInstallation) {
    const local = await acquireLocalContent()
    if (!local) return
    if (
      [pins.base, ...pins.extensions].every(p =>
        local.packages?.some(row => row.name === p.name && row.version === p.version),
      )
    )
      return local
    await local.release()
    throw Error('当前自定义环境缺少标准远征所需的内容包')
  }
  const installed = await readWebInstallation()
  signal.throwIfAborted()
  const version = pins.base.version
  if (installed.release.version !== version && installed.shipped?.version !== version)
    throw Error('请更新客户端以匹配远征基础包')
  const base = installed.release.version === version ? installed : await readWebBase(version, signal)
  signal.throwIfAborted()
  advance?.()
  const packs = await readExtensions(signal, advance)
  signal.throwIfAborted()
  const installation = await assembleBundledInstallation(
    base,
    packs,
    { id: 'expedition:standard', name: '阿卡迪亚远征' },
    signal,
  )
  signal.throwIfAborted()
  const { material } = installation
  material.resources = releaseMedia(material.resources, '', (source, corrected) => {
    for (const skill of material.content.skills) {
      if (skill.presentation?.sfx === source) skill.presentation.sfx = corrected
    }
  })
  return leaseBrowserInstallation(installation)
}

export function standardSource(display: ServerEnvironmentContent, data: ContentPrototypeData) {
  const locale = display.locales?.bundles['zh-CN']
  const species = locale?.species
  return standardPack({
    departureCosts,
    eggPools,
    baseGroups: groups,
    communityGroups,
    markName: key => {
      const row = locale?.mark?.[key]
      return row && typeof row === 'object' && 'name' in row && typeof row.name === 'string' ? row.name : key
    },
    natures: readNatureCatalog(data.natures).map(n => n.id),
    speciesName: key => {
      const row = species?.[key]
      if (!row || typeof row !== 'object' || !('name' in row) || typeof row.name !== 'string')
        throw Error('精灵名称缺失 ' + key)
      return row.name
    },
  })
}
