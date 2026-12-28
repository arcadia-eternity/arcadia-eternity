export function stageBundledArchives(
  files: Map<string, string | Buffer>,
  toy?: boolean,
): Promise<Record<string, string>>
export function assertArchiveDistribution(
  files: Map<string, string | Buffer>,
  bundle: Record<string, { type: 'asset'; source: string | Uint8Array } | { type: 'chunk'; code: string }>,
): void
export function buildWebInstallation(toy?: boolean): Promise<{
  files: Map<string, string | Buffer>
  mediaTargets: { src: string; dest: string }[]
  dispose(): void
}>
