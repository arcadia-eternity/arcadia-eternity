export function stageBundledArchives(
  files: Map<string, string | Buffer>,
  toy?: boolean,
): Promise<Record<string, string>>
export function buildWebInstallation(toy?: boolean): Promise<{
  files: Map<string, string | Buffer>
  mediaTargets: { src: string; dest: string }[]
  dispose(): void
}>
