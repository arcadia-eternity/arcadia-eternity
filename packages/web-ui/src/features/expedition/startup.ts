import { readBundledPacks } from '@/services/bundledPacks'
import recipe from '../../../../expedition/standard-packages.json'

export function startupSteps(web: boolean) {
  const extensionCount = recipe.extensions.length
  const content = !web
    ? ['读取本地环境']
    : [
        '读取基础包',
        ...Array.from({ length: extensionCount }, (_, i) => `加载扩展包（${i}/${extensionCount}）`),
        '组装对战环境',
      ]
  return ['读取玩家档案', ...content, '读取对战数据', '准备远征规则', '读取远征存档']
}

export async function readExtensions(signal: AbortSignal, advance?: () => void) {
  // Preserve manifest order even when archives finish out of order.
  return Promise.all(
    recipe.extensions.map(async pin => {
      const [pack] = await readBundledPacks([pin])
      signal.throwIfAborted()
      advance?.()
      return pack
    }),
  )
}
