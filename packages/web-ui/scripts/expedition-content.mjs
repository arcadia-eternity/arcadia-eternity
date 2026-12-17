import { fileURLToPath } from 'node:url'
import { withShippedEnvironmentProject } from '@arcadia-eternity/pack-loader/node'
import { buildWebContent } from './build-web-content.mjs'

// Both distributions use this immutable local environment, regardless of the selected room or workspace.
export function expeditionContent() {
  const root = fileURLToPath(new URL('../../../packs/base/', import.meta.url))
  return withShippedEnvironmentProject(root, async project => {
    const prepared = await buildWebContent(project)
    try {
      const { content, resources, runtimeRevision } = JSON.parse(prepared.files.get('environment/catalog.json'))
      const locale = content.locales.bundles['zh-CN']
      const names = Object.fromEntries(
        [...content.species, ...content.skills].map(({ id }) => [
          id,
          locale.species[id]?.name ?? locale.skill[id]?.name ?? id,
        ]),
      )
      const categories = Object.fromEntries(content.skills.map(skill => [skill.id, skill.category]))
      const hashes = new Map(resources.filter(r => r.kind === 'http').map(r => [r.source, r.sha256]))
      const artwork = {}
      for (const { id, presentation } of content.species) {
        const battle = presentation?.battle
        if (battle?.renderer !== 'seer2-swf') continue
        const hash = hashes.get(battle.source)
        if (hash) artwork[id] = { portrait: battle.fallback, movie: battle.source, hash }
      }
      return new Map([
        ['expedition/catalog.json', JSON.stringify({ revision: runtimeRevision, names, categories, artwork })],
        ['expedition/runtime.json', prepared.files.get('environment/runtime.json')],
      ])
    } finally {
      await prepared.dispose()
    }
  })
}

export function expeditionMovieHashes(files) {
  const { artwork } = JSON.parse(files.get('expedition/catalog.json'))
  return [...new Set(Object.values(artwork).map(art => art.hash))]
}
