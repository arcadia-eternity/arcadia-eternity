export function buildWebContent(
  projectDirectory: string,
  root?: string,
): Promise<{
  files: Map<string, string>
  mediaTargets: { src: string; dest: string }[]
  dispose(): Promise<void> | undefined
}>
