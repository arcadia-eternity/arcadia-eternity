import { readWebInstallation, usesWebInstallation } from './webInstallation'
import {
  mapPresentationResources,
  SKIN_MANIFEST_MAX_BYTES,
  SkinReleaseSchema,
  type ResourceReference,
  type SkinRelease,
  type SkinDefinition,
} from '@arcadia-eternity/schema'
import { computed, shallowRef, shallowReactive, toRaw, ref, watch } from 'vue'
import { mergeAppearance } from '../utils/resourceResolver'
import { registerPackageMedia } from './mediaRegistry'
import { activeMediaCatalog, localMediaScope } from './mediaLoader'
import { acquirePackageAssets, publicHttpUrl, readResourceBytes } from './resourceTransport'
import { readLocalData, writeLocalData } from './localStorage'

export type InstalledSkin = SkinDefinition & { key: string; source: string; version: string }
type Installation = {
  scope: string
  license: string
  name: string
  version: string
  origin: string
  bundled?: boolean
  skins: InstalledSkin[]
  release: () => void
}
export type SkinMaterial = { pack: SkinRelease; assets: Map<string, Blob> }
type Receipt = SkinMaterial & { name: string; origin: string }
export const showSkins = ref(readLocalData('arcadia.showSkins') !== 'false')
watch(showSkins, enabled => writeLocalData('arcadia.showSkins', String(enabled)))
const standalone = shallowRef<Installation[]>([])
const bundledBase = shallowRef<Installation>()
const attached = shallowReactive(new WeakMap<object, Installation[]>())
export function skinsForCatalog(content?: object | null) {
  const packs = new Map(standalone.value.map(row => [row.name, row]))
  for (const row of (content && attached.get(toRaw(content))) || []) if (!packs.has(row.name)) packs.set(row.name, row)
  const base = bundledBase.value
  if (base && !packs.has(base.name)) packs.set(base.name, base)
  return [...packs.values()]
}
export const installedSkins = computed(() => skinsForCatalog(activeMediaCatalog()))

export function skinsForSpecies(speciesId: string, { includeForms = false } = {}) {
  const options: { skin: InstalledSkin; bundled?: boolean }[] = []
  for (const { skins, bundled } of installedSkins.value) {
    for (const skin of skins) {
      if (skin.species === speciesId) options.push({ skin, bundled })
      else if (includeForms && skin.forms?.[speciesId]) {
        const form = skinForForm(skin, speciesId)
        if (form) options.push({ skin: form, bundled })
      }
    }
  }
  return options
}

export type ResolvedSkinMaterial = { pack: SkinRelease; urls: Record<string, string> }
export function registerEnvironmentSkins(content: object, name: string, materials: ResolvedSkinMaterial[]) {
  const entries: Installation[] = []
  const key = toRaw(content)
  for (const material of materials) {
    try {
      const entry = prepareSkins(material, '随环境安装 · ' + name)
      entries.push({ ...entry, bundled: true })
    } catch {
      skinError.value = '无法读取皮肤包 ' + material.pack.name
    }
  }
  attached.set(key, entries)
  return () => {
    if (attached.get(key) === entries) attached.delete(key)
    for (const entry of entries) entry.release()
  }
}
/** Share the captured local installation for the lifetime of a separate room catalog. */
export function linkEnvironmentSkins(source: object, target: object) {
  const entries = attached.get(toRaw(source))
  if (!entries?.length) return
  const key = toRaw(target)
  attached.set(key, entries)
  return () => {
    if (attached.get(key) === entries) attached.delete(key)
  }
}
export const skinError = ref('')
const byKey = computed(
  () => new Map(installedSkins.value.flatMap(pack => pack.skins.map(skin => [skin.key, skin] as const))),
)

export function equippedSkin(species?: string, id?: string) {
  if (!showSkins.value || !id || !species) return
  const skin = byKey.value.get(id)
  return skin?.species === species ? skin : undefined
}

/** Use only explicit mappings from the originally equipped skin, never the preceding form. */
export function skinForForm(skin: InstalledSkin | undefined, species?: string): InstalledSkin | undefined {
  if (!skin || !species) return
  if (!skin.forms) return species === skin.species ? skin : undefined
  const { id, key, name, source, version, species: owner, forms, ...base } = skin
  if (species === owner) return Object.keys(base).length ? skin : undefined
  if (!Object.hasOwn(forms, species)) return
  const { inherit, ...override } = forms[species]!
  if (!Object.keys(override).length && (!inherit || !Object.keys(base).length)) return
  const appearance = inherit ? mergeAppearance(base, override) : override
  return { ...appearance, id, key, name, source, version, species }
}

