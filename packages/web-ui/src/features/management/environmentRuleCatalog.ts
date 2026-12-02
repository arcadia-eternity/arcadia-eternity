import { maxSatisfying, satisfies } from 'semver'
import type {
  ManagedEnvironment,
  ManagedEnvironmentInstallation,
  ManagedReadyEnvironmentInstallation,
} from '@arcadia-eternity/protocol'
import type { InstalledContentPackage, PackageRuleCatalog } from '@/types/contentPackages'
import { parseDependencySpec, parseExactPackageSpec, satisfiesSpec } from '@arcadia-eternity/pack-loader/workshop'

type Member = PackageRuleCatalog['members'][number]
type Candidate = { member: Member; members: Member[] }

export type EditorPackage = Pick<InstalledContentPackage, 'id' | 'name' | 'version'> &
  Partial<Pick<InstalledContentPackage, 'contentIds' | 'ruleCatalog' | 'source' | 'graph' | 'namespace'>>

export function resolveDraftContent({
  rows,
  sources,
  materials,
  installations,
  origin,
  draft,
}: {
  rows: { name: string; version: string }[]
  sources: string[]
  materials: EditorPackage[]
  installations: ManagedEnvironmentInstallation[]
  origin?: ManagedReadyEnvironmentInstallation
  draft?: ManagedEnvironment
}) {
  // A captured archive and its pinned version can represent the same installation.
  const declaration = draft && draft.revision === origin?.draftRevision ? draft.document : origin?.document
  const packages = new Map(rows.map(row => [row.name.trim(), row.version.trim()]))
  const sameDocument =
    declaration &&
    rows.length === Object.keys(declaration.packages).length &&
    Object.entries(declaration.packages).every(([name, version]) => packages.get(name) === version) &&
    sources.length === declaration.sources.length &&
    declaration.sources.every(name => sources.includes(name))
      ? origin
      : undefined
  const candidates = new Map<string, Candidate[]>()
  function index(members: Member[]) {
    for (const member of members) {
      const entries = candidates.get(member.name) ?? []
      entries.push({ member, members })
      candidates.set(member.name, entries)
    }
  }
  function prepared(version: ManagedReadyEnvironmentInstallation) {
    if (version.members) index(version.members)
  }
  if (origin) prepared(origin)
  for (const item of materials) if (item.ruleCatalog) index(item.ruleCatalog.members)
  for (const item of installations) if (item.status === 'ready' && item !== origin) prepared(item)

  const selected = new Map<string, Candidate>()
  const conflicts = new Set<string>()
  const visited = new Set<Member>()
  function include(candidate: Candidate) {
    const { member, members } = candidate
    if (visited.has(member)) return
    visited.add(member)
    const previous = selected.get(member.namespace)
    if (previous) {
      if (previous.member.name !== member.name || previous.member.version !== member.version)
        conflicts.add(member.namespace)
    } else selected.set(member.namespace, candidate)
    for (const name of member.dependencies) {
      const dependency = members.find(entry => entry.name === name)
      if (dependency) include({ member: dependency, members })
    }
  }

  // Some older materials only carry IDs. Include their versions in the same selection as rule catalogs.
  const selectedPackages = new Map<string, { name: string; version: string; namespace?: string }>()
  const selectedPins = new Map<string, { resolved?: string; integrity?: string }>()
  const samePin = (a: { resolved?: string; integrity?: string }, b: { resolved?: string; integrity?: string }) =>
    a.resolved === b.resolved && a.integrity === b.integrity
  let allRootsResolved = true
  let explicitRootsResolved = true
  function select(name: string, range?: string) {
    const choices = candidates.get(name) ?? []
    const installed = materials.filter(pkg => pkg.name === name)
    const spec = parseDependencySpec(range)
    if (range && (spec?.type === 'git' || spec?.type === 'tarball')) {
      const matches = installed.filter(pkg => {
        const resolved = pkg.graph?.find(entry => entry.name === name && entry.version === pkg.version)?.resolved
        if (resolved) return satisfiesSpec(pkg.version, range, resolved)
        const declared = parseExactPackageSpec(pkg.source?.spec)
        return declared?.name === name && declared.version === pkg.version && declared.source === range
      })
      const version =
        maxSatisfying(
          matches.map(pkg => pkg.version),
          spec.type === 'git' ? (spec.range ?? '*') : '*',
        ) ?? matches[0]?.version
      const selected = matches.find(pkg => pkg.version === version)
      if (selected) {
        const pin = selected.graph?.find(entry => entry.name === name && entry.version === selected.version)
        selectedPins.set(name, { resolved: pin?.resolved, integrity: pin?.integrity })
        const members = selected.ruleCatalog?.members
        const member = members?.find(entry => entry.name === name && entry.version === selected.version)
        if (members && member) {
          include({ member, members })
          for (const entry of members) {
            if (!visited.has(entry) || selectedPins.has(entry.name)) continue
            const pins = selected.graph?.filter(pin => pin.name === entry.name && pin.version === entry.version)
            if (pins?.length === 1) selectedPins.set(entry.name, pins[0])
          }
        } else selectedPackages.set(name, { name, version: selected.version, namespace: selected.namespace })
      } else if (declaration?.packages[name] === range && origin?.members) {
        const member = origin.members.find(entry => entry.name === name)
        if (member?.resolved && satisfiesSpec(member.version, range, member.resolved)) {
          selectedPins.set(name, member)
          include({ member, members: origin.members })
        } else explicitRootsResolved = false
      } else explicitRootsResolved = false
      return
    }
    const versions = new Set([...choices.map(({ member }) => member.version), ...installed.map(pkg => pkg.version)])
    const pinned = origin?.members?.find(member => member.name === name)?.version
    const keepLock =
      range === undefined
        ? declaration?.sources.includes(name)
        : pinned && (declaration?.packages[name] === range || satisfies(pinned, range))
    let version = keepLock ? pinned : undefined
    if (!version && range !== undefined) version = maxSatisfying([...versions], range) ?? undefined
    if (!version && range === undefined && versions.size === 1) version = [...versions][0]
    if (!version) {
      allRootsResolved = false
      return
    }
    const candidate = choices.find(({ member }) => member.version === version)
    if (candidate) include(candidate)
    else
      selectedPackages.set(name, {
        name,
        version,
        namespace: installed.find(pkg => pkg.version === version)?.namespace,
      })
  }
  for (const [name, range] of packages) if (range) select(name, range)
  for (const name of sources) select(name)
  const members = [...selected.values()].filter(({ member }) => !conflicts.has(member.namespace))
  for (const { member } of members) selectedPackages.set(member.name, member)
  function matchesPins(item: ManagedReadyEnvironmentInstallation) {
    if (!explicitRootsResolved) return false
    return [...selectedPackages.values()].every(pkg => {
      const pin = selectedPins.get(pkg.name) ?? members.find(({ member }) => member.name === pkg.name)?.member
      const capture = item.members?.find(member => member.name === pkg.name && member.version === pkg.version)
      const range = packages.get(pkg.name)
      const type = parseDependencySpec(range)?.type
      if (range && (type === 'git' || type === 'tarball')) {
        if (!capture?.resolved || !satisfiesSpec(pkg.version, range, capture.resolved)) return false
      }
      if (pin?.resolved || pin?.integrity) return !!capture && samePin(pin, capture)
      return type !== 'git' && type !== 'tarball'
    })
  }
  const matching = sameDocument && !conflicts.size && matchesPins(sameDocument) ? sameDocument : undefined
  if (matching?.members?.length) return { installation: matching, catalog: matching, packages: matching.members }
  // A new draft can use a captured catalog for the same complete package selection.
  // An unresolved root, a registered source, or conflicting captures have no verified catalog.
  const complete =
    allRootsResolved &&
    members.length > 0 &&
    !conflicts.size &&
    !sources.length &&
    rows.length === packages.size &&
    rows.every(row => row.version.trim() && selectedPackages.has(row.name.trim()))
  const captures = complete
    ? installations.filter(
        (item): item is ManagedReadyEnvironmentInstallation =>
          item.status === 'ready' &&
          matchesPins(item) &&
          item.members?.length === selectedPackages.size &&
          item.members.every(member => selectedPackages.get(member.name)?.version === member.version),
      )
    : []
  const catalog = matching ?? (new Set(captures.map(item => item.contentRevision)).size === 1 ? captures[0] : undefined)
  return {
    installation: matching,
    catalog,
    packages: [...selectedPackages.values()],
  }
}

export function rulePreviewIssue(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  if (message === 'ENVIRONMENT_TEAM_SELECTION_EXCEEDS_ROSTER') return '最少出战数量超过了队伍最多数量'
  return message.replace(/^ENVIRONMENT_REFERENCE_MISSING: /, '内容包中找不到引用：')
}
