import { expect, it, vi } from 'vitest'
import { SkinDefinitionSchema, SkinReleaseSchema, skinResourceIds } from '@arcadia-eternity/schema'
import { setServerContentText } from '@/i18n/serverContent'
import { mergeAppearance } from '@/utils/resourceResolver'
import {
  registerEnvironmentSkins,
  selectedSkin,
  showSkins,
  skinForForm,
  skinsForSpecies,
  type InstalledSkin,
} from '../skins'
import { createMediaPreloader } from '../environmentMedia'

const base: InstalledSkin = {
  id: 'spring',
  key: 'styles#spring',
  source: 'styles',
  version: '1.0.0',
  name: '春',
  species: 'garden:bud',
}

it('uses the current form default for every unmapped stage and restores the equipped appearance on return', () => {
  const normal = { ...base, icon: 'bud' }
  const transformed = { ...base, forms: { flower: { portrait: 'rose' }, fruit: { icon: 'apple' } } }
  expect(skinForForm(normal, 'flower')).toBeUndefined()
  expect(skinForForm(normal, base.species)?.icon).toBe('bud')
  expect(skinForForm(transformed, base.species)).toBeUndefined()
  expect(skinForForm(transformed, 'flower')?.portrait).toBe('rose')
  expect(skinForForm(transformed, 'fruit')?.portrait).toBeUndefined()
  expect(skinForForm(transformed, 'fruit')?.icon).toBe('apple')
  expect(skinForForm(transformed, 'branch')).toBeUndefined()
  expect(skinForForm(transformed, base.species)).toBeUndefined()
})

it('inherits only explicitly, merges action and skill slots, and replaces the model with its materials as a unit', () => {
  const skin: InstalledSkin = {
    ...base,
    icon: 'bud',
    cry: 'call',
    battle: { renderer: 'unity-mesh', source: 'mesh', materials: 'mat' },
    actions: { idle: 'rest', hit: 'ouch' },
    skills: { dash: { action: 'run', sfx: 'wind' } },
    forms: {
      first: { inherit: true },
      second: {
        inherit: true,
        actions: { idle: 'stand' },
        skills: { dash: { action: 'jump' } },
        battle: { renderer: 'seer2-swf', source: 'movie' },
      },
      third: { icon: 'third' },
    },
  }
  expect(skinForForm(skin, 'first')).toMatchObject({ battle: skin.battle, cry: 'call' })
  const second = skinForForm(skin, 'second')
  expect(second?.battle).toEqual({ renderer: 'seer2-swf', source: 'movie' })
  expect(second?.actions).toEqual({ idle: 'stand', hit: 'ouch' })
  expect(second?.skills?.dash).toEqual({ action: 'jump', sfx: 'wind' })
  expect(mergeAppearance({ cry: 'current' }, skinForForm(skin, 'third'))).toMatchObject({
    icon: 'third',
    cry: 'current',
  })
})

const definition = { id: base.id, name: base.name, species: base.species }
it('validates form-only resources, prevents nesting and rejects gameplay fields', () => {
  for (const forms of [{ [base.species]: {} }, { flower: { forms: {} } }, { flower: { level: 100 } }]) {
    expect(SkinDefinitionSchema.safeParse({ ...definition, forms }).success).toBe(false)
  }
  const skin = { ...definition, forms: { flower: { skills: { dash: { sfx: 'wind' } } } } }
  expect([...skinResourceIds([skin])]).toEqual(['wind'])
  expect(() =>
    SkinReleaseSchema.parse({
      format: 'arcadia.skins.v2',
      license: 'MIT',
      name: base.source,
      version: base.version,
      resources: [],
      skins: [skin],
    }),
  ).toThrow(/wind/)
})

it.each([false, true])(
  'preloads both stages and resolves only the equipped owner (already transformed: %s)',
  async transformed => {
    const catalog = { species: [], skills: [], marks: [] }
    const prefix = 'https://styles.test/' + transformed + '/'
    const pack = SkinReleaseSchema.parse({
      format: 'arcadia.skins.v2',
      license: 'MIT',
      name: base.source,
      version: base.version,
      resources: ['normal', 'active'].map(id => ({
        id,
        kind: 'http',
        source: prefix + id + '.ogg',
        mime: 'audio/ogg',
      })),
      skins: [{ ...definition, cry: 'normal', forms: { flower: { cry: 'active' }, fruit: { inherit: true } } }],
    })
    const release = registerEnvironmentSkins(catalog, 'test', [{ pack, urls: {} }])
    setServerContentText(catalog)
    const preloader = createMediaPreloader('test')
    const request = vi.fn(async (_url: string) => new Response('OggS'))
    vi.stubGlobal('fetch', request)
    try {
      const normal = selectedSkin(base.species, base.key)
      const active = selectedSkin('flower', base.key, base.species)
      expect(active?.cry).toMatch(/^arcadia-resource:/)
      expect(active?.cry).not.toEqual(normal?.cry)
      expect(selectedSkin('fruit', base.key, base.species)?.cry).toEqual(normal?.cry)
      expect(selectedSkin('flower', base.key, 'another')).toBeUndefined()
      // Older clients match the current species directly. Older servers drop the ID after transforming.
      const legacySkins = new Map([[base.key, normal]])
      const legacyLookup = (species: string, key: string) => {
        const skin = legacySkins.get(key)
        return skin?.species === species ? skin : undefined
      }
      expect(legacyLookup(base.species, base.key)).toBeDefined()
      expect(legacyLookup('flower', base.key)).toBeUndefined()
      expect(selectedSkin('flower', undefined)).toBeUndefined()
      expect(selectedSkin('flower', base.key)).toBeUndefined()
      const pet = transformed ? { species: 'flower', originalSpecies: base.species } : { species: base.species }
      preloader.update(catalog, [{ ...pet, skinId: base.key }], {
        battleRenderer: 'image',
        background: '',
        battleMusic: '',
      })
      await vi.waitFor(() =>
        expect(request.mock.calls.map(([url]) => url).sort()).toEqual([prefix + 'active.ogg', prefix + 'normal.ogg']),
      )
      showSkins.value = false
      expect(selectedSkin('flower', base.key, base.species)).toBeUndefined()
      expect(skinsForSpecies('flower')).toEqual([])
      expect(skinsForSpecies('flower', { includeForms: true })).toEqual([{ skin: active, bundled: true }])
      expect(skinsForSpecies('fruit', { includeForms: true })[0]?.skin.cry).toBe(normal?.cry)
    } finally {
      showSkins.value = true
      preloader.stop()
      release()
      setServerContentText(null)
      vi.unstubAllGlobals()
    }
  },
)
