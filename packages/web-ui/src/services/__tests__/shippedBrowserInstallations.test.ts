import { expect, it } from 'vitest'
import { newerShippedRecipe } from '../shippedBrowserInstallations'

it.each([
  ['builtin-server', 'default'],
  ['training-120', 'training-120'],
  ['random-battle', 'random-battle'],
])('updates %s across community releases while leaving copies and other sources alone', (id, slug) => {
  const name = `@arcadia-eternity/environment-${slug}`
  const version = '6.9.0'
  const installed = {
    name,
    version,
    resolved: `https://registry.npmjs.org/${name}/-/environment-${slug}-${version}.tgz`,
  }
  const community = (pack: string, release: string) => ({
    name: `@arcadia-eternity/${pack}-community`,
    version: release,
    resolved: `https://github.com/arcadia-eternity/${pack}-community-pack/releases/download/v${release}/arcadia-eternity-${pack}-community-${release}.tgz`,
  })
  const info = {
    id: `workshop:${id}`,
    name: id,
    external: true,
    environmentPackage: installed,
    environmentVersion: 'previous',
    gameplayRevision: 'previous',
    editRevision: 'edit-1',
    direct: [installed],
    packages: [
      installed,
      { name: '@arcadia-eternity/data-pack-base', version },
      community('golden-zodiac', '0.1.3'),
      community('seven-purgatories', '0.1.3'),
      community('celestial-guardians', '0.1.4'),
    ],
  }
  const next = { id, name, version: '6.9.1' }
  expect(newerShippedRecipe({ ...info, packages: info.packages.slice(0, 2) }, [next])).toEqual(next)
  expect(newerShippedRecipe(info, [next])).toEqual(next)
  const rollback = { ...next, version: '6.8.0' }
  expect(newerShippedRecipe(info, [rollback])).toBeUndefined()
  expect(newerShippedRecipe(info, [rollback], version)).toEqual(rollback)
  expect(newerShippedRecipe(info, [rollback], '7.0.0')).toBeUndefined()
  expect(newerShippedRecipe({ ...info, id: 'copy' }, [rollback], version)).toBeUndefined()
  const npm = info.packages.map(pkg =>
    pkg.name.endsWith('-community')
      ? {
          ...pkg,
          resolved: `https://registry.npmjs.org/${pkg.name}/-/${pkg.name.split('/')[1]}-${pkg.version}.tgz`,
        }
      : pkg,
  )
  expect(newerShippedRecipe({ ...info, packages: npm }, [next])).toEqual(next)
  expect(newerShippedRecipe({ ...info, packages: npm.slice(0, -1) }, [next])).toBeUndefined()
  expect(newerShippedRecipe({ ...info, external: false }, [next])).toBeUndefined()
  const packages = info.packages.map(pkg =>
    pkg.name.endsWith('golden-zodiac-community') ? { ...pkg, resolved: 'https://example.org/pack.tgz' } : pkg,
  )
  expect(newerShippedRecipe({ ...info, packages }, [next])).toBeUndefined()
})
