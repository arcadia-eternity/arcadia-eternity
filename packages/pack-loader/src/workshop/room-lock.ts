import { isExactVersion, isNpmName } from './metadata'
import { matchesWorkshopSource, parseDependencySpec, parseLockedGit } from './specs'
import type { WorkshopView } from './client'

const base = '@arcadia-eternity/data-pack-base'
const candidate = /^file:candidates\/[\w.-]+\.tgz$/
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
function invalid(): never {
  throw new Error('环境锁文件不支持工坊重建，请从房主获取')
}

/** Share only solver inputs. A room cannot add a Git origin to the receiver's workshop. */
export function roomWorkshopLock(raw: string, view?: WorkshopView): string {
  if (raw.length > 1024 * 1024) invalid()
  const lock: unknown = JSON.parse(raw)
  if (
    !record(lock) ||
    ![2, 3].includes(Number(lock.lockfileVersion)) ||
    !record(lock.packages) ||
    !record(lock.packages[''])
  )
    invalid()
  const packages = Object.create(null) as Record<string, Record<string, unknown>>
  function allowed(name: string, spec: string, resolved: boolean) {
    if (candidate.test(spec)) return true
    if (name === base && spec === 'file:host-base.tgz') return true
    const project = view?.index.projects.find(item => item.name === name)
    if (resolved) {
      if (parseLockedGit(spec)) return !view || (!!project && matchesWorkshopSource(project, spec))
      return matchesWorkshopSource(project ?? { name, source: { type: 'npm' } }, spec)
    }
    const parsed = parseDependencySpec(spec)
    return (
      parsed?.type === 'range' ||
      (parsed?.type === 'git' &&
        (!view || (project?.source.type === 'git' && project.source.url === parsed.repository)))
    )
  }
  for (const [location, row] of Object.entries(lock.packages)) {
    if (!record(row) || row.link) invalid()
    const entry: Record<string, unknown> = {}
    if (location) {
      const names = location.split(/(?:^|\/)node_modules\//)
      if (names.shift() !== '' || !names.length || !names.every(isNpmName)) invalid()
      const name = row.name ?? names[names.length - 1]
      if (
        !isNpmName(name) ||
        !isExactVersion(row.version) ||
        typeof row.resolved !== 'string' ||
        !allowed(name, row.resolved, true)
      )
        invalid()
      if (
        !parseLockedGit(row.resolved) &&
        (typeof row.integrity !== 'string' || !/^sha512-[a-zA-Z0-9+/]{86}==$/.test(row.integrity))
      )
        invalid()
      Object.assign(entry, { version: row.version, resolved: row.resolved })
      if (row.name) entry.name = name
      if (row.integrity !== undefined) {
        if (typeof row.integrity !== 'string' || !/^sha512-[a-zA-Z0-9+/]{86}==$/.test(row.integrity)) invalid()
        entry.integrity = row.integrity
      }
      for (const flag of ['optional', 'peer', 'dev', 'devOptional']) if (row[flag] === true) entry[flag] = true
      for (const field of ['os', 'cpu', 'libc'])
        if (Array.isArray(row[field]) && row[field].every(s => typeof s === 'string')) entry[field] = row[field]
    }
    for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
      const deps = row[field]
      if (deps === undefined) continue
      if (!record(deps)) invalid()
      for (const [name, spec] of Object.entries(deps))
        if (!isNpmName(name) || typeof spec !== 'string' || !allowed(name, spec, false)) invalid()
      entry[field] = deps
    }
    if (record(row.peerDependenciesMeta)) {
      entry.peerDependenciesMeta = Object.fromEntries(
        Object.entries(row.peerDependenciesMeta)
          .filter(([key, value]) => isNpmName(key) && record(value) && value.optional === true)
          .map(([key]) => [key, { optional: true }]),
      )
    }
    packages[location] = entry
  }
  const text = JSON.stringify({ lockfileVersion: 3, packages })
  if (text.length > 32768) invalid()
  return text
}
