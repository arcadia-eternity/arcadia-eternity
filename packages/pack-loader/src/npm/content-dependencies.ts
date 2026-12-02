import type { InstalledNpmPackage } from './inspect'

/** Registration follows npm's physical edges through ordinary packages up to the next content provider. */
export function contentDependencies(pkg: InstalledNpmPackage, byLocation: ReadonlyMap<string, InstalledNpmPackage>) {
  const dependencies = new Set<string>()
  const visited = new Set<string>()
  function visit(location: string) {
    if (visited.has(location)) return
    visited.add(location)
    const target = byLocation.get(location)
    if (!target) return
    if (target.manifest || target.officialHost) dependencies.add(target.name)
    else Object.values(target.dependencies).forEach(visit)
  }
  Object.values(pkg.dependencies).forEach(visit)
  return [...dependencies].sort()
}
