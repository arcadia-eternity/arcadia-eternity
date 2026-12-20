export function stageBundledArchives(files: Map<string, string | Buffer>): Promise<Record<string, string>>
export function buildWebInstallation(): Promise<{
  files: Map<string, string | Buffer>
  mediaTargets: { src: string; dest: string }[]
  dispose(): void
}>
