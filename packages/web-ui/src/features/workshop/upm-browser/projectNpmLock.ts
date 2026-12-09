import type { RootManifest } from 'upm/resolver'
import { baseLocation, baseName, dependencyFields } from '../browserPackages'
import { dependencyEntries, packageManifest, type NpmLock } from './npmLock'
import type { UpmPackage } from './worker'

/** Place UPM's exact edges into npm's logical node_modules layout. Keep paths already pinned by npm. */
export function projectNpmLock(
  root: RootManifest,
  previous: NpmLock | undefined,
  installed: { packages: UpmPackage[]; direct: Record<string, string> },
  provenance: ReadonlyMap<string, string>,
  changed: ReadonlySet<string>,
) {
  const pins = { ...previous?.packages, '': root } as NpmLock['packages']
  for (const location of Object.keys(pins)) {
    const top = /^(node_modules\/(?:@[^/]+\/)?[^/]+)\/node_modules\//.exec(location)?.[1]
    if (top && changed.has(top.slice('node_modules/'.length))) delete pins[location]
  }
  const rows = new Map(installed.packages.map(row => [row.location, row]))
  const placements = new Map<string, UpmPackage>()
  const rootEntries = new Map(dependencyEntries(root).map(entry => [entry.name, entry]))
  const same = (location: string, row: UpmPackage) => {
    const pin = pins[location]
    return (
      pin &&
      pin.version === row.version &&
      pin.resolved === (provenance.get(row.resolved) ?? row.resolved) &&
      (pin.integrity === row.integrity || location === baseLocation)
    )
  }
  function place(location: string, name: string, row: UpmPackage) {
    if (placements.get(location) === row) return
    if (placements.has(location)) throw new Error('UPM 依赖无法保留为 npm 布局：' + location)
    const manifest = packageManifest(row.files.get('package.json'))
    if (manifest.name !== row.name || manifest.version !== row.version) throw new Error('UPM 包身份不匹配：' + name)
    const resolved = provenance.get(row.resolved) ?? row.resolved
    const { dependencies, optionalDependencies, peerDependencies, peerDependenciesMeta } = manifest
    pins[location] = {
      ...(name !== row.name && { name: row.name }),
      version: row.version,
      resolved,
      integrity: row.integrity,
      dependencies,
      optionalDependencies,
      peerDependencies,
      peerDependenciesMeta,
    }
    placements.set(location, row)
  }
  for (const [name, path] of Object.entries(installed.direct)) {
    const location = 'node_modules/' + name
    if (pins[location] && !changed.has(name)) continue
    place(location, name, rows.get(path)!)
  }
  for (const [name, entry] of rootEntries) {
    if (changed.has(name) && !Object.hasOwn(installed.direct, name) && entry.optional)
      delete pins['node_modules/' + name]
  }
  const edges = new Map<string, Record<string, string>>()
  for (const [location, row] of placements) {
    const selected: Record<string, string> = Object.create(null)
    for (const [name, path] of Object.entries(row.dependencies)) {
      const child = rows.get(path)!
      const top = 'node_modules/' + name
      let out = top
      if (name !== baseName) {
        const pin = pins[location]
        const peer =
          Object.hasOwn(pin.peerDependencies ?? {}, name) &&
          !dependencyFields.slice(0, 2).some(field => Object.hasOwn(pin[field] ?? {}, name))
        const parentIndex = location.lastIndexOf('/node_modules/')
        const parent = peer ? (parentIndex < 0 ? '' : location.slice(0, parentIndex)) : location
        const local = parent ? parent + '/' + top : top
        if (pins[local] && !same(local, child) && local !== top) throw new Error('npm 依赖位置冲突：' + local)
        if (!same(top, child) && pins[top]) out = local
        if (pins[out] && !same(out, child)) throw new Error('npm 依赖版本冲突：' + name)
        if (!pins[out]) place(out, name, child)
      }
      selected[name] = out
    }
    edges.set(location, selected)
  }
  return { lockfileVersion: 3, packages: pins, edges }
}
