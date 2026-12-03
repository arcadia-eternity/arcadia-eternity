import { roomWorkshopLock } from '@arcadia-eternity/pack-loader/workshop'
import { mapPresentationResources } from '@arcadia-eternity/pack-loader/native'
import {
  browserDirectPackages,
  type BrowserEnvironmentInfo,
  type BrowserEnvironmentMaterial,
} from './browserWorkshopLibrary'
import { createPersonalEnvironmentBundle } from './personalEnvironment'

/** Capture only portable resources used by the personal snapshot, as in the desktop capture. */
export async function captureBrowserRoomEnvironment(
  info: BrowserEnvironmentInfo,
  material: BrowserEnvironmentMaterial,
) {
  if (!material.runtimeIdentity) throw new Error('请先重新应用此浏览器环境')
  const used = new Set<string>()
  const content = structuredClone(material.content)
  for (const kind of ['skills', 'marks'] as const)
    for (const row of content[kind]) {
      Reflect.deleteProperty(row, 'effect')
      if (kind === 'marks') Reflect.deleteProperty(row, 'config')
    }
  for (const kind of ['species', 'skills', 'marks'] as const)
    for (const row of content[kind])
      if (row.presentation)
        row.presentation = mapPresentationResources(row.presentation, source => {
          if (typeof source !== 'string') throw new Error('环境资源尚未准备')
          used.add(source)
          return source
        })
  const media = material.resources
    .filter(
      row =>
        used.has(row.source) ||
        row.tags?.some(tag => tag === 'background' || tag === 'music' || tag.startsWith('battle-ui:')),
    )
    .map(({ id, source, tags, sha256 }) => {
      used.add(source)
      return { id, source, ...(tags && { tags }), ...(sha256 && { sha256 }) }
    })
  const assets = []
  let size = 0
  for (const source of used) {
    if (!source.startsWith('arcadia-resource:')) continue
    const blob = material.assets.get(source)
    if (!blob || (size += blob.size) > 64 * 1024 * 1024) throw new Error('环境资源缺失或过大')
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let binary = ''
    for (let i = 0; i < bytes.length; i += 16384) binary += String.fromCharCode(...bytes.subarray(i, i + 16384))
    assets.push({ id: source.slice('arcadia-resource:'.length), mime: blob.type, data: btoa(binary) })
  }
  const packages = info.packages.flatMap(({ name, version, namespace, projectId }) => {
    if (name === '@arcadia-eternity/data-pack-base')
      return [{ name, version, namespace: namespace || 'base', projectId: projectId ?? 'base' }]
    return namespace && projectId ? [{ name, version, namespace, projectId }] : []
  })
  const direct = browserDirectPackages(info)
  const workshop = direct.flatMap(({ name, version, resolved }) => (resolved ? [{ name, version, resolved }] : []))
  const bundle = await createPersonalEnvironmentBundle({
    content,
    assets,
    media,
    rules: material.rules,
    environment: material.runtime,
    runtime: material.runtimeIdentity,
    packages,
  })
  let workshopLock: string | undefined
  if (
    material.lockfile &&
    workshop.length &&
    workshop.length <= 32 &&
    workshop.length === direct.length &&
    JSON.stringify(workshop).length < 30000
  ) {
    try {
      workshopLock = roomWorkshopLock(material.lockfile)
    } catch {
      /* This installation can still share its exact snapshot. */
    }
  }
  return {
    bundle,
    share: {
      installationVersion: info.environmentVersion,
      ...(workshopLock
        ? {
            workshop,
            workshopLock,
          }
        : {}),
    },
  }
}
