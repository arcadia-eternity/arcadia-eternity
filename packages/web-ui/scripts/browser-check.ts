import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { getUserAgentRegex } from 'browserslist-useragent-regexp'
import type { Plugin } from 'vite'
import { minimum, modernTargets } from './browser-targets.ts'

export function browserCheck() {
  // A single OR across engines would let Edge pass on its Chrome token.
  const checks = modernTargets.map(browsers => {
    const regex = getUserAgentRegex({ browsers, allowHigherVersions: true, ignoreMinor: false })
    return browsers.split(' ')[0] + ': ' + regex
  })
  const notice = readFileSync(resolve(import.meta.dirname, '../src/bootstrap/browser-check.html'), 'utf8')
    .replace('__MINIMUM__', JSON.stringify(minimum))
    .replace('__SUPPORTED__', () => '{' + checks.join(',') + '}')

  return {
    name: 'arcadia-browser-check',
    transformIndexHtml: {
      order: 'post',
      handler(this: void, html, context) {
        const toy = context.filename.endsWith('/toy.html')
        if (!toy && !context.filename.endsWith('/index.html')) return
        const entry = context.chunk?.fileName ?? (toy ? 'src/features/expedition/toy.ts' : 'src/bootstrap/entry.ts')
        // Keep Vite's resolved URL (including Toy's relative base), polyfill order
        // and module preloads. Delay evaluation of the entire graph, including Vue.
        let url: string | undefined
        const page = html.replace(/<script type="module"[^>]* src="([^"]+)"><\/script>/g, (tag, src: string) => {
          if (!src.split(/[?#]/, 1)[0].endsWith('/' + entry)) return tag
          url = src
          return '<link rel="modulepreload" crossorigin href="' + src + '">'
        })
        if (!url) throw new Error('Missing browser entry: ' + entry)
        return page.replace(
          '</body>',
          () => notice.replace('__TOY__', String(toy)).replace('__ENTRY__', JSON.stringify(url)) + '</body>',
        )
      },
    },
  } satisfies Plugin
}
