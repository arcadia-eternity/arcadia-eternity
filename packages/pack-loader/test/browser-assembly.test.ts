import { expect, it } from 'vitest'
import { sha256Hex } from '@arcadia-eternity/const'
import { buildDisplayCatalog, buildDisplayCatalogInBatches } from '../src/display-catalog'
import { assembleInstallation, installationDigest } from '../src/npm/assemble'
import { readManifest } from '../src/npm/manifest'
import { createDraft } from '../src/works/model'

const bytes = new Uint8Array([1, 2, 3])
const hash = sha256Hex(bytes)

function extension(name: string) {
  const draft = createDraft(name, name)
  draft.data.marks.push({ id: 'badge' })
  draft.assets.push({ id: 'badge', variant: 'default', mime: 'image/png', bytes: bytes.length, sha256: hash })
  return {
    name,
    version: '1.0.0',
    location: 'node_modules/' + name,
    dependencies: {},
    manifest: readManifest({
      formatVersion: 1,
      projectId: name,
      namespace: name,
      content: 'content.json',
      assets: { [hash]: 'badge.png' },
    }),
    draft,
  }
}

it('shares one base snapshot within an installation and revalidates changed inputs on the next one', async () => {
  const mark = { id: 'base-mark' }
  const host = {
    build: { formatVersion: 1, coreBuildId: 'a'.repeat(64), registryBuildId: 'b'.repeat(64) } as const,
    base: { marks: [mark], species: [], skills: [] },
    templates: [],
  }
  const packages = [extension('first'), extension('second')]
  const members = packages.map(pkg => ({ name: pkg.name, dependencies: [] }))
  const read = async () => {
    throw Error('unexpected file')
  }
  const steps: string[] = []
  async function assemble(checkpoint?: () => Promise<void>) {
    const installation = { packages, members, digest: await installationDigest(packages) }
    return assembleInstallation(
      host,
      installation,
      {},
      read,
      async pkg => {
        steps.push(pkg.name)
        return bytes
      },
      checkpoint,
    )
  }
  const initial = await assemble()
  steps.length = 0
  const batched = await assemble(async () => {
    if (steps.at(-1) === 'first') {
      steps.push('edit')
      mark.id = 'changed'
    }
  })
  expect(steps).toEqual(['first', 'edit', 'second'])
  expect(batched.sandbox).toStrictEqual(initial.sandbox)
  expect(batched.content.marks.map(row => row.id)).toEqual(['base-mark', 'first:badge', 'second:badge'])
  const next = await assemble()
  expect(next.revision).not.toBe(initial.revision)
  expect(next.content.getMark('changed').id).toBe('changed')
  packages[1].draft.data.marks.push({ id: 'badge' })
  await expect(assemble(async () => {})).rejects.toMatchObject({
    diagnostics: [{ code: 'DUPLICATE_ID', projectId: 'second', path: 'data.marks' }],
  })
})

it('keeps defaults and coercion across display batches and stops before a later invalid record on cancellation', async () => {
  const skills = Array.from({ length: 128 }, (_, i) => ({ id: 'move-' + i, element: 'Normal', power: '17' }))
  const data = { skills, marks: [], species: [] }
  let completed = 0
  const display = await buildDisplayCatalogInBatches(async () => {
    completed++
  }, data)
  expect(completed).toBeGreaterThan(1)
  expect(display).toStrictEqual(buildDisplayCatalog(data))
  expect(display.skills.at(-1)).toMatchObject({ id: 'move-127', power: 17, accuracy: 100 })
  skills.at(-1)!.power = '-1'
  const cancelled = Error('cancelled')
  await expect(
    buildDisplayCatalogInBatches(async () => {
      throw cancelled
    }, data),
  ).rejects.toBe(cancelled)
  await expect(buildDisplayCatalogInBatches(async () => {}, data)).rejects.toThrow('Validation failed: /power')
  expect(() => buildDisplayCatalog(data)).toThrow('Validation failed: /power')
})
