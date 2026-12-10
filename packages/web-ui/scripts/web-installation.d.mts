export function buildWebInstallation(): Promise<{
  files: Map<string, string | Buffer>
  mediaTargets: { src: string; dest: string }[]
  dispose(): void
}>
