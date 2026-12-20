import { expect, it, vi } from 'vitest'
import { checkArcadiaVersion } from '../src/npm/manifest'
import { npmVersionLister } from '../src/workshop/client'

vi.mock('../package.json', () => ({ default: { version: '8.0.0', arcadiaEngineVersion: '7.0.1' } }))

it('checks installed packages against the engine even when the loader is a major release ahead', () => {
  expect(() => checkArcadiaVersion('sample', { arcadia: '^7.0.1' })).not.toThrow()
  expect(() => checkArcadiaVersion('sample', { arcadia: '^8.0.0' })).toThrow(
    expect.objectContaining({ code: 'ARCADIA_VERSION_INCOMPATIBLE' }),
  )
})

it('keeps workshop update eligibility consistent with installation', async () => {
  const metadata = {
    versions: {
      '1.0.0': { engines: { arcadia: '^7.0.0' } },
      '2.0.0': { engines: { arcadia: '^8.0.0' } },
    },
  }
  const list = npmVersionLister(undefined, async () => new TextEncoder().encode(JSON.stringify(metadata)))
  const versions = await list(
    {
      id: 'example.sample',
      name: 'sample',
      kind: 'package',
      source: { type: 'npm' },
      title: 'Sample',
      summary: '',
      authors: [],
      tags: [],
      official: false,
      featured: false,
    },
    new AbortController().signal,
  )
  expect(versions).toEqual([{ version: '2.0.0', updateEligible: false }, { version: '1.0.0' }])
})