export function selectedSkin(species?: string, id?: string, originalSpecies = species) {
  return skinForForm(equippedSkin(originalSpecies, id), species)
}
export function prepareSkins(material: SkinMaterial | ResolvedSkinMaterial, origin: string): Installation {
  const { pack } = material
  const owned = 'assets' in material ? acquirePackageAssets(material.assets) : undefined
  let media: ReturnType<typeof registerPackageMedia> | undefined
  const release = () => {
    media?.release()
    owned?.release()
  }
  try {
    const resources = pack.resources.map(row => {
      if (row.kind === 'http') return { ...row, source: publicHttpUrl(row.source).href }
      const source = 'urls' in material ? material.urls[row.sha256] : owned?.resolve('arcadia-resource:' + row.sha256)
      if (!source || source.startsWith('arcadia-resource:')) throw Error('皮肤包缺少文件：' + row.source)
      return { ...row, source }
    })
    const scope = localMediaScope(['skin'], [{ name: pack.name, version: pack.version }], pack.resources)
    media = registerPackageMedia(scope, resources)
    const { urls } = media
    function resolve(ref: ResourceReference) {
      const url = typeof ref === 'string' && urls.get(ref)
      if (!url) throw Error('皮肤包缺少资源：' + (typeof ref === 'string' ? ref : ref.id))
      return url
    }
    const skins = pack.skins.map(skin => ({
      ...skin,
      ...mapPresentationResources(skin, resolve),
      forms:
        skin.forms &&
        Object.fromEntries(
          Object.entries(skin.forms).map(([species, form]) => [
            species,
            { ...form, ...mapPresentationResources(form, resolve) },
          ]),
        ),
      key: pack.name + '#' + skin.id,
      source: pack.name,
      version: pack.version,
    }))
    return { name: pack.name, version: pack.version, license: pack.license, scope, origin, skins, release }
  } catch (error) {
    release()
    throw error
  }
}

async function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('arcadia.workshop.skins', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('packages', { keyPath: 'name' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('packages', mode)
      const request = run(tx.objectStore('packages'))
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error ?? Error('皮肤库写入失败'))
    })
  } finally {
    db.close()
  }
}
function replace(name: string, next?: Installation) {
  const old = standalone.value.find(pack => pack.name === name)
  standalone.value = [...standalone.value.filter(pack => pack.name !== name), ...(next ? [next] : [])]
  old?.release()
}
async function loadBaseSkins() {
  if (usesWebInstallation) {
    if (bundledBase.value) return
    const { skin } = await readWebInstallation()
    if (skin) bundledBase.value = { ...prepareSkins(skin, '基础包'), bundled: true }
    if (skinError.value === '无法读取基础包皮肤') skinError.value = ''
    return
  }
  if (typeof __HAS_BASE_SKINS__ === 'undefined' || !__HAS_BASE_SKINS__ || bundledBase.value) return
  const root = new URL(import.meta.env.BASE_URL, location.href)
  const bytes = await readResourceBytes(new URL('environment/skins.json', root).href, {
    bundledEnvironment: true,
    maxBytes: SKIN_MANIFEST_MAX_BYTES,
  })
  const pack = SkinReleaseSchema.parse(JSON.parse(new TextDecoder().decode(bytes)))
  bundledBase.value = { ...prepareSkins({ pack, urls: {} }, '基础包'), bundled: true }
  if (skinError.value === '无法读取基础包皮肤') skinError.value = ''
}
let loading: Promise<void> | undefined
if (typeof window !== 'undefined')
  window.addEventListener('arcadia-web-content-updated', async () => {
    const { skin } = await readWebInstallation()
    const previous = bundledBase.value
    bundledBase.value = skin ? { ...prepareSkins(skin, '基础包'), bundled: true } : undefined
    previous?.release()
  })

export function loadSkins() {
  return (loading ??= Promise.all([
    loadBaseSkins().catch(() => {
      loading = undefined
      skinError.value = '无法读取基础包皮肤'
    }),
    transact('readonly', store => store.getAll() as IDBRequest<Receipt[]>)
      .then(rows => {
        for (const row of rows) {
          try {
            const pack = SkinReleaseSchema.parse(row.pack)
            if (pack.name !== row.name) throw Error('皮肤包名称不一致')
            replace(row.name, prepareSkins({ pack, assets: row.assets }, row.origin))
          } catch {
            skinError.value = '无法读取皮肤包 ' + row.name
          }
        }
      })
      .catch(() => {
        loading = undefined
        skinError.value = '无法读取本机皮肤库'
      }),
  ]).then(() => {}))
}
export async function installSkins(input: SkinMaterial, origin: string) {
  await loadSkins()
  const receipt: Receipt = { ...input, name: input.pack.name, origin }
  const entry = prepareSkins(receipt, origin)
  try {
    await transact('readwrite', store => store.put(receipt))
    replace(entry.name, entry)
    if (skinError.value === '无法读取皮肤包 ' + entry.name) skinError.value = ''
  } catch (error) {
    entry.release()
    throw error
  }
}
export async function removeSkins(name: string) {
  await loadSkins()
  await transact('readwrite', store => store.delete(name))
  replace(name)
}
