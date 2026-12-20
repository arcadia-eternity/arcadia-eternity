import type recipe from '../../expedition/standard-packages.ts'

export function stageExpeditionAssets(
  files: Map<string, string | Uint8Array>,
  base: typeof recipe.base,
  extensions: typeof recipe.extensions,
  toy?: boolean,
): Promise<void>
