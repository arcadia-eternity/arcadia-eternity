import { expect, it } from 'vitest'
import type { WorkshopProject } from '@arcadia-eternity/pack-loader/workshop'
import { workshopCoverUrl, workshopThumbnailUrl } from '../workshopFormat'

const project: WorkshopProject = {
  id: 'demo.package',
  kind: 'package',
  name: '@demo/package',
  source: { type: 'npm' },
  title: 'Demo',
  summary: '',
  authors: ['demo'],
  tags: [],
  official: false,
  featured: false,
}

it('derives fixed CDN paths for exact public npm and GitHub releases', () => {
  const version = '2.0.0-beta.1+build'
  const git: WorkshopProject = { ...project, source: { type: 'git', url: 'https://github.com/demo/package' } }
  const commit = 'a'.repeat(40)
  expect(workshopCoverUrl(project, { version })).toBe(
    'https://cdn.jsdelivr.net/npm/@demo/package@2.0.0-beta.1%2Bbuild/workshop-cover.png',
  )
  expect(workshopCoverUrl(git, { version })).toBe(
    'https://cdn.jsdelivr.net/gh/demo/package@v2.0.0-beta.1%2Bbuild/workshop-cover.png',
  )
  expect(workshopCoverUrl(git, { version, commit: commit.toUpperCase() })).toBe(
    `https://cdn.jsdelivr.net/gh/demo/package@${commit}/workshop-cover.png`,
  )
})

it('skips custom sources, invalid package names, and inexact versions', () => {
  const candidate = { version: '2.0.0' }
  const customNpm = { type: 'npm' as const, registry: 'https://packages.example.org/' }
  expect(workshopCoverUrl({ ...project, source: customNpm }, candidate)).toBeUndefined()
  const privateNpm = { type: 'npm' as const, url: 'https://packages.example.org/' }
  expect(workshopCoverUrl({ ...project, source: privateNpm }, candidate)).toBeUndefined()
  expect(workshopCoverUrl({ ...project, name: '@demo/package/extra' }, candidate)).toBeUndefined()
  expect(workshopCoverUrl(project, { version: 'latest' })).toBeUndefined()
  expect(workshopCoverUrl(project, { version: '^2.0.0' })).toBeUndefined()
  for (const url of [
    'https://codeberg.org/demo/repo',
    'https://github.com/demo/..',
    'https://github.com/demo/repo?x',
  ]) {
    expect(workshopCoverUrl({ ...project, source: { type: 'git', url } }, candidate)).toBeUndefined()
  }
})

it('requires a Git commit for list artwork while the exact tag is available in detail', () => {
  const git: WorkshopProject = { ...project, source: { type: 'git', url: 'https://github.com/demo/package' } }
  const release = { version: '1.0.0' }
  expect(workshopThumbnailUrl(git, release)).toBeUndefined()
  expect(workshopThumbnailUrl(git, { ...release, commit: 'a'.repeat(39) })).toBeUndefined()
  expect(workshopThumbnailUrl(git, { ...release, commit: 'A'.repeat(40) })).toBe(
    `https://cdn.jsdelivr.net/gh/demo/package@${'a'.repeat(40)}/workshop-cover-thumb.png`,
  )
  expect(workshopCoverUrl(git, release)).toBe('https://cdn.jsdelivr.net/gh/demo/package@v1.0.0/workshop-cover.png')
})
