import type { Plugin } from 'vite'
import { expeditionRelease } from '../../../scripts/expedition-release.ts'

// Keep the author modules exclusively in the dedicated standard Worker.
// No package JS is evaluated during preparation, discovery or client startup.
export function expeditionPlugin() {
  let release: ReturnType<typeof expeditionRelease> | undefined
  const prefix = 'virtual:expedition/'
  return (): Plugin => ({
    name: 'expedition-release',
    resolveId(id) {
      if (id.startsWith(prefix)) return '\0' + id
    },
    async load(id) {
      if (!id.startsWith('\0' + prefix)) return
      const { digest, modules, swfs, purgatoryGroups } = await (release ??= expeditionRelease())
      const name = id.slice(prefix.length + 1)
      if (name === 'purgatory-groups') return 'export default ' + JSON.stringify(purgatoryGroups)
      if (name === 'manifest')
        return 'export const digest=' + JSON.stringify(digest) + ';export const movies=' + JSON.stringify(swfs)
      if (name === 'effects')
        return [
          ...modules.map((_, i) => 'import * as m' + i + ' from "' + prefix + i + '"'),
          'export default {environmentSha256:' +
            JSON.stringify(digest) +
            ',factories:new Map([' +
            modules.map((m, i) => '[' + JSON.stringify(m.id) + ',m' + i + ']').join(',') +
            '])}',
        ].join('\n')
      const item = modules[Number(name)]
      if (!item) throw Error('Unknown expedition module')
      return item.source
    },
  })
}
