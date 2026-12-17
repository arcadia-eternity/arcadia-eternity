import { expect, it } from 'vitest'
import { readBundledPacks } from '@arcadia-eternity/pack-loader/browser-install'
import recipe from '../../../../../expedition/standard-packages.json'
import { releaseMedia } from '../releaseMedia'

it('resolves every shipped expedition resource with the same digest before and after namespacing', async () => {
  const missing: string[] = []
  const omitted: string[] = []
  for (const { namespace, files } of await readBundledPacks(recipe.extensions)) {
    const read = (path: string) => JSON.parse(new TextDecoder().decode(files.get(path)))
    const rows: { id: string; kind: string; source: string; sha256?: string }[] = read(
      read('package.json').arcadia.presentation,
    ).resources
    const remote = rows.filter(row => row.kind === 'http')
    const id = (key: string) => namespace + ':' + key
    const namespaced = remote.map(row => ({ ...row, id: id(row.id) }))
    missing.push(...namespaced.filter(row => !row.sha256).map(r => r.id))
    const manifest = releaseMedia(remote, namespace, source =>
      omitted.push(id(remote.find(r => r.source === source)!.id)),
    )
    expect(releaseMedia(namespaced)).toEqual(manifest.map(row => ({ ...row, id: id(row.id) })))
    for (const row of manifest) expect(row.sha256).toMatch(/^[a-f0-9]{64}$/)
  }
  expect(missing.sort()).toEqual(Object.keys(recipe.media).sort())
  expect(omitted).toEqual(['northern-spirit-beasts-community:sfx-13103'])
  expect(() => releaseMedia([{ kind: 'http', source: 'unlisted', id: 'unknown' }])).toThrow(
    /Missing expedition asset hash/,
  )
})

it('rejects modified pins and unlisted archives', async () => {
  const [pack] = recipe.extensions
  await expect(readBundledPacks([{ ...pack, integrity: pack.integrity.slice(0, -2) }])).rejects.toThrow(
    /INTEGRITY_MISMATCH/,
  )
  await expect(readBundledPacks([{ ...pack, namespace: 'unlisted' }])).rejects.toThrow(/DEPENDENCY_MISMATCH/)
})
