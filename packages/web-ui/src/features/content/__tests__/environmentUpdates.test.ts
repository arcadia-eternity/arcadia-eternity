import { expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import type { ManagedReadyEnvironmentInstallation } from '@arcadia-eternity/protocol'
import type { ManagedEnvironment } from '@/types/management'
import type { WorkshopSummary } from '@/types/workshop'
import { createWorkshopSource } from '../../workshop/workshopSource'
import { findEnvironmentUpdates, updatedEnvironmentDocument } from '../environmentUpdates'
import EnvironmentDependencyUpdates from '../EnvironmentDependencyUpdates.vue'

const draft: ManagedEnvironment = {
  revision: 'revision-1',
  document: {
    schemaVersion: 2,
    id: 'training',
    name: '练习场',
    requires: { engine: '4', capabilities: [] },
    packages: { ice: '^1', fork: '^1' },
    sources: ['forest'],
    rules: { schemaVersion: 1, team: { maxSize: 3 } },
  },
}
const member = (name: string, direct: boolean, resolved: string) => ({
  name,
  direct,
  resolved,
  version: '1.0.0',
  projectId: name,
  namespace: name,
  dependencies: [],
  requiredBy: [],
})
const installed: ManagedReadyEnvironmentInstallation = {
  environmentId: 'training',
  workspaceId: 'local',
  draftRevision: draft.revision,
  document: draft.document,
  installationId: 'install-1',
  contentRevision: 'content-1',
  createdAt: 1,
  status: 'ready',
  packages: [],
  members: [
    member('ice', true, 'https://registry.npmjs.org/ice/-/ice-1.0.0.tgz'),
    member('forest', true, 'git+https://github.com/demo/forest.git#' + 'a'.repeat(40)),
    member('leaf', false, 'https://registry.npmjs.org/leaf/-/leaf-1.0.0.tgz'),
    member('fork', true, 'https://other.example/fork.tgz'),
  ],
}
function fixture() {
  const workshop = createWorkshopSource()
  const view: WorkshopSummary = {
    registry: 'official',
    official: true,
    freshness: 'fresh',
    revokedInstalled: [],
    revocations: [{ name: 'ice', version: '2.0.0', reason: '撤销', revokedAt: '2026-12-01' }],
    projects: ['ice', 'forest', 'leaf', 'fork'].map(name => ({
      id: 'demo.' + name,
      name,
      kind: 'package',
      title: name,
      summary: '',
      authors: [],
      tags: [],
      official: false,
      featured: false,
      source: name === 'forest' ? { type: 'git', url: 'https://github.com/demo/forest' } : { type: 'npm' },
    })),
  }
  vi.spyOn(workshop, 'view').mockResolvedValue(view)
  vi.spyOn(workshop, 'versions').mockResolvedValue(['3.0.0-beta.1', '2.0.0', '1.1.0'].map(version => ({ version })))
  vi.spyOn(workshop, 'install').mockResolvedValue({ packageId: 'cached' })
  return workshop
}
it('opens the environment update picker and submits only explicitly checked releases', async () => {
  const workshop = fixture()
  const apply = vi.fn(async () => true)
  vi.stubGlobal('arcadiaDesktop', {
    workshop: async (input: { action: string; name: string }) => {
      if (input.action === 'registries') return { result: { registries: await workshop.registries() } }
      if (input.action === 'refresh') return { result: await workshop.view('official', true) }
      return { result: { versions: await workshop.versions('official', input.name) } }
    },
  })
  const page = mount(EnvironmentDependencyUpdates, {
    props: { environment: draft, installation: installed, busy: false, apply, applyError: '' },
    attachTo: document.body,
  })
  try {
    await flushPromises()
    expect(page.get('button').text()).toContain('可更新依赖（2）')
    await page.get('button').trigger('click')
    await flushPromises()
    const confirm = [...document.querySelectorAll('button')].find(item => item.textContent?.trim() === '应用所选更新')!
    expect(confirm.disabled).toBe(true)
    document.querySelector<HTMLInputElement>('.dependency-update input')!.click()
    await flushPromises()
    const selectAll = document.querySelector<HTMLInputElement>('.selection-heading input')!
    expect(document.querySelector('.selection-heading .is-indeterminate')).not.toBeNull()
    selectAll.click()
    await flushPromises()
    expect(document.querySelectorAll('.dependency-update input:checked')).toHaveLength(2)
    expect(apply).not.toHaveBeenCalled()
    selectAll.click()
    await flushPromises()
    expect(confirm.disabled).toBe(true)
    document.querySelector<HTMLInputElement>('.dependency-update input')!.click()
    await flushPromises()
    confirm.click()
    await flushPromises()
    expect(apply).toHaveBeenCalledWith(
      draft,
      [expect.objectContaining({ current: '1.0.0', version: '1.1.0' })],
      undefined,
    )
  } finally {
    page.unmount()
    vi.unstubAllGlobals()
  }
})
it('checks only direct dependencies from matching sources and retains all unselected environment settings', async () => {
  const workshop = fixture()
  const { updates, errors } = await findEnvironmentUpdates(
    draft,
    installed,
    workshop,
    undefined,
    vi.fn(),
    new AbortController().signal,
  )
  expect(errors).toEqual([])
  expect(updates.map(item => [item.project.name, item.version])).toEqual([
    ['ice', '1.1.0'],
    ['forest', '2.0.0'],
  ])
  expect(workshop.versions).toHaveBeenCalledTimes(2)
  const document = await updatedEnvironmentDocument(reactive(draft), updates.slice(1), workshop)
  expect(workshop.install).toHaveBeenCalledExactlyOnceWith({
    action: 'install',
    registry: 'official',
    name: 'forest',
    expectedSource: 'https://github.com/demo/forest',
    version: '2.0.0',
  })
  expect(document).toEqual({
    ...draft.document,
    sources: [],
    packages: { ...draft.document.packages, forest: 'git+https://github.com/demo/forest.git#semver:2.0.0' },
  })
  expect(draft.document.sources).toEqual(['forest'])
})
it('does not produce a changed environment when acquiring a later selected release fails', async () => {
  const workshop = fixture()
  const { updates } = await findEnvironmentUpdates(
    draft,
    installed,
    workshop,
    undefined,
    vi.fn(),
    new AbortController().signal,
  )
  vi.mocked(workshop.install).mockResolvedValueOnce({ packageId: 'ice' }).mockRejectedValueOnce(new Error('offline'))
  await expect(updatedEnvironmentDocument(draft, updates, workshop)).rejects.toThrow('offline')
  expect(draft.document.packages).toEqual({ ice: '^1', fork: '^1' })
})
it('offers a newer browser environment recipe from its installed source', async () => {
  const workshop = fixture()
  const view = await workshop.view('official', true)
  const recipe = { ...view.projects[0]!, kind: 'environment' as const }
  vi.mocked(workshop.view).mockResolvedValue({ ...view, projects: [recipe] })
  const findUpdates = (source: typeof workshop, resolved: string) =>
    findEnvironmentUpdates(
      draft,
      { ...installed, members: [member(recipe.name, true, resolved)] },
      source,
      undefined,
      vi.fn(),
      new AbortController().signal,
    )
  const browser = { ...workshop, installTarget: 'browser' as const }
  const pin = 'https://registry.npmjs.org/ice/-/ice-1.0.0.tgz'
  expect((await findUpdates(browser, pin)).updates).toMatchObject([{ project: recipe, version: '1.1.0' }])
  expect((await findUpdates(browser, 'file:candidates/ice.tgz')).updates).toEqual([])
  expect((await findUpdates({ ...workshop, installTarget: 'desktop' }, pin)).updates).toEqual([])
})
