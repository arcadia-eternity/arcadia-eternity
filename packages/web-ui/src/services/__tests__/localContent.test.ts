import { afterEach, expect, it, vi } from 'vitest'
import * as library from '../browserWorkshopLibrary'
import * as bundled from '../preparedWebEnvironment'
import { acquireLocalContentVersion, listPlayableBrowserEnvironments } from '../localContent'

afterEach(() => vi.restoreAllMocks())

it.each([false, true])(
  'resolves an installed version independently of the bundled catalog (configured = %s)',
  async configured => {
    const entry = {
      id: 'workshop:cup',
      name: '杯赛',
      environmentVersion: 'cup-1',
      gameplayRevision: 'game',
      editRevision: 'edit-1',
      direct: [],
      packages: [],
    }
    vi.spyOn(library, 'listBrowserEnvironments').mockResolvedValue([entry])
    vi.spyOn(bundled, 'hasPreparedWebEnvironment').mockReturnValue(configured)
    const catalog = vi.spyOn(bundled, 'readPreparedWebCatalog').mockRejectedValue(new Error('catalog offline'))
    const installation = {
      environmentId: entry.id,
      environmentName: entry.name,
      environmentVersion: entry.environmentVersion,
      gameplayRevision: entry.gameplayRevision,
      draftRevision: undefined,
      packages: [],
      rules: { schemaVersion: 1 as const },
      content: { species: [], skills: [], marks: [] },
      resources: [],
      effectIds: undefined,
      effectMarkRelations: undefined,
      readRuntime: vi.fn(),
      release: vi.fn(),
    }
    const acquire = vi.spyOn(library, 'acquireBrowserEnvironment').mockResolvedValue(installation)
    expect(await listPlayableBrowserEnvironments()).toEqual({ entries: [entry], defaultId: entry.id })
    expect(await acquireLocalContentVersion('cup-1')).toBe(installation)
    expect(acquire).toHaveBeenCalledExactlyOnceWith('workshop:cup')
    expect(catalog).toHaveBeenCalledTimes(0)
  },
)
